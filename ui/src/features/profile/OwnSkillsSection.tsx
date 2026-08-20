import { useEffect, useState, type FormEvent } from 'react'
import {
  ApiError,
  deleteOwnSkill,
  listOwnSkills,
  listSkills,
  upsertOwnSkill,
  type CompetencyLevel,
  type Skill,
  type UserSkill,
} from '../../api/client'
import { hasPermission, loadSession } from '../../auth/session'
import { useHandleUnauthorized } from '../../auth/useHandleUnauthorized'
import { useToast } from '../../components/toast/toastContext'
import { COMPETENCY_LEVELS, competencyLabel, dateLabel } from '../../lib/format'

type LoadStatus = 'loading' | 'ready' | 'forbidden' | 'error'

const byName = (a: UserSkill, b: UserSkill) => a.name.localeCompare(b.name)

/** The signed-in user's own declared skills, as a section of their profile. */
export default function OwnSkillsSection() {
  const session = loadSession()
  const token = session?.token ?? ''
  const canRead = hasPermission(session, 'crew:read:own')
  const canUpdate = hasPermission(session, 'crew:update:own')
  const handleUnauthorized = useHandleUnauthorized()
  const { showToast } = useToast()

  const [taxonomy, setTaxonomy] = useState<Skill[]>([])
  const [own, setOwn] = useState<UserSkill[]>([])
  const [status, setStatus] = useState<LoadStatus>('loading')

  const [addSkillId, setAddSkillId] = useState('')
  const [addCompetency, setAddCompetency] = useState<CompetencyLevel>('BEGINNER')
  const [adding, setAdding] = useState(false)
  const [addError, setAddError] = useState<string | null>(null)

  /** Skill id currently being saved or removed, so its row can disable. */
  const [busySkillId, setBusySkillId] = useState<string | null>(null)
  const [rowError, setRowError] = useState<{ skillId: string; message: string } | null>(null)

  useEffect(() => {
    if (!canRead) return
    let cancelled = false

    void (async () => {
      try {
        const [ownResult, taxonomyResult] = await Promise.all([
          listOwnSkills(token),
          listSkills(token),
        ])
        if (cancelled) return
        setOwn([...ownResult.skills].sort(byName))
        setTaxonomy(taxonomyResult.skills)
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

  /** Re-declaring replaces the row, so an upsert covers add and level change. */
  function applyUpserted(skill: UserSkill) {
    setOwn((current) => {
      const others = current.filter((entry) => entry.skillId !== skill.skillId)
      return [...others, skill].sort(byName)
    })
  }

  async function submitNewSkill(event: FormEvent) {
    event.preventDefault()
    if (adding || addSkillId === '') return
    setAdding(true)
    setAddError(null)
    try {
      const { skill } = await upsertOwnSkill(token, addSkillId, addCompetency)
      applyUpserted(skill)
      setAddSkillId('')
      setAddCompetency('BEGINNER')
      showToast(`Added ${skill.name} at ${competencyLabel(skill.competency).toLowerCase()}`)
    } catch (error) {
      if (handleUnauthorized(error)) return
      setAddError(describeUpsertError(error))
    } finally {
      setAdding(false)
    }
  }

  async function changeCompetency(entry: UserSkill, competency: CompetencyLevel) {
    setBusySkillId(entry.skillId)
    setRowError(null)
    try {
      const { skill } = await upsertOwnSkill(token, entry.skillId, competency)
      applyUpserted(skill)
      // Re-declaring clears an approval, which is easy to miss otherwise.
      showToast(
        entry.approvedBy
          ? `${skill.name} set to ${competencyLabel(skill.competency).toLowerCase()} — its approval was cleared`
          : `${skill.name} set to ${competencyLabel(skill.competency).toLowerCase()}`,
        entry.approvedBy ? 'info' : 'success',
      )
    } catch (error) {
      if (handleUnauthorized(error)) return
      setRowError({ skillId: entry.skillId, message: describeUpsertError(error) })
    } finally {
      setBusySkillId(null)
    }
  }

  async function remove(entry: UserSkill) {
    setBusySkillId(entry.skillId)
    setRowError(null)
    try {
      await deleteOwnSkill(token, entry.skillId)
      setOwn((current) => current.filter((item) => item.skillId !== entry.skillId))
      showToast(`Removed ${entry.name} from your skills`, 'info')
    } catch (error) {
      if (handleUnauthorized(error)) return
      setRowError({
        skillId: entry.skillId,
        message:
          error instanceof ApiError && error.code === 'not_found'
            ? 'Already removed. Refresh the page.'
            : 'Could not remove. Please try again.',
      })
    } finally {
      setBusySkillId(null)
    }
  }

  if (!canRead) {
    return <div className="card panel-note">You do not have permission to view your skills.</div>
  }

  const declaredIds = new Set(own.map((entry) => entry.skillId))
  const available = taxonomy.filter((skill) => !declaredIds.has(skill.id))

  return (
    <>
      <p className="page-note">
        Declare what you can do and how well. Changing a level clears any approval, since an
        approval vouches for one specific level.
      </p>

      {status === 'ready' && canUpdate && taxonomy.length > 0 && (
        <form className="add-row" onSubmit={submitNewSkill}>
          <div className="field field-grow">
            <label htmlFor="add-skill">Skill</label>
            <select
              className="input"
              id="add-skill"
              value={addSkillId}
              onChange={(event) => {
                setAddSkillId(event.target.value)
                setAddError(null)
              }}
              disabled={available.length === 0}
            >
              <option value="">
                {available.length === 0 ? 'All skills declared' : 'Choose a skill…'}
              </option>
              {available.map((skill) => (
                <option key={skill.id} value={skill.id}>
                  {skill.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="add-competency">Level</label>
            <select
              className="input"
              id="add-competency"
              value={addCompetency}
              onChange={(event) => setAddCompetency(event.target.value as CompetencyLevel)}
            >
              {COMPETENCY_LEVELS.map((level) => (
                <option key={level} value={level}>
                  {competencyLabel(level)}
                </option>
              ))}
            </select>
          </div>
          <button type="submit" className="btn btn-primary" disabled={addSkillId === '' || adding}>
            {adding ? 'Adding…' : 'Add'}
          </button>
          {addError && (
            <div className="field-error" style={{ flexBasis: '100%' }}>
              {addError}
            </div>
          )}
        </form>
      )}

      {status === 'loading' && <div className="card panel-note">Loading your skills…</div>}
      {status === 'forbidden' && (
        <div className="card panel-note">You do not have permission to view your skills.</div>
      )}
      {status === 'error' && (
        <div className="card panel-note">Could not load your skills. Refresh to try again.</div>
      )}

      {status === 'ready' && taxonomy.length === 0 && (
        <div className="card panel-note">
          No skills have been defined yet. A director needs to add them before you can declare any.
        </div>
      )}

      {status === 'ready' &&
        taxonomy.length > 0 &&
        (own.length === 0 ? (
          <div className="card panel-note">You have not declared any skills yet.</div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Skill</th>
                <th>Level</th>
                <th>Status</th>
                <th>Updated</th>
                {canUpdate && <th className="row-actions">Actions</th>}
              </tr>
            </thead>
            <tbody>
              {own.map((entry) => (
                <tr key={entry.skillId}>
                  <td>{entry.name}</td>
                  <td>
                    {canUpdate ? (
                      <select
                        className="input"
                        aria-label={`Competency in ${entry.name}`}
                        value={entry.competency}
                        disabled={busySkillId === entry.skillId}
                        onChange={(event) =>
                          changeCompetency(entry, event.target.value as CompetencyLevel)
                        }
                      >
                        {COMPETENCY_LEVELS.map((level) => (
                          <option key={level} value={level}>
                            {competencyLabel(level)}
                          </option>
                        ))}
                      </select>
                    ) : (
                      competencyLabel(entry.competency)
                    )}
                  </td>
                  <td>
                    {entry.approvedBy ? (
                      <span className="skill-status approved">Approved</span>
                    ) : (
                      <span className="skill-status self">Self-declared</span>
                    )}
                  </td>
                  <td style={{ opacity: 0.6 }}>{dateLabel(entry.updatedAt)}</td>
                  {canUpdate && (
                    <td className="row-actions">
                      <button
                        type="button"
                        className="btn btn-ghost"
                        disabled={busySkillId === entry.skillId}
                        onClick={() => remove(entry)}
                      >
                        Remove
                      </button>
                      {rowError?.skillId === entry.skillId && (
                        <div className="row-error">{rowError.message}</div>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        ))}
    </>
  )
}

function describeUpsertError(error: unknown): string {
  if (!(error instanceof ApiError)) return 'Something went wrong. Please try again.'
  switch (error.code) {
    case 'skill_not_found':
      return 'That skill no longer exists. Refresh the page.'
    case 'forbidden':
      return 'You do not have permission to change your skills.'
    case 'validation_error':
      return 'Choose a skill and a level.'
    case 'network_error':
      return 'Could not reach the server. Please try again.'
    default:
      return 'Something went wrong. Please try again.'
  }
}
