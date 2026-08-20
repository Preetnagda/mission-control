import { ApiError } from '../../api/client'
import { shortWeekLabel } from '../../lib/weeks'

/**
 * Shared by the matcher and the staffing page, which both book crew through
 * `PUT /missions/:id/crew/:userId`.
 */
export function describeAssignError(error: unknown): string {
  if (!(error instanceof ApiError)) return 'Could not save. Please try again.'
  switch (error.code) {
    // All-or-nothing: nothing was booked, and the response names what clashed.
    case 'weeks_unavailable': {
      const conflicts = error.conflicts ?? []
      if (conflicts.length === 0) return 'Those weeks are already taken. Nothing was booked.'
      const detail = conflicts
        .map((conflict) => `${shortWeekLabel(conflict.week)} (${conflict.missionName})`)
        .join(', ')
      return `Already booked elsewhere: ${detail}. Nothing was saved.`
    }
    case 'weeks_outside_mission':
      return 'Those weeks fall outside the mission.'
    case 'mission_closed':
      return 'This mission is completed or cancelled, so its crew cannot change.'
    case 'last_mission_lead':
      return 'A mission cannot lose its only Mission Lead. Assign another lead first.'
    case 'forbidden':
      return 'You can only staff missions you created.'
    case 'not_found':
      return 'That person or mission no longer exists.'
    case 'validation_error':
      return 'Pick at least one week.'
    case 'network_error':
      return 'Could not reach the server. Please try again.'
    default:
      return 'Could not save. Please try again.'
  }
}
