import { useEffect, useState } from 'react'
import { ApiError, listUsers, type OrganizationUser } from '../../api/client'
import { hasPermission, loadSession } from '../../auth/session'
import { useHandleUnauthorized } from '../../auth/useHandleUnauthorized'
import { joinedLabel, roleLabel, statusColor, statusLabel } from '../../lib/format'

type LoadStatus = 'loading' | 'ready' | 'forbidden' | 'error'

export default function UsersPage() {
  const session = loadSession()
  const token = session?.token ?? ''
  const canRead = hasPermission(session, 'member:read')
  const handleUnauthorized = useHandleUnauthorized()

  const [users, setUsers] = useState<OrganizationUser[]>([])
  const [status, setStatus] = useState<LoadStatus>('loading')
  const [search, setSearch] = useState('')

  useEffect(() => {
    if (!canRead) return
    let cancelled = false

    void (async () => {
      try {
        const result = await listUsers(token)
        if (cancelled) return
        setUsers(result.users)
        setStatus('ready')
      } catch (error) {
        if (cancelled || handleUnauthorized(error)) return
        setStatus(error instanceof ApiError && error.status === 403 ? 'forbidden' : 'error')
      }
    })()

    return () => {
      cancelled = true
    }
  }, [token, canRead, handleUnauthorized])

  if (!canRead) {
    return (
      <>
        <PageHead />
        <div className="card panel-note">
          You do not have permission to view the members of this organization.
        </div>
      </>
    )
  }

  const query = search.trim().toLowerCase()
  const visible = query
    ? users.filter(
        (user) =>
          user.name.toLowerCase().includes(query) || user.email.toLowerCase().includes(query),
      )
    : users

  return (
    <>
      <PageHead />

      <div className="filter-row">
        <input
          className="input"
          placeholder="Search users…"
          aria-label="Search users"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <span className="tag tag-outline">
          {visible.length} {visible.length === 1 ? 'member' : 'members'}
        </span>
      </div>

      {status === 'loading' && <div className="card panel-note">Loading members…</div>}
      {status === 'forbidden' && (
        <div className="card panel-note">
          You do not have permission to view the members of this organization.
        </div>
      )}
      {status === 'error' && (
        <div className="card panel-note">Could not load members. Refresh to try again.</div>
      )}

      {status === 'ready' &&
        (visible.length === 0 ? (
          <div className="card panel-note">No users match “{search.trim()}”.</div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Status</th>
                <th>Joined</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((user) => (
                <tr key={user.id}>
                  <td>{user.name}</td>
                  <td style={{ opacity: 0.7 }}>{user.email}</td>
                  <td>{roleLabel(user.role)}</td>
                  <td>
                    <span
                      className="status-dot"
                      style={{ background: statusColor(user.status) }}
                    />
                    {statusLabel(user.status)}
                  </td>
                  <td style={{ opacity: 0.6 }}>{joinedLabel(user.status, user.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ))}

    </>
  )
}

function PageHead() {
  return (
    <div className="page-head">
      <div>
        <div className="kicker">Team</div>
        <h1 style={{ margin: 0 }}>Users</h1>
      </div>
    </div>
  )
}
