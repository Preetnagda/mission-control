import type { AuthContext } from '../../access/authenticate';
import { can } from '../../access/permissions';
import type { missionStatus } from '../../db/schema/mission';

export type MissionStatus = (typeof missionStatus.enumValues)[number];

/**
 * The lifecycle, as a table rather than scattered `if` statements.
 *
 *   DRAFT ──▶ PENDING_APPROVAL ──▶ APPROVED ──▶ ACTIVE ──▶ COMPLETED
 *               │  │                  └──▶ REJECTED ──▶ DRAFT
 *               │  └──▶ DRAFT (withdrawn)
 *
 * COMPLETED and CANCELLED are terminal. Everything else can be cancelled.
 */
const ALLOWED_TRANSITIONS: Record<MissionStatus, readonly MissionStatus[]> = {
  DRAFT: ['PENDING_APPROVAL', 'CANCELLED'],
  // A lead may withdraw their own submission back to DRAFT.
  PENDING_APPROVAL: ['APPROVED', 'REJECTED', 'DRAFT', 'CANCELLED'],
  REJECTED: ['DRAFT', 'CANCELLED'],
  APPROVED: ['ACTIVE', 'CANCELLED'],
  ACTIVE: ['COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};

/** The moves the lifecycle itself allows from a status, before authorization. */
export const transitionTargets = (
  status: MissionStatus,
): readonly MissionStatus[] => ALLOWED_TRANSITIONS[status];

/** A status with nowhere left to go. */
export const isTerminal = (status: MissionStatus): boolean =>
  ALLOWED_TRANSITIONS[status].length === 0;

export type TransitionDenial =
  | 'invalid_transition'
  | 'forbidden'
  | 'self_approval'
  | 'missing_mission_lead';

/**
 * Exported because callers must gather `hasLead` themselves — this module stays
 * pure and synchronous, so it cannot go and look.
 */
export interface MissionForPolicy {
  status: MissionStatus;
  createdBy: string;
  /** Whether a live request exists for someone with the MISSION_LEAD role. */
  hasLead: boolean;
}

/** Whether the caller may edit this mission at all. */
export const canEdit = (
  auth: AuthContext,
  mission: MissionForPolicy,
): boolean =>
  can(auth.role, 'mission:update:any') ||
  (can(auth.role, 'mission:update:own') && mission.createdBy === auth.userId);

/**
 * Returns null when the transition is allowed, otherwise why it is not.
 *
 * Note the ordering: the state machine is checked before authorization, so a
 * caller learns "that move does not exist" rather than "you may not do that"
 * for a transition nobody could make.
 */
export const canTransition = (
  auth: AuthContext,
  mission: MissionForPolicy,
  target: MissionStatus,
): TransitionDenial | null => {
  if (!ALLOWED_TRANSITIONS[mission.status].includes(target)) {
    return 'invalid_transition';
  }

  const isAuthor = mission.createdBy === auth.userId;

  // Approving and rejecting are the same privilege, and neither is available
  // to the person who wrote the mission. Holding `mission:approve` is not
  // enough — this is the separation of duties the brief calls for, and it is
  // exactly why a role check alone cannot express it.
  if (target === 'APPROVED' || target === 'REJECTED') {
    if (!can(auth.role, 'mission:approve')) return 'forbidden';
    return isAuthor ? 'self_approval' : null;
  }

  if (target === 'PENDING_APPROVAL') {
    if (!can(auth.role, 'mission:submit')) return 'forbidden';
    if (!canEdit(auth, mission)) return 'forbidden';
    // Nothing may go up for approval without someone to run it. Checked after
    // authorization so a caller who may not submit is told that first, rather
    // than being handed a fact about the mission's staffing.
    return mission.hasLead ? null : 'missing_mission_lead';
  }

  return canEdit(auth, mission) ? null : 'forbidden';
};
