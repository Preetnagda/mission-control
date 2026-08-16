import { Router } from 'express';

import { authenticate } from '../access/authenticate';
import { requirePermission } from '../access/requirePermission';
import { validate } from '../middleware/validate';
import { listUsers } from '../modules/user/user.controller';
import {
  approveUserSkill,
  deleteOwnSkill,
  listOwnSkills,
  listUserSkills,
  skillIdParamSchema,
  upsertOwnSkill,
  upsertOwnSkillSchema,
  userIdParamSchema,
  userSkillParamSchema,
} from '../modules/userSkill/userSkill.controller';

export const userRouter = Router();

userRouter.use(authenticate);

userRouter.get('/', requirePermission('member:read'), listUsers);

// `/me` routes are declared before `/:userId` so "me" is never read as an id.
userRouter.get('/me/skills', requirePermission('crew:read:own'), listOwnSkills);

userRouter.put(
  '/me/skills',
  requirePermission('crew:update:own'),
  validate(upsertOwnSkillSchema),
  upsertOwnSkill,
);

userRouter.delete(
  '/me/skills/:skillId',
  requirePermission('crew:update:own'),
  validate(skillIdParamSchema, 'params'),
  deleteOwnSkill,
);

userRouter.get(
  '/:userId/skills',
  requirePermission('crew:read:any'),
  validate(userIdParamSchema, 'params'),
  listUserSkills,
);

userRouter.post(
  '/:userId/skills/:skillId/approve',
  requirePermission('crew:skill:approve'),
  validate(userSkillParamSchema, 'params'),
  approveUserSkill,
);
