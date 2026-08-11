import { eq } from 'drizzle-orm';

import { permissionsFor, type Permission } from '../../access/permissions';
import { signAccessToken } from '../../access/token';
import { db } from '../../db/client';
import { organizationTable } from '../../db/schema/organization';
import {
  createUser,
  hashPassword,
  EMAIL_UNIQUE_CONSTRAINT,
  type CreatedUser,
} from '../user/user.service';

/** Matches the `varchar(63)` id column, which is also the DNS label limit. */
export const ORGANIZATION_ID_MAX_LENGTH = 63;
export const ORGANIZATION_ID_MIN_LENGTH = 3;

/**
 * Ids that would collide with routes or hostnames if organizations are ever
 * addressed by subdomain or path prefix.
 */
const RESERVED_ORGANIZATION_IDS = new Set([
  'admin',
  'api',
  'app',
  'assets',
  'auth',
  'billing',
  'blog',
  'dashboard',
  'docs',
  'help',
  'internal',
  'login',
  'logout',
  'mail',
  'new',
  'organization',
  'organizations',
  'public',
  'settings',
  'signup',
  'static',
  'status',
  'support',
  'system',
  'www',
]);

/**
 * Derives the organization id from a display name. Strips diacritics so
 * "Órbital Dynamics" and "Orbital Dynamics" resolve to the same id rather than
 * to two visually indistinguishable tenants.
 */
export const toOrganizationId = (name: string): string =>
  name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, ORGANIZATION_ID_MAX_LENGTH)
    .replace(/-+$/g, '');

export type NameCheck =
  | { organizationId: string; available: true }
  | {
      organizationId: string;
      available: false;
      reason: 'too_short' | 'reserved' | 'taken';
    };

/**
 * Answers whether a display name can become a new organization. A name that is
 * unusable is not a request error — it is a `200` with `available: false`, so a
 * form can show inline feedback while the user types.
 */
export const checkName = async (name: string): Promise<NameCheck> => {
  const organizationId = toOrganizationId(name);

  if (organizationId.length < ORGANIZATION_ID_MIN_LENGTH) {
    return { organizationId, available: false, reason: 'too_short' };
  }
  if (RESERVED_ORGANIZATION_IDS.has(organizationId)) {
    return { organizationId, available: false, reason: 'reserved' };
  }

  const [existing] = await db
    .select({ id: organizationTable.id })
    .from(organizationTable)
    .where(eq(organizationTable.id, organizationId))
    .limit(1);

  return existing
    ? { organizationId, available: false, reason: 'taken' }
    : { organizationId, available: true };
};

const ORGANIZATION_PK_CONSTRAINT = 'organizations_pkey';

const isUniqueViolation = (error: unknown, constraint: string): boolean => {
  if (typeof error !== 'object' || error === null) return false;
  const { code, constraint: violated } = error as {
    code?: string;
    constraint?: string;
  };
  return code === '23505' && violated === constraint;
};

export interface CreateOrganizationInput {
  organizationName: string;
  director: {
    name: string;
    /** Lower-cased by the request schema. */
    email: string;
    password: string;
  };
}

export interface CreateOrganizationSuccess {
  ok: true;
  token: string;
  user: CreatedUser;
  organization: { id: string; name: string };
  permissions: readonly Permission[];
}

export interface CreateOrganizationFailure {
  ok: false;
  organizationId: string;
  reason: 'too_short' | 'reserved' | 'taken' | 'email_exists';
}

/**
 * Creates an organization and its first Director in a single transaction. An
 * organization with no Director would be unreachable — nobody could sign in to
 * invite anyone — so the two rows commit together or not at all.
 *
 * `checkName` is advisory: it produces the specific failure reasons, but two
 * concurrent requests for the same name will both pass it. The primary key is
 * the real guard, so the unique violation is caught rather than prevented.
 */
export const createOrganization = async (
  input: CreateOrganizationInput,
): Promise<CreateOrganizationSuccess | CreateOrganizationFailure> => {
  const check = await checkName(input.organizationName);
  if (!check.available) {
    return {
      ok: false,
      organizationId: check.organizationId,
      reason: check.reason,
    };
  }

  const { organizationId } = check;

  // Outside the transaction: argon2 is intentionally slow.
  const passwordHash = await hashPassword(input.director.password);

  try {
    return await db.transaction(async (tx) => {
      const [organization] = await tx
        .insert(organizationTable)
        .values({ id: organizationId, name: input.organizationName.trim() })
        .returning({ id: organizationTable.id, name: organizationTable.name });

      if (!organization) throw new Error('Organization insert returned no row');

      const user = await createUser(tx, {
        organizationId,
        name: input.director.name,
        email: input.director.email,
        // The founding user is always a Director. Never read this from input.
        role: 'DIRECTOR',
        passwordHash,
        // They chose their own password, so they are active immediately.
        status: 'ACTIVE',
      });

      const token = await signAccessToken({
        sub: user.id,
        org: organization.id,
        role: user.role,
      });

      return {
        ok: true as const,
        token,
        user,
        organization,
        permissions: permissionsFor(user.role),
      };
    });
  } catch (error) {
    if (isUniqueViolation(error, ORGANIZATION_PK_CONSTRAINT)) {
      return { ok: false, organizationId, reason: 'taken' };
    }
    if (isUniqueViolation(error, EMAIL_UNIQUE_CONSTRAINT)) {
      return { ok: false, organizationId, reason: 'email_exists' };
    }
    throw error;
  }
};
