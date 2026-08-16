import { and, asc, eq } from 'drizzle-orm';

import { db } from '../../db/client';
import { skillTable } from '../../db/schema/skill';
import { userTable } from '../../db/schema/user';
import {
  userSkillTable,
  type competencyLevel,
} from '../../db/schema/userSkill';

export type CompetencyLevel = (typeof competencyLevel.enumValues)[number];

export interface UserSkillEntry {
  skillId: string;
  name: string;
  competency: CompetencyLevel;
  approvedBy: string | null;
  updatedAt: Date;
}

/**
 * One person's declared skills, joined to the taxonomy for display names.
 * `approvedBy` is null while the claim is unvouched.
 */
export const listForUser = (
  organizationId: string,
  userId: string,
): Promise<UserSkillEntry[]> =>
  db
    .select({
      skillId: skillTable.id,
      name: skillTable.name,
      competency: userSkillTable.competency,
      approvedBy: userSkillTable.approvedBy,
      updatedAt: userSkillTable.updatedAt,
    })
    .from(userSkillTable)
    .innerJoin(skillTable, eq(skillTable.id, userSkillTable.skillId))
    .where(
      and(
        eq(userSkillTable.organizationId, organizationId),
        eq(userSkillTable.userId, userId),
      ),
    )
    .orderBy(asc(skillTable.name));

/** Whether a user exists inside this organization. */
const userInOrganization = async (
  organizationId: string,
  userId: string,
): Promise<boolean> => {
  const [row] = await db
    .select({ id: userTable.id })
    .from(userTable)
    .where(
      and(
        eq(userTable.id, userId),
        eq(userTable.organizationId, organizationId),
      ),
    )
    .limit(1);

  return row !== undefined;
};

export type UpsertResult =
  | { ok: true; entry: UserSkillEntry }
  | { ok: false; reason: 'skill_not_found' };

/**
 * Declares or re-declares the caller's own competency in a skill.
 *
 * Two things worth noting:
 *  - The skill is looked up scoped to the organization, so a skill id belonging
 *    to another tenant is indistinguishable from one that does not exist. The
 *    foreign key alone would not catch this — it does not know about tenants.
 *  - Re-declaring clears `approvedBy`. An approval vouches for a specific level,
 *    so someone promoting themselves from BEGINNER to EXPERT must be vouched for
 *    again rather than inheriting the old sign-off.
 */
export const upsertOwn = async (
  organizationId: string,
  userId: string,
  skillId: string,
  competency: CompetencyLevel,
): Promise<UpsertResult> => {
  const [skill] = await db
    .select({ id: skillTable.id, name: skillTable.name })
    .from(skillTable)
    .where(
      and(
        eq(skillTable.id, skillId),
        eq(skillTable.organizationId, organizationId),
      ),
    )
    .limit(1);

  if (!skill) return { ok: false, reason: 'skill_not_found' };

  const [row] = await db
    .insert(userSkillTable)
    .values({ organizationId, userId, skillId, competency })
    .onConflictDoUpdate({
      target: [userSkillTable.userId, userSkillTable.skillId],
      set: { competency, approvedBy: null, updatedAt: new Date() },
    })
    .returning({
      competency: userSkillTable.competency,
      approvedBy: userSkillTable.approvedBy,
      updatedAt: userSkillTable.updatedAt,
    });

  if (!row) throw new Error('User skill upsert returned no row');

  return {
    ok: true,
    entry: { skillId: skill.id, name: skill.name, ...row },
  };
};

/** Removes the caller's own claim. False when they had not declared it. */
export const removeOwn = async (
  organizationId: string,
  userId: string,
  skillId: string,
): Promise<boolean> => {
  const deleted = await db
    .delete(userSkillTable)
    .where(
      and(
        eq(userSkillTable.organizationId, organizationId),
        eq(userSkillTable.userId, userId),
        eq(userSkillTable.skillId, skillId),
      ),
    )
    .returning({ id: userSkillTable.id });

  return deleted.length > 0;
};

export type ApproveResult =
  | { ok: true; entry: UserSkillEntry }
  | { ok: false; reason: 'not_found' | 'self_approval' };

/**
 * Vouches for someone else's claim at its current level.
 *
 * Nobody signs off their own competency, mirroring the rule that nobody
 * approves a mission they authored — an unverifiable self-assessment is exactly
 * what approval exists to filter out.
 */
export const approve = async (
  organizationId: string,
  approverId: string,
  userId: string,
  skillId: string,
): Promise<ApproveResult> => {
  if (approverId === userId) return { ok: false, reason: 'self_approval' };

  const [row] = await db
    .update(userSkillTable)
    .set({ approvedBy: approverId, updatedAt: new Date() })
    .where(
      and(
        eq(userSkillTable.organizationId, organizationId),
        eq(userSkillTable.userId, userId),
        eq(userSkillTable.skillId, skillId),
      ),
    )
    .returning({
      skillId: userSkillTable.skillId,
      competency: userSkillTable.competency,
      approvedBy: userSkillTable.approvedBy,
      updatedAt: userSkillTable.updatedAt,
    });

  if (!row) return { ok: false, reason: 'not_found' };

  const [skill] = await db
    .select({ name: skillTable.name })
    .from(skillTable)
    .where(eq(skillTable.id, row.skillId))
    .limit(1);

  return { ok: true, entry: { ...row, name: skill?.name ?? '' } };
};

export { userInOrganization };
