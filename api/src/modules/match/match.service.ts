import { and, asc, eq, inArray } from 'drizzle-orm';

import type { AuthContext } from '../../access/authenticate';
import { db } from '../../db/client';
import {
  assignmentRequestTable,
  missionRequirementTable,
  type AssignmentStatus,
} from '../../db/schema/mission';
import { skillTable } from '../../db/schema/skill';
import { userTable } from '../../db/schema/user';
import { userSkillTable } from '../../db/schema/userSkill';
import * as assignmentService from '../assignment/assignment.service';
import { LIVE_STATUSES } from '../mission/mission.service';
import {
  rankCandidates,
  type Competency,
  type Requirement,
  type ScoredCandidate,
  type ScoringCandidate,
  type SkillClaim,
} from './match.scoring';

/** Why someone is not in the ranking. Reported, never silently dropped. */
export type ExclusionReason =
  | 'already_assigned'
  | 'no_required_skills'
  | 'fully_booked';

export interface Excluded {
  userId: string;
  name: string;
  reason: ExclusionReason;
}

/** Who already holds a required skill, and how. */
export interface CoverageHolder {
  userId: string;
  name: string;
  competency: Competency;
  approved: boolean;
  status: AssignmentStatus;
}

export interface SkillCoverage {
  requirementId: string;
  skillId: string;
  name: string;
  coveredBy: CoverageHolder[];
}

export interface MatchResult {
  ok: boolean;
  /** Propagated verbatim from `candidateAvailability`; only ever the first two. */
  reason?: assignmentService.AssignFailure;
  weeks?: string[];
  coverage?: SkillCoverage[];
  candidates?: ScoredCandidate[];
  /**
   * Mission Leads, ranked the same way. Filled only while the mission has no
   * live lead — it cannot be submitted without one — and those leads then
   * appear here alone, never in `candidates` or `excluded`.
   */
  leads?: ScoredCandidate[];
  excluded?: Excluded[];
}

/**
 * Ranks the organization's crew against what a mission still needs.
 *
 * Availability comes from `candidateAvailability` rather than being queried
 * again here: it already resolves the mission, enforces that a Mission Lead may
 * only staff their own, and knows that Leads never consume a week. Duplicating
 * that would mean two definitions of "free" that could drift apart.
 *
 * The one thing it cannot answer is who is already on *this* mission — it
 * deliberately ignores weeks held here, so an existing crew member looks
 * entirely free. Those rows are loaded below, where they are needed anyway to
 * work out which skills are already covered.
 */
