import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ApiError, getMission, removeCrew, type MissionDetail } from '../../api/client'
import { hasPermission, loadSession } from '../../auth/session'
import { useHandleUnauthorized } from '../../auth/useHandleUnauthorized'
import { useToast } from '../../components/toast/toastContext'
import { assignmentStatusColor, assignmentStatusLabel, roleLabel } from '../../lib/format'
import { weekRangeLabel } from '../../lib/weeks'
import { describeAssignError } from './crewErrors'
import './missions.css'

type LoadStatus = 'loading' | 'ready' | 'forbidden' | 'not_found' | 'error'

/** DECLINED and WITHDRAWN are history — only these hold weeks. */
const LIVE_STATUSES = ['PROPOSED', 'ACCEPTED']

export default function CrewPage() {
  const { organizationId, missionId } = useParams()
  const session = loadSession()
  const token = session?.token ?? ''
  const canAssign = hasPermission(session, 'assignment:create')
  const canRemove = hasPermission(session, 'assignment:delete')
  const handleUnauthorized = useHandleUnauthorized()
  const { showToast } = useToast()

  const [mission, setMission] = useState<MissionDetail | null>(null)
  const [status, setStatus] = useState<LoadStatus>('loading')
  const [saving, setSaving] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  /** Bumped after every change, so the effect refetches. */
  const [reloadToken, setReloadToken] = useState(0)

  useEffect(() => {
    if (!canAssign || !missionId) return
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
          if (error.status === 403) return setStatus('forbidden')
          if (error.status === 404 || error.code === 'validation_error') {
            return setStatus('not_found')
          }
        }
        setStatus('error')
      }
    })()

    return () => {
      cancelled = true
    }
  }, [token, canAssign, missionId, reloadToken, handleUnauthorized])

  async function remove(userId: string, name: string) {
    if (saving) return
    setSaving(true)
    setActionError(null)
    try {
      await removeCrew(token, missionId!, userId)
      setReloadToken((value) => value + 1)
      showToast(`Took ${name} off this mission`, 'info')
    } catch (error) {
      if (handleUnauthorized(error)) return
      setActionError(describeAssignError(error))
    } finally {
      setSaving(false)
    }
  }

  const missionHref = `/o/${organizationId}/missions/${missionId}`
  const backLink = (
    <Link to={missionHref} className="back-link">
      ← Back to mission
    </Link>
  )

  if (!canAssign) {
    return (
      <>
        {backLink}
        <div className="card panel-note">You do not have permission to staff missions.</div>
      </>
    )
  }

  if (status !== 'ready' || !mission) {
    return (
      <>
        {backLink}
        <div className="card panel-note">
          {status === 'loading' && 'Loading crew…'}
          {status === 'forbidden' && 'You can only staff missions you created.'}
          {status === 'not_found' && 'This mission does not exist.'}
          {status === 'error' && 'Could not load the crew. Refresh to try again.'}
        </div>
      </>
    )
  }

  const live = mission.assignments.filter((entry) => LIVE_STATUSES.includes(entry.status))
  const leads = live.filter((entry) => entry.role === 'MISSION_LEAD')

  return (
    <>
      {backLink}

      <div className="page-head">
        <div>
          <div className="kicker">{mission.name}</div>
          <h1 style={{ margin: 0 }}>Crew</h1>
        </div>
        <Link to={`${missionHref}/find-crew`} className="btn btn-primary">
          Find crew
        </Link>
      </div>

      <p className="page-note">
        A mission needs at least one <strong>Mission Lead</strong> on its crew before it can be
        submitted for approval. Leads are never counted as busy, so they can run several missions at
        once.
      </p>

      {actionError && <div className="action-error">{actionError}</div>}

      {leads.length === 0 && (
        <p className="warn-note" style={{ marginBottom: 'var(--space-4)' }}>
          No Mission Lead on this crew yet.
        </p>
      )}

      <div className="settings-group">
        <h2 className="section-title">On this mission</h2>
        {live.length === 0 ? (
          <div className="card panel-note">
            Nobody is assigned yet. <Link to={`${missionHref}/find-crew`}>Find crew</Link> to get
            started.
          </div>
        ) : (
          <div className="card">
            {live.map((entry) => (
              <div key={entry.userId} className="crew-row">
                <div>
                  <div className="crew-name">
                    {entry.name} <span className="crew-meta">· {roleLabel(entry.role)}</span>
                  </div>
                  <div className="crew-meta">
                    <span
                      className="status-dot"
                      style={{ background: assignmentStatusColor(entry.status) }}
                    />
                    {assignmentStatusLabel(entry.status)}
                    {entry.weeks.length > 0 && ` · ${weekRangeLabel(entry.weeks)}`}
                  </div>
                </div>
                {canRemove && (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    disabled={saving}
                    onClick={() => void remove(entry.userId, entry.name)}
                  >
                    Remove
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  )
}
