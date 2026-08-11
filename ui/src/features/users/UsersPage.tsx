import { useEffect, useState, type ReactNode } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ApiError, listUsers, type OrganizationUser } from '../../api/client'
import { clearSession, hasPermission, loadSession } from '../../auth/session'
import { joinedLabel, roleLabel, statusColor, statusLabel } from '../../lib/format'
import InviteUserDialog from './InviteUserDialog'
import './users.css'

type LoadStatus = 'loading' | 'ready' | 'forbidden' | 'error'

export default function UsersPage() {
  const navigate = useNavigate()
  const { organizationId } = useParams()
  const session = loadSession()
  const token = session?.token ?? ''
  const canRead = hasPermission(session, 'member:read')
  const canInvite = hasPermission(session, 'member:invite')

  const [users, setUsers] = useState<OrganizationUser[]>([])
  const [status, setStatus] = useState<LoadStatus>('loading')
  const [search, setSearch] = useState('')
  const [inviteOpen, setInviteOpen] = useState(false)
  // Bumped after an invitation is created, to pull in the new INVITED user.
  const [reloadToken, setReloadToken] = useState(0)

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
        if (cancelled) return
        // The token cannot be refreshed, so an expired one means logging in again.
        if (error instanceof ApiError && error.status === 401) {
          clearSession()
          navigate(`/o/${organizationId}/login`, { replace: true })
          return
        }
        setStatus(error instanceof ApiError && error.status === 403 ? 'forbidden' : 'error')
      }
    })()

    return () => {
      cancelled = true
    }
  }, [token, canRead, reloadToken, navigate, organizationId])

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
      <PageHead
        action={
          canInvite ? (
            <button type="button" className="btn btn-primary" onClick={() => setInviteOpen(true)}>
              Invite user
            </button>
          ) : undefined
        }
      />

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

      {inviteOpen && (
        <InviteUserDialog
          token={token}
          onClose={(invited) => {
            setInviteOpen(false)
            if (invited) setReloadToken((value) => value + 1)
          }}
        />
      )}
    </>
  )
}

function PageHead({ action }: { action?: ReactNode }) {
  return (
    <div className="page-head">
      <div>
        <div className="kicker">Team</div>
        <h1 style={{ margin: 0 }}>Users</h1>
      </div>
      {action}
    </div>
  )
}
