/**
 * Weeks are the unit of commitment for crew scheduling, and a week is
 * identified by its Monday. Everything here works in UTC.
 *
 * A consequence worth knowing: Monday 00:00 UTC is Monday 11:00 in Sydney, so
 * an Australian crew member's week begins mid-morning local time. A single
 * global anchor is the trade — per-organization week boundaries would make
 * cross-tenant reasoning much harder for no scheduling benefit.
 */

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MS_PER_WEEK = 7 * MS_PER_DAY;

/** ISO day-of-week: Monday is 1, Sunday is 7. */
const MONDAY = 1;
const SUNDAY = 0; // `Date#getUTCDay` uses 0 for Sunday.

export const isMonday = (date: Date): boolean => date.getUTCDay() === MONDAY;

export const isSunday = (date: Date): boolean => date.getUTCDay() === SUNDAY;

/** Midnight UTC on the Monday of the week containing `date`. */
export const toMonday = (date: Date): Date => {
  const midnight = Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate(),
  );
  // getUTCDay is 0 for Sunday, which is 6 days after that week's Monday.
  const daysSinceMonday = (date.getUTCDay() + 6) % 7;
  return new Date(midnight - daysSinceMonday * MS_PER_DAY);
};

/**
 * Every Monday from the week containing `start` to the week containing `end`,
 * inclusive of both. A mission running Monday to Sunday yields one week.
 */
export const weeksBetween = (start: Date, end: Date): Date[] => {
  const first = toMonday(start).getTime();
  const last = toMonday(end).getTime();

  if (last < first) return [];

  const weeks: Date[] = [];
  for (let t = first; t <= last; t += MS_PER_WEEK) {
    weeks.push(new Date(t));
  }
  return weeks;
};

/** `YYYY-MM-DD`, the form a `date` column round-trips and the API speaks. */
export const toWeekKey = (date: Date): string =>
  date.toISOString().slice(0, 10);

/** Parses `YYYY-MM-DD` as midnight UTC. Returns null if it is not a Monday. */
export const parseWeekKey = (value: string): Date | null => {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || !isMonday(parsed)) return null;
  return parsed;
};
