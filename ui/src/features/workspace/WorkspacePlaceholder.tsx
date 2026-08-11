import { useParams } from 'react-router-dom'

/** Stands in for the dashboard app until it is built, so signup does not
    dead-end after "Go to workspace". */
export default function WorkspacePlaceholder() {
  const { organizationId } = useParams()

  return (
    <>
      <nav className="nav">
        <span className="nav-brand">Mission Control</span>
      </nav>
      <div style={{ maxWidth: 480, margin: '12vh auto', textAlign: 'center' }}>
        <h2>{organizationId}</h2>
        <p style={{ opacity: 0.7 }}>Your workspace is set up. The dashboard is not built yet.</p>
      </div>
    </>
  )
}
