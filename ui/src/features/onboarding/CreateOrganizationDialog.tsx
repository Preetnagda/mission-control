import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ApiError,
  checkOrganizationName,
  createOrganization,
  type NameUnavailableReason,
  type Session,
} from '../../api/client'
import { saveSession } from '../../auth/session'
import { ArrowRightIcon, CheckIcon } from './icons'

/* The design's third step (workspace configuration) is not built here: the API
   takes only the organization name and the director's details, and workspace
   settings are listed as not-yet-built in docs/api.md. */
type Step = 'organization' | 'director' | 'done'

type Availability =
  | { status: 'idle' }
  | { status: 'checking' }
  | { status: 'available'; organizationId: string }
  | { status: 'unavailable'; organizationId: string; reason: NameUnavailableReason }
  /** The check itself failed — let the server have the final say on submit. */
  | { status: 'unknown' }

const NAME_CHECK_DEBOUNCE_MS = 500
const MIN_PASSWORD_LENGTH = 12

function unavailableText(reason: NameUnavailableReason, organizationId: string): string {
  switch (reason) {
    case 'too_short':
      return 'That name has fewer than 3 usable characters'
    case 'reserved':
      return `“${organizationId}” is reserved`
    case 'taken':
      return `“${organizationId}” is already taken`
  }
}

function AvailabilityMessage({ availability }: { availability: Availability }) {
  switch (availability.status) {
    case 'idle':
      return null
    case 'checking':
      return (
        <div className="avail-msg" style={{ color: 'var(--color-text)' }}>
          Checking availability…
        </div>
      )
    case 'available':
      return (
        <div className="avail-msg" style={{ color: 'var(--color-accent-700)' }}>
          ✓ “{availability.organizationId}” is available
        </div>
      )
    case 'unavailable':
      return (
        <div className="avail-msg" style={{ color: '#a33' }}>
          ✕ {unavailableText(availability.reason, availability.organizationId)}
        </div>
      )
    case 'unknown':
      return (
        <div className="avail-msg" style={{ opacity: 0.55 }}>
          Could not check availability — you can still continue
        </div>
      )
  }
}

