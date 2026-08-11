import type { RequestHandler } from 'express';

import * as userService from './user.service';

/**
 * GET /api/users
 *
 * Every user in the caller's organization.
 *
 * 200 → { users: [{ id, name, email, role, status, lastLoginAt, createdAt }] }
 * 401 / 403 via authenticate + requirePermission('member:read')
 */
export const listUsers: RequestHandler = async (req, res) => {
  // Guaranteed by `authenticate`, which runs before this handler.
  const auth = req.auth!;

  // From the session. There is no way to ask for another organization's users.
  const users = await userService.listByOrganization(auth.organizationId);

  res.json({ users });
};
