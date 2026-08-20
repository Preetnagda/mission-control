import { Router } from 'express';

import { authenticate } from '../access/authenticate';
import {
  requireAnyPermission,
  requirePermission,
} from '../access/requirePermission';
import { validate } from '../middleware/validate';
import {
  assignCrew,
  assignCrewSchema,
  crewAvailability,
  missionCrewParamSchema,
  removeCrew,
} from '../modules/assignment/assignment.controller';
import { suggestCrew } from '../modules/match/match.controller';
import {
  createMission,
  createMissionSchema,
  getMission,
  listMissions,
  missionIdParamSchema,
  updateMission,
  updateMissionSchema,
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

missionRouter.patch(
  '/:id',
  requirePermission('mission:create'),
  validate(missionIdParamSchema, 'params'),
  validate(updateMissionSchema),
  updateMission,
);

// Crew. `canEdit` inside the service decides whether this caller may staff
// this particular mission — Directors any, Mission Leads only their own.
missionRouter.get(
  '/:id/crew/availability',
  requirePermission('assignment:create'),
  validate(missionIdParamSchema, 'params'),
  crewAvailability,
);

missionRouter.put(
  '/:id/crew/:userId',
  requirePermission('assignment:create'),
  validate(missionCrewParamSchema, 'params'),
  validate(assignCrewSchema),
  assignCrew,
);

missionRouter.delete(
  '/:id/crew/:userId',
  requirePermission('assignment:delete'),
  validate(missionCrewParamSchema, 'params'),
  removeCrew,
);

// Ranked suggestions for staffing this mission. Read-only — it proposes
// nobody; the lead acts on it through the crew routes above.
missionRouter.get(
  '/:id/match',
  requirePermission('match:run'),
  validate(missionIdParamSchema, 'params'),
  suggestCrew,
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
