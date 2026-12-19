import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  ApiError,
  listOwnAssignments,
  respondToAssignment,
  type OwnAssignment,
} from '../../api/client'
import { hasPermission, loadSession } from '../../auth/session'
import { useHandleUnauthorized } from '../../auth/useHandleUnauthorized'
import { useToast } from '../../components/toast/toastContext'
import {
  assignmentStatusColor,
  assignmentStatusLabel,
  missionStatusLabel,
} from '../../lib/format'
import { weekRangeLabel } from '../../lib/weeks'
import '../missions/missions.css'

type LoadStatus = 'loading' | 'ready' | 'error'

export default function AssignmentsPage() {
  const { organizationId } = useParams()
  const session = loadSession()
  const token = session?.token ?? ''
  const canRespond = hasPermission(session, 'assignment:respond:own')
  const handleUnauthorized = useHandleUnauthorized()
  const { showToast } = useToast()

  const [assignments, setAssignments] = useState<OwnAssignment[]>([])
  const [status, setStatus] = useState<LoadStatus>('loading')
  const [pending, setPending] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const load = useCallback(async () => {
    const result = await listOwnAssignments(token)
    setAssignments(result.assignments)
    setStatus('ready')
  }, [token])

  useEffect(() => {
    let cancelled = false

    void (async () => {
      try {
        await load()
      } catch (error) {
        if (cancelled || handleUnauthorized(error)) return
        setStatus('error')
      }
    })()

    return () => {
      cancelled = true
    }
  }, [load, handleUnauthorized])

  async function respond(assignment: OwnAssignment, answer: 'ACCEPTED' | 'DECLINED') {
    if (pending) return
    setPending(assignment.requestId)
    setActionError(null)
    try {
      await respondToAssignment(token, assignment.requestId, answer)
      await load()
      showToast(
        answer === 'ACCEPTED'
          ? `Accepted ${assignment.missionName}`
          : `Declined ${assignment.missionName}. Those weeks are free again.`,
        answer === 'ACCEPTED' ? 'success' : 'info',
      )
    } catch (error) {
      if (handleUnauthorized(error)) return
      setActionError(describeRespondError(error))
      // `already_answered` means the row is stale, so show the real state.
      if (error instanceof ApiError && error.code === 'already_answered') {
        await load().catch(() => undefined)
      }
    } finally {
      setPending(null)
    }
  }

  const open = assignments.filter((assignment) => assignment.status === 'PROPOSED')

  return (
    <>
      <div className="page-head">
        <div>
          <div className="kicker">Account</div>
          <h1 style={{ margin: 0 }}>My assignments</h1>
        </div>
      </div>

      <p className="page-note">
        {canRespond
          ? 'Accepting or declining is yours alone to decide. A decline is final and frees the weeks immediately — the lead has to ask again.'
          : 'Everything you have been asked to work on.'}
      </p>

      {actionError && <div className="action-error">{actionError}</div>}

      {status === 'loading' && <div className="card panel-note">Loading assignments…</div>}
      {status === 'error' && (
        <div className="card panel-note">Could not load your assignments. Refresh to try again.</div>
      )}

      {status === 'ready' &&
        (assignments.length === 0 ? (
          <div className="card panel-note">You have not been asked to join any missions yet.</div>
        ) : (
          <>
            {canRespond && open.length > 0 && (
              <p className="page-note">
                {open.length === 1
                  ? '1 request is waiting on you.'
                  : `${open.length} requests are waiting on you.`}
              </p>
            )}
            <table className="table">
              <thead>
                <tr>
                  <th>Mission</th>
                  <th>Mission status</th>
                  <th>Weeks</th>
                  <th>Request</th>
                  {canRespond && <th className="row-actions">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {assignments.map((assignment) => (
                  <tr key={assignment.requestId}>
                    <td>
                      <Link to={`/o/${organizationId}/missions/${assignment.missionId}`}>
                        {assignment.missionName}
                      </Link>
                    </td>
                    <td style={{ opacity: 0.7 }}>{missionStatusLabel(assignment.missionStatus)}</td>
                    <td style={{ opacity: 0.7 }}>{weekRangeLabel(assignment.weeks)}</td>
                    <td>
                      <span
                        className="status-dot"
                        style={{ background: assignmentStatusColor(assignment.status) }}
                      />
                      {assignmentStatusLabel(assignment.status)}
                    </td>
                    {canRespond && (
                      <td className="row-actions">
                        {assignment.status === 'PROPOSED' ? (
                          <>
                            <button
                              type="button"
                              className="btn btn-ghost"
                              disabled={pending !== null}
                              onClick={() => void respond(assignment, 'ACCEPTED')}
                            >
                              Accept
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost"
                              disabled={pending !== null}
                              onClick={() => void respond(assignment, 'DECLINED')}
                            >
                              Decline
                            </button>
                          </>
                        ) : (
                          <span className="crew-meta">Answered</span>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        ))}
    </>
  )
}

function describeRespondError(error: unknown): string {
  if (!(error instanceof ApiError)) return 'Could not save your answer. Please try again.'
  switch (error.code) {
    case 'already_answered':
      return 'That request had already been answered. Showing where it stands now.'
    case 'last_mission_lead':
      return 'You are the only Mission Lead on this mission, so you cannot decline until another lead is assigned.'
    case 'forbidden':
      return 'Only the person asked can answer a request.'
    case 'not_found':
      return 'That request no longer exists.'
    case 'network_error':
      return 'Could not reach the server. Please try again.'
    default:
      return 'Could not save your answer. Please try again.'
  }
}
