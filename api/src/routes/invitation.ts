import { Router } from 'express';

import { authenticate } from '../access/authenticate';
import { requirePermission } from '../access/requirePermission';
import { validate } from '../middleware/validate';
import {
  accept,
  acceptSchema,
  invite,
  inviteSchema,
  lookup,
  lookupSchema,
} from '../modules/invitation/invitation.controller';

export const invitationRouter = Router();

invitationRouter.post(
  '/',
  authenticate,
  requirePermission('member:invite'),
  validate(inviteSchema),
  invite,
);

// Public: whoever holds the link has not signed in yet.
invitationRouter.post('/lookup', validate(lookupSchema), lookup);
invitationRouter.post('/accept', validate(acceptSchema), accept);
