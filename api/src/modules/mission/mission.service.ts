import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';

import type { AuthContext } from '../../access/authenticate';
import { can, type UserRole } from '../../access/permissions';
import { db } from '../../db/client';
import {
  assignmentRequestTable,
  missionRequirementTable,
  missionTable,
  type AssignmentStatus,
} from '../../db/schema/mission';
import { crewCalendarTable } from '../../db/schema/crewCalendar';
import { skillTable } from '../../db/schema/skill';
import { userTable } from '../../db/schema/user';
import { toWeekKey, weeksBetween } from '../../lib/week';
import {
  canEdit,
  canTransition,
  isTerminal,
  type MissionForPolicy,
  type MissionStatus,
  transitionTargets,
  type TransitionDenial,
} from './mission.policy';

/** A request that still holds the person's weeks. */
export const LIVE_STATUSES = ['PROPOSED', 'ACCEPTED'] as const;

export interface CreateMissionInput {
  name: string;
  description?: string | undefined;
  startsAt: Date;
  endsAt: Date;
  /** Skills the mission requires. May be empty and added later. */
  skillIds: string[];
}

export interface MissionSummary {
  id: string;
  name: string;
  status: MissionStatus;
  startsAt: Date;
  endsAt: Date;
  createdBy: string;
  createdByName: string;
  createdAt: Date;
}

const summaryColumns = {
  id: missionTable.id,
  name: missionTable.name,
  status: missionTable.status,
  startsAt: missionTable.startsAt,
  endsAt: missionTable.endsAt,
  createdBy: missionTable.createdBy,
  createdByName: userTable.name,
  createdAt: missionTable.createdAt,
};

export type CreateResult =
  | { ok: true; missionId: string }
  | { ok: false; reason: 'skill_not_found' };

/**
 * Creates a mission in DRAFT together with its skill requirements.
 *
 * Skill ids are checked against the caller's organization first: a foreign key
 * would accept an id from another tenant, since it knows nothing about
 * organizations.
 */
export const create = async (
  auth: AuthContext,
  input: CreateMissionInput,
): Promise<CreateResult> => {
  const skillIds = [...new Set(input.skillIds)];

  if (skillIds.length > 0) {
    const found = await db
      .select({ id: skillTable.id })
      .from(skillTable)
      .where(
        and(
          eq(skillTable.organizationId, auth.organizationId),
          inArray(skillTable.id, skillIds),
        ),
      );

    if (found.length !== skillIds.length) {
      return { ok: false, reason: 'skill_not_found' };
    }
  }

  const missionId = await db.transaction(async (tx) => {
    const [mission] = await tx
      .insert(missionTable)
      .values({
        organizationId: auth.organizationId,
        name: input.name,
        description: input.description ?? null,
        startsAt: input.startsAt,
        endsAt: input.endsAt,
        createdBy: auth.userId,
      })
      .returning({ id: missionTable.id });

    if (!mission) throw new Error('Mission insert returned no row');

    if (skillIds.length > 0) {
      await tx.insert(missionRequirementTable).values(
        skillIds.map((skillId) => ({
          organizationId: auth.organizationId,
          missionId: mission.id,
          skillId,
        })),
      );
    }

    return mission.id;
  });

  return { ok: true, missionId };
};

/**
 * Missions the caller may see.
 *
 * `mission:read:any` returns the whole organization. Everyone else falls back
 * to `mission:read:assigned`, which joins through assignments so a crew member
 * only ever sees missions they are actually on — a row-level rule the
 * permission check cannot express on its own.
 */
export const list = (auth: AuthContext): Promise<MissionSummary[]> => {
  const base = db
    .select(summaryColumns)
    .from(missionTable)
    .innerJoin(userTable, eq(userTable.id, missionTable.createdBy));

  if (can(auth.role, 'mission:read:any')) {
    return base
      .where(eq(missionTable.organizationId, auth.organizationId))
      .orderBy(desc(missionTable.startsAt));
  }

  return base
    .innerJoin(
      assignmentRequestTable,
      eq(assignmentRequestTable.missionId, missionTable.id),
    )
    .where(
      and(
        eq(missionTable.organizationId, auth.organizationId),
        eq(assignmentRequestTable.userId, auth.userId),
        // Someone who declined or was withdrawn stops seeing the mission.
        inArray(assignmentRequestTable.status, [...LIVE_STATUSES]),
      ),
    )
    .orderBy(desc(missionTable.startsAt));
};

