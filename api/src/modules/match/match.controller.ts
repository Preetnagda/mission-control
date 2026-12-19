import type { RequestHandler } from 'express';
import { z } from 'zod';

import { validated } from '../../middleware/validate';
import * as matchService from './match.service';

export const missionIdParamSchema = z.object({ id: z.uuid() });

const failureStatus = (reason: string): number => {
  if (reason === 'not_found') return 404;
  if (reason === 'forbidden') return 403;
  return 400;
};

/**
 * GET /api/missions/:id/match
 *
 * The crew this mission still needs, ranked. Candidates who would cover a skill
 * nobody holds yet come first; `score` orders the rest by how good the cover is.
 * Every number is returned with the parts it was built from, so the caller can
 * show why someone is where they are rather than an unexplained ranking.
 *
 * 200 → { weeks, coverage, candidates, leads, excluded }
 *   coverage    one entry per requirement with whoever already holds it
 *   candidates  ranked, each with `matched` (per-skill contributions),
 *               `missing`, `availableWeeks` and `availabilityFactor`
 *   leads       Mission Leads, ranked the same way; empty once the mission
 *               has a live lead, and while filled they appear nowhere else
 *   excluded    already_assigned | no_required_skills | fully_booked
 * 400   validation_error — `:id` is not a UUID
 * 403   forbidden — a Mission Lead may only match their own missions
 * 404   not_found — unknown mission, or another organization's
 */
export const suggestCrew: RequestHandler = async (req, res) => {
  // Guaranteed by `authenticate`, which runs before this handler.
  const auth = req.auth!;
  const { id } = validated(missionIdParamSchema, req, 'params');

  const result = await matchService.suggestCrew(auth, id);

  if (!result.ok) {
    res.status(failureStatus(result.reason!)).json({ error: result.reason });
    return;
  }

  res.json({
    weeks: result.weeks,
    coverage: result.coverage,
    candidates: result.candidates,
    leads: result.leads,
    excluded: result.excluded,
  });
};
