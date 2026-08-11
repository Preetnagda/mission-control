import { useState } from 'react'
import { Link } from 'react-router-dom'
import CreateOrganizationDialog from './CreateOrganizationDialog'
import { ArrowRightIcon, BriefcaseIcon } from './icons'
import './onboarding.css'

export default function OrgOnboardingPage() {
  const [dialogOpen, setDialogOpen] = useState(false)

  return (
    <>
      <nav className="nav">
        <span className="nav-brand">Mission Control</span>
      </nav>

      <div className="empty-card" style={{ marginTop: '12vh' }}>
        <BriefcaseIcon />
        <h1 style={{ marginBottom: 'var(--space-2)' }}>Welcome to Mission Control</h1>
        <p style={{ textAlign: 'center', opacity: 0.7 }}>
          Create your organization to invite your crew, plan missions and track assignments.
        </p>
        <button
          type="button"
          className="btn btn-primary"
          style={{ marginTop: 'var(--space-3)' }}
          onClick={() => setDialogOpen(true)}
        >
          Create organization
          <ArrowRightIcon />
        </button>
        <p style={{ marginTop: 'var(--space-4)', fontSize: 13, opacity: 0.65 }}>
          Already have an organization? <Link to="/login">Log in</Link>
        </p>
      </div>

      {dialogOpen && <CreateOrganizationDialog onClose={() => setDialogOpen(false)} />}
    </>
  )
}
