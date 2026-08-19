/* Thin wrapper over the Mission Control API (see docs/api.md).
   Requests go to /api, which Vite proxies to the API server in dev. */

const API_BASE = '/api'

export type Role = 'DIRECTOR' | 'MISSION_LEAD' | 'CREW_MEMBER'

/** The session payload returned by signup, login and invite acceptance. */
export interface Session {
  token: string
  expiresIn: number
  user: { id: string; name: string; email: string; role: Role }
  organization: { id: string; name: string }
  permissions: string[]
}

interface ErrorBody {
  error: string
  /** Present on validation_error, keyed by top-level field name. */
  issues?: Record<string, string[]>
  /** Present on the organization-name errors: too_short, reserved, taken. */
  organizationId?: string
  /** Present on 403 forbidden — the permission the caller was missing. */
  permission?: string
}

export class ApiError extends Error {
  readonly code: string
  readonly status: number
  readonly issues?: Record<string, string[]>
  readonly organizationId?: string
  readonly permission?: string

  constructor(code: string, status: number, body?: ErrorBody) {
    super(code)
    this.name = 'ApiError'
    this.code = code
    this.status = status
    this.issues = body?.issues
    this.organizationId = body?.organizationId
    this.permission = body?.permission
  }
}

/** Unhandled server errors come back as an HTML page, so never parse blind. */
async function readJson(response: Response): Promise<unknown> {
  if (!response.headers.get('content-type')?.includes('application/json')) {
    return null
  }
  try {
    return await response.json()
  } catch {
    return null
  }
}

async function send(path: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(`${API_BASE}${path}`, init)
  } catch {
    throw new ApiError('network_error', 0)
  }
}

async function failure(response: Response): Promise<ApiError> {
  const body = (await readJson(response)) as ErrorBody | null
  return new ApiError(body?.error ?? 'server_error', response.status, body ?? undefined)
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await send(path, init)
  if (!response.ok) throw await failure(response)

  const body = await readJson(response)
  if (body === null) throw new ApiError('server_error', response.status)
  return body as T
}

/** For endpoints that answer 204 with no body. */
async function requestNoContent(path: string, init?: RequestInit): Promise<void> {
  const response = await send(path, init)
  if (!response.ok) throw await failure(response)
}

