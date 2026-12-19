import { and, asc, eq, gte, inArray, lte, ne } from 'drizzle-orm';

import type { AuthContext } from '../../access/authenticate';
import type { UserRole } from '../../access/permissions';
import { db, type Executor } from '../../db/client';
import { crewCalendarTable } from '../../db/schema/crewCalendar';
import {
  assignmentRequestTable,
  missionTable,
  type AssignmentStatus,
} from '../../db/schema/mission';
import { userTable } from '../../db/schema/user';
import { toWeekKey, weeksBetween } from '../../lib/week';
import { canEdit, isTerminal } from '../mission/mission.policy';
import { LIVE_STATUSES } from '../mission/mission.service';

/**
 * Mission Leads run several missions at once, so their bookings are recorded
 * but do not consume the week. Everyone else is single-booked, and the partial
 * unique index on `crew_calendar` enforces it.
 */
const occupiesWeeks = (role: UserRole): boolean => role !== 'MISSION_LEAD';

export interface WeekConflict {
  week: string;
  missionId: string;
  missionName: string;
}

export type AssignFailure =
  | 'not_found'
  | 'forbidden'
  | 'mission_closed'
  | 'no_weeks'
  | 'weeks_outside_mission'
  | 'weeks_unavailable'
  | 'last_mission_lead';

export interface AssignResult {
  ok: boolean;
  reason?: AssignFailure;
  conflicts?: WeekConflict[];
  weeks?: string[];
}

/** The mission plus the caller's right to staff it. */
const loadMissionForStaffing = async (auth: AuthContext, missionId: string) => {
  const [mission] = await db
    .select({
      id: missionTable.id,
      name: missionTable.name,
      status: missionTable.status,
      createdBy: missionTable.createdBy,
      startsAt: missionTable.startsAt,
      endsAt: missionTable.endsAt,
    })
    .from(missionTable)
    .where(
      and(
        eq(missionTable.id, missionId),
        eq(missionTable.organizationId, auth.organizationId),
      ),
    )
    .limit(1);

  return mission;
};

/** A member of the caller's own organization, or undefined. */
const loadMember = async (organizationId: string, userId: string) => {
  const [member] = await db
    .select({ id: userTable.id, name: userTable.name, role: userTable.role })
    .from(userTable)
    .where(
      and(
        eq(userTable.id, userId),
        eq(userTable.organizationId, organizationId),
      ),
    )
    .limit(1);

  return member;
};

/**
 * Weeks already held by someone, ignoring one request so that re-assigning a
 * person to their own existing weeks is not a conflict with themselves.
 */
const findConflicts = async (
  userId: string,
  weeks: Date[],
  exceptRequestId: string | null,
): Promise<WeekConflict[]> => {
  const rows = await db
    .select({
      weekStart: crewCalendarTable.weekStart,
      missionId: missionTable.id,
      missionName: missionTable.name,
    })
    .from(crewCalendarTable)
    .innerJoin(
      assignmentRequestTable,
      eq(assignmentRequestTable.id, crewCalendarTable.requestId),
    )
    .innerJoin(missionTable, eq(missionTable.id, assignmentRequestTable.missionId))
    .where(
      and(
        eq(crewCalendarTable.userId, userId),
        eq(crewCalendarTable.occupies, true),
        inArray(crewCalendarTable.weekStart, weeks),
        exceptRequestId
          ? ne(crewCalendarTable.requestId, exceptRequestId)
          : undefined,
      ),
    );

  return rows.map((row) => ({
    week: toWeekKey(new Date(row.weekStart)),
    missionId: row.missionId,
    missionName: row.missionName,
  }));
};

/** Whether any live Mission Lead remains, ignoring one request. */
const leadRemainsWithout = async (
  tx: Executor,
  missionId: string,
  exceptRequestId: string,
): Promise<boolean> => {
  const [row] = await tx
    .select({ id: assignmentRequestTable.id })
    .from(assignmentRequestTable)
    .innerJoin(userTable, eq(userTable.id, assignmentRequestTable.userId))
    .where(
      and(
        eq(assignmentRequestTable.missionId, missionId),
        eq(userTable.role, 'MISSION_LEAD'),
        inArray(assignmentRequestTable.status, [...LIVE_STATUSES]),
        ne(assignmentRequestTable.id, exceptRequestId),
      ),
    )
    .limit(1);

  return row !== undefined;
};