export const suggestCrew = async (
  auth: AuthContext,
  missionId: string,
): Promise<MatchResult> => {
  const availability = await assignmentService.candidateAvailability(
    auth,
    missionId,
  );
  if (!availability.ok) {
    return { ok: false, ...(availability.reason ? { reason: availability.reason } : {}) };
  }

  const weeks = availability.weeks ?? [];
  const roster = availability.candidates ?? [];

  const requirements: Requirement[] = await db
    .select({
      requirementId: missionRequirementTable.id,
      skillId: missionRequirementTable.skillId,
      name: skillTable.name,
    })
    .from(missionRequirementTable)
    .innerJoin(skillTable, eq(skillTable.id, missionRequirementTable.skillId))
    .where(eq(missionRequirementTable.missionId, missionId))
    .orderBy(asc(skillTable.name));

  const live = await db
    .select({
      userId: assignmentRequestTable.userId,
      name: userTable.name,
      status: assignmentRequestTable.status,
    })
    .from(assignmentRequestTable)
    .innerJoin(userTable, eq(userTable.id, assignmentRequestTable.userId))
    .where(
      and(
        eq(assignmentRequestTable.missionId, missionId),
        inArray(assignmentRequestTable.status, [...LIVE_STATUSES]),
      ),
    );

  const assigned = new Map(live.map((row) => [row.userId, row]));

  // Leads are suggested apart from the crew while the mission lacks one.
  const needsLead = !roster.some(
    (member) => assigned.has(member.userId) && member.role === 'MISSION_LEAD',
  );
  const isLeadPick = (member: (typeof roster)[number]): boolean =>
    needsLead && member.role === 'MISSION_LEAD' && !assigned.has(member.userId);
  // A lead is needed whatever they hold, and never consumes a week.
  const asLead = (
    member: (typeof roster)[number],
    claims: SkillClaim[],
  ): ScoringCandidate => ({
    userId: member.userId,
    name: member.name,
    role: member.role,
    claims,
    availableWeeks: weeks,
    busyWeeks: [],
  });

  // A mission with no requirements has nothing to match on. Everyone is
  // excluded for the same reason rather than ranked at a uniform zero.
  if (requirements.length === 0) {
    return {
      ok: true,
      weeks,
      coverage: [],
      candidates: [],
      leads: rankCandidates(
        roster.filter(isLeadPick).map((member) => asLead(member, [])),
        [],
        new Map(),
        weeks.length,
      ),
      excluded: roster.filter((member) => !isLeadPick(member)).map((member) => ({
        userId: member.userId,
        name: member.name,
        reason: assigned.has(member.userId)
          ? ('already_assigned' as const)
          : ('no_required_skills' as const),
      })),
    };
  }

  const requiredSkillIds = requirements.map((requirement) => requirement.skillId);

  // One query covers both sides: the people already on the mission, whose
  // claims form the coverage baseline, and everyone else, whose claims are what
  // gets scored. Hits `user_skills_org_skill_idx`.
  const claimRows = await db
    .select({
      userId: userSkillTable.userId,
      skillId: userSkillTable.skillId,
      competency: userSkillTable.competency,
      approvedBy: userSkillTable.approvedBy,
    })
    .from(userSkillTable)
    .where(
      and(
        eq(userSkillTable.organizationId, auth.organizationId),
        inArray(userSkillTable.skillId, requiredSkillIds),
      ),
    );

  const claimsByUser = new Map<string, SkillClaim[]>();
  for (const row of claimRows) {
    const claims = claimsByUser.get(row.userId) ?? [];
    claims.push({
      skillId: row.skillId,
      competency: row.competency,
      approved: row.approvedBy !== null,
    });
    claimsByUser.set(row.userId, claims);
  }

  // Coverage: what the crew already on the mission bring, per required skill.
  const holdersBySkill = new Map<string, CoverageHolder[]>();
  for (const [userId, request] of assigned) {
    for (const claim of claimsByUser.get(userId) ?? []) {
      const holders = holdersBySkill.get(claim.skillId) ?? [];
      holders.push({
        userId,
        name: request.name,
        competency: claim.competency,
        approved: claim.approved,
        status: request.status,
      });
      holdersBySkill.set(claim.skillId, holders);
    }
  }

  const coverage: SkillCoverage[] = requirements.map((requirement) => ({
    requirementId: requirement.requirementId,
    skillId: requirement.skillId,
    name: requirement.name,
    coveredBy: (holdersBySkill.get(requirement.skillId) ?? []).sort((a, b) =>
      a.name.localeCompare(b.name),
    ),
  }));

  const coverageCounts = new Map(
    coverage.map((entry) => [entry.skillId, entry.coveredBy.length]),
  );

  const busyWeeks = new Set(weeks);
  const excluded: Excluded[] = [];
  const scoring: ScoringCandidate[] = [];
  const leadPool: ScoringCandidate[] = [];

  for (const member of roster) {
    if (assigned.has(member.userId)) {
      excluded.push({
        userId: member.userId,
        name: member.name,
        reason: 'already_assigned',
      });
      continue;
    }

    const claims = (claimsByUser.get(member.userId) ?? []).filter((claim) =>
      coverageCounts.has(claim.skillId),
    );

    if (isLeadPick(member)) {
      leadPool.push(asLead(member, claims));
      continue;
    }

    // Checked before availability: someone who could not help this mission
    // anyway is noise, whereas "has the skills but is booked" is worth seeing.
    if (claims.length === 0) {
      excluded.push({
        userId: member.userId,
        name: member.name,
        reason: 'no_required_skills',
      });
      continue;
    }

    const blocked = new Set(member.busyWeeks);
    const availableWeeks = weeks.filter((week) => !blocked.has(week));

    if (availableWeeks.length === 0) {
      excluded.push({
        userId: member.userId,
        name: member.name,
        reason: 'fully_booked',
      });
      continue;
    }

    scoring.push({
      userId: member.userId,
      name: member.name,
      role: member.role,
      claims,
      availableWeeks,
      busyWeeks: member.busyWeeks.filter((week) => busyWeeks.has(week)),
    });
  }

  return {
    ok: true,
    weeks,
    coverage,
    candidates: rankCandidates(scoring, requirements, coverageCounts, weeks.length),
    leads: rankCandidates(leadPool, requirements, coverageCounts, weeks.length),
    excluded: excluded.sort((a, b) => a.name.localeCompare(b.name)),
  };
};
