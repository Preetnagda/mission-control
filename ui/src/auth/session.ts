import type { Session } from '../api/client'

/* Signup, login and invite acceptance all return a session; this is where it
   is kept so later screens can read the token and permissions. The token is
   not revocable and expires on its own (8h) — there is no logout endpoint. */

const STORAGE_KEY = 'mission-control.session'

export function saveSession(session: Session): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(session))
}

export function loadSession(): Session | null {
  const raw = localStorage.getItem(STORAGE_KEY)
  if (!raw) return null
  try {
    return JSON.parse(raw) as Session
  } catch {
    localStorage.removeItem(STORAGE_KEY)
    return null
  }
}

/** There is no logout endpoint — dropping the token is all a client can do. */
export function clearSession(): void {
  localStorage.removeItem(STORAGE_KEY)
}

export function hasPermission(session: Session | null, permission: string): boolean {
  return session?.permissions.includes(permission) ?? false
}

/** For capabilities two different permissions can reach, scoped differently. */
export function hasAnyPermission(session: Session | null, permissions: string[]): boolean {
  return permissions.some((permission) => hasPermission(session, permission))
}