/**
 * Puts a person on a mission for a set of weeks, replacing whatever they were
 * booked for before.
 *
 * Replace-the-set rather than add: it gives one code path for the first
 * assignment and every later adjustment, and makes a repeated call idempotent.
 *
 * Two rules are worth knowing:
 *  - Changing an ACCEPTED person's weeks resets them to PROPOSED. Agreeing to
 *    weeks 34-36 is not agreeing to 34-40.
 *  - Assigning yourself is written ACCEPTED. Asking yourself for permission is
 *    theatre, and the common path is a lead putting themselves on their own
 *    mission.
 */
export const assignCrew = async (
  auth: AuthContext,
  missionId: string,
  userId: string,
  weekKeys: Date[],
  requirementId: string | null,
): Promise<AssignResult> => {
  const mission = await loadMissionForStaffing(auth, missionId);
  if (!mission) return { ok: false, reason: 'not_found' };

  // Staffing a finished or abandoned mission is not staffing, it is corrupting
  // the record — and it would show people as busy on work that will never run.
  if (isTerminal(mission.status)) {
    return { ok: false, reason: 'mission_closed' };
  }
  if (!canEdit(auth, { ...mission, hasLead: false })) {
    return { ok: false, reason: 'forbidden' };
  }

  const member = await loadMember(auth.organizationId, userId);
  if (!member) return { ok: false, reason: 'not_found' };

  if (weekKeys.length === 0) return { ok: false, reason: 'no_weeks' };

  const allowed = new Set(
    weeksBetween(mission.startsAt, mission.endsAt).map(toWeekKey),
  );
  const weeks = [...new Set(weekKeys.map(toWeekKey))].sort();
  if (weeks.some((week) => !allowed.has(week))) {
    return { ok: false, reason: 'weeks_outside_mission' };
  }

  const [existing] = await db
    .select({ id: assignmentRequestTable.id })
    .from(assignmentRequestTable)
    .where(
      and(
        eq(assignmentRequestTable.missionId, missionId),
        eq(assignmentRequestTable.userId, userId),
        inArray(assignmentRequestTable.status, [...LIVE_STATUSES]),
      ),
    )
    .limit(1);

  const occupies = occupiesWeeks(member.role);
  const weekDates = weeks.map((week) => new Date(`${week}T00:00:00.000Z`));

  if (occupies) {
    const conflicts = await findConflicts(
      userId,
      weekDates,
      existing?.id ?? null,
    );
    // All-or-nothing: a partial booking would make the response a lie, and the
    // caller would have to diff to discover what actually happened.
    if (conflicts.length > 0) {
      return { ok: false, reason: 'weeks_unavailable', conflicts };
    }
  }

  const isSelf = userId === auth.userId;
  const status: AssignmentStatus = isSelf ? 'ACCEPTED' : 'PROPOSED';

  await db.transaction(async (tx) => {
    let requestId = existing?.id;

    if (requestId) {
      await tx
        .update(assignmentRequestTable)
        .set({
          requirementId,
          status,
          respondedAt: isSelf ? new Date() : null,
          updatedAt: new Date(),
        })
        .where(eq(assignmentRequestTable.id, requestId));

      await tx
        .delete(crewCalendarTable)
        .where(eq(crewCalendarTable.requestId, requestId));
    } else {
      const [created] = await tx
        .insert(assignmentRequestTable)
        .values({
          organizationId: auth.organizationId,
          missionId,
          userId,
          requirementId,
          status,
          assignedBy: auth.userId,
          respondedAt: isSelf ? new Date() : null,
        })
        .returning({ id: assignmentRequestTable.id });

      if (!created) throw new Error('Assignment request insert returned no row');
      requestId = created.id;
    }

    await tx.insert(crewCalendarTable).values(
      weekDates.map((weekStart) => ({
        organizationId: auth.organizationId,
        userId,
        weekStart,
        requestId,
        occupies,
      })),
    );
  });

  return { ok: true, weeks };
};

/**
 * Takes a person off a mission. The request survives as WITHDRAWN history; the
 * calendar rows are deleted, which is what frees the weeks.
 */
