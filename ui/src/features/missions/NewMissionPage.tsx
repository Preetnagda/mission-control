import { Link, useNavigate, useParams } from 'react-router-dom'
import { createMission } from '../../api/client'
import { hasPermission, loadSession } from '../../auth/session'
import { useToast } from '../../components/toast/toastContext'
import MissionForm from './MissionForm'
import { describeMissionSaveError } from './missionFormHelpers'
import './missions.css'

export default function NewMissionPage() {
  const navigate = useNavigate()
  const { organizationId } = useParams()
  const session = loadSession()
  const token = session?.token ?? ''
  const canCreate = hasPermission(session, 'mission:create')
  const { showToast } = useToast()

  const missionsHref = `/o/${organizationId}/missions`

  const backLink = (
    <Link to={missionsHref} className="back-link">
      ← All missions
    </Link>
  )

  if (!canCreate) {
    return (
      <>
        {backLink}
        <div className="card panel-note">You do not have permission to create missions.</div>
      </>
    )
  }

  return (
    <>
      {backLink}

      <div className="page-head">
        <div>
          <div className="kicker">Work</div>
          <h1 style={{ margin: 0 }}>New mission</h1>
        </div>
      </div>

      <p className="page-note">
        The mission is created as a <strong>draft</strong>, and stays editable while it is a draft
        or has been rejected — once approved it is frozen apart from its status. Crew are assigned
        afterwards, from the mission itself.
      </p>

      <MissionForm
        submitLabel="Create mission"
        submittingLabel="Creating…"
        cancelHref={missionsHref}
        skillsHref={`/o/${organizationId}/skills`}
        describeError={describeMissionSaveError}
        onSubmit={async (values) => {
          const { mission } = await createMission(token, values)
          navigate(`/o/${organizationId}/missions/${mission.id}`, { replace: true })
          showToast(`${mission.name} created as a draft`)
        }}
      />
    </>
  )
}
