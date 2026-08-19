import { sql } from "drizzle-orm";
import {
  check,
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import { organizationTable } from "./organization";
import { skillTable } from "./skill";
import { userTable } from "./user";

/**
 * DRAFT ──▶ PENDING_APPROVAL ──▶ APPROVED ──▶ ACTIVE ──▶ COMPLETED
 *              │           └──▶ REJECTED ──┐
 *              └───────────────────────────┴──▶ (back to DRAFT)
 *
 * Any state before COMPLETED can go to CANCELLED. APPROVED and ACTIVE are
 * distinct because missions are scheduled: approval happens before the start
 * date, and "signed off" is not the same as "under way".
 */
export const missionStatus = pgEnum("mission_status", [
  "DRAFT",
  "PENDING_APPROVAL",
  "REJECTED",
  "APPROVED",
  "ACTIVE",
  "COMPLETED",
  "CANCELLED",
]);

export const missionTable = pgTable(
  "missions",
  {
    id: uuid("id").primaryKey().defaultRandom(),

    organizationId: varchar("organization_id", { length: 63 })
      .notNull()
      .references(() => organizationTable.id, { onDelete: "cascade" }),

    name: text("name").notNull(),
    description: text("description"),

    status: missionStatus("status").notNull().default("DRAFT"),

    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),

    // Kept rather than derived from an audit trail: "may this person approve
    // it" depends on who wrote it, so the authorship check needs this column.
    createdBy: uuid("created_by")
      .notNull()
      .references(() => userTable.id),

    submittedAt: timestamp("submitted_at", { withTimezone: true }),

    // Null until a Director approves. Never equal to `createdBy` — nobody
    // approves their own mission — but that is a service-layer rule, since the
    // organization can opt into self-approval.
    approvedBy: uuid("approved_by").references(() => userTable.id),
    approvedAt: timestamp("approved_at", { withTimezone: true }),

    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    // Missions occupy whole weeks: Monday through Sunday. The API rejects
    // anything else rather than snapping it, and these back that up.
    check(
      "missions_starts_monday",
      sql`EXTRACT(ISODOW FROM ${table.startsAt} AT TIME ZONE 'UTC') = 1`,
    ),
    check(
      "missions_ends_sunday",
      sql`EXTRACT(ISODOW FROM ${table.endsAt} AT TIME ZONE 'UTC') = 7`,
    ),
    index("missions_org_status_idx").on(table.organizationId, table.status),
    index("missions_org_starts_at_idx").on(table.organizationId, table.startsAt),
    index("missions_created_by_idx").on(table.createdBy),
  ],
);

/**
 * The skills a mission needs. The matcher scores candidates against these rows.
 */
export const missionRequirementTable = pgTable(
  "mission_requirements",
  {
    id: uuid("id").primaryKey().defaultRandom(),

    organizationId: varchar("organization_id", { length: 63 })
      .notNull()
      .references(() => organizationTable.id, { onDelete: "cascade" }),

    missionId: uuid("mission_id")
      .notNull()
      .references(() => missionTable.id, { onDelete: "cascade" }),

    skillId: uuid("skill_id")
      .notNull()
      .references(() => skillTable.id, { onDelete: "restrict" }),

    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    // One row per skill per mission.
    uniqueIndex("mission_requirements_mission_skill_uq").on(
      table.missionId,
      table.skillId,
    ),
    index("mission_requirements_org_idx").on(table.organizationId),
  ],
);

/**
 * PROPOSED is what the matcher and a Mission Lead create; the crew member then
 * accepts or declines. WITHDRAWN is the lead removing someone, kept as a row
 * rather than deleted so the mission's staffing history survives.
 *
 * PROPOSED and ACCEPTED both hold the person's weeks. DECLINED and WITHDRAWN
 * release them — see `crew_calendar`.
 */
export const assignmentStatus = pgEnum("assignment_status", [
  "PROPOSED",
  "ACCEPTED",
  "DECLINED",
  "WITHDRAWN",
]);

export const assignmentRequestTable = pgTable(
  "assignment_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),

    organizationId: varchar("organization_id", { length: 63 })
      .notNull()
      .references(() => organizationTable.id, { onDelete: "cascade" }),

    missionId: uuid("mission_id")
      .notNull()
      .references(() => missionTable.id, { onDelete: "cascade" }),

    userId: uuid("user_id")
      .notNull()
      .references(() => userTable.id, { onDelete: "cascade" }),

    // Which requirement this person is filling. Null when someone is added
    // outside the skill matrix — a lead shadowing a mission, say.
    requirementId: uuid("requirement_id").references(
      () => missionRequirementTable.id,
      { onDelete: "set null" },
    ),

    status: assignmentStatus("status").notNull().default("PROPOSED"),

    assignedBy: uuid("assigned_by")
      .notNull()
      .references(() => userTable.id),

    respondedAt: timestamp("responded_at", { withTimezone: true }),

    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    // At most one *live* request per person per mission. Declines and
    // withdrawals accumulate as history, so a lead can see they already asked
    // someone — and can ask again.
    uniqueIndex("assignment_requests_live_uq")
      .on(table.missionId, table.userId)
      .where(sql`${table.status} IN ('PROPOSED', 'ACCEPTED')`),
    // "What am I assigned to" — the crew member's own view.
    index("assignment_requests_user_idx").on(table.userId, table.status),
    index("assignment_requests_org_idx").on(table.organizationId),
  ],
);

export type Mission = typeof missionTable.$inferSelect;
export type NewMission = typeof missionTable.$inferInsert;
export type MissionRequirement = typeof missionRequirementTable.$inferSelect;
export type NewMissionRequirement =
  typeof missionRequirementTable.$inferInsert;
export type AssignmentRequest = typeof assignmentRequestTable.$inferSelect;
export type NewAssignmentRequest = typeof assignmentRequestTable.$inferInsert;
export type AssignmentStatus = (typeof assignmentStatus.enumValues)[number];
