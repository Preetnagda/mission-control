import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ApiError, getMission, updateMission, type MissionDetail } from '../../api/client'
import { hasPermission, loadSession } from '../../auth/session'
import { useHandleUnauthorized } from '../../auth/useHandleUnauthorized'
import { useToast } from '../../components/toast/toastContext'
import { missionStatusLabel } from '../../lib/format'
import MissionForm from './MissionForm'
import { describeMissionSaveError, missionToFormInitial } from './missionFormHelpers'
import './missions.css'

type LoadStatus = 'loading' | 'ready' | 'not_found' | 'error'

/** The API refuses anything past REJECTED; this only decides what to render. */
const EDITABLE_STATUSES = ['DRAFT', 'REJECTED']

export default function EditMissionPage() {
  const navigate = useNavigate()
  const { organizationId, missionId } = useParams()
  const session = loadSession()
  const token = session?.token ?? ''
  const canEdit = hasPermission(session, 'mission:create')
  const handleUnauthorized = useHandleUnauthorized()
  const { showToast } = useToast()

  const [mission, setMission] = useState<MissionDetail | null>(null)
  const [status, setStatus] = useState<LoadStatus>('loading')

  useEffect(() => {
    if (!canEdit || !missionId) return
    let cancelled = false

    void (async () => {
      try {
        const result = await getMission(token, missionId)
        if (cancelled) return
        setMission(result.mission)
        setStatus('ready')
      } catch (error) {
        if (cancelled || handleUnauthorized(error)) return
        const missing =
          error instanceof ApiError && (error.status === 404 || error.code === 'validation_error')
        setStatus(missing ? 'not_found' : 'error')
      }
    })()

    return () => {
      cancelled = true
    }
  }, [token, canEdit, missionId, handleUnauthorized])

  const missionHref = `/o/${organizationId}/missions/${missionId}`

  const backLink = (
    <Link to={missionHref} className="back-link">
      ← Back to mission
    </Link>
  )

  if (!canEdit) {
    return (
      <>
        {backLink}
        <div className="card panel-note">You do not have permission to edit missions.</div>
      </>
    )
  }

  if (status !== 'ready' || !mission) {
    return (
      <>
        {backLink}
        <div className="card panel-note">
          {status === 'loading' && 'Loading mission…'}
          {status === 'not_found' && 'This mission does not exist.'}
          {status === 'error' && 'Could not load this mission. Refresh to try again.'}
        </div>
      </>
    )
  }

  // Approved and later missions are frozen: editing would invalidate the
  // approval they were granted under.
  if (!EDITABLE_STATUSES.includes(mission.status)) {
    return (
      <>
        {backLink}
        <div className="card panel-note">
          {mission.name} is {missionStatusLabel(mission.status).toLowerCase()} and can no longer be
          edited. Only drafts and rejected missions can change.
        </div>
      </>
    )
  }

  return (
    <>
      {backLink}

      <div className="page-head">
        <div>
          <div className="kicker">Work</div>
          <h1 style={{ margin: 0 }}>Edit {mission.name}</h1>
        </div>
      </div>

      <p className="page-note">
        Editable while the mission is a draft or has been rejected. Moving the dates will be
        refused if it would leave someone's booking outside the mission.
      </p>

      <MissionForm
        initial={missionToFormInitial(mission)}
        submitLabel="Save changes"
        submittingLabel="Saving…"
        cancelHref={missionHref}
        skillsHref={`/o/${organizationId}/skills`}
        describeError={describeMissionSaveError}
        onSubmit={async (values) => {
          const result = await updateMission(token, mission.id, {
            ...values,
            skillIds: values.skillIds,
          })
          navigate(missionHref, { replace: true })
          showToast(`Saved changes to ${result.mission.name}`)
        }}
      />
    </>
  )
}
