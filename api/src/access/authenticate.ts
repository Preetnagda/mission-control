import type { Request, RequestHandler } from 'express';

import type { UserRole } from './permissions';
import { verifyAccessToken } from './token';

/**
 * Resolved identity for the current request. Set only by `authenticate`, and
 * the only sanctioned source of tenant and role downstream — nothing below
 * this middleware should read the token, a header, or the body for either.
 */
export interface AuthContext {
  userId: string;
  /** Every tenant-scoped query must be filtered by this. */
  organizationId: string;
  role: UserRole;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

const BEARER = /^Bearer[ ]+(\S+)$/i;

const readToken = (req: Request): string | null => {
  const match = BEARER.exec(req.headers.authorization?.trim() ?? '');
  return match?.[1] ?? null;
};

/**
 * Rejects any request without a currently valid `Authorization: Bearer <jwt>`,
 * and attaches the claims as `req.auth`.
 *
 * Deliberately does not touch the database: the claims carry everything needed
 * to establish tenant and role. The trade-off is that a suspended user or a
 * role change stays in effect until the token expires.
 */
export const authenticate: RequestHandler = async (req, res, next) => {
  const token = readToken(req);

  if (!token) {
    res.status(401).json({ error: 'unauthenticated' });
    return;
  }

  const claims = await verifyAccessToken(token);

  if (!claims) {
    res.status(401).json({ error: 'invalid_token' });
    return;
  }

  req.auth = {
    userId: claims.sub,
    organizationId: claims.org,
    role: claims.role,
  };

  next();
};
