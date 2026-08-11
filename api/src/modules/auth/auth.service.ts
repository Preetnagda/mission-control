import argon2 from 'argon2';
import { and, eq, sql } from 'drizzle-orm';

import { permissionsFor, type Permission, type UserRole } from '../../access/permissions';
import { signAccessToken } from '../../access/token';
import { db } from '../../db/client';
import { organizationTable } from '../../db/schema/organization';
import { userTable } from '../../db/schema/user';

export interface LoginInput {
  organizationId: string;
  /** Already lower-cased by the request schema. */
  email: string;
  password: string;
}

export interface LoginSuccess {
  ok: true;
  token: string;
  user: { id: string; name: string; email: string; role: UserRole };
  organization: { id: string; name: string };
  permissions: readonly Permission[];
}

export type LoginFailure = {
  ok: false;
  reason: 'invalid_credentials' | 'account_suspended' | 'organization_suspended';
};

/**
 * Verifying against a throwaway hash when no user matched keeps the response
 * time for "no such account" indistinguishable from "wrong password", so this
 * endpoint cannot be used to enumerate (organization, email) pairs.
 */
let dummyHash: Promise<string> | undefined;
const decoyHash = (): Promise<string> =>
  (dummyHash ??= argon2.hash('decoy', { type: argon2.argon2id }));

const verify = async (hash: string, password: string): Promise<boolean> => {
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
};

export const login = async (
  input: LoginInput,
): Promise<LoginSuccess | LoginFailure> => {
  const [row] = await db
    .select({
      id: userTable.id,
      name: userTable.name,
      email: userTable.email,
      passwordHash: userTable.passwordHash,
      role: userTable.role,
      status: userTable.status,
      organizationId: userTable.organizationId,
      organizationName: organizationTable.name,
      organizationStatus: organizationTable.status,
    })
    .from(userTable)
    .innerJoin(
      organizationTable,
      eq(organizationTable.id, userTable.organizationId),
    )
    .where(
      and(
        eq(userTable.organizationId, input.organizationId),
        sql`lower(${userTable.email}) = ${input.email}`,
      ),
    )
    .limit(1);

  // An invited user has no password hash yet, so they cannot authenticate.
  const passwordMatches = await verify(
    row?.passwordHash ?? (await decoyHash()),
    input.password,
  );

  if (!row || !row.passwordHash || !passwordMatches) {
    return { ok: false, reason: 'invalid_credentials' };
  }

  // Only reachable once the password is proven, so these reveal nothing to an
  // attacker who does not already hold the credential.
  if (row.organizationStatus !== 'ACTIVE') {
    return { ok: false, reason: 'organization_suspended' };
  }
  if (row.status !== 'ACTIVE') {
    return { ok: false, reason: 'account_suspended' };
  }

  const token = await signAccessToken({
    sub: row.id,
    org: row.organizationId,
    role: row.role,
  });

  return {
    ok: true,
    token,
    user: { id: row.id, name: row.name, email: row.email, role: row.role },
    organization: { id: row.organizationId, name: row.organizationName },
    permissions: permissionsFor(row.role),
  };
};