export const removeCrew = async (
  auth: AuthContext,
  missionId: string,
  userId: string,
): Promise<{ ok: boolean; reason?: AssignFailure }> => {
  const mission = await loadMissionForStaffing(auth, missionId);
  if (!mission) return { ok: false, reason: 'not_found' };
  if (!canEdit(auth, { ...mission, hasLead: false })) {
    return { ok: false, reason: 'forbidden' };
  }

  const [request] = await db
    .select({
      id: assignmentRequestTable.id,
      role: userTable.role,
    })
    .from(assignmentRequestTable)
    .innerJoin(userTable, eq(userTable.id, assignmentRequestTable.userId))
    .where(
      and(
        eq(assignmentRequestTable.missionId, missionId),
        eq(assignmentRequestTable.userId, userId),
        inArray(assignmentRequestTable.status, [...LIVE_STATUSES]),
      ),
    )
    .limit(1);

  if (!request) return { ok: false, reason: 'not_found' };

  // A mission with nobody running it cannot be submitted, so it must not be
  // possible to reach that state by removal either.
  if (request.role === 'MISSION_LEAD') {
    if (!(await leadRemainsWithout(db, missionId, request.id))) {
      return { ok: false, reason: 'last_mission_lead' };
    }
  }

  await db.transaction(async (tx) => {
    await tx
      .update(assignmentRequestTable)
      .set({ status: 'WITHDRAWN', updatedAt: new Date() })
      .where(eq(assignmentRequestTable.id, request.id));

    await tx
      .delete(crewCalendarTable)
      .where(eq(crewCalendarTable.requestId, request.id));
  });

  return { ok: true };
};

export interface OwnRequest {
  requestId: string;
  missionId: string;
  missionName: string;
  missionStatus: string;
  status: AssignmentStatus;
  weeks: string[];
}

/** The caller's own assignment requests, newest mission first. */
export const listOwnRequests = async (
  auth: AuthContext,
): Promise<OwnRequest[]> => {
  const rows = await db
    .select({
      requestId: assignmentRequestTable.id,
      missionId: missionTable.id,
      missionName: missionTable.name,
      missionStatus: missionTable.status,
      status: assignmentRequestTable.status,
      weekStart: crewCalendarTable.weekStart,
    })
    .from(assignmentRequestTable)
    .innerJoin(missionTable, eq(missionTable.id, assignmentRequestTable.missionId))
    .leftJoin(
      crewCalendarTable,
      eq(crewCalendarTable.requestId, assignmentRequestTable.id),
    )
    .where(eq(assignmentRequestTable.userId, auth.userId))
    .orderBy(asc(missionTable.startsAt), asc(crewCalendarTable.weekStart));

  const byRequest = new Map<string, OwnRequest>();
  for (const row of rows) {
    const entry = byRequest.get(row.requestId) ?? {
      requestId: row.requestId,
      missionId: row.missionId,
      missionName: row.missionName,
      missionStatus: row.missionStatus,
      status: row.status,
      weeks: [],
    };
    if (row.weekStart) entry.weeks.push(toWeekKey(new Date(row.weekStart)));
    byRequest.set(row.requestId, entry);
  }

  return [...byRequest.values()];
};

/**
 * The crew member's own accept or decline.
 *
 * Accepting changes nothing about occupancy — a PROPOSED request already held
 * the weeks. Declining deletes the calendar rows, which is what releases them.
 */
export const respond = async (
  auth: AuthContext,
  requestId: string,
  decision: 'ACCEPTED' | 'DECLINED',
): Promise<{
  ok: boolean;
  reason?: 'not_found' | 'already_answered' | 'last_mission_lead';
}> => {
  const [request] = await db
    .select({
      id: assignmentRequestTable.id,
      missionId: assignmentRequestTable.missionId,
      status: assignmentRequestTable.status,
      role: userTable.role,
    })
    .from(assignmentRequestTable)
    .innerJoin(userTable, eq(userTable.id, assignmentRequestTable.userId))
    .where(
      and(
        eq(assignmentRequestTable.id, requestId),
        eq(assignmentRequestTable.userId, auth.userId),
        eq(assignmentRequestTable.organizationId, auth.organizationId),
      ),
    )
    .limit(1);

  if (!request) return { ok: false, reason: 'not_found' };
  if (request.status !== 'PROPOSED') {
    return { ok: false, reason: 'already_answered' };
  }

  // The same rule as withdrawing: a mission never loses its only lead, or it
  // could never be submitted.
  if (
    decision === 'DECLINED' &&
    request.role === 'MISSION_LEAD' &&
    !(await leadRemainsWithout(db, request.missionId, request.id))
  ) {
    return { ok: false, reason: 'last_mission_lead' };
  }

  await db.transaction(async (tx) => {
    await tx
      .update(assignmentRequestTable)
      .set({ status: decision, respondedAt: new Date(), updatedAt: new Date() })
      .where(eq(assignmentRequestTable.id, requestId));

    if (decision === 'DECLINED') {
      await tx
        .delete(crewCalendarTable)
        .where(eq(crewCalendarTable.requestId, requestId));
    }
  });

  return { ok: true };
};

