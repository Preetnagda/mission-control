import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import type { Role } from '../../api/client'
import { clearSession } from '../../auth/session'
import { initials, roleLabel } from '../../lib/format'

/**
 * The account block in the sidebar, with a menu that opens upward.
 *
 * Its own component so the dropdown's hooks stay clear of DashboardLayout,
 * which returns early on a missing session before it would reach them.
 */
export default function SidebarUser({ name, role }: { name: string; role: Role }) {
  const navigate = useNavigate()
  const { organizationId } = useParams()
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return

    function onPointerDown(event: MouseEvent) {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false)
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }

    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  function logOut() {
    // There is no logout endpoint: the client just drops the token. It stays
    // valid server-side until it expires, so this ends the session on this
    // device only.
    clearSession()
    navigate(`/o/${organizationId}/login`, { replace: true })
  }

  return (
    <div className="sb-foot" ref={containerRef}>
      {open && (
        <div className="sb-menu" role="menu">
          <button type="button" role="menuitem" className="sb-menu-item" onClick={logOut}>
            <LogOutIcon />
            Log out
          </button>
        </div>
      )}

      <button
        type="button"
        className="sb-user"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Account menu for ${name}`}
        onClick={() => setOpen((current) => !current)}
      >
        <div className="sb-avatar">{initials(name)}</div>
        <div className="sb-user-text">
          <div className="sb-foot-name">{name}</div>
          <div className="sb-foot-role">{roleLabel(role)}</div>
        </div>
        <ChevronUpIcon />
      </button>
    </div>
  )
}

function ChevronUpIcon() {
  return (
    <svg
      className="sb-chevron"
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m18 15-6-6-6 6" />
    </svg>
  )
}

function LogOutIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <path d="m16 17 5-5-5-5" />
      <path d="M21 12H9" />
    </svg>
  )
}
