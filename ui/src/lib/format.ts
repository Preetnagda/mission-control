import type { Role, UserStatus } from '../api/client'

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

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  const letters = parts.length === 1 ? parts[0].slice(0, 2) : parts[0][0] + parts[parts.length - 1][0]
  return letters.toUpperCase()
}