function postJson<T>(path: string, payload: unknown): Promise<T> {
  return request<T>(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

function authHeaders(token: string): Record<string, string> {
  return { Authorization: `Bearer ${token}` }
}

function authJsonHeaders(token: string): Record<string, string> {
  return { 'Content-Type': 'application/json', ...authHeaders(token) }
}

export type NameUnavailableReason = 'too_short' | 'reserved' | 'taken'

export interface NameCheck {
  name: string
  /** The identifier derived from the name — permanent, and what users log in with. */
  organizationId: string
  available: boolean
  reason?: NameUnavailableReason
}

/** Advisory only: the name can be taken between this check and the signup call. */
export function checkOrganizationName(name: string, signal?: AbortSignal): Promise<NameCheck> {
  return request<NameCheck>(`/organizations/check-name?name=${encodeURIComponent(name)}`, {
    signal,
  })
}

export interface CreateOrganizationInput {
  organizationName: string
  director: { name: string; email: string; password: string }
}

/** Creates the organization plus its first Director, and signs that Director in. */
export function createOrganization(input: CreateOrganizationInput): Promise<Session> {
  return postJson<Session>('/organizations', input)
}

export interface LoginInput {
  organizationId: string
  email: string
  password: string
}

/** Signs a user in. The three 401 causes — wrong password, unknown email and
    unknown organization — are deliberately indistinguishable. */
export function login(input: LoginInput): Promise<Session> {
  return postJson<Session>('/auth/login', input)
}

export type UserStatus = 'INVITED' | 'ACTIVE' | 'SUSPENDED'

export interface OrganizationUser {
  id: string
  name: string
  email: string
  role: Role
  status: UserStatus
  /** null until the user has logged in at least once. */
  lastLoginAt: string | null
  createdAt: string
}

/** Every user in the caller's own organization, sorted by name. Needs
    `member:read`; the organization comes from the token. No paging yet. */
export function listUsers(token: string): Promise<{ users: OrganizationUser[] }> {
  return request<{ users: OrganizationUser[] }>('/users', { headers: authHeaders(token) })
}

export interface InviteUserInput {
  name: string
  email: string
  role: Role
}

export interface InvitationCreated {
  user: { id: string; name: string; email: string; role: Role }
  /** The link is returned once and cannot be retrieved again. */
  invite: { url: string; expiresAt: string }
}

/** Creates an INVITED user plus a single-use link. Needs `member:invite`. */
export function createInvitation(
  token: string,
  input: InviteUserInput,
): Promise<InvitationCreated> {
  return request<InvitationCreated>('/invitations', {
    method: 'POST',
    headers: authJsonHeaders(token),
    body: JSON.stringify(input),
  })
}

/* ── Skills ──────────────────────────────────────────────────────────────
   The organization's own taxonomy. Directors maintain it; everyone reads it.
   Note: the /users/me/skills endpoints below exist in the API but are not yet
   written up in docs/api.md — shapes here come from the route handlers. */

export interface Skill {
  id: string
  name: string
  createdAt: string
}

/** Sorted by name. A new organization starts empty. Needs `skill:read`. */
export function listSkills(token: string): Promise<{ skills: Skill[] }> {
  return request<{ skills: Skill[] }>('/skills', { headers: authHeaders(token) })
}

/** Needs `skill:create`. Names collide case-insensitively. */
export function createSkill(token: string, name: string): Promise<{ skill: Skill }> {
  return request<{ skill: Skill }>('/skills', {
    method: 'POST',
    headers: authJsonHeaders(token),
    body: JSON.stringify({ name }),
  })
}

/** Needs `skill:delete`. Fails with `in_use` while a mission requires it. */
export function deleteSkill(token: string, skillId: string): Promise<void> {
  return requestNoContent(`/skills/${skillId}`, {
    method: 'DELETE',
    headers: authHeaders(token),
  })
}

/** Ascending, so EXPERT outranks INTERMEDIATE outranks BEGINNER. */
export type CompetencyLevel = 'BEGINNER' | 'INTERMEDIATE' | 'EXPERT'

export interface UserSkill {
  skillId: string
  name: string
  competency: CompetencyLevel
  /** User id of whoever vouched for the claim; null while self-declared. */
  approvedBy: string | null
  updatedAt: string
}

/** The caller's own declared skills. Every role holds `crew:read:own`. */
export function listOwnSkills(token: string): Promise<{ skills: UserSkill[] }> {
  return request<{ skills: UserSkill[] }>('/users/me/skills', { headers: authHeaders(token) })
}

/** Declares or re-declares a level. Re-declaring clears any approval. */
export function upsertOwnSkill(
  token: string,
  skillId: string,
  competency: CompetencyLevel,
): Promise<{ skill: UserSkill }> {
  return request<{ skill: UserSkill }>('/users/me/skills', {
    method: 'PUT',
    headers: authJsonHeaders(token),
    body: JSON.stringify({ skillId, competency }),
  })
}

export function deleteOwnSkill(token: string, skillId: string): Promise<void> {
  return requestNoContent(`/users/me/skills/${skillId}`, {
    method: 'DELETE',
    headers: authHeaders(token),
  })
}

/* ── Missions ─────────────────────────────────────────────────────────── */

export type MissionStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'REJECTED'
  | 'APPROVED'
  | 'ACTIVE'
  | 'COMPLETED'
  | 'CANCELLED'

export type AssignmentStatus = 'PROPOSED' | 'ACCEPTED' | 'DECLINED' | 'WITHDRAWN'

export interface MissionSummary {
  id: string
  name: string
  status: MissionStatus
  startsAt: string
  endsAt: string
  createdBy: string
  createdByName: string
  createdAt: string
}

export interface MissionRequirement {
  skillId: string
  name: string
}

export interface MissionAssignment {
  userId: string
  name: string
  status: AssignmentStatus
  requirementId: string | null
}

export interface MissionTransition {
  /** The status this move leads to. */
  to: MissionStatus
  /** Nothing follows this status, so confirm before sending it. */
  terminal: boolean
}

export interface MissionDetail extends MissionSummary {
  description: string | null
  submittedAt: string | null
  approvedBy: string | null
  approvedAt: string | null
  updatedAt: string
  /**
   * The moves *this* user may make on *this* mission right now — the lifecycle
   * already filtered by permission and authorship, so render straight from it
   * rather than re-deriving the rules here. Ordered with the move that advances
   * the mission first. Recomputed per request: never cache it across a change.
   */
  transitions: MissionTransition[]
  requirements: MissionRequirement[]
  assignments: MissionAssignment[]
}

/** Either read permission reaches these; they decide what comes back. */
export const MISSION_READ_PERMISSIONS = ['mission:read:any', 'mission:read:assigned']

/**
 * Newest `startsAt` first. Directors and Mission Leads see every mission;
 * Crew Members see only the ones they are assigned to. No paging or filtering
 * yet — filter on status client-side.
 */
export function listMissions(token: string): Promise<{ missions: MissionSummary[] }> {
  return request<{ missions: MissionSummary[] }>('/missions', { headers: authHeaders(token) })
}

export interface CreateMissionInput {
  name: string
  description?: string
  /** ISO 8601 date-time. */
  startsAt: string
  /** ISO 8601 date-time, must be after `startsAt`. */
  endsAt: string
  /** Skill ids from this organization. Duplicates are collapsed. Max 50. */
  skillIds?: string[]
}

/**
 * Needs `mission:create` (Directors and Mission Leads). Always lands as DRAFT —
 * status cannot be set here, and nothing about the mission except its status
 * can be changed afterwards.
 */
export function createMission(
  token: string,
  input: CreateMissionInput,
): Promise<{ mission: MissionDetail }> {
  return request<{ mission: MissionDetail }>('/missions', {
    method: 'POST',
    headers: authJsonHeaders(token),
    body: JSON.stringify(input),
  })
}

/**
 * `not_found` covers unknown, another organization's, and — for a caller who
 * only holds `mission:read:assigned` — one they are not assigned to.
 */
export function getMission(token: string, missionId: string): Promise<{ mission: MissionDetail }> {
  return request<{ mission: MissionDetail }>(`/missions/${missionId}`, {
    headers: authHeaders(token),
  })
}

/**
 * The only way a mission's status changes. Send a `to` from the mission's own
 * `transitions`; anything else is rejected.
 *
 * `invalid_transition` means the move is not open from the current status —
 * including when somebody else moved the mission first, so treat it as "refetch
 * and show where it actually is" rather than retrying. `forbidden` is different:
 * the move exists, but not for this caller.
 */
export function updateMissionStatus(
  token: string,
  missionId: string,
  status: MissionStatus,
): Promise<{ mission: MissionDetail }> {
  return request<{ mission: MissionDetail }>(`/missions/${missionId}/status`, {
    method: 'PATCH',
    headers: authJsonHeaders(token),
    body: JSON.stringify({ status }),
  })
}
