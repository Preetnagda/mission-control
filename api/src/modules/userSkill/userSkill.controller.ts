import type { RequestHandler } from 'express';
import { z } from 'zod';

import { competencyLevel } from '../../db/schema/userSkill';
import { validated } from '../../middleware/validate';
import * as userSkillService from './userSkill.service';

export const upsertOwnSkillSchema = z.object({
  skillId: z.uuid(),
  competency: z.enum(competencyLevel.enumValues),
});

export const skillIdParamSchema = z.object({
  skillId: z.uuid(),
});

export const userIdParamSchema = z.object({
  userId: z.uuid(),
});

export const userSkillParamSchema = z.object({
  userId: z.uuid(),
  skillId: z.uuid(),
});

/**
 * GET /api/users/me/skills
 *
 * 200 → { skills: [{ skillId, name, competency, approvedBy, updatedAt }] }
 * 401 / 403 via authenticate + requirePermission('crew:read:own')
 */
export const listOwnSkills: RequestHandler = async (req, res) => {
  // Guaranteed by `authenticate`, which runs before this handler.
  const auth = req.auth!;

  const skills = await userSkillService.listForUser(
    auth.organizationId,
    auth.userId,
  );

  res.json({ skills });
};

/**
 * PUT /api/users/me/skills
 *
 * Declares or re-declares the caller's own competency. Re-declaring clears any
 * previous approval, since an approval vouches for a specific level.
 *
 * 200 → { skill: { skillId, name, competency, approvedBy, updatedAt } }
 * 400   validation_error
 * 404   skill_not_found — unknown skill, or one from another organization
 * 401 / 403 via authenticate + requirePermission('crew:update:own')
 */
export const upsertOwnSkill: RequestHandler = async (req, res) => {
  const auth = req.auth!;
  const { skillId, competency } = validated(upsertOwnSkillSchema, req);

  const result = await userSkillService.upsertOwn(
    auth.organizationId,
    auth.userId,
    skillId,
    competency,
  );

  if (!result.ok) {
    res.status(404).json({ error: result.reason });
    return;
  }

  res.json({ skill: result.entry });
};

/**
 * DELETE /api/users/me/skills/:skillId
 *
 * 204 → removed, no body
 * 404   not_found — the caller had not declared this skill
 */
export const deleteOwnSkill: RequestHandler = async (req, res) => {
  const auth = req.auth!;
  const { skillId } = validated(skillIdParamSchema, req, 'params');

  const removed = await userSkillService.removeOwn(
    auth.organizationId,
    auth.userId,
    skillId,
  );

  if (!removed) {
    res.status(404).json({ error: 'not_found' });
    return;
  }

  res.status(204).end();
};

/**
 * GET /api/users/:userId/skills
 *
 * Someone else's declared skills, for whoever is deciding whether to vouch.
 *
 * 200 → { skills: [...] }
 * 404   not_found — unknown user, or one from another organization
 * 401 / 403 via authenticate + requirePermission('crew:read:any')
 */
export const listUserSkills: RequestHandler = async (req, res) => {
  const auth = req.auth!;
  const { userId } = validated(userIdParamSchema, req, 'params');

  if (!(await userSkillService.userInOrganization(auth.organizationId, userId))) {
    res.status(404).json({ error: 'not_found' });
    return;
  }

  const skills = await userSkillService.listForUser(
    auth.organizationId,
    userId,
  );

  res.json({ skills });
};

/**
 * POST /api/users/:userId/skills/:skillId/approve
 *
 * 200 → { skill: { skillId, name, competency, approvedBy, updatedAt } }
 * 400   self_approval — nobody vouches for their own competency
 * 404   not_found — no such claim in this organization
 * 401 / 403 via authenticate + requirePermission('crew:skill:approve')
 */
export const approveUserSkill: RequestHandler = async (req, res) => {
  const auth = req.auth!;
  const { userId, skillId } = validated(userSkillParamSchema, req, 'params');

  const result = await userSkillService.approve(
    auth.organizationId,
    auth.userId,
    userId,
    skillId,
  );

  if (!result.ok) {
    const status = result.reason === 'self_approval' ? 400 : 404;
    res.status(status).json({ error: result.reason });
    return;
  }

  res.json({ skill: result.entry });
};
