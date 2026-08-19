import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import { assignmentRequestTable } from "./mission";
import { organizationTable } from "./organization";
import { userTable } from "./user";

/**
 * One row per person per booked week — the crew calendar, and the single source
 * of truth for who is free when.
 *
 * Only booked weeks get rows: **absence means free**. There are no filler rows
 * for unbooked weeks, so the table's contents never depend on when a write
 * happened, and the calendar grid is a `generate_series` left join at read time.
 *
 * The mission is reached through `requestId`, not duplicated here.
 */
export const crewCalendarTable = pgTable(
  "crew_calendar",
  {
    id: uuid("id").primaryKey().defaultRandom(),

    organizationId: varchar("organization_id", { length: 63 })
      .notNull()
      .references(() => organizationTable.id, { onDelete: "cascade" }),

    userId: uuid("user_id")
      .notNull()
      .references(() => userTable.id, { onDelete: "cascade" }),

    // The Monday of the booked week.
    weekStart: date("week_start", { mode: "date" }).notNull(),

    // Declining or withdrawing deletes these rows, which is what frees the week.
    requestId: uuid("request_id")
      .notNull()
      .references(() => assignmentRequestTable.id, { onDelete: "cascade" }),

    /**
     * Whether this booking consumes the person's week.
     *
     * False for Mission Leads, who run several missions at once. Set from the
     * person's role at assignment time and deliberately never re-derived — it
     * records *how they were assigned*, which stays true even if their role
     * changes later.
     */
    occupies: boolean("occupies").notNull(),

    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      "crew_calendar_week_is_monday",
      sql`EXTRACT(ISODOW FROM ${table.weekStart}) = 1`,
    ),
    // Double-booking is impossible rather than merely checked: a crew member
    // cannot hold two occupying rows for the same week. Leads write
    // `occupies = false` and so fall outside this index entirely.
    uniqueIndex("crew_calendar_occupied_week_uq")
      .on(table.userId, table.weekStart)
      .where(sql`${table.occupies}`),
    index("crew_calendar_request_idx").on(table.requestId),
    index("crew_calendar_org_week_idx").on(table.organizationId, table.weekStart),
  ],
);

export type CrewCalendarEntry = typeof crewCalendarTable.$inferSelect;
export type NewCrewCalendarEntry = typeof crewCalendarTable.$inferInsert;
