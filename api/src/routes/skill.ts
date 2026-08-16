import { Router } from 'express';

import { authenticate } from '../access/authenticate';
import { requirePermission } from '../access/requirePermission';
import { validate } from '../middleware/validate';
import {
  createSkill,
  createSkillSchema,
  deleteSkill,
  listSkills,
  skillIdSchema,
} from '../modules/skill/skill.controller';

export const skillRouter = Router();

skillRouter.use(authenticate);

skillRouter.get('/', requirePermission('skill:read'), listSkills);

skillRouter.post(
  '/',
  requirePermission('skill:create'),
  validate(createSkillSchema),
  createSkill,
);

skillRouter.delete(
  '/:id',
  requirePermission('skill:delete'),
  validate(skillIdSchema, 'params'),
  deleteSkill,
);
