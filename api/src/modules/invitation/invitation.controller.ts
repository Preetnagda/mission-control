import type { RequestHandler } from 'express';
import { z } from 'zod';

import { TOKEN_TTL_SECONDS } from '../../access/token';
import { userRole } from '../../db/schema/user';
import { validated } from '../../middleware/validate';
import { passwordSchema } from '../user/user.service';
import * as invitationService from './invitation.service';

export const inviteSchema = z.object({
  name: z.string().min(1).max(200),
  email: z
    .email()
    .max(254)
    .transform((value) => value.trim().toLowerCase()),
  role: z.enum(userRole.enumValues),
});

const tokenSchema = z.string().min(1).max(512);

export const lookupSchema = z.object({ token: tokenSchema });

export const acceptSchema = z.object({
  token: tokenSchema,
  password: passwordSchema,
});

/**
 * POST /api/invitations
 *
 * Creates an INVITED user and the single-use link that activates them. The link
 * is returned to the inviter, who passes it on out of band — no mail delivery.
 *
 * 201 → { user, invite: { url, expiresAt } }
 * 400   validation_error | email_exists
 * 401 / 403 via authenticate + requirePermission('member:invite')
 */
export const invite: RequestHandler = async (req, res) => {
  // Guaranteed by `authenticate`, which runs before this handler.
  const auth = req.auth!;
  const body = validated(inviteSchema, req);

  const result = await invitationService.invite({
    // From the session. An inviter cannot name a different tenant.
    organizationId: auth.organizationId,
    invitedBy: auth.userId,
    name: body.name,
    email: body.email,
    role: body.role,
  });

  if (!result.ok) {
    res.status(400).json({ error: result.reason });
    return;
  }

  res.status(201).json({ user: result.user, invite: result.invite });
};

/**
 * POST /api/invitations/lookup
 *
 * Public. Renders the setup page for whoever holds the link.
 *
 * 200 → { name, email, role, organization }
 * 400   validation_error | invalid_invitation
 */
export const lookup: RequestHandler = async (req, res) => {
  const { token } = validated(lookupSchema, req);
  const preview = await invitationService.lookup(token);

  if (!preview) {
    res.status(400).json({ error: 'invalid_invitation' });
    return;
  }

  res.json(preview);
};

/**
 * POST /api/invitations/accept
 *
 * Public. Consumes the link, sets the password, and returns a session token so
 * the new user lands signed in rather than at a login form.
 *
 * 200 → { token, expiresIn, user, organization, permissions }
 * 400   validation_error | invalid_invitation
 */
export const accept: RequestHandler = async (req, res) => {
  const { token, password } = validated(acceptSchema, req);
  const result = await invitationService.accept(token, password);

  if (!result) {
    res.status(400).json({ error: 'invalid_invitation' });
    return;
  }

  res.json({
    token: result.token,
    expiresIn: TOKEN_TTL_SECONDS,
    user: result.user,
    organization: result.organization,
    permissions: result.permissions,
  });
};