export interface CalendarEntry {
  week: string;
  missionId: string;
  missionName: string;
  status: AssignmentStatus;
  occupies: boolean;
}

/** One person's booked weeks in a range. Unlisted weeks are free. */
export const calendarFor = async (
  auth: AuthContext,
  userId: string,
  from: Date,
  to: Date,
): Promise<CalendarEntry[]> => {
  const rows = await db
    .select({
      weekStart: crewCalendarTable.weekStart,
      missionId: missionTable.id,
      missionName: missionTable.name,
      status: assignmentRequestTable.status,
      occupies: crewCalendarTable.occupies,
    })
    .from(crewCalendarTable)
    .innerJoin(
      assignmentRequestTable,
      eq(assignmentRequestTable.id, crewCalendarTable.requestId),
    )
    .innerJoin(missionTable, eq(missionTable.id, assignmentRequestTable.missionId))
    .where(
      and(
        eq(crewCalendarTable.userId, userId),
        eq(crewCalendarTable.organizationId, auth.organizationId),
        gte(crewCalendarTable.weekStart, from),
        lte(crewCalendarTable.weekStart, to),
      ),
    )
    .orderBy(asc(crewCalendarTable.weekStart));

  return rows.map((row) => ({
    week: toWeekKey(new Date(row.weekStart)),
    missionId: row.missionId,
    missionName: row.missionName,
    status: row.status,
    occupies: row.occupies,
  }));
};

export interface Candidate {
  userId: string;
  name: string;
  role: UserRole;
  /** Mission weeks this person is already booked on, so unavailable. */
  busyWeeks: string[];
}

/**
 * Everyone in the organization with the mission's weeks they cannot take.
 *
 * This is what a staffing UI needs: the picker has to grey out weeks before the
 * user selects them, rather than surfacing the clash only on submit.
 */
export const candidateAvailability = async (
  auth: AuthContext,
  missionId: string,
): Promise<{ ok: boolean; reason?: AssignFailure; weeks?: string[]; candidates?: Candidate[] }> => {
  const mission = await loadMissionForStaffing(auth, missionId);
  if (!mission) return { ok: false, reason: 'not_found' };
  if (!canEdit(auth, { ...mission, hasLead: false })) {
    return { ok: false, reason: 'forbidden' };
  }

  const weekDates = weeksBetween(mission.startsAt, mission.endsAt);
  const weeks = weekDates.map(toWeekKey);

  const members = await db
    .select({ id: userTable.id, name: userTable.name, role: userTable.role })
    .from(userTable)
    .where(
      and(
        eq(userTable.organizationId, auth.organizationId),
        eq(userTable.status, 'ACTIVE'),
      ),
    )
    .orderBy(asc(userTable.name));

  const busy = await db
    .select({
      userId: crewCalendarTable.userId,
      weekStart: crewCalendarTable.weekStart,
      missionId: assignmentRequestTable.missionId,
    })
    .from(crewCalendarTable)
    .innerJoin(
      assignmentRequestTable,
      eq(assignmentRequestTable.id, crewCalendarTable.requestId),
    )
    .where(
      and(
        eq(crewCalendarTable.organizationId, auth.organizationId),
        eq(crewCalendarTable.occupies, true),
        inArray(crewCalendarTable.weekStart, weekDates),
      ),
    );

  const byUser = new Map<string, string[]>();
  for (const row of busy) {
    // Weeks held on *this* mission are not a conflict with itself.
    if (row.missionId === missionId) continue;
    const list = byUser.get(row.userId) ?? [];
    list.push(toWeekKey(new Date(row.weekStart)));
    byUser.set(row.userId, list);
  }

  return {
    ok: true,
    weeks,
    candidates: members.map((member) => ({
      userId: member.id,
      name: member.name,
      role: member.role,
      busyWeeks: occupiesWeeks(member.role)
        ? (byUser.get(member.id) ?? [])
        : [],
    })),
  };
};
