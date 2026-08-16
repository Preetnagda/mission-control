import type { RequestHandler } from 'express';
import { z } from 'zod';

import { missionStatus } from '../../db/schema/mission';
import { validated } from '../../middleware/validate';
import * as missionService from './mission.service';

export const createMissionSchema = z
  .object({
    name: z.string().min(1).max(200),
    description: z.string().max(5000).optional(),
    startsAt: z.coerce.date(),
    endsAt: z.coerce.date(),
    skillIds: z.array(z.uuid()).max(50).default([]),
  })
  .refine((value) => value.endsAt > value.startsAt, {
    message: 'endsAt must be after startsAt',
    path: ['endsAt'],
  });

export const missionIdParamSchema = z.object({ id: z.uuid() });

export const updateStatusSchema = z.object({
  status: z.enum(missionStatus.enumValues),
});

/**
 * POST /api/missions
 *
 * Creates a mission in DRAFT, with its skill requirements.
 *
 * 201 → { mission: <detail> }
 * 400   validation_error
 * 404   skill_not_found — a skill id is unknown or from another organization
 * 401 / 403 via authenticate + requirePermission('mission:create')
 */
export const createMission: RequestHandler = async (req, res) => {
  // Guaranteed by `authenticate`, which runs before this handler.
  const auth = req.auth!;
  const body = validated(createMissionSchema, req);

  const result = await missionService.create(auth, body);

  if (!result.ok) {
    res.status(404).json({ error: result.reason });
    return;
  }

  const mission = await missionService.getById(auth, result.missionId);
  res.status(201).json({ mission });
};

/**
 * GET /api/missions
 *
 * Missions the caller may see: the whole organization with `mission:read:any`,
 * otherwise only those they are assigned to.
 *
 * 200 → { missions: [<summary>] }
 */
export const listMissions: RequestHandler = async (req, res) => {
  const auth = req.auth!;
  const missions = await missionService.list(auth);

  res.json({ missions });
};

/**
 * GET /api/missions/:id
 *
 * 200 → { mission: <detail with requirements and assignments> }
 * 404   not_found — unknown, another organization's, or not visible to the caller
 */
export const getMission: RequestHandler = async (req, res) => {
  const auth = req.auth!;
  const { id } = validated(missionIdParamSchema, req, 'params');

  const mission = await missionService.getById(auth, id);

  if (!mission) {
    res.status(404).json({ error: 'not_found' });
    return;
  }

  res.json({ mission });
};

/**
 * PATCH /api/missions/:id/status
 *
 * The only way a mission's status changes. Kept off the general update path so
 * the lifecycle rules live in one place.
 *
 * 200 → { mission: <detail> }
 * 400   validation_error | invalid_transition | self_approval
 * 403   forbidden — the role may not make this particular move
 * 404   not_found
 */
export const updateMissionStatus: RequestHandler = async (req, res) => {
  const auth = req.auth!;
  const { id } = validated(missionIdParamSchema, req, 'params');
  const { status } = validated(updateStatusSchema, req);

  const result = await missionService.updateStatus(auth, id, status);

  if (!result.ok) {
    const statusCode =
      result.reason === 'not_found' ? 404 : result.reason === 'forbidden' ? 403 : 400;
    res.status(statusCode).json({ error: result.reason });
    return;
  }

  res.json({ mission: result.mission });
};
