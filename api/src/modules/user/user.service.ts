import argon2 from 'argon2';
import { asc, eq } from 'drizzle-orm';
import { z } from 'zod';

import type { UserRole } from '../../access/permissions';
import { db, type Executor } from '../../db/client';
import { userTable, type userStatus } from '../../db/schema/user';

export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 512;

/**
 * Length floor rather than composition rules — mandating symbols and digits
 * pushes people toward predictable substitutions without adding real entropy.
 */
export const passwordSchema = z
  .string()
  .min(
    PASSWORD_MIN_LENGTH,
    `Password must be at least ${PASSWORD_MIN_LENGTH} characters`,
  )
  .max(PASSWORD_MAX_LENGTH);

/** Name of the index a duplicate email violates, for mapping PG error 23505. */
export const EMAIL_UNIQUE_CONSTRAINT = 'users_email_lower_uq';

export type UserStatus = (typeof userStatus.enumValues)[number];

/**
 * Deliberately separate from `createUser`: argon2 takes ~100ms by design, so
 * callers hash before opening a transaction rather than holding a pooled
 * connection idle for the duration.
 */
export const hashPassword = (password: string): Promise<string> =>
  argon2.hash(password, { type: argon2.argon2id });

export interface CreateUserInput {
  organizationId: string;
  name: string;
  /** Lower-cased by the request schema. */
  email: string;
  role: UserRole;
  /** Null for an invited user who has not chosen one yet. */
  passwordHash: string | null;
  status: UserStatus;
}

export interface CreatedUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}

/**
 * Takes an executor rather than importing `db`, so the caller owns the
 * transaction boundary — creating an organization commits its first Director
 * in the same transaction as the organization itself.
 */
export const createUser = async (
  executor: Executor,
  input: CreateUserInput,
): Promise<CreatedUser> => {
  const [created] = await executor
    .insert(userTable)
    .values({
      organizationId: input.organizationId,
      name: input.name,
      email: input.email,
      role: input.role,
      passwordHash: input.passwordHash,
      status: input.status,
    })
    .returning({
      id: userTable.id,
      name: userTable.name,
      email: userTable.email,
      role: userTable.role,
    });

  if (!created) throw new Error('User insert returned no row');
  return created;
};

export interface OrganizationUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  lastLoginAt: Date | null;
  createdAt: Date;
}

/**
 * Every user in one organization. Scoped by `organizationId`, which the caller
 * must take from the session — there is no code path that lists across tenants.
 *
 * The projection is explicit so `password_hash` cannot reach a response by
 * someone later adding a column to the table.
 */
export const listByOrganization = (
  organizationId: string,
): Promise<OrganizationUser[]> =>
  db
    .select({
      id: userTable.id,
      name: userTable.name,
      email: userTable.email,
      role: userTable.role,
      status: userTable.status,
      lastLoginAt: userTable.lastLoginAt,
      createdAt: userTable.createdAt,
    })
    .from(userTable)
    .where(eq(userTable.organizationId, organizationId))
    .orderBy(asc(userTable.name));
