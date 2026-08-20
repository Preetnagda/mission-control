import type {
  AssignmentStatus,
  CompetencyLevel,
  MissionStatus,
  Role,
  UserStatus,
} from '../api/client'

const ROLE_LABELS: Record<Role, string> = {
  DIRECTOR: 'Director',
  MISSION_LEAD: 'Mission Lead',
  CREW_MEMBER: 'Crew Member',
}

const STATUS_LABELS: Record<UserStatus, string> = {
  INVITED: 'Invited',
  ACTIVE: 'Active',
  SUSPENDED: 'Suspended',
}

/** Status colours from the design's users table. */
const STATUS_COLORS: Record<UserStatus, string> = {
  INVITED: '#a3873a',
  ACTIVE: 'var(--color-accent-700)',
  SUSPENDED: '#a33',
}

export function roleLabel(role: Role): string {
  return ROLE_LABELS[role] ?? role
}

export function statusLabel(status: UserStatus): string {
  return STATUS_LABELS[status] ?? status
}

export function statusColor(status: UserStatus): string {
  return STATUS_COLORS[status] ?? 'var(--color-text)'
}

/** "Jan 2026". Invited users have not joined yet, so they read as pending. */
export function joinedLabel(status: UserStatus, createdAt: string): string {
  if (status === 'INVITED') return 'Pending'
  const date = new Date(createdAt)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleDateString(undefined, { month: 'short', year: 'numeric' })
}

const COMPETENCY_LABELS: Record<CompetencyLevel, string> = {
  BEGINNER: 'Beginner',
  INTERMEDIATE: 'Intermediate',
  EXPERT: 'Expert',
}

/** Ascending, matching the enum's own order. */
export const COMPETENCY_LEVELS: CompetencyLevel[] = ['BEGINNER', 'INTERMEDIATE', 'EXPERT']

export function competencyLabel(level: CompetencyLevel): string {
  return COMPETENCY_LABELS[level] ?? level
}

/** "12 Aug 2026". */
export function dateLabel(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}

/** Lifecycle order, as documented — useful for a status filter. */
export const MISSION_STATUSES: MissionStatus[] = [
  'DRAFT',
  'PENDING_APPROVAL',
  'REJECTED',
  'APPROVED',
  'ACTIVE',
  'COMPLETED',
  'CANCELLED',
]

const MISSION_STATUS_LABELS: Record<MissionStatus, string> = {
  DRAFT: 'Draft',
  PENDING_APPROVAL: 'Pending approval',
  REJECTED: 'Rejected',
  APPROVED: 'Approved',
  ACTIVE: 'Active',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
}

const MISSION_STATUS_COLORS: Record<MissionStatus, string> = {
  DRAFT: 'var(--color-neutral-500)',
  PENDING_APPROVAL: '#a3873a',
  REJECTED: '#a33',
  APPROVED: 'var(--color-accent-700)',
  ACTIVE: 'var(--color-accent)',
  COMPLETED: 'var(--color-neutral-600)',
  CANCELLED: 'var(--color-neutral-400)',
}

export function missionStatusLabel(status: MissionStatus): string {
  return MISSION_STATUS_LABELS[status] ?? status
}

export function missionStatusColor(status: MissionStatus): string {
  return MISSION_STATUS_COLORS[status] ?? 'var(--color-text)'
}

/**
 * A transition reads as the action, not as the status it lands on — a button
 * saying "Pending approval" describes the destination rather than what pressing
 * it does.
 */
const MISSION_TRANSITION_LABELS: Record<MissionStatus, string> = {
  DRAFT: 'Return to draft',
  PENDING_APPROVAL: 'Submit for approval',
  REJECTED: 'Reject',
  APPROVED: 'Approve',
  ACTIVE: 'Start mission',
  COMPLETED: 'Mark complete',
  CANCELLED: 'Cancel mission',
}

export function missionTransitionLabel(to: MissionStatus): string {
  return MISSION_TRANSITION_LABELS[to] ?? missionStatusLabel(to)
}

const ASSIGNMENT_STATUS_LABELS: Record<AssignmentStatus, string> = {
  PROPOSED: 'Proposed',
  ACCEPTED: 'Accepted',
  DECLINED: 'Declined',
  WITHDRAWN: 'Withdrawn',
}

const ASSIGNMENT_STATUS_COLORS: Record<AssignmentStatus, string> = {
  PROPOSED: '#a3873a',
  ACCEPTED: 'var(--color-accent-700)',
  DECLINED: '#a33',
  WITHDRAWN: 'var(--color-neutral-400)',
}

export function assignmentStatusLabel(status: AssignmentStatus): string {
  return ASSIGNMENT_STATUS_LABELS[status] ?? status
}

export function assignmentStatusColor(status: AssignmentStatus): string {
  return ASSIGNMENT_STATUS_COLORS[status] ?? 'var(--color-text)'
}

/**
 * "Mon 1 Oct 2026". Mission dates are UTC week boundaries, so they are
 * formatted in UTC — a viewer west of Greenwich would otherwise see a Monday
 * 00:00 UTC start rendered as the Sunday before.
 */
export function utcDateLabel(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

/** "1 Oct 2026, 09:00" — missions are scheduled, so the time matters. */
export function dateTimeLabel(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  const letters = parts.length === 1 ? parts[0].slice(0, 2) : parts[0][0] + parts[parts.length - 1][0]
  return letters.toUpperCase()
}