export interface MissionTransition {
  /** The status this move leads to. */
  to: MissionStatus;
  /** Nothing follows this status, so the UI should confirm before sending it. */
  terminal: boolean;
}

/**
 * Every move this caller may make on this mission right now.
 *
 * The lifecycle table gives the candidates and `canTransition` filters them,
 * so the answer cannot drift from what `updateStatus` will actually accept —
 * the same predicate decides both.
 *
 * Note this takes the whole `AuthContext` and the mission, not just a role: a
 * Mission Lead holds `mission:update:own`, and a Director may not approve what
 * they authored, so who wrote the mission is part of the answer.
 */
export const availableTransitions = (
  auth: AuthContext,
  mission: MissionForPolicy,
): MissionTransition[] =>
  transitionTargets(mission.status)
    .filter((to) => canTransition(auth, mission, to) === null)
    .map((to) => ({ to, terminal: isTerminal(to) }));

export interface MissionDetail extends MissionSummary {
  description: string | null;
  submittedAt: Date | null;
  approvedBy: string | null;
  approvedAt: Date | null;
  updatedAt: Date;
  /** What the *calling* user may do next — see `availableTransitions`. */
  transitions: MissionTransition[];
  requirements: { skillId: string; name: string }[];
  assignments: MissionCrewMember[];
}

export interface MissionCrewMember {
  userId: string;
  name: string;
  role: UserRole;
  status: AssignmentStatus;
  requirementId: string | null;
  /** Mondays, `YYYY-MM-DD`. The weeks this person is booked for. */
  weeks: string[];
}

/**
 * Whether anyone with the MISSION_LEAD role holds a live request on a mission.
 * The lifecycle gate depends on it, so `getById` pays for it on every read —
 * otherwise the UI would offer a Submit button that immediately fails.
 */
export const hasMissionLead = async (missionId: string): Promise<boolean> => {
  const [row] = await db
    .select({ id: assignmentRequestTable.id })
    .from(assignmentRequestTable)
    .innerJoin(userTable, eq(userTable.id, assignmentRequestTable.userId))
    .where(
      and(
        eq(assignmentRequestTable.missionId, missionId),
        eq(userTable.role, 'MISSION_LEAD'),
        inArray(assignmentRequestTable.status, [...LIVE_STATUSES]),
      ),
    )
    .limit(1);

  return row !== undefined;
};

/** Whether the caller is on this mission, for `mission:read:assigned`. */
const isAssigned = async (missionId: string, userId: string) => {
  const [row] = await db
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

  return row !== undefined;
};