export default function CreateOrganizationDialog({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate()

  const [step, setStep] = useState<Step>('organization')
  const [organizationName, setOrganizationName] = useState('')
  const [availability, setAvailability] = useState<Availability>({ status: 'idle' })

  const [directorName, setDirectorName] = useState('')
  const [directorEmail, setDirectorEmail] = useState('')
  const [directorPassword, setDirectorPassword] = useState('')

  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [emailError, setEmailError] = useState<string | null>(null)
  const [session, setSession] = useState<Session | null>(null)

  function handleOrganizationNameChange(value: string) {
    setOrganizationName(value)
    setAvailability(value.trim() ? { status: 'checking' } : { status: 'idle' })
  }

  // Debounced availability lookup, as in the design. Advisory only — the name
  // can still be taken between this check and submitting the form.
  useEffect(() => {
    const trimmed = organizationName.trim()
    if (!trimmed) return

    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const result = await checkOrganizationName(trimmed, controller.signal)
        setAvailability(
          result.available
            ? { status: 'available', organizationId: result.organizationId }
            : {
                status: 'unavailable',
                organizationId: result.organizationId,
                reason: result.reason ?? 'taken',
              },
        )
      } catch {
        if (!controller.signal.aborted) setAvailability({ status: 'unknown' })
      }
    }, NAME_CHECK_DEBOUNCE_MS)

    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [organizationName])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !submitting) onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onClose, submitting])

  const derivedOrganizationId =
    availability.status === 'available' || availability.status === 'unavailable'
      ? availability.organizationId
      : ''

  const emailValid = /\S+@\S+\.\S+/.test(directorEmail)
  const nameStepReady =
    availability.status === 'available' || availability.status === 'unknown'
  const directorStepReady =
    directorName.trim() !== '' && emailValid && directorPassword.length >= MIN_PASSWORD_LENGTH

  function reportCreateError(error: unknown) {
    if (!(error instanceof ApiError)) {
      setFormError('Something went wrong. Please try again.')
      return
    }
    switch (error.code) {
      // Name problems: back to step one, with the id the server derived.
      case 'too_short':
      case 'reserved':
      case 'taken':
        setAvailability({
          status: 'unavailable',
          organizationId: error.organizationId ?? '',
          reason: error.code,
        })
        setStep('organization')
        return
      case 'email_exists':
        setEmailError('That email already has an account. Log in instead.')
        return
      case 'validation_error': {
        // Nested fields collapse to their top-level `director` key and carry
        // raw schema messages, so those only get a general message. The client
        // enforces the same rules, so this is a backstop.
        const issues = error.issues ?? {}
        if (issues.organizationName?.length) {
          setStep('organization')
          setFormError(issues.organizationName[0])
        } else {
          setFormError('Check your details and try again.')
        }
        return
      }
      case 'network_error':
        setFormError('Could not reach the server. Check your connection and try again.')
        return
      default:
        setFormError('Something went wrong. Please try again.')
    }
  }

  function goToDirectorStep(event: FormEvent) {
    event.preventDefault()
    setFormError(null)
    setStep('director')
  }

  async function submitOrganization(event: FormEvent) {
    event.preventDefault()
    if (submitting) return
    setSubmitting(true)
    setFormError(null)
    setEmailError(null)
    try {
      const created = await createOrganization({
        organizationName: organizationName.trim(),
        director: {
          name: directorName.trim(),
          email: directorEmail.trim(),
          password: directorPassword,
        },
      })
      saveSession(created)
      setSession(created)
      setStep('done')
    } catch (error) {
      reportCreateError(error)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="dialog-backdrop" style={{ position: 'fixed' }}>
      <div className="dialog dialog-wide" role="dialog" aria-modal="true" aria-labelledby="wiz-title">
        {step === 'organization' && (
          <>
            <div className="dialog-title" id="wiz-title">
              Name your organization
            </div>
            <StepRow current="organization" />
            <form onSubmit={goToDirectorStep}>
              <div className="dialog-body">
                <div className="field">
                  <label htmlFor="org-name">Organization name</label>
                  <input
                    className="input"
                    id="org-name"
                    placeholder="e.g. Orbital Dynamics"
                    maxLength={100}
                    value={organizationName}
                    onChange={(event) => handleOrganizationNameChange(event.target.value)}
                    autoFocus
                  />
                </div>
                {derivedOrganizationId && (
                  <div className="org-id-hint">
                    Sign-in URL: {window.location.host}/o/<strong>{derivedOrganizationId}</strong>
                  </div>
                )}
                <AvailabilityMessage availability={availability} />
                {formError && <div className="form-error">{formError}</div>}
              </div>
              <div className="dialog-actions">
                <button type="button" className="btn btn-secondary" onClick={onClose}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={!nameStepReady}>
                  Continue
                  <ArrowRightIcon />
                </button>
              </div>
            </form>
          </>
        )}

        {step === 'director' && (
          <>
            <div className="dialog-title" id="wiz-title">
              Register as director
            </div>
            <StepRow current="director" />
            <form onSubmit={submitOrganization}>
              <div className="dialog-body">
                <p style={{ fontSize: 13, opacity: 0.65, marginTop: 0 }}>
                  You'll be registered as the <strong>Director</strong> of{' '}
                  {organizationName.trim()} — the account with full administrative control.
                </p>
                <div className="field">
                  <label htmlFor="dir-name">Full name</label>
                  <input
                    className="input"
                    id="dir-name"
                    placeholder="Ada Vance"
                    maxLength={200}
                    value={directorName}
                    onChange={(event) => setDirectorName(event.target.value)}
                    autoFocus
                  />
                </div>
                <div className="field">
                  <label htmlFor="dir-email">Work email</label>
                  <input
                    className="input"
                    id="dir-email"
                    type="email"
                    placeholder="ada@orbital.example"
                    maxLength={254}
                    value={directorEmail}
                    onChange={(event) => {
                      setDirectorEmail(event.target.value)
                      setEmailError(null)
                    }}
                    aria-invalid={emailError ? true : undefined}
                    aria-describedby={emailError ? 'dir-email-error' : undefined}
                  />
                  {emailError && (
                    <div className="field-error" id="dir-email-error">
                      {emailError}
                    </div>
                  )}
                </div>
                <div className="field">
                  <label htmlFor="dir-pass">Password</label>
                  <input
                    className="input"
                    id="dir-pass"
                    type="password"
                    placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`}
                    maxLength={512}
                    value={directorPassword}
                    onChange={(event) => setDirectorPassword(event.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="dir-title">Title</label>
                  <input className="input" id="dir-title" value="Director" disabled readOnly />
                </div>
                {formError && <div className="form-error">{formError}</div>}
              </div>
              <div className="dialog-actions">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setFormError(null)
                    setStep('organization')
                  }}
                  disabled={submitting}
                >
                  Back
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={!directorStepReady || submitting}
                >
                  {submitting ? 'Creating…' : 'Create organization'}
                  <CheckIcon />
                </button>
              </div>
            </form>
          </>
        )}

        {step === 'done' && session && (
          <div style={{ padding: 'var(--space-8) var(--space-6)', textAlign: 'center' }}>
            <div className="done-check">
              <CheckIcon size={24} />
            </div>
            <h2 style={{ margin: '0 0 var(--space-2)' }}>{session.organization.name} is ready</h2>
            <p style={{ opacity: 0.7 }}>
              You're signed in as director. Your workspace is live at {window.location.host}/o/
              {session.organization.id}.
            </p>
            <button
              type="button"
              className="btn btn-primary"
              style={{ marginTop: 'var(--space-3)' }}
              onClick={() => navigate(`/o/${session.organization.id}`)}
            >
              Go to workspace
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

function StepRow({ current }: { current: 'organization' | 'director' }) {
  const organizationDone = current === 'director'
  return (
    <div className="step-row">
      <div className={`step-dot ${organizationDone ? 'done' : 'active'}`}>
        <span className="step-num">{organizationDone ? '✓' : '1'}</span>Organization
      </div>
      <div className="step-line" />
      <div className={`step-dot ${current === 'director' ? 'active' : ''}`}>
        <span className="step-num">2</span>Director
      </div>
    </div>
  )
}
