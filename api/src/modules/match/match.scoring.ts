import type { UserRole } from '../../access/permissions';
import type { competencyLevel } from '../../db/schema/userSkill';

export type Competency = (typeof competencyLevel.enumValues)[number];

/**
 * The matcher, as a pure function of a snapshot.
 *
 * Nothing here touches the database — the service gathers the facts and this
 * module decides the order, the same split `mission.policy.ts` uses for the
 * lifecycle. It keeps the algorithm readable in one screen and means the
 * weights below can be argued about without reading any SQL.
 *
 * The objective is coverage: every required skill held by at least one person.
 * Several people may hold the same skill, but that is worth less than filling a
 * skill nobody holds — which is why coverage is a sort key in its own right and
 * not merely a heavier weight.
 */

/** A skill the mission requires. */
export interface Requirement {
  requirementId: string;
  skillId: string;
  name: string;
}

/** One person's claim to a skill the mission requires. */
export interface SkillClaim {
  skillId: string;
  competency: Competency;
  /** Whether someone vouched for it — `user_skills.approved_by` is not null. */
  approved: boolean;
}

export interface ScoringCandidate {
  userId: string;
  name: string;
  role: UserRole;
  claims: SkillClaim[];
  /** Mission weeks this person could take. */
  availableWeeks: string[];
  /** Mission weeks another mission already holds. */
  busyWeeks: string[];
}

/** How many people already live on the mission hold each skill, by skill id. */
export type Coverage = ReadonlyMap<string, number>;

// ---------------------------------------------------------------------------
// Weights
// ---------------------------------------------------------------------------

/** `competency_level` is ordinal, so it maps to points rather than a flag. */
export const COMPETENCY_POINTS: Record<Competency, number> = {
  BEGINNER: 1,
  INTERMEDIATE: 2,
  EXPERT: 3,
};

/**
 * An approved claim is worth roughly one competency step more than a bare one:
 * an approved INTERMEDIATE (2.0) edges an unvouched EXPERT (1.8), and an
 * unvouched EXPERT still clears an approved BEGINNER (1.0). That ordering is
 * the calibration — the constant itself is only how it is spelled.
 */
export const APPROVED_MULTIPLIER = 1;
export const SELF_DECLARED_MULTIPLIER = 0.6;

/**
 * Availability earns full credit once half the mission is free. Someone free
 * for five weeks of eight is not meaningfully worse than someone free for all
 * eight, because `assignCrew` books an explicit week list and partial
 * availability is the ordinary case rather than a defect.
 */
export const FULL_CREDIT_RATIO = 0.5;

/**
 * Diminishing returns on duplicate cover: 1, 1/2, 1/3 … as more people already
 * hold the skill. This is what makes a second body on a covered skill "less
 * preferred" without ever forbidding one.
 */
export const scarcityWeight = (alreadyCovering: number): number =>
  1 / (1 + alreadyCovering);

/**
 * Linear up to `FULL_CREDIT_RATIO` of the mission, then flat at 1. A hard step
 * at the halfway mark was rejected: it would rank two candidates either side of
 * it very differently for a difference of a single week.
 */
export const availabilityFactor = (
  availableWeeks: number,
  missionWeeks: number,
): number => {
  if (missionWeeks === 0) return 1;
  const ratio = availableWeeks / missionWeeks;
  return Math.min(1, ratio / FULL_CREDIT_RATIO);
};

// ---------------------------------------------------------------------------
// Scoring
// ---------------------------------------------------------------------------

export interface MatchedSkill {
  skillId: string;
  name: string;
  competency: Competency;
  approved: boolean;
  /** People already on the mission holding this skill, before this candidate. */
  alreadyCovering: number;
  /** `scarcityWeight(alreadyCovering)`, surfaced so the UI can explain it. */
  weight: number;
  /** What this skill added to the candidate's score. */
  contribution: number;
}

export interface ScoredCandidate {
  userId: string;
  name: string;
  role: UserRole;
  score: number;
  /** Required skills this person would be the first to cover. */
  newSkillsCovered: number;
  availabilityFactor: number;
  availableWeeks: string[];
  busyWeeks: string[];
  matched: MatchedSkill[];
  missing: { skillId: string; name: string }[];
}

/** Two decimals everywhere, so the response never shows 3.5999999999999996. */
const round = (value: number): number => Math.round(value * 100) / 100;

export const scoreCandidate = (
  candidate: ScoringCandidate,
  requirements: readonly Requirement[],
  coverage: Coverage,
  missionWeeks: number,
): ScoredCandidate => {
  const claims = new Map(candidate.claims.map((claim) => [claim.skillId, claim]));

  const matched: MatchedSkill[] = [];
  const missing: { skillId: string; name: string }[] = [];
  let newSkillsCovered = 0;
  let skillScore = 0;

  for (const requirement of requirements) {
    const claim = claims.get(requirement.skillId);

    if (!claim) {
      missing.push({ skillId: requirement.skillId, name: requirement.name });
      continue;
    }

    const alreadyCovering = coverage.get(requirement.skillId) ?? 0;
    if (alreadyCovering === 0) newSkillsCovered += 1;

    const weight = scarcityWeight(alreadyCovering);
    const contribution =
      COMPETENCY_POINTS[claim.competency] *
      (claim.approved ? APPROVED_MULTIPLIER : SELF_DECLARED_MULTIPLIER) *
      weight;

    skillScore += contribution;
    matched.push({
      skillId: requirement.skillId,
      name: requirement.name,
      competency: claim.competency,
      approved: claim.approved,
      alreadyCovering,
      weight: round(weight),
      contribution: round(contribution),
    });
  }

  const factor = availabilityFactor(candidate.availableWeeks.length, missionWeeks);

  return {
    userId: candidate.userId,
    name: candidate.name,
    role: candidate.role,
    score: round(skillScore * factor),
    newSkillsCovered,
    availabilityFactor: round(factor),
    availableWeeks: candidate.availableWeeks,
    busyWeeks: candidate.busyWeeks,
    matched,
    missing,
  };
};

/**
 * Ranked best first.
 *
 * Coverage is compared before score, so someone filling a skill nobody holds
 * always outranks someone piling onto a skill already covered, however
 * qualified. A single weighted sum cannot express that — a sufficiently expert
 * duplicate would always be able to outbid genuine coverage.
 *
 * Name breaks the remaining ties, so equal candidates come back in a stable
 * order rather than whatever the database happened to return.
 */
export const rankCandidates = (
  candidates: readonly ScoringCandidate[],
  requirements: readonly Requirement[],
  coverage: Coverage,
  missionWeeks: number,
): ScoredCandidate[] =>
  candidates
    .map((candidate) => scoreCandidate(candidate, requirements, coverage, missionWeeks))
    .sort(
      (a, b) =>
        b.newSkillsCovered - a.newSkillsCovered ||
        b.score - a.score ||
        a.name.localeCompare(b.name),
    );