export const getById = async (
  auth: AuthContext,
  id: string,
): Promise<MissionDetail | null> => {
  const [mission] = await db
    .select({
      ...summaryColumns,
      description: missionTable.description,
      submittedAt: missionTable.submittedAt,
      approvedBy: missionTable.approvedBy,
      approvedAt: missionTable.approvedAt,
      updatedAt: missionTable.updatedAt,
    })
    .from(missionTable)
    .innerJoin(userTable, eq(userTable.id, missionTable.createdBy))
    .where(
      and(
        eq(missionTable.id, id),
        eq(missionTable.organizationId, auth.organizationId),
      ),
    )
    .limit(1);

  if (!mission) return null;

  // A crew member who is not on this mission is told it does not exist, rather
  // than that it exists and is none of their business.
  if (
    !can(auth.role, 'mission:read:any') &&
    !(await isAssigned(id, auth.userId))
  ) {
    return null;
  }

  const requirements = await db
    .select({ skillId: skillTable.id, name: skillTable.name })
    .from(missionRequirementTable)
    .innerJoin(skillTable, eq(skillTable.id, missionRequirementTable.skillId))
    .where(eq(missionRequirementTable.missionId, id))
    .orderBy(asc(skillTable.name));

  // Weeks are aggregated in SQL rather than fetched per person: a mission with
  // twenty crew would otherwise be twenty extra round trips.
  const assignments = await db
    .select({
      userId: userTable.id,
      name: userTable.name,
      role: userTable.role,
      status: assignmentRequestTable.status,
      requirementId: assignmentRequestTable.requirementId,
      // Aggregated as text: node-postgres has no parser for an aggregated
      // date[] built inside a raw expression, and hands back the literal
      // '{2026-08-17,...}' string instead of an array.
      weeks: sql<string[]>`coalesce(
        array_agg(
          to_char(${crewCalendarTable.weekStart}, 'YYYY-MM-DD')
          ORDER BY ${crewCalendarTable.weekStart}
        ) FILTER (WHERE ${crewCalendarTable.weekStart} IS NOT NULL),
        '{}'
      )`.as('weeks'),
    })
    .from(assignmentRequestTable)
    .innerJoin(userTable, eq(userTable.id, assignmentRequestTable.userId))
    .leftJoin(
      crewCalendarTable,
      eq(crewCalendarTable.requestId, assignmentRequestTable.id),
    )
    .where(eq(assignmentRequestTable.missionId, id))
    .groupBy(
      userTable.id,
      userTable.name,
      userTable.role,
      assignmentRequestTable.id,
    )
    .orderBy(asc(userTable.name));

  const hasLead = await hasMissionLead(id);

  return {
    ...mission,
    transitions: availableTransitions(auth, { ...mission, hasLead }),
    requirements,
    assignments,
  };
};

export interface UpdateMissionInput extends CreateMissionInput {}

export type UpdateResult =
  | { ok: true; mission: MissionDetail }
  | {
      ok: false;
      reason:
        | 'not_found'
        | 'forbidden'
        | 'skill_not_found'
        | 'mission_not_editable'
        | 'weeks_outside_mission';
      detail?: Record<string, unknown>;
    };

/** Only these two can be edited; anything approved is frozen but for status. */
const EDITABLE_STATUSES: readonly MissionStatus[] = ['DRAFT', 'REJECTED'];

/**
 * Edits a mission's name, dates and requirements.
 *
 * Moving the dates can strand an existing booking outside the mission's own
 * window. Rather than silently truncating someone's weeks, the edit is refused
 * and the affected people are named — losing a booking should be a decision,
 * not a side effect.
 */
