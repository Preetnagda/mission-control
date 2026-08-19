import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ApiError, createMission, listSkills, type Skill } from '../../api/client'
import { hasPermission, loadSession } from '../../auth/session'
import { useHandleUnauthorized } from '../../auth/useHandleUnauthorized'
import { dateLabel } from '../../lib/format'
import './missions.css'

const MAX_SKILLS = 50

/**
 * The form takes a start date and a duration in weeks; the API wants two
 * instants. Dates are built in local time so the arithmetic survives DST.
 */
function resolveTimeline(startDate: string, weeks: number): { startsAt: string; endsAt: string } | null {
  const [year, month, day] = startDate.split('-').map(Number)
  if (!year || !month || !day || !Number.isInteger(weeks) || weeks < 1) return null

  const starts = new Date(year, month - 1, day)
  const ends = new Date(year, month - 1, day)
  ends.setDate(ends.getDate() + weeks * 7)

  return { startsAt: starts.toISOString(), endsAt: ends.toISOString() }
}

export default function NewMissionPage() {
  const navigate = useNavigate()
  const { organizationId } = useParams()
  const session = loadSession()
  const token = session?.token ?? ''
  const canCreate = hasPermission(session, 'mission:create')
  const handleUnauthorized = useHandleUnauthorized()

  const [skills, setSkills] = useState<Skill[]>([])
  const [skillsLoaded, setSkillsLoaded] = useState(false)

  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [startDate, setStartDate] = useState('')
  const [weeks, setWeeks] = useState('1')
  const [skillIds, setSkillIds] = useState<string[]>([])

  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  useEffect(() => {
    if (!canCreate) return
    let cancelled = false

    void (async () => {
      try {
        const result = await listSkills(token)
        if (cancelled) return
        setSkills(result.skills)
        setSkillsLoaded(true)
      } catch (error) {
        if (cancelled || handleUnauthorized(error)) return
        // The taxonomy is optional for a mission, so a failure here only costs
        // the picker — it must not block creating one.
        setSkillsLoaded(true)
      }
    })()

    return () => {
      cancelled = true
    }
  }, [token, canCreate, handleUnauthorized])

  const weekCount = Number(weeks)
  const timeline = resolveTimeline(startDate, weekCount)
  const canSubmit =
    name.trim() !== '' && timeline !== null && skillIds.length <= MAX_SKILLS && !submitting

  function toggleSkill(skillId: string) {
    setFormError(null)
    setSkillIds((current) =>
      current.includes(skillId)
        ? current.filter((id) => id !== skillId)
        : [...current, skillId],
    )
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (submitting || !timeline) return

    setSubmitting(true)
    setFormError(null)
    try {
      const { mission } = await createMission(token, {
        name: name.trim(),
        description: description.trim() || undefined,
        startsAt: timeline.startsAt,
        endsAt: timeline.endsAt,
        skillIds,
      })
      navigate(`/o/${organizationId}/missions/${mission.id}`, { replace: true })
    } catch (error) {
      if (handleUnauthorized(error)) return
      setFormError(describeCreateError(error))
    } finally {
      setSubmitting(false)
    }
  }

  if (!canCreate) {
    return (
      <>
        <BackLink />
        <div className="card panel-note">You do not have permission to create missions.</div>
      </>
    )
  }

  return (
    <>
      <BackLink />

      <div className="page-head">
        <div>
          <div className="kicker">Work</div>
          <h1 style={{ margin: 0 }}>New mission</h1>
        </div>
      </div>

      <p className="page-note">
        The mission is created as a <strong>draft</strong>. Its name, dates, description and
        required skills cannot be changed afterwards — only its status. Crew are proposed later,
        from the mission itself.
      </p>

      <form className="form-stack" onSubmit={submit}>
        <div className="field">
          <label htmlFor="mission-name">Name</label>
          <input
            className="input"
            id="mission-name"
            placeholder="e.g. Artemis IV"
            maxLength={200}
            value={name}
            onChange={(event) => {
              setName(event.target.value)
              setFormError(null)
            }}
            autoFocus
          />
        </div>

        <div className="field">
          <label htmlFor="mission-description">Description</label>
          <textarea
            className="input"
            id="mission-description"
            placeholder="What the mission involves. Optional."
            maxLength={5000}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </div>

        <div className="timeline-grid">
          <div className="field">
            <label htmlFor="mission-start">Start date</label>
            <input
              className="input"
              id="mission-start"
              type="date"
              value={startDate}
              onChange={(event) => {
                setStartDate(event.target.value)
                setFormError(null)
              }}
            />
          </div>
          <div className="field">
            <label htmlFor="mission-weeks">Duration (weeks)</label>
            <input
              className="input"
              id="mission-weeks"
              type="number"
              min={1}
              max={520}
              step={1}
              value={weeks}
              onChange={(event) => {
                setWeeks(event.target.value)
                setFormError(null)
              }}
            />
          </div>
        </div>

        {timeline && (
          <div className="page-note" style={{ margin: 0 }}>
            Runs {dateLabel(timeline.startsAt)} → {dateLabel(timeline.endsAt)} (
            {weekCount === 1 ? '1 week' : `${weekCount} weeks`}).
          </div>
        )}

        <div className="field">
          <label id="mission-skills-label">Required skills</label>
          {!skillsLoaded && <div className="page-note">Loading skills…</div>}
          {skillsLoaded && skills.length === 0 && (
            <div className="page-note">
              No skills have been defined yet. A mission can be created without them, or add some
              under <Link to="../../skills" relative="path">Settings → Skills</Link>.
            </div>
          )}
          {skillsLoaded && skills.length > 0 && (
            <div className="check-list" role="group" aria-labelledby="mission-skills-label">
              {skills.map((skill) => (
                <label key={skill.id} className="check-item">
                  <input
                    type="checkbox"
                    checked={skillIds.includes(skill.id)}
                    onChange={() => toggleSkill(skill.id)}
                  />
                  {skill.name}
                </label>
              ))}
            </div>
          )}
          {skillIds.length > MAX_SKILLS && (
            <div className="field-error">A mission can require at most {MAX_SKILLS} skills.</div>
          )}
        </div>

        {formError && <div className="form-error">{formError}</div>}

        <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
          <button type="submit" className="btn btn-primary" disabled={!canSubmit}>
            {submitting ? 'Creating…' : 'Create mission'}
          </button>
          <Link to=".." relative="path" className="btn btn-secondary">
            Cancel
          </Link>
        </div>
      </form>
    </>
  )
}

function describeCreateError(error: unknown): string {
  if (!(error instanceof ApiError)) return 'Something went wrong. Please try again.'
  switch (error.code) {
    case 'skill_not_found':
      return 'One of the selected skills no longer exists. Refresh and try again.'
    case 'forbidden':
      return 'You do not have permission to create missions.'
    case 'validation_error':
      return error.issues?.endsAt
        ? 'The mission must run for at least a week from the start date.'
        : 'Check the details and try again.'
    case 'network_error':
      return 'Could not reach the server. Please try again.'
    default:
      return 'Something went wrong. Please try again.'
  }
}

function BackLink() {
  return (
    <Link to=".." relative="path" className="back-link">
      ← All missions
    </Link>
  )
}
