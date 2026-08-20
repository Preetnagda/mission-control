import type { ReactNode } from 'react'
import { NavLink, Navigate, Outlet, useParams } from 'react-router-dom'
import { MISSION_READ_PERMISSIONS } from '../../api/client'
import { hasAnyPermission, hasPermission, loadSession } from '../../auth/session'
import { AssignmentsIcon, MissionsIcon, ProfileIcon, SkillsIcon, UsersIcon } from './icons'
import SidebarUser from './SidebarUser'
import './dashboard.css'

interface NavItem {
  to: string
  label: string
  icon: ReactNode
  /** The item appears when the session holds any one of these. */
  permissions: string[]
}

interface NavSection {
  /** Omitted for the top-level groups, which render without a heading. */
  label?: string
  items: NavItem[]
}

/* Pages are added here as they are built. The design's Dashboard entry has no
   API behind it yet (see "Not built yet" in docs/api.md). */
const NAV_SECTIONS: NavSection[] = [
  {
    items: [
      { to: 'profile', label: 'Profile', icon: <ProfileIcon />, permissions: ['crew:read:own'] },
      {
        to: 'assignments',
        label: 'My assignments',
        icon: <AssignmentsIcon />,
        // GET /users/me/assignments needs auth only; answering needs
        // assignment:respond:own, which the page gates separately.
        permissions: ['crew:read:own'],
      },
    ],
  },
  {
    items: [
      { to: 'users', label: 'Users', icon: <UsersIcon />, permissions: ['member:read'] },
      {
        to: 'missions',
        label: 'Missions',
        icon: <MissionsIcon />,
        // Crew reach the page too, but see only missions they are on.
        permissions: MISSION_READ_PERMISSIONS,
      },
    ],
  },
  {
    // The skill taxonomy belongs to the organization, not to a person.
    label: 'Settings',
    items: [{ to: 'skills', label: 'Skills', icon: <SkillsIcon />, permissions: ['skill:read'] }],
  },
]

/**
 * Where the bare /o/:organizationId URL lands. Crew Members have no
 * `member:read`, so sending everyone to Users would dead-end them.
 */
export function DashboardIndexRedirect() {
  const session = loadSession()
  return <Navigate to={hasPermission(session, 'member:read') ? 'users' : 'profile'} replace />
}

export default function DashboardLayout() {
  const { organizationId } = useParams()
  const session = loadSession()

  // The token cannot be refreshed, so a missing or expired session means
  // logging in again — with the organization id kept from the URL.
  if (!session) return <Navigate to={`/o/${organizationId}/login`} replace />

  // The token decides which organization you can read; the URL cannot override it.
  if (session.organization.id !== organizationId) {
    return <Navigate to={`/o/${session.organization.id}`} replace />
  }

  // A section with nothing visible in it drops its heading too.
  const visibleSections = NAV_SECTIONS.map((section) => ({
    ...section,
    items: section.items.filter((item) => hasAnyPermission(session, item.permissions)),
  })).filter((section) => section.items.length > 0)

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="sb-brand">Mission Control</div>
        <nav className="sb-nav">
          {visibleSections.map((section, index) => (
            <div
              key={section.label ?? `group-${index}`}
              className={`sb-group ${section.label ? 'sb-section' : ''}`}
            >
              {section.label && <div className="sb-section-label">{section.label}</div>}
              {section.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    `sb-item ${section.label ? 'sub' : ''} ${isActive ? 'active' : ''}`
                  }
                >
                  {item.icon}
                  {item.label}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <SidebarUser name={session.user.name} role={session.user.role} />
      </aside>

      <main className="main">
        <Outlet />
      </main>
    </div>
  )
}
