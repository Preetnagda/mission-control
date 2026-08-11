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

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${API_BASE}${path}`, init)
  } catch {
    throw new ApiError('network_error', 0)
  }

  const body = await readJson(response)

  if (!response.ok) {
    const errorBody = (body ?? undefined) as ErrorBody | undefined
    throw new ApiError(errorBody?.error ?? 'server_error', response.status, errorBody)
  }
  if (body === null) {
    throw new ApiError('server_error', response.status)
  }
  return body as T
}

function postJson<T>(path: string, payload: unknown): Promise<T> {
  return request<T>(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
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
  return request<{ users: OrganizationUser[] }>('/users', {
    headers: { Authorization: `Bearer ${token}` },
  })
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
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(input),
  })
}
