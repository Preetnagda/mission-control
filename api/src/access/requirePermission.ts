import type { RequestHandler } from 'express';

import { can, type Permission } from './permissions';

/**
 * Rejects a request whose role does not hold `permission`. Must be mounted
 * after `authenticate`, which is what populates `req.auth`.
 *
 * Coarse by design: this runs before the target row is loaded, so it can only
 * answer "may this role ever do X" — never "is this particular record theirs".
 * Ownership rules are policy checks in the service, once the record exists, and
 * are what the `:own` / `:any` permission variants feed.
 */
export const requirePermission =
  (permission: Permission): RequestHandler =>
  (req, res, next) => {
    // Only reachable if this middleware is mounted without `authenticate`,
    // which is a wiring bug rather than a client error.
    if (!req.auth) {
      res.status(401).json({ error: 'unauthenticated' });
      return;
    }

    if (!can(req.auth.role, permission)) {
      res.status(403).json({ error: 'forbidden', permission });
      return;
    }

    next();
  };

/**
 * Passes when the role holds at least one of `permissions`.
 *
 * For endpoints every role may call but which return different things per role
 * — reading missions needs `mission:read:any` or `mission:read:assigned`, and
 * which one the caller holds decides how far the service scopes the query.
 */
export const requireAnyPermission =
  (permissions: readonly Permission[]): RequestHandler =>
  (req, res, next) => {
    if (!req.auth) {
      res.status(401).json({ error: 'unauthenticated' });
      return;
    }

    const role = req.auth.role;
    if (!permissions.some((permission) => can(role, permission))) {
      res.status(403).json({ error: 'forbidden', permissions });
      return;
    }

    next();
  };
