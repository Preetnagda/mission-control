import { sql } from "drizzle-orm";
import {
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

export const userRole = pgEnum("user_role", [
  "DIRECTOR",
  "MISSION_LEAD",
  "CREW_MEMBER",
]);

export const userStatus = pgEnum("user_status", [
  "INVITED",
  "ACTIVE",
  "SUSPENDED",
]);

export const userTable = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),

    // Tenant discriminator — the organization id, immutable once created.
    // Always resolved from the session, never from client input.
    organizationId: varchar("organization_id", { length: 63 })
      .notNull()
      .references(() => organizationTable.id, { onDelete: "cascade" }),

    email: text("email").notNull(),
    // Null until an invited user accepts and sets a password.
    passwordHash: text("password_hash"),
    name: text("name").notNull(),

    role: userRole("role").notNull(),
    status: userStatus("status").notNull().default("INVITED"),

    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("users_email_lower_uq").on(sql`lower(${table.email})`),
    index("users_org_role_idx").on(table.organizationId, table.role),
  ],
);

export type User = typeof userTable.$inferSelect;
export type NewUser = typeof userTable.$inferInsert;
