import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { DayPicker } from 'react-day-picker'
import 'react-day-picker/style.css'
import { listSkills, type Skill } from '../../api/client'
import { loadSession } from '../../auth/session'
import { useHandleUnauthorized } from '../../auth/useHandleUnauthorized'
import { utcDateLabel } from '../../lib/format'
import type { MissionFormInitial } from './missionFormHelpers'
import './missions.css'

const MAX_SKILLS = 50
const MS_PER_DAY = 24 * 60 * 60 * 1000

/* Missions occupy whole weeks anchored to UTC: `startsAt` must be a Monday and
   `endsAt` the Sunday that closes the last week. Everything here is built with
   Date.UTC — using local midnight would shift the day for anyone east or west
   of Greenwich and fail the server's check on a date the user picked correctly. */

function parseUtcDate(value: string): Date | null {
  const [year, month, day] = value.split('-').map(Number)
  if (!year || !month || !day) return null
  const date = new Date(Date.UTC(year, month - 1, day))
  return Number.isNaN(date.getTime()) ? null : date
}

function isUtcMonday(date: Date): boolean {
  return date.getUTCDay() === 1
}

/** Midnight UTC on the Monday of the week containing `date`. */
function mondayOf(date: Date): Date {
  const daysSinceMonday = (date.getUTCDay() + 6) % 7
  return new Date(date.getTime() - daysSinceMonday * MS_PER_DAY)
}

/** `YYYY-MM-DD`, as the date input wants it. */
function toDateInputValue(date: Date): string {
  return date.toISOString().slice(0, 10)
}

/* The picker works in local-midnight Dates. Converting through the calendar
   parts keeps the day that was clicked; toISOString on a local midnight would
   land on the day before for anyone east of Greenwich. */

/** Local-midnight Date from the picker → UTC midnight on the same calendar day. */
function pickerDateToUtc(local: Date): Date {
  return new Date(Date.UTC(local.getFullYear(), local.getMonth(), local.getDate()))
}

/** UTC midnight → local-midnight Date the picker can highlight. */
function utcToPickerDate(utc: Date): Date {
  return new Date(utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate())
}

/** Every weekday but Monday, as a DayPicker matcher. */
const NOT_MONDAY = { dayOfWeek: [0, 2, 3, 4, 5, 6] }

function resolveTimeline(
  startDate: string,
  weeks: number,
): { startsAt: string; endsAt: string } | null {
  const starts = parseUtcDate(startDate)
  if (!starts || !isUtcMonday(starts) || !Number.isInteger(weeks) || weeks < 1) return null

  // N whole weeks ends on the Sunday before the following Monday.
  const ends = new Date(starts.getTime() + weeks * 7 * MS_PER_DAY - MS_PER_DAY)

  return { startsAt: starts.toISOString(), endsAt: ends.toISOString() }
}

export interface MissionFormValues {
  name: string
  description?: string
  startsAt: string
  endsAt: string
  skillIds: string[]
}

interface Props {
  initial?: MissionFormInitial
  submitLabel: string
  submittingLabel: string
  /** Absolute hrefs — relative depth differs between the create and edit routes. */
  cancelHref: string
  skillsHref: string
  /** Throws on failure; the form renders whatever `describeError` returns. */
  onSubmit: (values: MissionFormValues) => Promise<void>
  describeError: (error: unknown) => string
}

