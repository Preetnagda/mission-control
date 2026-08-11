import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  ApiError,
  createInvitation,
  type InvitationCreated,
  type Role,
} from '../../api/client'
import { clearSession } from '../../auth/session'
import { roleLabel } from '../../lib/format'

const ROLE_OPTIONS: Role[] = ['DIRECTOR', 'MISSION_LEAD', 'CREW_MEMBER']

interface Props {
  token: string
  /** `invited` is true when a user was created, so the list can refresh. */
  onClose: (invited: boolean) => void
}

export default function InviteUserDialog({ token, onClose }: Props) {
  const navigate = useNavigate()
  const { organizationId } = useParams()

  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<Role>('CREW_MEMBER')

  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [emailError, setEmailError] = useState<string | null>(null)
  const [created, setCreated] = useState<InvitationCreated | null>(null)
  const [copied, setCopied] = useState<'idle' | 'done' | 'failed'>('idle')

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !submitting) onClose(created !== null)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onClose, submitting, created])

  const emailValid = /\S+@\S+\.\S+/.test(email)
  const canSubmit = name.trim() !== '' && emailValid && !submitting

  function reportError(error: unknown) {
    if (!(error instanceof ApiError)) {
      setFormError('Something went wrong. Please try again.')
      return
    }
    if (error.status === 401) {
      clearSession()
      navigate(`/o/${organizationId}/login`, { replace: true })
      return
    }
    switch (error.code) {
      case 'email_exists':
        setEmailError('That email already has an account.')
        return
      case 'forbidden':
        setFormError('You do not have permission to invite members.')
        return
      case 'validation_error':
        setFormError(error.issues?.email?.[0] ?? 'Check the details and try again.')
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
    setSubmitting(true)
    setFormError(null)
    setEmailError(null)
    try {
      setCreated(await createInvitation(token, { name: name.trim(), email: email.trim(), role }))
    } catch (error) {
      reportError(error)
    } finally {
      setSubmitting(false)
    }
  }

  async function copyLink(url: string) {
    try {
      await navigator.clipboard.writeText(url)
      setCopied('done')
    } catch {
      setCopied('failed')
    }
  }

  return (
    <div className="dialog-backdrop">
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="invite-title">
        {created === null ? (
          <>
            <div className="dialog-title" id="invite-title">
              Invite user
            </div>
            <form onSubmit={submit}>
              <div className="dialog-body">
                <div className="field">
                  <label htmlFor="inv-name">Full name</label>
                  <input
                    className="input"
                    id="inv-name"
                    placeholder="Ken Mattingly"
                    maxLength={200}
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    autoFocus
                  />
                </div>
                <div className="field">
                  <label htmlFor="inv-email">Email</label>
                  <input
                    className="input"
                    id="inv-email"
                    type="email"
                    placeholder="ken@orbital.example"
                    maxLength={254}
                    value={email}
                    onChange={(event) => {
                      setEmail(event.target.value)
                      setEmailError(null)
                    }}
                    aria-invalid={emailError ? true : undefined}
                    aria-describedby={emailError ? 'inv-email-error' : undefined}
                  />
                  {emailError && (
                    <div className="field-error" id="inv-email-error">
                      {emailError}
                    </div>
                  )}
                </div>
                <div className="field">
                  <label htmlFor="inv-role">Role</label>
                  <select
                    className="input"
                    id="inv-role"
                    value={role}
                    onChange={(event) => setRole(event.target.value as Role)}
                  >
                    {ROLE_OPTIONS.map((option) => (
                      <option key={option} value={option}>
                        {roleLabel(option)}
                      </option>
                    ))}
                  </select>
                </div>
                {formError && <div className="form-error">{formError}</div>}
              </div>
              <div className="dialog-actions">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => onClose(false)}
                  disabled={submitting}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={!canSubmit}>
                  {submitting ? 'Creating…' : 'Create invitation'}
                </button>
              </div>
            </form>
          </>
        ) : (
          <>
            <div className="dialog-title" id="invite-title">
              Invitation for {created.user.name}
            </div>
            <div className="dialog-body">
              <p style={{ marginTop: 0 }}>
                Send this link to {created.user.email}. Nothing is emailed automatically.
              </p>
              <div className="field">
                <label htmlFor="inv-link">Invitation link</label>
                <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
                  <input
                    className="input"
                    id="inv-link"
                    value={created.invite.url}
                    readOnly
                    onFocus={(event) => event.target.select()}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => copyLink(created.invite.url)}
                  >
                    {copied === 'done' ? 'Copied' : 'Copy'}
                  </button>
                </div>
                {copied === 'failed' && (
                  <div className="field-error">Could not copy — select the link and copy it.</div>
                )}
              </div>
              <p className="invite-warning">
                This link is shown once and cannot be retrieved again. It expires{' '}
                {new Date(created.invite.expiresAt).toLocaleString()}.
              </p>
            </div>
            <div className="dialog-actions">
              <button type="button" className="btn btn-primary" onClick={() => onClose(true)}>
                Done
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
