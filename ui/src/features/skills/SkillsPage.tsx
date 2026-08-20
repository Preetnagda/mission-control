import { useEffect, useState, type FormEvent } from 'react'
import { ApiError, createSkill, deleteSkill, listSkills, type Skill } from '../../api/client'
import { hasPermission, loadSession } from '../../auth/session'
import { useHandleUnauthorized } from '../../auth/useHandleUnauthorized'
import { useToast } from '../../components/toast/toastContext'
import { dateLabel } from '../../lib/format'

type LoadStatus = 'loading' | 'ready' | 'forbidden' | 'error'

const byName = (a: Skill, b: Skill) => a.name.localeCompare(b.name)

export default function SkillsPage() {
  const session = loadSession()
  const token = session?.token ?? ''
  const canRead = hasPermission(session, 'skill:read')
  const canCreate = hasPermission(session, 'skill:create')
  const canDelete = hasPermission(session, 'skill:delete')
  const handleUnauthorized = useHandleUnauthorized()
  const { showToast } = useToast()

  const [skills, setSkills] = useState<Skill[]>([])
  const [status, setStatus] = useState<LoadStatus>('loading')

  const [name, setName] = useState('')
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)

  const [confirmingId, setConfirmingId] = useState<string | null>(null)
  const [rowError, setRowError] = useState<{ skillId: string; message: string } | null>(null)

  useEffect(() => {
    if (!canRead) return
    let cancelled = false

    void (async () => {
      try {
        const result = await listSkills(token)
        if (cancelled) return
        setSkills([...result.skills].sort(byName))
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

  async function submitNewSkill(event: FormEvent) {
    event.preventDefault()
    if (creating) return
    setCreating(true)
    setCreateError(null)
    try {
      const { skill } = await createSkill(token, name.trim())
      setSkills((current) => [...current, skill].sort(byName))
      setName('')
      showToast(`Added “${skill.name}”`)
    } catch (error) {
      if (handleUnauthorized(error)) return
      setCreateError(describeCreateError(error))
    } finally {
      setCreating(false)
    }
  }

  async function confirmDelete(skill: Skill) {
    setRowError(null)
    try {
      await deleteSkill(token, skill.id)
      setSkills((current) => current.filter((item) => item.id !== skill.id))
      setConfirmingId(null)
      showToast(`Removed “${skill.name}”`, 'info')
    } catch (error) {
      if (handleUnauthorized(error)) return
      setConfirmingId(null)
      setRowError({ skillId: skill.id, message: describeDeleteError(error) })
    }
  }

  if (!canRead) {
    return (
      <>
        <PageHead />
        <div className="card panel-note">You do not have permission to view skills.</div>
      </>
    )
  }

  return (
    <>
      <PageHead />
      <p className="page-note">
        Missions are built from this list, and crew declare their competency against it. Each
        organization keeps its own — names are compared case-insensitively.
      </p>

      {canCreate && (
        <form className="add-row" onSubmit={submitNewSkill}>
          <div className="field field-grow">
            <label htmlFor="skill-name">New skill</label>
            <input
              className="input"
              id="skill-name"
              placeholder="e.g. EVA Operations"
              maxLength={100}
              value={name}
              onChange={(event) => {
                setName(event.target.value)
                setCreateError(null)
              }}
              aria-invalid={createError ? true : undefined}
              aria-describedby={createError ? 'skill-name-error' : undefined}
            />
          </div>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={name.trim() === '' || creating}
          >
            {creating ? 'Adding…' : 'Add skill'}
          </button>
          {createError && (
            <div className="field-error" id="skill-name-error" style={{ flexBasis: '100%' }}>
              {createError}
            </div>
          )}
        </form>
      )}

      {status === 'loading' && <div className="card panel-note">Loading skills…</div>}
      {status === 'forbidden' && (
        <div className="card panel-note">You do not have permission to view skills.</div>
      )}
      {status === 'error' && (
        <div className="card panel-note">Could not load skills. Refresh to try again.</div>
      )}

      {status === 'ready' &&
        (skills.length === 0 ? (
          <div className="card panel-note">
            {canCreate
              ? 'No skills yet. Add the first one so missions have something to require.'
              : 'No skills yet. A director needs to add them before missions can require any.'}
          </div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Added</th>
                {canDelete && <th className="row-actions">Actions</th>}
              </tr>
            </thead>
            <tbody>
              {skills.map((skill) => (
                <tr key={skill.id}>
                  <td>{skill.name}</td>
                  <td style={{ opacity: 0.6 }}>{dateLabel(skill.createdAt)}</td>
                  {canDelete && (
                    <td className="row-actions">
                      {confirmingId === skill.id ? (
                        <>
                          <button
                            type="button"
                            className="btn btn-ghost"
                            onClick={() => confirmDelete(skill)}
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost"
                            onClick={() => setConfirmingId(null)}
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-ghost"
                          onClick={() => {
                            setRowError(null)
                            setConfirmingId(skill.id)
                          }}
                        >
                          Remove
                        </button>
                      )}
                      {rowError?.skillId === skill.id && (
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

function describeCreateError(error: unknown): string {
  if (!(error instanceof ApiError)) return 'Something went wrong. Please try again.'
  switch (error.code) {
    case 'skill_exists':
      return 'A skill with that name already exists.'
    case 'forbidden':
      return 'You do not have permission to add skills.'
    case 'validation_error':
      return 'Enter a name of 1–100 characters.'
    case 'network_error':
      return 'Could not reach the server. Please try again.'
    default:
      return 'Something went wrong. Please try again.'
  }
}

function describeDeleteError(error: unknown): string {
  if (!(error instanceof ApiError)) return 'Could not remove.'
  switch (error.code) {
    // Worth stating plainly — the fix is elsewhere, in the mission.
    case 'in_use':
      return 'Still required by a mission. Remove it there first.'
    case 'not_found':
      return 'Already removed. Refresh the page.'
    case 'forbidden':
      return 'You do not have permission to remove skills.'
    default:
      return 'Could not remove. Please try again.'
  }
}

function PageHead() {
  return (
    <div className="page-head">
      <div>
        <div className="kicker">Organization</div>
        <h1 style={{ margin: 0 }}>Skills</h1>
      </div>
    </div>
  )
}
