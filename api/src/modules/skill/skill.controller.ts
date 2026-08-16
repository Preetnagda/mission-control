import type { RequestHandler } from 'express';
import { z } from 'zod';

import { validated } from '../../middleware/validate';
import * as skillService from './skill.service';

export const createSkillSchema = z.object({
  name: z
    .string()
    .min(1)
    .max(100)
    .transform((value) => value.trim()),
});

export const skillIdSchema = z.object({
  id: z.uuid(),
});

/**
 * GET /api/skills
 *
 * 200 → { skills: [{ id, name, createdAt }] }
 * 401 / 403 via authenticate + requirePermission('skill:read')
 */
export const listSkills: RequestHandler = async (req, res) => {
  // Guaranteed by `authenticate`, which runs before this handler.
  const auth = req.auth!;

  const skills = await skillService.list(auth.organizationId);

  res.json({ skills });
};

/**
 * POST /api/skills
 *
 * 201 → { skill: { id, name, createdAt } }
 * 400   validation_error | skill_exists
 * 401 / 403 via authenticate + requirePermission('skill:create')
 */
export const createSkill: RequestHandler = async (req, res) => {
  const auth = req.auth!;
  const { name } = validated(createSkillSchema, req);

  const result = await skillService.create(auth.organizationId, name);

  if (!result.ok) {
    res.status(400).json({ error: result.reason });
    return;
  }

  res.status(201).json({ skill: result.skill });
};

/**
 * DELETE /api/skills/:id
 *
 * 204 → deleted, no body
 * 400   in_use — a mission still requires this skill
 * 404   not_found — unknown, or belonging to another organization
 * 401 / 403 via authenticate + requirePermission('skill:delete')
 */
export const deleteSkill: RequestHandler = async (req, res) => {
  const auth = req.auth!;
  const { id } = validated(skillIdSchema, req, 'params');

  const result = await skillService.remove(auth.organizationId, id);

  if (result === 'not_found') {
    res.status(404).json({ error: 'not_found' });
    return;
  }
  if (result === 'in_use') {
    res.status(400).json({ error: 'in_use' });
    return;
  }

  res.status(204).end();
};
