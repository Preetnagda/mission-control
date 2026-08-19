import { loadSession } from '../../auth/session'
import { initials, roleLabel } from '../../lib/format'
import OwnSkillsSection from './OwnSkillsSection'
import './profile.css'

export default function ProfilePage() {
  // The layout redirects when there is no session, so this is a type guard.
  const session = loadSession()
  if (!session) return null

  const { user, organization } = session

  return (
    <>
      <div className="kicker">Account</div>
      <div className="profile-head">
        <div className="profile-avatar">{initials(user.name)}</div>
        <div>
          <h1 style={{ margin: '0 0 4px' }}>{user.name}</h1>
          <p style={{ margin: 0, opacity: 0.6 }}>
            {roleLabel(user.role)} · {organization.name}
          </p>
        </div>
      </div>

      <div className="settings-group">
        <h2 className="section-title">Details</h2>
        <div className="settings-grid">
          <div className="field">
            <label htmlFor="profile-name">Full name</label>
            <input className="input" id="profile-name" value={user.name} disabled readOnly />
          </div>
          <div className="field">
            <label htmlFor="profile-email">Email</label>
            <input className="input" id="profile-email" value={user.email} disabled readOnly />
          </div>
          <div className="field">
            <label htmlFor="profile-role">Role</label>
            <input
              className="input"
              id="profile-role"
              value={roleLabel(user.role)}
              disabled
              readOnly
            />
          </div>
          <div className="field">
            <label htmlFor="profile-org">Organization id</label>
            <input className="input" id="profile-org" value={organization.id} disabled readOnly />
          </div>
        </div>
        {/* The design has editable fields and a Save button, but no endpoint
            updates a user yet — so these read rather than pretend. */}
        <p className="page-note" style={{ marginTop: 'var(--space-3)' }}>
          These come from your account and cannot be edited yet. Your role is set by a director
          when you are invited.
        </p>
      </div>

      <div className="settings-group">
        <h2 className="section-title">Skills</h2>
        <OwnSkillsSection />
      </div>
    </>
  )
}
