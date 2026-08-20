/* Mission weeks are Mondays written `YYYY-MM-DD`, not instants. Parsing them
   with `new Date(week)` would read them as UTC midnight and shift the day in
   western timezones, so the parts are always split by hand. */

function parseWeek(week: string): Date | null {
  const [year, month, day] = week.split('-').map(Number)
  if (!year || !month || !day) return null
  const date = new Date(year, month - 1, day)
  return Number.isNaN(date.getTime()) ? null : date
}

/** "Mon 5 Oct" — the week's own Monday. */
export function weekLabel(week: string): string {
  const date = parseWeek(week)
  if (!date) return week
  return date.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
}

/** "5 Oct" — for dense lists where the weekday is noise. */
export function shortWeekLabel(week: string): string {
  const date = parseWeek(week)
  if (!date) return week
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
}

/**
 * "5 Oct – 26 Oct (4 weeks)". Weeks are not necessarily contiguous — a booking
 * can have gaps — so this summarises the span and the count rather than
 * implying a solid run.
 */
export function weekRangeLabel(weeks: string[]): string {
  if (weeks.length === 0) return 'No weeks'
  const sorted = [...weeks].sort()
  const count = weeks.length === 1 ? '1 week' : `${weeks.length} weeks`
  if (weeks.length === 1) return `${shortWeekLabel(sorted[0])} (${count})`
  return `${shortWeekLabel(sorted[0])} – ${shortWeekLabel(sorted[sorted.length - 1])} (${count})`
}
