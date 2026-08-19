import { and, asc, desc, eq, inArray } from 'drizzle-orm';

import type { AuthContext } from '../../access/authenticate';
import { can } from '../../access/permissions';
import { db } from '../../db/client';
import {
  missionAssignmentTable,
  missionRequirementTable,
  missionTable,
} from '../../db/schema/mission';
import { skillTable } from '../../db/schema/skill';
import { userTable } from '../../db/schema/user';
import {
  canTransition,
  isTerminal,
  type MissionStatus,
  transitionTargets,
  type TransitionDenial,
} from './mission.policy';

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
      missionAssignmentTable,
      eq(missionAssignmentTable.missionId, missionTable.id),
    )
    .where(
      and(
        eq(missionTable.organizationId, auth.organizationId),
        eq(missionAssignmentTable.userId, auth.userId),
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
  mission: { status: MissionStatus; createdBy: string },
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
  assignments: {
    userId: string;
    name: string;
    status: string;
    requirementId: string | null;
  }[];
}

/** Whether the caller is on this mission, for `mission:read:assigned`. */
const isAssigned = async (missionId: string, userId: string) => {
  const [row] = await db
    .select({ id: missionAssignmentTable.id })
    .from(missionAssignmentTable)
    .where(
      and(
        eq(missionAssignmentTable.missionId, missionId),
        eq(missionAssignmentTable.userId, userId),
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

  const assignments = await db
    .select({
      userId: userTable.id,
      name: userTable.name,
      status: missionAssignmentTable.status,
      requirementId: missionAssignmentTable.requirementId,
    })
    .from(missionAssignmentTable)
    .innerJoin(userTable, eq(userTable.id, missionAssignmentTable.userId))
    .where(eq(missionAssignmentTable.missionId, id))
    .orderBy(asc(userTable.name));

  return {
    ...mission,
    transitions: availableTransitions(auth, mission),
    requirements,
    assignments,
  };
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

  const denial = canTransition(auth, mission, target);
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
