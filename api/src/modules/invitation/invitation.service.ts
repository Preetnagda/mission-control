import { createHash, randomBytes } from 'node:crypto';

import { and, eq, gt, isNull } from 'drizzle-orm';

import {
  permissionsFor,
  type Permission,
  type UserRole,
} from '../../access/permissions';
import { signAccessToken } from '../../access/token';
import { db } from '../../db/client';
import { isUniqueViolation } from '../../db/errors';
import { INVITE_TTL_HOURS, invitationTable } from '../../db/schema/invitation';
import { organizationTable } from '../../db/schema/organization';
import { userTable } from '../../db/schema/user';
import {
  createUser,
  hashPassword,
  EMAIL_UNIQUE_CONSTRAINT,
  type CreatedUser,
} from '../user/user.service';

const APP_URL = process.env.APP_URL ?? 'http://localhost:5173';

/**
 * The token goes in the URL fragment, which browsers never send to a server and
 * never leak through `Referer`. The client reads it from `location.hash` and
 * posts it back.
 */
const inviteUrl = (token: string): string => `${APP_URL}/invite#${token}`;

const hashToken = (token: string): Buffer =>
  createHash('sha256').update(token).digest();

const mintToken = (): { token: string; tokenHash: Buffer } => {
  const token = randomBytes(32).toString('base64url');
  return { token, tokenHash: hashToken(token) };
};

export interface InviteInput {
  /** From the session, never the request body. */
  organizationId: string;
  invitedBy: string;
  name: string;
  /** Lower-cased by the request schema. */
  email: string;
  role: UserRole;
}

export interface InviteSuccess {
  ok: true;
  user: CreatedUser;
  invite: { url: string; expiresAt: Date };
}

export interface InviteFailure {
  ok: false;
  reason: 'email_exists';
}

/**
 * Creates an `INVITED` user with no password, plus the single-use link that
 * activates them. Both rows commit together — an invited user with no live
 * invitation would be a dead account nobody can reach.
 *
 * The raw token is returned exactly once, to the inviter, who passes it on out
 * of band. Only its SHA-256 is stored.
 */
export const invite = async (
  input: InviteInput,
): Promise<InviteSuccess | InviteFailure> => {
  const { token, tokenHash } = mintToken();
  const expiresAt = new Date(Date.now() + INVITE_TTL_HOURS * 60 * 60 * 1000);

  try {
    const user = await db.transaction(async (tx) => {
      const created = await createUser(tx, {
        organizationId: input.organizationId,
        name: input.name,
        email: input.email,
        // Only Directors can invite, and they may grant any role — including
        // DIRECTOR, since approving a mission requires someone other than its
        // author. There is deliberately no rank check here.
        role: input.role,
        // Set when the invitation is accepted.
        passwordHash: null,
        status: 'INVITED',
      });

      await tx.insert(invitationTable).values({
        organizationId: input.organizationId,
        userId: created.id,
        tokenHash,
        expiresAt,
        invitedBy: input.invitedBy,
      });

      return created;
    });

    return { ok: true, user, invite: { url: inviteUrl(token), expiresAt } };
  } catch (error) {
    if (isUniqueViolation(error, EMAIL_UNIQUE_CONSTRAINT)) {
      return { ok: false, reason: 'email_exists' };
    }
    throw error;
  }
};

export interface InvitationPreview {
  name: string;
  email: string;
  role: UserRole;
  organization: { id: string; name: string };
}

/**
 * Details for the setup page. Anyone holding the token sees these, which is the
 * point — they need to know which organization they are joining before choosing
 * a password.
 */
export const lookup = async (
  token: string,
): Promise<InvitationPreview | null> => {
  const [row] = await db
    .select({
      name: userTable.name,
      email: userTable.email,
      role: userTable.role,
      organizationId: organizationTable.id,
      organizationName: organizationTable.name,
    })
    .from(invitationTable)
    .innerJoin(userTable, eq(userTable.id, invitationTable.userId))
    .innerJoin(
      organizationTable,
      eq(organizationTable.id, invitationTable.organizationId),
    )
    .where(
      and(
        eq(invitationTable.tokenHash, hashToken(token)),
        isNull(invitationTable.acceptedAt),
        isNull(invitationTable.revokedAt),
        gt(invitationTable.expiresAt, new Date()),
      ),
    )
    .limit(1);

  if (!row) return null;

  return {
    name: row.name,
    email: row.email,
    role: row.role,
    organization: { id: row.organizationId, name: row.organizationName },
  };
};

export interface AcceptSuccess {
  ok: true;
  token: string;
  user: CreatedUser;
  organization: { id: string; name: string };
  permissions: readonly Permission[];
}

/**
 * Consumes the invitation and sets the password.
 *
 * The conditional `UPDATE` on `invitations` is the mutex: two requests racing
 * the same link both attempt it, exactly one matches a row, and the loser gets
 * zero rows back. Invalid, expired, already used, and superseded all collapse
 * into that same empty result — and into one generic failure, so the endpoint
 * says nothing useful to someone guessing tokens.
 */
export const accept = async (
  token: string,
  password: string,
): Promise<AcceptSuccess | null> => {
  // Outside the transaction: argon2 is intentionally slow.
  const passwordHash = await hashPassword(password);

  return db.transaction(async (tx) => {
    const [claimed] = await tx
      .update(invitationTable)
      .set({ acceptedAt: new Date() })
      .where(
        and(
          eq(invitationTable.tokenHash, hashToken(token)),
          isNull(invitationTable.acceptedAt),
          isNull(invitationTable.revokedAt),
          gt(invitationTable.expiresAt, new Date()),
        ),
      )
      .returning({ userId: invitationTable.userId });

    if (!claimed) return null;

    const [user] = await tx
      .update(userTable)
      .set({ passwordHash, status: 'ACTIVE', updatedAt: new Date() })
      .where(
        and(
          eq(userTable.id, claimed.userId),
          eq(userTable.status, 'INVITED'),
        ),
      )
      .returning({
        id: userTable.id,
        name: userTable.name,
        email: userTable.email,
        role: userTable.role,
        organizationId: userTable.organizationId,
      });

    // The partial unique index allows only one live invitation per user, so a
    // claimed invitation whose user is not INVITED means the two tables have
    // drifted. Throwing rolls the claim back rather than leaving it consumed.
    if (!user) throw new Error('Invitation claimed but user was not INVITED');

    const [organization] = await tx
      .select({ id: organizationTable.id, name: organizationTable.name })
      .from(organizationTable)
      .where(eq(organizationTable.id, user.organizationId))
      .limit(1);

    if (!organization) throw new Error('Invited user has no organization');

    const accessToken = await signAccessToken({
      sub: user.id,
      org: user.organizationId,
      role: user.role,
    });

    return {
      ok: true as const,
      token: accessToken,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
      organization,
      permissions: permissionsFor(user.role),
    };
  });
};
