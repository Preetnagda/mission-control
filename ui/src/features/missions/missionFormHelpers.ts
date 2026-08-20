import { ApiError, type MissionDetail } from '../../api/client'
import { shortWeekLabel } from '../../lib/weeks'

const MS_PER_DAY = 24 * 60 * 60 * 1000
const WEEK_MS = 7 * MS_PER_DAY

export interface MissionFormInitial {
  name: string
  description: string
  /** `YYYY-MM-DD`, as the date input wants it. */
  startDate: string
  weeks: number
  skillIds: string[]
}

/**
 * Turns a saved mission back into form fields. A mission created here always
 * spans whole weeks, but one written directly to the database might not, so the
 * duration is rounded rather than assumed exact.
 */
export function missionToFormInitial(mission: MissionDetail): MissionFormInitial {
  const starts = new Date(mission.startsAt)
  // endsAt is the Sunday closing the last week, so the span is one day short of
  // a whole number of weeks.
  const spanMs = new Date(mission.endsAt).getTime() - starts.getTime() + MS_PER_DAY
  const spanWeeks = Math.round(spanMs / WEEK_MS)

  // UTC parts: these are week boundaries anchored to UTC, and reading them in
  // local time would move a Monday start onto the Sunday before.
  const startDate = starts.toISOString().slice(0, 10)

  return {
    name: mission.name,
    description: mission.description ?? '',
    startDate,
    weeks: Math.max(1, spanWeeks),
    skillIds: mission.requirements.map((requirement) => requirement.skillId),
  }
}

/** Shared by the create and edit pages; some codes only arise on one of them. */
export function describeMissionSaveError(error: unknown): string {
  if (!(error instanceof ApiError)) return 'Something went wrong. Please try again.'
  switch (error.code) {
    case 'skill_not_found':
      return 'One of the selected skills no longer exists. Refresh and try again.'
    case 'mission_not_editable':
      return 'This mission can no longer be edited. Only drafts and rejected missions can change.'
    // Moving the dates never truncates a booking silently — the edit is refused
    // and names who would have been left stranded.
    case 'weeks_outside_mission': {
      const stranded = error.stranded ?? []
      if (stranded.length === 0) {
        return 'These dates would leave an existing booking outside the mission.'
      }
      const who = stranded
        .map((booking) => `${booking.name} (week of ${shortWeekLabel(booking.week)})`)
        .join(', ')
      return `These dates would strand ${who}. Move those bookings first.`
    }
    case 'forbidden':
      return 'You do not have permission to save this mission.'
    case 'not_found':
      return 'This mission no longer exists.'
    // The schema messages are raw ("startsAt must be a Monday (UTC)"), so the
    // week rule gets our own wording; the client should have caught it first.
    case 'validation_error': {
      const dateIssues = [...(error.issues?.startsAt ?? []), ...(error.issues?.endsAt ?? [])]
      if (dateIssues.some((issue) => /monday|sunday/i.test(issue))) {
        return 'Missions run in whole weeks: they start on a Monday and end on a Sunday.'
      }
      if (error.issues?.endsAt) return 'The mission must run for at least one week.'
      return 'Check the details and try again.'
    }
    case 'network_error':
      return 'Could not reach the server. Please try again.'
    default:
      return 'Something went wrong. Please try again.'
  }
}
