import 'dotenv/config';

import { sql } from 'drizzle-orm';

import { weeksBetween } from '../../lib/week';
import { hashPassword } from '../../modules/user/user.service';
import { db, pool } from '../client';
import { crewCalendarTable } from '../schema/crewCalendar';
import {
  assignmentRequestTable,
  missionRequirementTable,
  missionTable,
  type NewAssignmentRequest,
} from '../schema/mission';
import type { NewCrewCalendarEntry } from '../schema/crewCalendar';
import { organizationTable } from '../schema/organization';
import { skillTable } from '../schema/skill';
import { userTable } from '../schema/user';
import { userSkillTable } from '../schema/userSkill';
import {
  assignments,
  missionRequirements,
  missions,
  organizations,
  SEED_PASSWORD,
  skills,
  userSkills,
  users,
} from './data';

/**
 * This script's first act is to delete everything, so it refuses to run
 * anywhere that is not obviously a local development database.
 */
const assertLocal = (): void => {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');

  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to seed with NODE_ENV=production');
  }

  const host = new URL(url).hostname;
  if (host !== 'localhost' && host !== '127.0.0.1') {
    throw new Error(
      `Refusing to seed a non-local database (host: ${host}). ` +
        'Seeding truncates every table.',
    );
  }
};

/**
 * Truncate rather than upsert. Every run then produces identical state, which
 * is the property that makes integration tests trustworthy — upserting would
 * leave yesterday's rows behind and reintroduce "it only fails on my machine".
 *
 * Listed child-first for readability; CASCADE would handle the order anyway.
 */
const truncateAll = (tx: typeof db) =>
  tx.execute(sql`
    TRUNCATE TABLE
      crew_calendar,
      assignment_requests,
      mission_requirements,
      missions,
      user_skills,
      skills,
      invitations,
      users,
      organizations
    RESTART IDENTITY CASCADE
  `);

/**
 * Expands the compact assignment fixtures into request rows plus calendar rows.
 *
 * Week indices are resolved against the mission's own weeks, so a fixture
 * cannot book someone outside the mission. `DECLINED` and `WITHDRAWN` produce
 * no calendar rows — releasing the weeks is what those statuses mean.
 */
const buildAssignments = () => {
  const missionById = new Map(missions.map((m) => [m.id!, m]));
  const userById = new Map(users.map((u) => [u.id!, u]));

  const requests: NewAssignmentRequest[] = [];
  const calendar: NewCrewCalendarEntry[] = [];

  assignments.forEach((seedAssignment, index) => {
    const mission = missionById.get(seedAssignment.missionId);
    const user = userById.get(seedAssignment.userId);
    if (!mission) throw new Error(`Unknown mission ${seedAssignment.missionId}`);
    if (!user) throw new Error(`Unknown user ${seedAssignment.userId}`);

    const requestId = `00000004-0000-4000-8000-${String(index + 1).padStart(12, '0')}`;
    const live =
      seedAssignment.status === 'PROPOSED' || seedAssignment.status === 'ACCEPTED';

    requests.push({
      id: requestId,
      organizationId: mission.organizationId,
      missionId: mission.id!,
      userId: user.id!,
      status: seedAssignment.status,
      // The mission's author stands in as the person who did the asking.
      assignedBy: mission.createdBy,
      respondedAt: seedAssignment.status === 'PROPOSED' ? null : new Date(),
    });

    if (!live) return;

    const missionWeeks = weeksBetween(mission.startsAt, mission.endsAt);
    const chosen = seedAssignment.weeks
      ? seedAssignment.weeks.map((i) => {
          const week = missionWeeks[i];
          if (!week) {
            throw new Error(
              `Week ${i} is outside ${mission.name} (${missionWeeks.length} weeks)`,
            );
          }
          return week;
        })
      : missionWeeks;

    for (const weekStart of chosen) {
      calendar.push({
        organizationId: mission.organizationId,
        userId: user.id!,
        weekStart,
        requestId,
        // Leads run several missions at once, so their bookings are recorded
        // without consuming the week.
        occupies: user.role !== 'MISSION_LEAD',
      });
    }
  });

  return { requests, calendar };
};

const seed = async (): Promise<void> => {
  assertLocal();

  // Hashed once and shared: argon2 is deliberately slow, and hashing 39 times
  // would add several seconds to every run for no benefit — the accounts all
  // share one development password regardless.
  const passwordHash = await hashPassword(SEED_PASSWORD);

  await db.transaction(async (tx) => {
    await truncateAll(tx as unknown as typeof db);

    // Insert order follows the foreign keys: organizations, then the users and
    // skills that reference them, then everything referencing those.
    await tx.insert(organizationTable).values(organizations);
    await tx.insert(userTable).values(
      users.map((user) => ({ ...user, passwordHash })),
    );
    await tx.insert(skillTable).values(skills);
    await tx.insert(userSkillTable).values(userSkills);
    await tx.insert(missionTable).values(missions);
    await tx.insert(missionRequirementTable).values(missionRequirements);

    const { requests, calendar } = buildAssignments();
    await tx.insert(assignmentRequestTable).values(requests);
    await tx.insert(crewCalendarTable).values(calendar);
  });

  console.log('Seeded:');
  console.log(`  ${organizations.length} organizations`);
  console.log(`  ${users.length} users (password: ${SEED_PASSWORD})`);
  console.log(`  ${skills.length} skills`);
  console.log(`  ${userSkills.length} crew skill claims`);
  console.log(`  ${missions.length} missions`);
  console.log(`  ${missionRequirements.length} mission requirements`);
  const { requests, calendar } = buildAssignments();
  console.log(`  ${requests.length} assignment requests`);
  console.log(`  ${calendar.length} booked crew weeks`);
};

seed()
  .then(() => pool.end())
  .catch(async (error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    await pool.end();
    process.exit(1);
  });
