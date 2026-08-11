import type { RequestHandler } from 'express';
import { z } from 'zod';

import { TOKEN_TTL_SECONDS } from '../../access/token';
import { validated } from '../../middleware/validate';
import * as authService from './auth.service';

export const loginSchema = z.object({
  /** Scopes the credential check to a single tenant. */
  organizationId: z.string().min(1).max(63).regex(/^[a-z0-9-]+$/),
  email: z
    .email()
    .max(254)
    .transform((value) => value.trim().toLowerCase()),
  password: z.string().min(1).max(512),
});

export type LoginBody = z.infer<typeof loginSchema>;

/**
 * POST /api/auth/login
 *
 * 200 → { token, expiresIn, user, organization, permissions }
 *       The client sends the token back as `Authorization: Bearer <token>`.
 * 400   validation_error
 * 401   invalid_credentials      — unknown org, unknown email, or wrong password
 * 403   account_suspended | organization_suspended  (only after the password verifies)
 */
export const login: RequestHandler = async (req, res) => {
  const result = await authService.login(validated(loginSchema, req));

  if (!result.ok) {
    const status = result.reason === 'invalid_credentials' ? 401 : 403;
    res.status(status).json({ error: result.reason });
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
