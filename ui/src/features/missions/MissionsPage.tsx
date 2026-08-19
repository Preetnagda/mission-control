import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import {
  ApiError,
  listMissions,
  MISSION_READ_PERMISSIONS,
  type MissionStatus,
  type MissionSummary,
} from '../../api/client'
import { hasAnyPermission, hasPermission, loadSession } from '../../auth/session'
import { useHandleUnauthorized } from '../../auth/useHandleUnauthorized'
import {
  dateLabel,
  MISSION_STATUSES,
  missionStatusColor,
  missionStatusLabel,
} from '../../lib/format'
import './missions.css'

type LoadStatus = 'loading' | 'ready' | 'forbidden' | 'error'

export default function MissionsPage() {
  const session = loadSession()
  const token = session?.token ?? ''
  const canRead = hasAnyPermission(session, MISSION_READ_PERMISSIONS)
  // Crew Members hold only `mission:read:assigned`, so their list is scoped.
  const seesEveryMission = hasPermission(session, 'mission:read:any')
  const canCreate = hasPermission(session, 'mission:create')
  const handleUnauthorized = useHandleUnauthorized()

  const newMissionAction = canCreate ? (
    <Link to="new" className="btn btn-primary">
      New mission
    </Link>
  ) : undefined

  const [missions, setMissions] = useState<MissionSummary[]>([])
  const [status, setStatus] = useState<LoadStatus>('loading')
  const [statusFilter, setStatusFilter] = useState<MissionStatus | 'ALL'>('ALL')

  useEffect(() => {
    if (!canRead) return
    let cancelled = false

    void (async () => {
      try {
        const result = await listMissions(token)
        if (cancelled) return
        setMissions(result.missions)
        setStatus('ready')
      } catch (error) {
        if (cancelled || handleUnauthorized(error)) return
        setStatus(error instanceof ApiError && error.status === 403 ? 'forbidden' : 'error')
      }
    })()

    return () => {
      cancelled = true
    }
  }, [token, canRead, handleUnauthorized])

  if (!canRead) {
    return (
      <>
        <PageHead />
        <div className="card panel-note">You do not have permission to view missions.</div>
      </>
    )
  }

  const visible =
    statusFilter === 'ALL'
      ? missions
      : missions.filter((mission) => mission.status === statusFilter)

  return (
    <>
      <PageHead action={newMissionAction} />

      <div className="filter-row">
        <select
          className="input"
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value as MissionStatus | 'ALL')}
        >
          <option value="ALL">All statuses</option>
          {MISSION_STATUSES.map((value) => (
            <option key={value} value={value}>
              {missionStatusLabel(value)}
            </option>
          ))}
        </select>
        <span className="tag tag-outline">
          {visible.length} {visible.length === 1 ? 'mission' : 'missions'}
        </span>
      </div>

      {status === 'loading' && <div className="card panel-note">Loading missions…</div>}
      {status === 'forbidden' && (
        <div className="card panel-note">You do not have permission to view missions.</div>
      )}
      {status === 'error' && (
        <div className="card panel-note">Could not load missions. Refresh to try again.</div>
      )}

      {status === 'ready' &&
        (visible.length === 0 ? (
          <div className="card panel-note">{emptyMessage(missions.length, seesEveryMission)}</div>
        ) : (
          <div className="mission-grid">
            {visible.map((mission) => (
              <Link key={mission.id} to={mission.id} className="card card-link">
                <div className="card-kicker" style={{ color: missionStatusColor(mission.status) }}>
                  {missionStatusLabel(mission.status)}
                </div>
                <div className="card-title">{mission.name}</div>
                <div className="card-body">
                  {dateLabel(mission.startsAt)} → {dateLabel(mission.endsAt)}
                </div>
                <div className="card-meta">Created by {mission.createdByName}</div>
              </Link>
            ))}
          </div>
        ))}
    </>
  )
}

function emptyMessage(total: number, seesEveryMission: boolean): string {
  if (total > 0) return 'No missions have that status.'
  return seesEveryMission
    ? 'No missions yet.'
    : 'You are not assigned to any missions yet. Only missions you are on appear here.'
}

function PageHead({ action }: { action?: ReactNode }) {
  return (
    <div className="page-head">
      <div>
        <div className="kicker">Work</div>
        <h1 style={{ margin: 0 }}>Missions</h1>
      </div>
      {action}
    </div>
  )
}