export default function MissionForm({
  initial,
  submitLabel,
  submittingLabel,
  cancelHref,
  skillsHref,
  onSubmit,
  describeError,
}: Props) {
  const session = loadSession()
  const token = session?.token ?? ''
  const handleUnauthorized = useHandleUnauthorized()

  const [skills, setSkills] = useState<Skill[]>([])
  const [skillsLoaded, setSkillsLoaded] = useState(false)

  const [name, setName] = useState(initial?.name ?? '')
  const [description, setDescription] = useState(initial?.description ?? '')
  const [startDate, setStartDate] = useState(initial?.startDate ?? '')
  const [weeks, setWeeks] = useState(String(initial?.weeks ?? 1))
  const [skillIds, setSkillIds] = useState<string[]>(initial?.skillIds ?? [])

  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const [pickerOpen, setPickerOpen] = useState(false)
  const pickerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!pickerOpen) return
    function onPointerDown(event: PointerEvent) {
      if (!pickerRef.current?.contains(event.target as Node)) setPickerOpen(false)
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setPickerOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [pickerOpen])

  useEffect(() => {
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
        // the picker — it must not block saving one.
        setSkillsLoaded(true)
      }
    })()

    return () => {
      cancelled = true
    }
  }, [token, handleUnauthorized])

  const weekCount = Number(weeks)
  const timeline = resolveTimeline(startDate, weekCount)
  const picked = parseUtcDate(startDate)
  /** Set only when a date was picked and it is not a Monday. */
  const suggestedMonday = picked && !isUtcMonday(picked) ? mondayOf(picked) : null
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
      await onSubmit({
        name: name.trim(),
        description: description.trim() || undefined,
        startsAt: timeline.startsAt,
        endsAt: timeline.endsAt,
        skillIds,
      })
    } catch (error) {
      if (handleUnauthorized(error)) return
      setFormError(describeError(error))
    } finally {
      setSubmitting(false)
    }
  }

  return (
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
          <label htmlFor="mission-start">Start date (a Monday)</label>
          <div className="date-picker" ref={pickerRef}>
            <button
              type="button"
              className="input date-picker-trigger"
              id="mission-start"
              aria-haspopup="dialog"
              aria-expanded={pickerOpen}
              aria-invalid={suggestedMonday ? true : undefined}
              aria-describedby="mission-start-hint"
              onClick={() => setPickerOpen((open) => !open)}
            >
              {picked ? (
                utcDateLabel(picked.toISOString())
              ) : (
                <span className="date-picker-placeholder">Pick a Monday</span>
              )}
            </button>
            {pickerOpen && (
              <div className="date-picker-popover" role="dialog" aria-label="Choose a start date">
                <DayPicker
                  mode="single"
                  weekStartsOn={1}
                  disabled={NOT_MONDAY}
                  selected={picked ? utcToPickerDate(picked) : undefined}
                  defaultMonth={picked ? utcToPickerDate(picked) : undefined}
                  onSelect={(day) => {
                    if (!day) return
                    setStartDate(toDateInputValue(pickerDateToUtc(day)))
                    setFormError(null)
                    setPickerOpen(false)
                  }}
                  autoFocus
                />
              </div>
            )}
          </div>
          <div className="field-hint" id="mission-start-hint">
            Missions run in whole weeks, Monday to Sunday.
          </div>
          {/* Only reachable when editing a mission saved with a non-Monday start. */}
          {suggestedMonday && (
            <div className="field-error">
              That is not a Monday.{' '}
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setStartDate(toDateInputValue(suggestedMonday))}
              >
                Use {utcDateLabel(suggestedMonday.toISOString())}
              </button>
            </div>
          )}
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
          Runs {utcDateLabel(timeline.startsAt)} → {utcDateLabel(timeline.endsAt)} (
          {weekCount === 1 ? '1 week' : `${weekCount} weeks`}).
        </div>
      )}

      <div className="field">
        <label id="mission-skills-label">Required skills</label>
        {!skillsLoaded && <div className="page-note">Loading skills…</div>}
        {skillsLoaded && skills.length === 0 && (
          <div className="page-note">
            No skills have been defined yet. A mission can be saved without them, or add some under{' '}
            <Link to={skillsHref}>Settings → Skills</Link>.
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
          {submitting ? submittingLabel : submitLabel}
        </button>
        <Link to={cancelHref} className="btn btn-secondary">
          Cancel
        </Link>
      </div>
    </form>
  )
}

