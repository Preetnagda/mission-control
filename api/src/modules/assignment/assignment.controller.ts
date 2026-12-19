import type { RequestHandler } from 'express';
import { z } from 'zod';

import { validated } from '../../middleware/validate';
import { parseWeekKey } from '../../lib/week';
import * as assignmentService from './assignment.service';

/** `YYYY-MM-DD` that must land on a Monday — the week's own identity. */
const weekKey = z.string().transform((value, ctx) => {
  const parsed = parseWeekKey(value);
  if (!parsed) {
    ctx.addIssue({
      code: 'custom',
      message: `${value} is not a Monday (expected YYYY-MM-DD)`,
    });
    return z.NEVER;
  }
  return parsed;
});

export const assignCrewSchema = z.object({
  // Always explicit. Defaulting to the whole mission would silently book
  // someone for months when a client omits the field.
  weeks: z.array(weekKey).min(1).max(104),
  requirementId: z.uuid().nullable().optional(),
});

export const missionCrewParamSchema = z.object({
  id: z.uuid(),
  userId: z.uuid(),
});

export const missionIdParamSchema = z.object({ id: z.uuid() });

export const respondSchema = z.object({
  status: z.enum(['ACCEPTED', 'DECLINED']),
});

export const requestIdParamSchema = z.object({ requestId: z.uuid() });

export const calendarQuerySchema = z.object({
  from: weekKey,
  to: weekKey,
});

export const userIdParamSchema = z.object({ userId: z.uuid() });

const failureStatus = (reason: string): number => {
  if (reason === 'not_found') return 404;
  if (reason === 'forbidden') return 403;
  return 400;
};

/**
 * PUT /api/missions/:id/crew/:userId
 *
 * Books a person onto a set of the mission's weeks, replacing whatever they
 * held before. Repeating the same call is a no-op.
 *
 * 200 → { weeks }
 * 400   validation_error | mission_closed | no_weeks | weeks_outside_mission
 *       | weeks_unavailable (with `conflicts`)
 * 403   forbidden
 * 404   not_found — mission or user, in this organization
 */
export const assignCrew: RequestHandler = async (req, res) => {
  // Guaranteed by `authenticate`, which runs before this handler.
  const auth = req.auth!;
  const { id, userId } = validated(missionCrewParamSchema, req, 'params');
  const { weeks, requirementId } = validated(assignCrewSchema, req);

  const result = await assignmentService.assignCrew(
    auth,
    id,
    userId,
    weeks,
    requirementId ?? null,
  );

  if (!result.ok) {
    res.status(failureStatus(result.reason!)).json({
      error: result.reason,
      ...(result.conflicts ? { conflicts: result.conflicts } : {}),
    });
    return;
  }

  res.json({ weeks: result.weeks });
};

/**
 * DELETE /api/missions/:id/crew/:userId
 *
 * 204 → removed, no body
 * 400   last_mission_lead — a mission may never lose its only lead
 * 403   forbidden
 * 404   not_found
 */
export const removeCrew: RequestHandler = async (req, res) => {
  const auth = req.auth!;
  const { id, userId } = validated(missionCrewParamSchema, req, 'params');

  const result = await assignmentService.removeCrew(auth, id, userId);

  if (!result.ok) {
    res.status(failureStatus(result.reason!)).json({ error: result.reason });
    return;
  }

  res.status(204).end();
};

/**
 * GET /api/missions/:id/crew/availability
 *
 * Every active member with the mission weeks they cannot take, so a picker can
 * grey them out rather than failing on submit.
 *
 * 200 → { weeks, candidates: [{ userId, name, role, busyWeeks }] }
 */
export const crewAvailability: RequestHandler = async (req, res) => {
  const auth = req.auth!;
  const { id } = validated(missionIdParamSchema, req, 'params');

  const result = await assignmentService.candidateAvailability(auth, id);

  if (!result.ok) {
    res.status(failureStatus(result.reason!)).json({ error: result.reason });
    return;
  }

  res.json({ weeks: result.weeks, candidates: result.candidates });
};

/**
 * GET /api/users/me/assignments
 *
 * 200 → { assignments: [{ requestId, missionId, missionName, missionStatus,
 *         status, weeks }] }
 */
export const listOwnAssignments: RequestHandler = async (req, res) => {
  const auth = req.auth!;
  const assignments = await assignmentService.listOwnRequests(auth);

  res.json({ assignments });
};

/**
 * PATCH /api/users/me/assignments/:requestId
 *
 * The caller's own accept or decline. Declining releases the weeks.
 *
 * 204 → recorded
 * 400   validation_error | already_answered | last_mission_lead — the
 *       mission's only Mission Lead cannot decline
 * 404   not_found — unknown request, or not the caller's
 */
export const respondToAssignment: RequestHandler = async (req, res) => {
  const auth = req.auth!;
  const { requestId } = validated(requestIdParamSchema, req, 'params');
  const { status } = validated(respondSchema, req);

  const result = await assignmentService.respond(auth, requestId, status);

  if (!result.ok) {
    res.status(failureStatus(result.reason!)).json({ error: result.reason });
    return;
  }

  res.status(204).end();
};

/** GET /api/users/me/calendar?from=&to= */
export const ownCalendar: RequestHandler = async (req, res) => {
  const auth = req.auth!;
  const { from, to } = validated(calendarQuerySchema, req, 'query');

  const weeks = await assignmentService.calendarFor(auth, auth.userId, from, to);

  res.json({ weeks });
};

/**
 * GET /api/users/:userId/calendar?from=&to=
 *
 * Weeks absent from the response are free — the calendar stores bookings only.
 */
export const userCalendar: RequestHandler = async (req, res) => {
  const auth = req.auth!;
  const { userId } = validated(userIdParamSchema, req, 'params');
  const { from, to } = validated(calendarQuerySchema, req, 'query');

  const weeks = await assignmentService.calendarFor(auth, userId, from, to);

  res.json({ weeks });
};
