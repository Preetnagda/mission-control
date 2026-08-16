import { Router } from 'express';

import { authenticate } from '../access/authenticate';
import {
  requireAnyPermission,
  requirePermission,
} from '../access/requirePermission';
import { validate } from '../middleware/validate';
import {
  createMission,
  createMissionSchema,
  getMission,
  listMissions,
  missionIdParamSchema,
  updateMissionStatus,
  updateStatusSchema,
} from '../modules/mission/mission.controller';

export const missionRouter = Router();

missionRouter.use(authenticate);

// Crew hold `mission:read:assigned` rather than `:any`; which one the caller
// has decides how far the service scopes the query.
const canRead = requireAnyPermission([
  'mission:read:any',
  'mission:read:assigned',
]);

missionRouter.get('/', canRead, listMissions);

missionRouter.post(
  '/',
  requirePermission('mission:create'),
  validate(createMissionSchema),
  createMission,
);

missionRouter.get(
  '/:id',
  canRead,
  validate(missionIdParamSchema, 'params'),
  getMission,
);

// Status is deliberately its own endpoint: the lifecycle rules stay in one
// place rather than being buried in a general-purpose update handler.
missionRouter.patch(
  '/:id/status',
  canRead,
  validate(missionIdParamSchema, 'params'),
  validate(updateStatusSchema),
  updateMissionStatus,
);
