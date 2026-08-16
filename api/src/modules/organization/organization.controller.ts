import type { RequestHandler } from 'express';
import { z } from 'zod';

import { TOKEN_TTL_SECONDS } from '../../access/token';
import { validated } from '../../middleware/validate';
import { passwordSchema } from '../user/user.service';
import * as organizationService from './organization.service';

export const checkNameSchema = z.object({
  name: z.string().min(1).max(100),
});

export const createOrganizationSchema = z.object({
  organizationName: z.string().min(1).max(100),
  director: z.object({
    name: z.string().min(1).max(200),
    email: z
      .email()
      .max(254)
      .transform((value) => value.trim().toLowerCase()),
    password: passwordSchema,
  }),
});

/**
 * GET /api/organizations/check-name?name=Orbital%20Dynamics
 *
 * 200 → { name, organizationId, available, reason? }
 *       `available: false` carries `reason`: too_short | reserved | taken.
 * 400   validation_error — the query itself was malformed
 *
 * Unauthenticated, since it runs during signup. That makes it an existence
 * oracle for organization ids, so it needs a rate limit.
 */
export const checkName: RequestHandler = async (req, res) => {
  const { name } = validated(checkNameSchema, req, 'query');
  const result = await organizationService.checkName(name);

  res.json({ name, ...result });
};

/**
 * POST /api/organizations
 *
 * Creates an organization together with its first Director, and returns a token
 * so signup does not bounce the user to a login form.
 *
 * 201 → { token, expiresIn, user, organization, permissions }
 * 400   validation_error
 * 400   too_short | reserved | taken | email_exists
 *
 * Unauthenticated and open, so it needs a rate limit.
 */
export const createOrganization: RequestHandler = async (req, res) => {
  const result = await organizationService.createOrganization(
    validated(createOrganizationSchema, req),
  );

  if (!result.ok) {
    res
      .status(400)
      .json({ error: result.reason, organizationId: result.organizationId });
    return;
  }

  res.status(201).json({
    token: result.token,
    expiresIn: TOKEN_TTL_SECONDS,
    user: result.user,
    organization: result.organization,
    permissions: result.permissions,
  });
};
