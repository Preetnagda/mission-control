import { pgEnum, pgTable, text, timestamp, varchar } from "drizzle-orm/pg-core";

export const organizationStatus = pgEnum("organization_status", [
  "ACTIVE",
  "SUSPENDED",
]);

export const organizationTable = pgTable("organizations", {
  // Derived from the name at creation, immutable thereafter.
  // This is the tenant id used everywhere.
  id: varchar("id", { length: 63 }).primaryKey(),

  name: text("name").notNull(),
  status: organizationStatus("status").notNull().default("ACTIVE"),

  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export type Organization = typeof organizationTable.$inferSelect;
export type NewOrganization = typeof organizationTable.$inferInsert;
