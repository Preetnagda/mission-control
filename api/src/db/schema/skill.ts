import { sql } from "drizzle-orm";
import {
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import { organizationTable } from "./organization";

export const skillTable = pgTable(
  "skills",
  {
    id: uuid("id").primaryKey().defaultRandom(),

    // Each organization defines its own taxonomy — "EVA Operations" in one org
    // is unrelated to a skill of the same name in another.
    organizationId: varchar("organization_id", { length: 63 })
      .notNull()
      .references(() => organizationTable.id, { onDelete: "cascade" }),

    name: text("name").notNull(),

    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("skills_org_name_lower_uq").on(
      table.organizationId,
      sql`lower(${table.name})`,
    ),
  ],
);

export type Skill = typeof skillTable.$inferSelect;
export type NewSkill = typeof skillTable.$inferInsert;
