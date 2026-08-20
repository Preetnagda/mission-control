import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  ApiError,
  assignCrew,
  getCrewAvailability,
  getMission,
  getMissionMatch,
  type CrewAvailability,
  type CrewCandidate,
  type MissionDetail,
  type MissionMatch,
} from '../../api/client'
import { hasPermission, loadSession } from '../../auth/session'
import { useHandleUnauthorized } from '../../auth/useHandleUnauthorized'
import { useToast } from '../../components/toast/toastContext'
import { competencyLabel, roleLabel } from '../../lib/format'
import { shortWeekLabel, weekLabel } from '../../lib/weeks'
import { describeAssignError } from './crewErrors'
import './missions.css'

type LoadStatus = 'loading' | 'ready' | 'forbidden' | 'not_found' | 'error'

/** DECLINED and WITHDRAWN free their weeks, so they are not "on the mission". */
const LIVE_STATUSES = ['PROPOSED', 'ACCEPTED']

/** Scores are fractional; trailing zeros just add noise. */
function num(value: number): string {
  return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(2)))
}

export default function FindCrewPage() {
  const { organizationId, missionId } = useParams()
  const session = loadSession()
  const token = session?.token ?? ''
  const canMatch = hasPermission(session, 'match:run')
  const canAssign = hasPermission(session, 'assignment:create')
  const handleUnauthorized = useHandleUnauthorized()
  const { showToast } = useToast()

  const [mission, setMission] = useState<MissionDetail | null>(null)
  const [match, setMatch] = useState<MissionMatch | null>(null)
  const [availability, setAvailability] = useState<CrewAvailability | null>(null)
  const [status, setStatus] = useState<LoadStatus>('loading')

  const [proposing, setProposing] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const [search, setSearch] = useState('')
  const [editingUserId, setEditingUserId] = useState<string | null>(null)
  const [selectedWeeks, setSelectedWeeks] = useState<string[]>([])

  const load = useCallback(async () => {
    const [missionResult, matchResult, availabilityResult] = await Promise.all([
      getMission(token, missionId!),
      getMissionMatch(token, missionId!),
      getCrewAvailability(token, missionId!),
    ])
    setMission(missionResult.mission)
    setMatch(matchResult)
    setAvailability(availabilityResult)
    setStatus('ready')
  }, [token, missionId])

  useEffect(() => {
    if (!canMatch || !missionId) return
    let cancelled = false

    void (async () => {
      try {
        await load()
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
  }, [canMatch, missionId, load, handleUnauthorized])

  /**
   * The ranking moves as the mission fills up — someone who closed a gap changes
   * every other candidate's `alreadyCovering` — so the whole result is refetched
   * rather than patched in place.
   */
  async function assign(userId: string, name: string, weeks: string[]) {
    if (proposing) return
    setProposing(userId)
    setActionError(null)
    try {
      const result = await assignCrew(token, missionId!, userId, { weeks })
      setEditingUserId(null)
      await load()
      // They drop out of these lists on reload, so without this the action
      // would leave no trace of having worked.
      showToast(
        userId === session?.user.id
          ? `You are on this mission for ${result.weeks.length} ${
              result.weeks.length === 1 ? 'week' : 'weeks'
            }`
          : `Asked ${name} to join for ${result.weeks.length} ${
              result.weeks.length === 1 ? 'week' : 'weeks'
            }`,
      )
    } catch (error) {
      if (handleUnauthorized(error)) return
      setActionError(describeAssignError(error))
    } finally {
      setProposing(null)
    }
  }

  function startEditing(person: CrewCandidate) {
    setActionError(null)
    setEditingUserId(person.userId)
    setSelectedWeeks(
      (availability?.weeks ?? []).filter((week) => !person.busyWeeks.includes(week)),
    )
  }

  const missionHref = `/o/${organizationId}/missions/${missionId}`
  const backLink = (
    <Link to={missionHref} className="back-link">
      ← Back to mission
    </Link>
  )

  if (!canMatch) {
    return (
      <>
        {backLink}
        <div className="card panel-note">You do not have permission to staff this mission.</div>
      </>
    )
  }

  if (status !== 'ready' || !match || !mission || !availability) {
    return (
      <>
        {backLink}
        <div className="card panel-note">
          {status === 'loading' && 'Looking for crew…'}
          {status === 'forbidden' && 'You can only staff missions you created.'}
          {status === 'not_found' && 'This mission does not exist.'}
          {status === 'error' && 'Could not load candidates. Refresh to try again.'}
        </div>
      </>
    )
  }

  const gaps = match.coverage.filter((item) => item.coveredBy.length === 0)

  // Everyone the sections above do not already account for.
  const suggestedIds = new Set(match.candidates.map((candidate) => candidate.userId))
  const onMission = new Set(
    mission.assignments
      .filter((entry) => LIVE_STATUSES.includes(entry.status))
      .map((entry) => entry.userId),
  )
  const others = availability.candidates.filter(
    (person) => !suggestedIds.has(person.userId) && !onMission.has(person.userId),
  )

  const query = search.trim().toLowerCase()
  const visibleOthers = query
    ? others.filter((person) => person.name.toLowerCase().includes(query))
    : others

  return (
    <>
      {backLink}

      <div className="page-head">
        <div>
          <div className="kicker">{mission.name}</div>
          <h1 style={{ margin: 0 }}>Find crew</h1>
        </div>
      </div>

      <p className="page-note">
        Suggestions are ranked by <strong>coverage</strong>: people who would be the first to cover a
        required skill come first, however qualified anyone else is. Nobody is booked until you
        assign them, and the ranking shifts each time you do.
      </p>

      {actionError && <div className="action-error">{actionError}</div>}

      <div className="settings-group">
        <h2 className="section-title">Skill coverage</h2>
        {match.coverage.length === 0 ? (
          <div className="card panel-note">
            This mission requires no skills, so there is nothing to rank on. Anyone can still be
            added from the list below.
          </div>
        ) : (
          <div className="card">
            {match.coverage.map((item) => (
              <div key={item.requirementId} className="coverage-item">
                <span>{item.name}</span>
                {item.coveredBy.length === 0 ? (
                  <span className="coverage-gap">Not covered</span>
                ) : (
                  <span style={{ opacity: 0.7, fontSize: 13 }}>
                    {item.coveredBy
                      .map(
                        (person) =>
                          `${person.name} · ${competencyLabel(person.competency)}${
                            person.approved ? '' : ' (self-declared)'
                          }`,
                      )
                      .join(', ')}
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
        {gaps.length > 0 && (
          <p className="page-note" style={{ marginTop: 'var(--space-2)' }}>
            {gaps.length === 1 ? '1 skill has' : `${gaps.length} skills have`} nobody on the mission
            yet.
          </p>
        )}
      </div>

      <div className="settings-group">
        <h2 className="section-title">Suggested</h2>
        {match.candidates.length === 0 ? (
          <div className="card panel-note">
            No suggestions — nobody left holds the skills this mission needs. Anyone in the
            organization can still be added below.
          </div>
        ) : (
          <div className="match-list">
            {match.candidates.map((candidate) => (
              <div key={candidate.userId} className="match-card">
                <div className="match-card-head">
                  <span className="match-name">{candidate.name}</span>
                  <span style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center' }}>
                    {candidate.newSkillsCovered > 0 && (
                      <span className="gap-badge">
                        Closes {candidate.newSkillsCovered}{' '}
                        {candidate.newSkillsCovered === 1 ? 'gap' : 'gaps'}
                      </span>
                    )}
                    <span className="match-score">Score {num(candidate.score)}</span>
                  </span>
                </div>

                <div className="match-metrics">
                  <span>{roleLabel(candidate.role)}</span>
                  <span>
                    Free <span className="num">{candidate.availableWeeks.length}</span> of{' '}
                    <span className="num">{match.weeks.length}</span> weeks
                  </span>
                  <span>
                    Availability ×<span className="num">{num(candidate.availabilityFactor)}</span>
                  </span>
                  {candidate.busyWeeks.length > 0 && (
                    <span>Busy {candidate.busyWeeks.map(shortWeekLabel).join(', ')}</span>
                  )}
                </div>

                {candidate.matched.length > 0 && (
                  <table className="parts-table">
                    <thead>
                      <tr>
                        <th>Skill</th>
                        <th>Level</th>
                        <th>Claim</th>
                        <th className="num">Already covering</th>
                        <th className="num">Weight</th>
                        <th className="num">Adds</th>
                      </tr>
                    </thead>
                    <tbody>
                      {candidate.matched.map((skill) => (
                        <tr key={skill.skillId}>
                          <td>{skill.name}</td>
                          <td>{competencyLabel(skill.competency)}</td>
                          <td>{skill.approved ? 'Approved' : 'Self-declared'}</td>
                          <td className="num">{skill.alreadyCovering}</td>
                          <td className="num">{num(skill.weight)}</td>
                          <td className="num">{num(skill.contribution)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}

                {candidate.missing.length > 0 && (
                  <div className="page-note" style={{ margin: 'var(--space-2) 0 0' }}>
                    Does not hold: {candidate.missing.map((skill) => skill.name).join(', ')}
                  </div>
                )}

                {canAssign && (
                  <div style={{ marginTop: 'var(--space-3)' }}>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={proposing !== null || candidate.availableWeeks.length === 0}
                      onClick={() =>
                        void assign(candidate.userId, candidate.name, candidate.availableWeeks)
                      }
                    >
                      {proposing === candidate.userId
                        ? 'Assigning…'
                        : `Assign for ${candidate.availableWeeks.length} ${
                            candidate.availableWeeks.length === 1 ? 'week' : 'weeks'
                          }`}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Everyone the matcher had nothing to say about. A Mission Lead often
          holds none of the required skills, and a mission cannot be submitted
          without one, so this list has to reach the whole organization. */}
      <div className="settings-group">
        <h2 className="section-title">Everyone else</h2>

        <div className="filter-row">
          <input
            className="input"
            placeholder="Search people…"
            aria-label="Search people"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <span className="tag tag-outline">
            {visibleOthers.length} {visibleOthers.length === 1 ? 'person' : 'people'}
          </span>
        </div>

        {visibleOthers.length === 0 ? (
          <div className="card panel-note">
            {others.length === 0
              ? 'Everyone in the organization is either suggested above or already on this mission.'
              : `Nobody matches “${search.trim()}”.`}
          </div>
        ) : (
          <div className="card">
            {visibleOthers.map((person) => {
              const editing = editingUserId === person.userId
              const free = availability.weeks.filter((week) => !person.busyWeeks.includes(week))

              return (
                <div key={person.userId}>
                  <div className="crew-row">
                    <div>
                      <div className="crew-name">
                        {person.name}
                        {person.userId === session?.user.id && (
                          <span className="crew-meta"> · you</span>
                        )}
                      </div>
                      <div className="crew-meta">
                        {roleLabel(person.role)}
                        {person.busyWeeks.length > 0 &&
                          ` · busy ${person.busyWeeks.length} of ${availability.weeks.length} weeks`}
                      </div>
                    </div>
                    {canAssign && (
                      <button
                        type="button"
                        className="btn btn-ghost"
                        disabled={proposing !== null || free.length === 0}
                        onClick={() => (editing ? setEditingUserId(null) : startEditing(person))}
                      >
                        {editing ? 'Cancel' : free.length === 0 ? 'No free weeks' : 'Assign'}
                      </button>
                    )}
                  </div>

                  {editing && (
                    <div className="crew-editor">
                      {person.userId === session?.user.id && (
                        <p className="page-note" style={{ margin: 0 }}>
                          Assigning yourself is accepted straight away.
                        </p>
                      )}

                      <div className="field">
                        <label id={`weeks-${person.userId}`}>Weeks</label>
                        <div
                          className="week-list"
                          role="group"
                          aria-labelledby={`weeks-${person.userId}`}
                        >
                          {availability.weeks.map((week) => {
                            const busy = person.busyWeeks.includes(week)
                            return (
                              <label
                                key={week}
                                className={`check-item ${busy ? 'disabled' : ''}`}
                                title={busy ? 'Booked on another mission' : undefined}
                              >
                                <input
                                  type="checkbox"
                                  disabled={busy}
                                  checked={selectedWeeks.includes(week)}
                                  onChange={() =>
                                    setSelectedWeeks((current) =>
                                      current.includes(week)
                                        ? current.filter((value) => value !== week)
                                        : [...current, week],
                                    )
                                  }
                                />
                                {weekLabel(week)}
                              </label>
                            )
                          })}
                        </div>
                      </div>

                      <div>
                        <button
                          type="button"
                          className="btn btn-primary"
                          disabled={proposing !== null || selectedWeeks.length === 0}
                          onClick={() => void assign(person.userId, person.name, selectedWeeks)}
                        >
                          {proposing === person.userId
                            ? 'Assigning…'
                            : `Assign for ${selectedWeeks.length} ${
                                selectedWeeks.length === 1 ? 'week' : 'weeks'
                              }`}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </>
  )
}
