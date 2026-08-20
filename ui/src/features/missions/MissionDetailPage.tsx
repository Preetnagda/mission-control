import { useEffect, useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  ApiError,
  getMission,
  MISSION_READ_PERMISSIONS,
  type MissionAssignment,
  type MissionDetail,
  type MissionStatus,
  updateMissionStatus,
} from '../../api/client'
import { hasAnyPermission, hasPermission, loadSession } from '../../auth/session'
import { useHandleUnauthorized } from '../../auth/useHandleUnauthorized'
import { useToast } from '../../components/toast/toastContext'
import {
  assignmentStatusColor,
  assignmentStatusLabel,
  dateTimeLabel,
  missionStatusColor,
  missionStatusLabel,
  missionTransitionLabel,
  roleLabel,
} from '../../lib/format'
import { weekRangeLabel } from '../../lib/weeks'
import './missions.css'

type LoadStatus = 'loading' | 'ready' | 'not_found' | 'forbidden' | 'error'

export default function MissionDetailPage() {
  const { organizationId, missionId } = useParams()
  const session = loadSession()
  const token = session?.token ?? ''
  const canRead = hasAnyPermission(session, MISSION_READ_PERMISSIONS)
  const seesEveryMission = hasPermission(session, 'mission:read:any')
  const handleUnauthorized = useHandleUnauthorized()
  const { showToast } = useToast()

  const [mission, setMission] = useState<MissionDetail | null>(null)
  const [status, setStatus] = useState<LoadStatus>('loading')
  /** The move being sent, so the buttons can lock while it is in flight. */
  const [pending, setPending] = useState<MissionStatus | null>(null)
  const [confirming, setConfirming] = useState<MissionStatus | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  useEffect(() => {
    if (!canRead || !missionId) return
    let cancelled = false

    void (async () => {
      try {
        const result = await getMission(token, missionId)
        if (cancelled) return
        setMission(result.mission)
        setStatus('ready')
      } catch (error) {
        if (cancelled || handleUnauthorized(error)) return
        if (error instanceof ApiError) {
          // A malformed id can only be a bad link, so it reads as not found.
          if (error.status === 404 || error.code === 'validation_error') {
            setStatus('not_found')
            return
          }
          if (error.status === 403) {
            setStatus('forbidden')
            return
          }
        }
        setStatus('error')
      }
    })()

    return () => {
      cancelled = true
    }
  }, [token, canRead, missionId, handleUnauthorized])

  /**
   * The response carries the mission's new state *and* its new transitions, so
   * replacing it wholesale re-renders the right buttons — there is nothing to
   * work out client-side about where the mission can go next.
   */
  async function applyTransition(to: MissionStatus) {
    if (!missionId || pending) return
    setPending(to)
    setActionError(null)
    try {
      const result = await updateMissionStatus(token, missionId, to)
      setMission(result.mission)
      setConfirming(null)
      showToast(
        `${result.mission.name} is now ${missionStatusLabel(result.mission.status).toLowerCase()}`,
      )
    } catch (error) {
      if (handleUnauthorized(error)) return
      setConfirming(null)
      setActionError(describeTransitionError(error))
    } finally {
      setPending(null)
    }
  }

  const backLink = (
    <Link to=".." relative="path" className="back-link">
      ← All missions
    </Link>
  )

  if (!canRead) {
    return (
      <>
        {backLink}
        <div className="card panel-note">You do not have permission to view missions.</div>
      </>
    )
  }

  if (status !== 'ready' || !mission) {
    return (
      <>
        {backLink}
        <div className="card panel-note">
          {status === 'loading' && 'Loading mission…'}
          {status === 'forbidden' && 'You do not have permission to view this mission.'}
          {status === 'error' && 'Could not load this mission. Refresh to try again.'}
          {status === 'not_found' &&
            (seesEveryMission
              ? 'This mission does not exist.'
              : // The API deliberately does not distinguish the two for crew.
                'This mission does not exist, or you are not assigned to it.')}
        </div>
      </>
    )
  }

  const missionHref = `/o/${organizationId}/missions/${mission.id}`
  const canEdit =
    hasPermission(session, 'mission:create') && ['DRAFT', 'REJECTED'].includes(mission.status)
  const canStaff = hasPermission(session, 'assignment:create')
  const canMatch = hasPermission(session, 'match:run')
  const leads = mission.assignments.filter((entry) => entry.role === 'MISSION_LEAD')
  const crew = mission.assignments.filter((entry) => entry.role !== 'MISSION_LEAD')
  const needsLead =
    mission.status === 'DRAFT' &&
    hasPermission(session, 'mission:submit') &&
    !mission.transitions.some((transition) => transition.to === 'PENDING_APPROVAL')

  return (
    <>
      {backLink}

      <div className="page-head">
        <div>
          <div className="kicker">Mission</div>
          <h1 style={{ margin: 0 }}>{mission.name}</h1>
        </div>
        <span>
          <span
            className="status-dot"
            style={{ background: missionStatusColor(mission.status) }}
          />
          {missionStatusLabel(mission.status)}
        </span>
      </div>

      <div className="action-row" style={{ marginBottom: 'var(--space-4)' }}>
        {canEdit && (
          <Link to={`${missionHref}/edit`} className="btn btn-secondary">
            Edit
          </Link>
        )}
        {canStaff && (
          <Link to={`${missionHref}/crew`} className="btn btn-secondary">
            Manage crew
          </Link>
        )}
        {canMatch && (
          <Link to={`${missionHref}/find-crew`} className="btn btn-secondary">
            Find crew
          </Link>
        )}
      </div>

      {/* Assignments carry no role, so the lead gate cannot be confirmed from
          here — this is offered as the likely reason, not a diagnosis. */}
      {needsLead && (
        <p className="warn-note" style={{ marginBottom: 'var(--space-4)' }}>
          A mission needs a Mission Lead on its crew before it can be submitted for approval.
        </p>
      )}

      {/* No transitions means no moves are open to this user from this status —
          a crew member anywhere, or anyone on a COMPLETED or CANCELLED mission —
          so the section disappears rather than showing dead controls. */}
      {(mission.transitions.length > 0 || actionError) && (
        <div className="settings-group">
          <h2 className="section-title">Actions</h2>
          {confirming ? (
            <div className="action-confirm">
              <span>{terminalWarning(confirming)}</span>
              <button
                type="button"
                className="btn btn-primary"
                disabled={pending !== null}
                onClick={() => void applyTransition(confirming)}
              >
                {pending ? 'Working…' : missionTransitionLabel(confirming)}
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                disabled={pending !== null}
                onClick={() => setConfirming(null)}
              >
                Never mind
              </button>
            </div>
          ) : (
            <div className="action-row">
              {mission.transitions.map((transition, index) => (
                <button
                  key={transition.to}
                  type="button"
                  // The API orders these with the move that advances the mission
                  // first, so the leading button is the one to emphasise.
                  className={`btn ${index === 0 ? 'btn-primary' : 'btn-secondary'}`}
                  disabled={pending !== null}
                  onClick={() => {
                    setActionError(null)
                    if (transition.terminal) {
                      setConfirming(transition.to)
                      return
                    }
                    void applyTransition(transition.to)
                  }}
                >
                  {pending === transition.to
                    ? 'Working…'
                    : missionTransitionLabel(transition.to)}
                </button>
              ))}
            </div>
          )}
          {actionError && <div className="action-error">{actionError}</div>}
        </div>
      )}

      <div className="settings-group">
        <h2 className="section-title">Overview</h2>
        <div className="detail-grid">
          <Detail label="Starts">{dateTimeLabel(mission.startsAt)}</Detail>
          <Detail label="Ends">{dateTimeLabel(mission.endsAt)}</Detail>
          <Detail label="Created by">{mission.createdByName}</Detail>
          <Detail label="Created">{dateTimeLabel(mission.createdAt)}</Detail>
          <Detail label="Submitted">
            {mission.submittedAt ? dateTimeLabel(mission.submittedAt) : 'Not submitted'}
          </Detail>
          {/* `approvedBy` is a user id and the payload carries no name for it,
              so this reports when rather than by whom. */}
          <Detail label="Approved">
            {mission.approvedAt ? dateTimeLabel(mission.approvedAt) : 'Not approved'}
          </Detail>
        </div>
      </div>

      <div className="settings-group">
        <h2 className="section-title">Description</h2>
        {mission.description ? (
          <p className="detail-description">{mission.description}</p>
        ) : (
          <p className="page-note">No description.</p>
        )}
      </div>

      <div className="settings-group">
        <h2 className="section-title">Required skills</h2>
        {mission.requirements.length === 0 ? (
          <p className="page-note">No skills required.</p>
        ) : (
          <div className="tag-row">
            {mission.requirements.map((requirement) => (
              <span key={requirement.skillId} className="tag tag-accent">
                {requirement.name}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Leads get their own table because they gate the lifecycle: without one
          the mission can never be submitted for approval. */}
      <div className="settings-group">
        <h2 className="section-title">Mission leads</h2>
        {leads.length === 0 ? (
          <p className="page-note">
            No Mission Lead yet — one is needed before this mission can be submitted for approval.
            {canStaff && (
              <>
                {' '}
                <Link to={`${missionHref}/crew`}>Assign a lead</Link>.
              </>
            )}
          </p>
        ) : (
          <CrewTable assignments={leads} />
        )}
      </div>

      <div className="settings-group">
        <h2 className="section-title">Crew</h2>
        {crew.length === 0 ? (
          <p className="page-note">
            Nobody else is assigned yet.
            {canStaff && (
              <>
                {' '}
                <Link to={`${missionHref}/crew`}>Assign crew</Link> to get started.
              </>
            )}
          </p>
        ) : (
          <CrewTable assignments={crew} />
        )}
      </div>
    </>
  )
}

function CrewTable({ assignments }: { assignments: MissionAssignment[] }) {
  return (
    <table className="table">
      <thead>
        <tr>
          <th>Name</th>
          <th>Role</th>
          <th>Weeks</th>
          <th>Status</th>
        </tr>
      </thead>
      <tbody>
        {assignments.map((assignment) => (
          <tr key={assignment.userId}>
            <td>{assignment.name}</td>
            <td>{roleLabel(assignment.role)}</td>
            {/* Declined and withdrawn requests hold no weeks — their booking
                was released back to whoever needs it. */}
            <td style={{ opacity: 0.7 }}>
              {assignment.weeks.length === 0 ? '—' : weekRangeLabel(assignment.weeks)}
            </td>
            <td>
              <span
                className="status-dot"
                style={{ background: assignmentStatusColor(assignment.status) }}
              />
              {assignmentStatusLabel(assignment.status)}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** Shown before a move the lifecycle marks terminal — there is no way back. */
function terminalWarning(to: MissionStatus): string {
  switch (to) {
    case 'CANCELLED':
      return 'Cancel this mission? It cannot be reopened afterwards.'
    case 'COMPLETED':
      return 'Mark this mission complete? It cannot be reopened afterwards.'
    default:
      return 'This cannot be undone. Continue?'
  }
}

function describeTransitionError(error: unknown): string {
  if (!(error instanceof ApiError)) return 'Could not update the mission. Please try again.'
  switch (error.code) {
    // Either the button was stale or somebody moved the mission first. Both are
    // fixed by looking again, not by retrying.
    case 'invalid_transition':
      return 'This mission has changed since the page loaded. Refresh to see where it is now.'
    case 'missing_mission_lead':
      return 'This mission needs a Mission Lead on its crew before it can be submitted.'
    case 'self_approval':
      return 'You cannot approve or reject a mission you created. Another Director has to sign it off.'
    case 'forbidden':
      return 'You do not have permission to make that change.'
    case 'not_found':
      return 'This mission no longer exists.'
    case 'network_error':
      return 'Could not reach the server. Please try again.'
    default:
      return 'Could not update the mission. Please try again.'
  }
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <div className="detail-label">{label}</div>
      <div className="detail-value">{children}</div>
    </div>
  )
}
