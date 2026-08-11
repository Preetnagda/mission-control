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
