import type { ReactNode } from 'react'
import { NavLink, Navigate, Outlet, useParams } from 'react-router-dom'
import { hasPermission, loadSession } from '../../auth/session'
import { initials, roleLabel } from '../../lib/format'
import { UsersIcon } from './icons'
import './dashboard.css'

interface NavItem {
  to: string
  label: string
  icon: ReactNode
  /** Permission the session must hold for this item to appear. */
  permission: string
}

/* Pages are added here as they are built. Only Users exists so far — the
   design's Dashboard, Missions, Settings and Profile entries have no API
   behind them yet (see "Not built yet" in docs/api.md). */
const NAV_ITEMS: NavItem[] = [
  { to: 'users', label: 'Users', icon: <UsersIcon />, permission: 'member:read' },
]

export default function DashboardLayout() {
  const { organizationId } = useParams()
  const session = loadSession()

  // The token cannot be refreshed, so a missing or expired session means
  // logging in again — with the organization id kept from the URL.
  if (!session) return <Navigate to={`/o/${organizationId}/login`} replace />


  // The token decides which organization you can read; the URL cannot override it.
  if (session.organization.id !== organizationId) {
    return <Navigate to={`/o/${session.organization.id}/users`} replace />
  }

  const visibleNavItems = NAV_ITEMS.filter((item) => hasPermission(session, item.permission))

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="sb-brand">Mission Control</div>
        <nav className="sb-nav">
          {visibleNavItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) => `sb-item ${isActive ? 'active' : ''}`}
            >
              {item.icon}
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="sb-foot">
          <div className="sb-avatar">{initials(session.user.name)}</div>
          <div>
            <div className="sb-foot-name">{session.user.name}</div>
            <div className="sb-foot-role">{roleLabel(session.user.role)}</div>
          </div>
        </div>
      </aside>

      <main className="main">
        <Outlet />
      </main>
    </div>
  )
}