export const update = async (
  auth: AuthContext,
  id: string,
  input: UpdateMissionInput,
): Promise<UpdateResult> => {
  const [mission] = await db
    .select({
      status: missionTable.status,
      createdBy: missionTable.createdBy,
    })
    .from(missionTable)
    .where(
      and(
        eq(missionTable.id, id),
        eq(missionTable.organizationId, auth.organizationId),
      ),
    )
    .limit(1);

  if (!mission) return { ok: false, reason: 'not_found' };
  if (!canEdit(auth, { ...mission, hasLead: false })) {
    return { ok: false, reason: 'forbidden' };
  }
  if (!EDITABLE_STATUSES.includes(mission.status)) {
    return { ok: false, reason: 'mission_not_editable' };
  }

  const skillIds = [...new Set(input.skillIds)];
  if (skillIds.length > 0) {
    const found = await db
      .select({ id: skillTable.id })
      .from(skillTable)
      .where(
        and(
          eq(skillTable.organizationId, auth.organizationId),
          inArray(skillTable.id, skillIds),
        ),
      );
    if (found.length !== skillIds.length) {
      return { ok: false, reason: 'skill_not_found' };
    }
  }

  const allowed = new Set(
    weeksBetween(input.startsAt, input.endsAt).map(toWeekKey),
  );

  const booked = await db
    .select({
      name: userTable.name,
      weekStart: crewCalendarTable.weekStart,
    })
    .from(crewCalendarTable)
    .innerJoin(
      assignmentRequestTable,
      eq(assignmentRequestTable.id, crewCalendarTable.requestId),
    )
    .innerJoin(userTable, eq(userTable.id, crewCalendarTable.userId))
    .where(
      and(
        eq(assignmentRequestTable.missionId, id),
        inArray(assignmentRequestTable.status, [...LIVE_STATUSES]),
      ),
    );

  const stranded = booked.filter(
    (row) => !allowed.has(toWeekKey(new Date(row.weekStart))),
  );

  if (stranded.length > 0) {
    return {
      ok: false,
      reason: 'weeks_outside_mission',
      detail: {
        stranded: stranded.map((row) => ({
          name: row.name,
          week: toWeekKey(new Date(row.weekStart)),
        })),
      },
    };
  }

  await db.transaction(async (tx) => {
    await tx
      .update(missionTable)
      .set({
        name: input.name,
        description: input.description ?? null,
        startsAt: input.startsAt,
        endsAt: input.endsAt,
        updatedAt: new Date(),
      })
      .where(eq(missionTable.id, id));

    await tx
      .delete(missionRequirementTable)
      .where(eq(missionRequirementTable.missionId, id));

    if (skillIds.length > 0) {
      await tx.insert(missionRequirementTable).values(
        skillIds.map((skillId) => ({
          organizationId: auth.organizationId,
          missionId: id,
          skillId,
        })),
      );
    }
  });

  const detail = await getById(auth, id);
  if (!detail) throw new Error('Mission vanished after update');

  return { ok: true, mission: detail };
};

export type StatusResult =
  | { ok: true; mission: MissionDetail }
  | { ok: false; reason: TransitionDenial | 'not_found' };

/**
 * Side effects that belong to a transition rather than to the caller.
 *
 * Returning to DRAFT clears the submission and approval trail: a mission that
 * goes back for edits must be re-submitted and re-approved, and leaving a stale
 * `approvedBy` would make it look signed off when it is not.
 */
const transitionFields = (auth: AuthContext, target: MissionStatus) => {
  const now = new Date();

  switch (target) {
    case 'PENDING_APPROVAL':
      return { status: target, submittedAt: now, updatedAt: now };
    case 'APPROVED':
      return {
        status: target,
        approvedBy: auth.userId,
        approvedAt: now,
        updatedAt: now,
      };
    case 'DRAFT':
      return {
        status: target,
        submittedAt: null,
        approvedBy: null,
        approvedAt: null,
        updatedAt: now,
      };
    default:
      return { status: target, updatedAt: now };
  }
};

export const updateStatus = async (
  auth: AuthContext,
  id: string,
  target: MissionStatus,
): Promise<StatusResult> => {
  const [mission] = await db
    .select({
      status: missionTable.status,
      createdBy: missionTable.createdBy,
    })
    .from(missionTable)
    .where(
      and(
        eq(missionTable.id, id),
        eq(missionTable.organizationId, auth.organizationId),
      ),
    )
    .limit(1);

  if (!mission) return { ok: false, reason: 'not_found' };

  const denial = canTransition(
    auth,
    { ...mission, hasLead: await hasMissionLead(id) },
    target,
  );
  if (denial) return { ok: false, reason: denial };

  // The status predicate makes this a compare-and-set: if another request moved
  // the mission between the read above and here, zero rows update and the
  // caller is told to look again rather than silently overwriting.
  const updated = await db
    .update(missionTable)
    .set(transitionFields(auth, target))
    .where(
      and(
        eq(missionTable.id, id),
        eq(missionTable.organizationId, auth.organizationId),
        eq(missionTable.status, mission.status),
      ),
    )
    .returning({ id: missionTable.id });

  if (updated.length === 0) return { ok: false, reason: 'invalid_transition' };

  const detail = await getById(auth, id);
  if (!detail) throw new Error('Mission vanished after status update');

  return { ok: true, mission: detail };
};
