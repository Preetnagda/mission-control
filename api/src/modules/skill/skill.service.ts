import { and, asc, eq } from 'drizzle-orm';

import { db } from '../../db/client';
import { isForeignKeyViolation, isUniqueViolation } from '../../db/errors';
import { skillTable } from '../../db/schema/skill';

const NAME_UNIQUE_CONSTRAINT = 'skills_org_name_lower_uq';

export interface SkillSummary {
  id: string;
  name: string;
  createdAt: Date;
}

const columns = {
  id: skillTable.id,
  name: skillTable.name,
  createdAt: skillTable.createdAt,
};

/**
 * Every skill in one organization. Scoped by `organizationId`, which the caller
 * takes from the session — taxonomies are per-tenant and never shared.
 */
export const list = (organizationId: string): Promise<SkillSummary[]> =>
  db
    .select(columns)
    .from(skillTable)
    .where(eq(skillTable.organizationId, organizationId))
    .orderBy(asc(skillTable.name));

export type CreateResult =
  | { ok: true; skill: SkillSummary }
  | { ok: false; reason: 'skill_exists' };

/**
 * Names are unique per organization, case-insensitively. The unique index is
 * the guard rather than a pre-check, so two concurrent creates cannot both win.
 */
export const create = async (
  organizationId: string,
  name: string,
): Promise<CreateResult> => {
  try {
    const [skill] = await db
      .insert(skillTable)
      .values({ organizationId, name })
      .returning(columns);

    if (!skill) throw new Error('Skill insert returned no row');
    return { ok: true, skill };
  } catch (error) {
    if (isUniqueViolation(error, NAME_UNIQUE_CONSTRAINT)) {
      return { ok: false, reason: 'skill_exists' };
    }
    throw error;
  }
};

export type RemoveResult = 'deleted' | 'not_found' | 'in_use';

/**
 * The `organizationId` predicate is what makes a skill from another tenant
 * indistinguishable from one that does not exist — the caller gets `not_found`
 * either way, never a hint that the id is real.
 *
 * `mission_requirements.skill_id` is `ON DELETE RESTRICT`, so a skill some
 * mission still requires cannot be removed out from under it.
 */
export const remove = async (
  organizationId: string,
  id: string,
): Promise<RemoveResult> => {
  try {
    const deleted = await db
      .delete(skillTable)
      .where(
        and(eq(skillTable.id, id), eq(skillTable.organizationId, organizationId)),
      )
      .returning({ id: skillTable.id });

    return deleted.length > 0 ? 'deleted' : 'not_found';
  } catch (error) {
    if (isForeignKeyViolation(error)) return 'in_use';
    throw error;
  }
};
