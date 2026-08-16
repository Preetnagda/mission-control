import {
  index,
  pgEnum,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import { organizationTable } from "./organization";
import { skillTable } from "./skill";
import { userTable } from "./user";

/**
 * Declared in ascending order, which is also how Postgres compares enum values —
 * so the matcher can filter with `competency >= 'INTERMEDIATE'` and sort by it
 * directly in SQL rather than mapping levels in application code.
 */
export const competencyLevel = pgEnum("competency_level", [
  "BEGINNER",
  "INTERMEDIATE",
  "EXPERT",
]);

/**
 * A crew member's claim to a skill, and whether anyone has vouched for it.
 *
 * Crew maintain their own profiles, so rows start unvouched: `approvedBy` is
 * what separates a self-declared skill from one the organization stands behind,
 * and the matcher can weigh the two differently.
 */
export const userSkillTable = pgTable(
  "user_skills",
  {
    id: uuid("id").primaryKey().defaultRandom(),

    organizationId: varchar("organization_id", { length: 63 })
      .notNull()
      .references(() => organizationTable.id, { onDelete: "cascade" }),

    userId: uuid("user_id")
      .notNull()
      .references(() => userTable.id, { onDelete: "cascade" }),

    skillId: uuid("skill_id")
      .notNull()
      .references(() => skillTable.id, { onDelete: "cascade" }),

    competency: competencyLevel("competency").notNull(),

    // Who vouched for this claim. Null means unapproved — there is no separate
    // boolean, so the two cannot disagree.
    approvedBy: uuid("approved_by").references(() => userTable.id),

    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    // One claim per skill per person — update the row rather than adding another.
    uniqueIndex("user_skills_user_skill_uq").on(table.userId, table.skillId),
    // "Who in this organization has this skill" — the matcher's main lookup.
    index("user_skills_org_skill_idx").on(table.organizationId, table.skillId),
  ],
);

export type UserSkill = typeof userSkillTable.$inferSelect;
export type NewUserSkill = typeof userSkillTable.$inferInsert;
