import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ApiError, login } from '../../api/client'
import { saveSession } from '../../auth/session'
import './auth.css'

const ORGANIZATION_ID_PATTERN = /^[a-z0-9-]{1,63}$/
const ORGANIZATION_ID_RULE = 'Use only lowercase letters, digits and hyphens.'

export default function LoginPage() {
  const navigate = useNavigate()
  // Pre-filled from /o/:organizationId/login so the link is shareable.
  const { organizationId: organizationIdFromUrl } = useParams()

  const [organizationId, setOrganizationId] = useState(organizationIdFromUrl ?? '')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')

  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [organizationIdError, setOrganizationIdError] = useState<string | null>(null)

  const canSubmit =
    organizationId.trim() !== '' && email.trim() !== '' && password !== '' && !submitting

  function reportError(error: unknown) {
    if (!(error instanceof ApiError)) {
      setFormError('Something went wrong. Please try again.')
      return
    }
    switch (error.code) {
      // The server will not say which of the three was wrong, so neither do we.
      case 'invalid_credentials':
        setFormError('Check your organization, email and password.')
        return
      case 'account_suspended':
        setFormError('This account is suspended. Ask a director to restore it.')
        return
      case 'organization_suspended':
        setFormError('This organization is suspended.')
        return
      // The issue strings are raw schema messages, so they get our own wording.
      case 'validation_error':
        if (error.issues?.organizationId) {
          setOrganizationIdError(ORGANIZATION_ID_RULE)
        } else {
          setFormError('Check your organization, email and password.')
        }
        return
      case 'network_error':
        setFormError('Could not reach the server. Check your connection and try again.')
        return
      default:
        setFormError('Something went wrong. Please try again.')
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (submitting) return

    // Organization ids are always lowercase, so fix the common typo rather
    // than bouncing it off the server.
    const normalizedOrganizationId = organizationId.trim().toLowerCase()
    setOrganizationId(normalizedOrganizationId)

    setSubmitting(true)
    setFormError(null)
    setOrganizationIdError(null)

    if (!ORGANIZATION_ID_PATTERN.test(normalizedOrganizationId)) {
      setOrganizationIdError(ORGANIZATION_ID_RULE)
      setSubmitting(false)
      return
    }

    try {
      const session = await login({
        organizationId: normalizedOrganizationId,
        email: email.trim(),
        password,
      })
      saveSession(session)
      // The response is authoritative about which organization was joined.
      navigate(`/o/${session.organization.id}`, { replace: true })
    } catch (error) {
      reportError(error)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      <nav className="nav">
        <span className="nav-brand">Mission Control</span>
      </nav>

      <div className="auth-card">
        <div className="auth-head">
          <h1>Log in</h1>
          {organizationIdFromUrl ? (
            <div className="auth-org">
              to <strong>{organizationIdFromUrl}</strong>
            </div>
          ) : (
            <div className="auth-org">Use the organization id you chose at signup.</div>
          )}
        </div>

        <form className="auth-form" onSubmit={submit}>
          <div className="field">
            <label htmlFor="login-org">Organization id</label>
            <input
              className="input"
              id="login-org"
              placeholder="orbital-dynamics"
              maxLength={63}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={organizationId}
              onChange={(event) => {
                setOrganizationId(event.target.value)
                setOrganizationIdError(null)
              }}
              aria-invalid={organizationIdError ? true : undefined}
              aria-describedby={organizationIdError ? 'login-org-error' : undefined}
              autoFocus={!organizationIdFromUrl}
            />
            {organizationIdError && (
              <div className="field-error" id="login-org-error">
                {organizationIdError}
              </div>
            )}
          </div>

          <div className="field">
            <label htmlFor="login-email">Email</label>
            <input
              className="input"
              id="login-email"
              type="email"
              placeholder="ada@orbital.example"
              maxLength={254}
              autoComplete="username"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoFocus={Boolean(organizationIdFromUrl)}
            />
          </div>

          <div className="field">
            <label htmlFor="login-password">Password</label>
            <input
              className="input"
              id="login-password"
              type="password"
              maxLength={512}
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </div>

          {formError && <div className="form-error">{formError}</div>}

          <button type="submit" className="btn btn-primary btn-block" disabled={!canSubmit}>
            {submitting ? 'Logging in…' : 'Log in'}
          </button>
        </form>

        <div className="auth-foot">
          Need an organization? <Link to="/">Create one</Link>
        </div>
      </div>
    </>
  )
}
