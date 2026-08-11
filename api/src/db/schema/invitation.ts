import { sql } from "drizzle-orm";
import {
  customType,
  index,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import { organizationTable } from "./organization";
import { userTable } from "./user";

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType: () => "bytea",
});

/** Hours a hand-delivered invite link stays usable. */
export const INVITE_TTL_HOURS = 48;

export const invitationTable = pgTable(
  "invitations",
  {
    id: uuid("id").primaryKey().defaultRandom(),

    // Tenant discriminator. Derivable through `user_id`, but carried here so
    // listing an organization's pending invites needs no join.
    organizationId: varchar("organization_id", { length: 63 })
      .notNull()
      .references(() => organizationTable.id, { onDelete: "cascade" }),

    // The INVITED user this link activates.
    userId: uuid("user_id")
      .notNull()
      .references(() => userTable.id, { onDelete: "cascade" }),

    // SHA-256 of the token. The token itself is returned to the inviter once
    // and never stored, so a database dump yields no usable links.
    tokenHash: bytea("token_hash").notNull(),

    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),

    invitedBy: uuid("invited_by")
      .notNull()
      .references(() => userTable.id),

    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    // Set when a link is regenerated, superseding this row rather than
    // overwriting it — the trail of who invited whom, and how often, survives.
    revokedAt: timestamp("revoked_at", { withTimezone: true }),

    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("invitations_token_hash_uq").on(table.tokenHash),
    // At most one live invitation per user, while accepted and superseded rows
    // remain as history.
    uniqueIndex("invitations_live_uq")
      .on(table.userId)
      .where(sql`${table.acceptedAt} IS NULL AND ${table.revokedAt} IS NULL`),
    index("invitations_org_idx").on(table.organizationId, table.createdAt),
  ],
);

export type Invitation = typeof invitationTable.$inferSelect;
export type NewInvitation = typeof invitationTable.$inferInsert;
