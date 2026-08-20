import { toMonday } from '../../lib/week';
import type {
  AssignmentStatus,
  NewMission,
  NewMissionRequirement,
} from '../schema/mission';
import type { NewOrganization } from '../schema/organization';
import type { NewSkill } from '../schema/skill';
import type { NewUser } from '../schema/user';
import type { NewUserSkill } from '../schema/userSkill';

/**
 * Fixtures for local development and integration tests.
 *
 * Ids are fixed so tests can assert against them without querying first. They
 * are grouped by entity — `00000001-…` is a user, `00000002-…` a skill,
 * `00000003-…` a mission — which makes a stray id in a failing test readable.
 */
const uuid = (group: number, index: number): string =>
  `${group.toString(16).padStart(8, '0')}-0000-4000-8000-${index
    .toString(16)
    .padStart(12, '0')}`;

const userId = (n: number) => uuid(1, n);
const skillId = (n: number) => uuid(2, n);
const missionId = (n: number) => uuid(3, n);

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Dates are relative, never literals. A mission pinned to a fixed date silently
 * becomes a past mission a few months later, and "upcoming missions" empties
 * for no visible reason.
 *
 * Missions occupy whole weeks, so both ends snap to the week grid: `startsAt`
 * is a Monday and `endsAt` the Sunday that closes the last week. The database
 * has CHECK constraints saying exactly that, so a drifting fixture fails the
 * seed rather than producing data the API would have rejected.
 */
const mondayWeeksFromNow = (weeks: number): Date =>
  new Date(toMonday(new Date()).getTime() + weeks * 7 * MS_PER_DAY);

const sundayEnding = (start: Date, weekCount: number): Date =>
  new Date(start.getTime() + weekCount * 7 * MS_PER_DAY - 1);

/** A mission's window, given its first week and how many weeks it runs. */
const daysFromNow = (days: number): Date =>
  new Date(Date.now() + days * MS_PER_DAY);

const span = (startWeek: number, weekCount: number) => {
  const startsAt = mondayWeeksFromNow(startWeek);
  return { startsAt, endsAt: sundayEnding(startsAt, weekCount) };
};

/** Every seeded account shares this. Local development only. */
export const SEED_PASSWORD = 'mission-control-dev';

export const ORG = {
  asa: 'australian-space-agency',
  nasa: 'nasa',
} as const;

export const organizations: NewOrganization[] = [
  { id: ORG.asa, name: 'Australian Space Agency', status: 'ACTIVE' },
  { id: ORG.nasa, name: 'NASA', status: 'ACTIVE' },
];

// ---------------------------------------------------------------------------
// People
// ---------------------------------------------------------------------------

/** The runner derives `passwordHash` — a literal hash would rot silently. */
export type SeedUser = Omit<NewUser, 'passwordHash' | 'createdAt' | 'updatedAt'>;

/**
 * Two Directors per organization is deliberate: with only one, every mission
 * that Director authors is permanently unapprovable, because nobody may approve
 * their own work.
 */
export const ASA = {
  directorMarcus: userId(1),
  directorPriya: userId(2),
  leadToby: userId(3),
  leadElise: userId(4),
  leadHarun: userId(5),
} as const;

export const ASA_CREW = {
  amara: userId(6),
  ben: userId(7),
  chloe: userId(8),
  dev: userId(9),
  elena: userId(10),
  finn: userId(11),
  grace: userId(12),
  hugo: userId(13),
  isla: userId(14),
  jonas: userId(15),
  kiri: userId(16),
  liam: userId(17),
  maya: userId(18),
  noah: userId(19),
} as const;

export const NASA = {
  directorDiane: userId(21),
  directorRay: userId(22),
  leadSofia: userId(23),
  leadWesley: userId(24),
  leadNadia: userId(25),
} as const;

export const NASA_CREW = {
  aaron: userId(26),
  bianca: userId(27),
  caleb: userId(28),
  daria: userId(29),
  ethan: userId(30),
  farah: userId(31),
  gabriel: userId(32),
  hana: userId(33),
  idris: userId(34),
  julia: userId(35),
  kwame: userId(36),
  lena: userId(37),
  mateo: userId(38),
  nora: userId(39),
  omar: userId(40),
} as const;

const person = (
  organizationId: string,
  domain: string,
  id: string,
  name: string,
  mailbox: string,
  role: SeedUser['role'],
): SeedUser => ({
  id,
  organizationId,
  name,
  email: `${mailbox}@${domain}`,
  role,
  status: 'ACTIVE',
});

const asa = (id: string, name: string, mailbox: string, role: SeedUser['role']) =>
  person(ORG.asa, 'asa.example', id, name, mailbox, role);

const nasa = (id: string, name: string, mailbox: string, role: SeedUser['role']) =>
  person(ORG.nasa, 'nasa.example', id, name, mailbox, role);

export const users: SeedUser[] = [
  // --- Australian Space Agency: 2 directors, 3 leads, 14 crew -------------
  asa(ASA.directorMarcus, 'Marcus Whitlock', 'marcus', 'DIRECTOR'),
  asa(ASA.directorPriya, 'Priya Raman', 'priya', 'DIRECTOR'),
  asa(ASA.leadToby, 'Toby Nguyen', 'toby', 'MISSION_LEAD'),
  asa(ASA.leadElise, 'Elise Fontaine', 'elise', 'MISSION_LEAD'),
  asa(ASA.leadHarun, 'Harun Osei', 'harun', 'MISSION_LEAD'),
  asa(ASA_CREW.amara, 'Amara Okonkwo', 'amara', 'CREW_MEMBER'),
  asa(ASA_CREW.ben, 'Ben Castellano', 'ben', 'CREW_MEMBER'),
  asa(ASA_CREW.chloe, 'Chloe Dawson', 'chloe', 'CREW_MEMBER'),
  asa(ASA_CREW.dev, 'Dev Kulkarni', 'dev', 'CREW_MEMBER'),
  asa(ASA_CREW.elena, 'Elena Vasquez', 'elena', 'CREW_MEMBER'),
  asa(ASA_CREW.finn, 'Finn O’Sullivan', 'finn', 'CREW_MEMBER'),
  asa(ASA_CREW.grace, 'Grace Tanaka', 'grace', 'CREW_MEMBER'),
  asa(ASA_CREW.hugo, 'Hugo Lindqvist', 'hugo', 'CREW_MEMBER'),
  asa(ASA_CREW.isla, 'Isla Mackenzie', 'isla', 'CREW_MEMBER'),
  asa(ASA_CREW.jonas, 'Jonas Weber', 'jonas', 'CREW_MEMBER'),
  asa(ASA_CREW.kiri, 'Kiri Waititi', 'kiri', 'CREW_MEMBER'),
  asa(ASA_CREW.liam, 'Liam Brennan', 'liam', 'CREW_MEMBER'),
  asa(ASA_CREW.maya, 'Maya Sharma', 'maya', 'CREW_MEMBER'),
  asa(ASA_CREW.noah, 'Noah Petrov', 'noah', 'CREW_MEMBER'),

  // --- NASA: 2 directors, 3 leads, 15 crew --------------------------------
  nasa(NASA.directorDiane, 'Diane Colefax', 'diane', 'DIRECTOR'),
  nasa(NASA.directorRay, 'Ray Okafor', 'ray', 'DIRECTOR'),
  nasa(NASA.leadSofia, 'Sofia Marchetti', 'sofia', 'MISSION_LEAD'),
  nasa(NASA.leadWesley, 'Wesley Kim', 'wesley', 'MISSION_LEAD'),
  nasa(NASA.leadNadia, 'Nadia Haddad', 'nadia', 'MISSION_LEAD'),
  nasa(NASA_CREW.aaron, 'Aaron Delgado', 'aaron', 'CREW_MEMBER'),
  nasa(NASA_CREW.bianca, 'Bianca Rossi', 'bianca', 'CREW_MEMBER'),
  nasa(NASA_CREW.caleb, 'Caleb Nwosu', 'caleb', 'CREW_MEMBER'),
  nasa(NASA_CREW.daria, 'Daria Volkov', 'daria', 'CREW_MEMBER'),
  nasa(NASA_CREW.ethan, 'Ethan Brightwater', 'ethan', 'CREW_MEMBER'),
  nasa(NASA_CREW.farah, 'Farah Aziz', 'farah', 'CREW_MEMBER'),
  nasa(NASA_CREW.gabriel, 'Gabriel Santos', 'gabriel', 'CREW_MEMBER'),
  nasa(NASA_CREW.hana, 'Hana Ito', 'hana', 'CREW_MEMBER'),
  nasa(NASA_CREW.idris, 'Idris Bello', 'idris', 'CREW_MEMBER'),
  nasa(NASA_CREW.julia, 'Julia Novak', 'julia', 'CREW_MEMBER'),
  nasa(NASA_CREW.kwame, 'Kwame Mensah', 'kwame', 'CREW_MEMBER'),
  nasa(NASA_CREW.lena, 'Lena Fischer', 'lena', 'CREW_MEMBER'),
  nasa(NASA_CREW.mateo, 'Mateo Alvarez', 'mateo', 'CREW_MEMBER'),
  nasa(NASA_CREW.nora, 'Nora Sandberg', 'nora', 'CREW_MEMBER'),
  nasa(NASA_CREW.omar, 'Omar Rahimi', 'omar', 'CREW_MEMBER'),
];

// ---------------------------------------------------------------------------
// Skills
// ---------------------------------------------------------------------------

/**
 * The two taxonomies deliberately share no entries. Skills are tenant-scoped,
 * and identical lists would hide a leak rather than expose one.
 */
export const ASA_SKILLS = {
  earthObservation: skillId(1),
  groundStation: skillId(2),
  satelliteComms: skillId(3),
  remoteSensing: skillId(4),
  missionPlanning: skillId(5),
  thermalSystems: skillId(6),
  debrisTracking: skillId(7),
  payloadIntegration: skillId(8),
} as const;

export const NASA_SKILLS = {
  evaOperations: skillId(9),
  orbitalMechanics: skillId(10),
  lifeSupport: skillId(11),
  roboticArm: skillId(12),
  flightSoftware: skillId(13),
  propulsion: skillId(14),
  astrobiology: skillId(15),
  guidanceNavigation: skillId(16),
} as const;

export const skills: NewSkill[] = [
  { id: ASA_SKILLS.earthObservation, organizationId: ORG.asa, name: 'Earth Observation Analysis' },
  { id: ASA_SKILLS.groundStation, organizationId: ORG.asa, name: 'Ground Station Operations' },
  { id: ASA_SKILLS.satelliteComms, organizationId: ORG.asa, name: 'Satellite Communications' },
  { id: ASA_SKILLS.remoteSensing, organizationId: ORG.asa, name: 'Remote Sensing' },
  { id: ASA_SKILLS.missionPlanning, organizationId: ORG.asa, name: 'Mission Planning' },
  { id: ASA_SKILLS.thermalSystems, organizationId: ORG.asa, name: 'Spacecraft Thermal Systems' },
  { id: ASA_SKILLS.debrisTracking, organizationId: ORG.asa, name: 'Orbital Debris Tracking' },
  { id: ASA_SKILLS.payloadIntegration, organizationId: ORG.asa, name: 'Payload Integration' },

  { id: NASA_SKILLS.evaOperations, organizationId: ORG.nasa, name: 'EVA Operations' },
  { id: NASA_SKILLS.orbitalMechanics, organizationId: ORG.nasa, name: 'Orbital Mechanics' },
  { id: NASA_SKILLS.lifeSupport, organizationId: ORG.nasa, name: 'Life Support Systems' },
  { id: NASA_SKILLS.roboticArm, organizationId: ORG.nasa, name: 'Robotic Arm Operations' },
  { id: NASA_SKILLS.flightSoftware, organizationId: ORG.nasa, name: 'Flight Software' },
  { id: NASA_SKILLS.propulsion, organizationId: ORG.nasa, name: 'Propulsion Systems' },
  { id: NASA_SKILLS.astrobiology, organizationId: ORG.nasa, name: 'Astrobiology' },
  { id: NASA_SKILLS.guidanceNavigation, organizationId: ORG.nasa, name: 'Guidance, Navigation and Control' },
];

// ---------------------------------------------------------------------------
// Crew skill profiles
// ---------------------------------------------------------------------------

type Competency = NewUserSkill['competency'];

const claim =
  (organizationId: string) =>
  (
    userId: string,
    skillId: string,
    competency: Competency,
    approvedBy: string | null = null,
  ): NewUserSkill => ({
    organizationId,
    userId,
    skillId,
    competency,
    approvedBy,
  });

const asaClaim = claim(ORG.asa);
const nasaClaim = claim(ORG.nasa);

/**
 * Two things this distribution is shaped for.
 *
 * Every skill has several holders across all three competency levels, so the
 * matcher always has a ranked field rather than one obvious answer — a fixture
 * where each requirement has exactly one qualified person proves nothing about
 * ranking.
 *
 * Roughly a third of claims are left unapproved (`approvedBy: null`). Approval
 * is what separates a self-declared skill from one the organization stands
 * behind, so a seed where everything is vouched for hides that distinction
 * entirely — including from whatever weighting the matcher ends up applying.
 */
export const userSkills: NewUserSkill[] = [
  // --- Australian Space Agency --------------------------------------------
  asaClaim(ASA_CREW.amara, ASA_SKILLS.earthObservation, 'EXPERT', ASA.directorMarcus),
  asaClaim(ASA_CREW.amara, ASA_SKILLS.remoteSensing, 'EXPERT', ASA.directorMarcus),
  asaClaim(ASA_CREW.amara, ASA_SKILLS.missionPlanning, 'INTERMEDIATE'),

  asaClaim(ASA_CREW.ben, ASA_SKILLS.groundStation, 'EXPERT', ASA.directorPriya),
  asaClaim(ASA_CREW.ben, ASA_SKILLS.satelliteComms, 'INTERMEDIATE', ASA.directorPriya),

  asaClaim(ASA_CREW.chloe, ASA_SKILLS.remoteSensing, 'INTERMEDIATE', ASA.directorMarcus),
  asaClaim(ASA_CREW.chloe, ASA_SKILLS.earthObservation, 'BEGINNER'),

  asaClaim(ASA_CREW.dev, ASA_SKILLS.payloadIntegration, 'EXPERT', ASA.directorPriya),
  asaClaim(ASA_CREW.dev, ASA_SKILLS.thermalSystems, 'INTERMEDIATE', ASA.directorPriya),

  asaClaim(ASA_CREW.elena, ASA_SKILLS.thermalSystems, 'EXPERT', ASA.directorMarcus),
  asaClaim(ASA_CREW.elena, ASA_SKILLS.payloadIntegration, 'INTERMEDIATE'),

  asaClaim(ASA_CREW.finn, ASA_SKILLS.debrisTracking, 'EXPERT', ASA.directorMarcus),
  asaClaim(ASA_CREW.finn, ASA_SKILLS.missionPlanning, 'EXPERT', ASA.directorMarcus),
  asaClaim(ASA_CREW.finn, ASA_SKILLS.remoteSensing, 'INTERMEDIATE', ASA.directorPriya),

  asaClaim(ASA_CREW.grace, ASA_SKILLS.satelliteComms, 'EXPERT', ASA.directorPriya),
  asaClaim(ASA_CREW.grace, ASA_SKILLS.groundStation, 'INTERMEDIATE', ASA.directorPriya),

  asaClaim(ASA_CREW.hugo, ASA_SKILLS.groundStation, 'BEGINNER'),
  asaClaim(ASA_CREW.hugo, ASA_SKILLS.satelliteComms, 'BEGINNER'),

  asaClaim(ASA_CREW.isla, ASA_SKILLS.remoteSensing, 'EXPERT', ASA.directorMarcus),
  asaClaim(ASA_CREW.isla, ASA_SKILLS.earthObservation, 'INTERMEDIATE', ASA.directorMarcus),
  asaClaim(ASA_CREW.isla, ASA_SKILLS.debrisTracking, 'INTERMEDIATE'),

  asaClaim(ASA_CREW.jonas, ASA_SKILLS.missionPlanning, 'INTERMEDIATE', ASA.directorPriya),
  asaClaim(ASA_CREW.jonas, ASA_SKILLS.payloadIntegration, 'BEGINNER'),

  asaClaim(ASA_CREW.kiri, ASA_SKILLS.debrisTracking, 'INTERMEDIATE', ASA.directorMarcus),
  asaClaim(ASA_CREW.kiri, ASA_SKILLS.missionPlanning, 'BEGINNER'),

  asaClaim(ASA_CREW.liam, ASA_SKILLS.payloadIntegration, 'INTERMEDIATE', ASA.directorPriya),
  asaClaim(ASA_CREW.liam, ASA_SKILLS.thermalSystems, 'BEGINNER'),

  asaClaim(ASA_CREW.maya, ASA_SKILLS.earthObservation, 'EXPERT', ASA.directorPriya),
  asaClaim(ASA_CREW.maya, ASA_SKILLS.groundStation, 'INTERMEDIATE', ASA.directorMarcus),
  asaClaim(ASA_CREW.maya, ASA_SKILLS.satelliteComms, 'INTERMEDIATE'),

  asaClaim(ASA_CREW.noah, ASA_SKILLS.remoteSensing, 'BEGINNER'),
  asaClaim(ASA_CREW.noah, ASA_SKILLS.debrisTracking, 'BEGINNER'),

  // --- NASA ----------------------------------------------------------------
  nasaClaim(NASA_CREW.aaron, NASA_SKILLS.evaOperations, 'EXPERT', NASA.directorDiane),
  nasaClaim(NASA_CREW.aaron, NASA_SKILLS.lifeSupport, 'INTERMEDIATE', NASA.directorDiane),

  nasaClaim(NASA_CREW.bianca, NASA_SKILLS.orbitalMechanics, 'EXPERT', NASA.directorRay),
  nasaClaim(NASA_CREW.bianca, NASA_SKILLS.guidanceNavigation, 'EXPERT', NASA.directorRay),

  nasaClaim(NASA_CREW.caleb, NASA_SKILLS.roboticArm, 'EXPERT', NASA.directorDiane),
  nasaClaim(NASA_CREW.caleb, NASA_SKILLS.evaOperations, 'INTERMEDIATE', NASA.directorDiane),

  nasaClaim(NASA_CREW.daria, NASA_SKILLS.flightSoftware, 'EXPERT', NASA.directorRay),
  nasaClaim(NASA_CREW.daria, NASA_SKILLS.guidanceNavigation, 'INTERMEDIATE', NASA.directorRay),

  nasaClaim(NASA_CREW.ethan, NASA_SKILLS.lifeSupport, 'EXPERT', NASA.directorDiane),
  nasaClaim(NASA_CREW.ethan, NASA_SKILLS.evaOperations, 'INTERMEDIATE'),

  nasaClaim(NASA_CREW.farah, NASA_SKILLS.astrobiology, 'EXPERT', NASA.directorRay),
  nasaClaim(NASA_CREW.farah, NASA_SKILLS.lifeSupport, 'INTERMEDIATE', NASA.directorRay),

  nasaClaim(NASA_CREW.gabriel, NASA_SKILLS.propulsion, 'EXPERT', NASA.directorDiane),
  nasaClaim(NASA_CREW.gabriel, NASA_SKILLS.orbitalMechanics, 'INTERMEDIATE', NASA.directorDiane),

  nasaClaim(NASA_CREW.hana, NASA_SKILLS.roboticArm, 'INTERMEDIATE', NASA.directorRay),
  nasaClaim(NASA_CREW.hana, NASA_SKILLS.flightSoftware, 'INTERMEDIATE'),

  nasaClaim(NASA_CREW.idris, NASA_SKILLS.evaOperations, 'INTERMEDIATE', NASA.directorDiane),
  nasaClaim(NASA_CREW.idris, NASA_SKILLS.lifeSupport, 'BEGINNER'),

  nasaClaim(NASA_CREW.julia, NASA_SKILLS.guidanceNavigation, 'INTERMEDIATE', NASA.directorRay),
  nasaClaim(NASA_CREW.julia, NASA_SKILLS.orbitalMechanics, 'BEGINNER'),

  nasaClaim(NASA_CREW.kwame, NASA_SKILLS.propulsion, 'INTERMEDIATE', NASA.directorDiane),
  nasaClaim(NASA_CREW.kwame, NASA_SKILLS.flightSoftware, 'BEGINNER'),

  nasaClaim(NASA_CREW.lena, NASA_SKILLS.astrobiology, 'INTERMEDIATE', NASA.directorRay),
  nasaClaim(NASA_CREW.lena, NASA_SKILLS.roboticArm, 'BEGINNER'),

  nasaClaim(NASA_CREW.mateo, NASA_SKILLS.roboticArm, 'INTERMEDIATE', NASA.directorDiane),
  nasaClaim(NASA_CREW.mateo, NASA_SKILLS.orbitalMechanics, 'INTERMEDIATE', NASA.directorDiane),
  nasaClaim(NASA_CREW.mateo, NASA_SKILLS.evaOperations, 'BEGINNER'),

  nasaClaim(NASA_CREW.nora, NASA_SKILLS.lifeSupport, 'INTERMEDIATE', NASA.directorRay),
  nasaClaim(NASA_CREW.nora, NASA_SKILLS.flightSoftware, 'INTERMEDIATE', NASA.directorRay),

  nasaClaim(NASA_CREW.omar, NASA_SKILLS.propulsion, 'BEGINNER'),
  nasaClaim(NASA_CREW.omar, NASA_SKILLS.astrobiology, 'BEGINNER'),
  nasaClaim(NASA_CREW.omar, NASA_SKILLS.guidanceNavigation, 'BEGINNER'),
];

// ---------------------------------------------------------------------------
// Missions
// ---------------------------------------------------------------------------

export const MISSIONS = {
  asaReefMonitor: missionId(1),
  asaGroundRelay: missionId(2),
  asaDebrisSweep: missionId(3),
  asaKangaroo: missionId(4),
  nasaArtemisSortie: missionId(5),
  nasaEuropaStudy: missionId(6),
  nasaIssResupply: missionId(7),
  nasaGatewayFitout: missionId(8),
} as const;

/**
 * Between them these cover all seven statuses, so every lifecycle state can be
 * seen in the UI without walking a mission through four transitions to get there.
 *
 * The approval trail is kept consistent with what the API would actually
 * produce: `submittedAt` is set only once submitted, `approvedBy` only once
 * approved, and `approvedBy` is never the author — nobody approves their own.
 */
export const missions: NewMission[] = [
  // --- Australian Space Agency -------------------------------------------
  {
    id: MISSIONS.asaReefMonitor,
    organizationId: ORG.asa,
    name: 'Great Barrier Reef Bleaching Survey',
    description:
      'Multispectral passes over the northern reef to map coral bleaching extent ahead of the summer season.',
    status: 'COMPLETED',
    ...span(-11, 6),
    createdBy: ASA.leadToby,
    submittedAt: daysFromNow(-95),
    approvedBy: ASA.directorMarcus,
    approvedAt: daysFromNow(-90),
  },
  {
    id: MISSIONS.asaKangaroo,
    organizationId: ORG.asa,
    name: 'Kangaroo-1 Commissioning',
    description:
      'On-orbit commissioning and calibration of the Kangaroo-1 imaging payload.',
    status: 'ACTIVE',
    ...span(-2, 5),
    createdBy: ASA.leadElise,
    submittedAt: daysFromNow(-40),
    approvedBy: ASA.directorPriya,
    approvedAt: daysFromNow(-35),
  },
  {
    id: MISSIONS.asaGroundRelay,
    organizationId: ORG.asa,
    name: 'Southern Cross Ground Relay Upgrade',
    description:
      'Upgrade the Alice Springs ground segment to support simultaneous X-band downlink from three spacecraft.',
    status: 'PENDING_APPROVAL',
    ...span(6, 5),
    createdBy: ASA.leadHarun,
    submittedAt: daysFromNow(-3),
    approvedBy: null,
    approvedAt: null,
  },
  {
    id: MISSIONS.asaDebrisSweep,
    organizationId: ORG.asa,
    name: 'Low Earth Orbit Debris Census',
    description:
      'Catalogue sub-10cm debris across the 700-900km band using the upgraded tracking radar.',
    status: 'DRAFT',
    ...span(13, 6),
    createdBy: ASA.leadToby,
    submittedAt: null,
    approvedBy: null,
    approvedAt: null,
  },

  // --- NASA ----------------------------------------------------------------
  {
    id: MISSIONS.nasaIssResupply,
    organizationId: ORG.nasa,
    name: 'ISS Resupply Choreography 42',
    description:
      'Berthing, unload and disposal sequencing for the forty-second commercial resupply flight.',
    status: 'ACTIVE',
    ...span(-1, 4),
    createdBy: NASA.leadSofia,
    submittedAt: daysFromNow(-30),
    approvedBy: NASA.directorDiane,
    approvedAt: daysFromNow(-26),
  },
  {
    id: MISSIONS.nasaArtemisSortie,
    organizationId: ORG.nasa,
    name: 'Artemis Surface Sortie Rehearsal',
    description:
      'Full-duration EVA rehearsal for the lunar south pole sortie, including suit and rover interfaces.',
    status: 'APPROVED',
    ...span(5, 4),
    createdBy: NASA.leadWesley,
    submittedAt: daysFromNow(-14),
    approvedBy: NASA.directorRay,
    approvedAt: daysFromNow(-9),
  },
  {
    id: MISSIONS.nasaEuropaStudy,
    organizationId: ORG.nasa,
    name: 'Europa Sample Handling Study',
    description:
      'Feasibility study for contamination-free sample handling on an Europa lander.',
    status: 'REJECTED',
    ...span(6, 2),
    createdBy: NASA.leadNadia,
    submittedAt: daysFromNow(-20),
    approvedBy: null,
    approvedAt: null,
  },
  {
    id: MISSIONS.nasaGatewayFitout,
    organizationId: ORG.nasa,
    name: 'Lunar Gateway Habitation Fitout',
    description:
      'Internal fitout of the habitation module. Stood down pending the revised launch manifest.',
    status: 'CANCELLED',
    ...span(4, 6),
    createdBy: NASA.leadSofia,
    submittedAt: null,
    approvedBy: null,
    approvedAt: null,
  },
];

/** Ids are left to the database — nothing references a requirement by id yet. */
export const missionRequirements: NewMissionRequirement[] = [
  // Great Barrier Reef Bleaching Survey
  { organizationId: ORG.asa, missionId: MISSIONS.asaReefMonitor, skillId: ASA_SKILLS.earthObservation },
  { organizationId: ORG.asa, missionId: MISSIONS.asaReefMonitor, skillId: ASA_SKILLS.remoteSensing },

  // Kangaroo-1 Commissioning
  { organizationId: ORG.asa, missionId: MISSIONS.asaKangaroo, skillId: ASA_SKILLS.payloadIntegration },
  { organizationId: ORG.asa, missionId: MISSIONS.asaKangaroo, skillId: ASA_SKILLS.thermalSystems },
  { organizationId: ORG.asa, missionId: MISSIONS.asaKangaroo, skillId: ASA_SKILLS.groundStation },

  // Southern Cross Ground Relay Upgrade
  { organizationId: ORG.asa, missionId: MISSIONS.asaGroundRelay, skillId: ASA_SKILLS.groundStation },
  { organizationId: ORG.asa, missionId: MISSIONS.asaGroundRelay, skillId: ASA_SKILLS.satelliteComms },

  // Low Earth Orbit Debris Census
  { organizationId: ORG.asa, missionId: MISSIONS.asaDebrisSweep, skillId: ASA_SKILLS.debrisTracking },
  { organizationId: ORG.asa, missionId: MISSIONS.asaDebrisSweep, skillId: ASA_SKILLS.missionPlanning },
  { organizationId: ORG.asa, missionId: MISSIONS.asaDebrisSweep, skillId: ASA_SKILLS.remoteSensing },

  // ISS Resupply Choreography 42
  { organizationId: ORG.nasa, missionId: MISSIONS.nasaIssResupply, skillId: NASA_SKILLS.roboticArm },
  { organizationId: ORG.nasa, missionId: MISSIONS.nasaIssResupply, skillId: NASA_SKILLS.orbitalMechanics },
  { organizationId: ORG.nasa, missionId: MISSIONS.nasaIssResupply, skillId: NASA_SKILLS.lifeSupport },

  // Artemis Surface Sortie Rehearsal
  { organizationId: ORG.nasa, missionId: MISSIONS.nasaArtemisSortie, skillId: NASA_SKILLS.evaOperations },
  { organizationId: ORG.nasa, missionId: MISSIONS.nasaArtemisSortie, skillId: NASA_SKILLS.lifeSupport },
  { organizationId: ORG.nasa, missionId: MISSIONS.nasaArtemisSortie, skillId: NASA_SKILLS.guidanceNavigation },

  // Europa Sample Handling Study
  { organizationId: ORG.nasa, missionId: MISSIONS.nasaEuropaStudy, skillId: NASA_SKILLS.astrobiology },
  { organizationId: ORG.nasa, missionId: MISSIONS.nasaEuropaStudy, skillId: NASA_SKILLS.propulsion },

  // Lunar Gateway Habitation Fitout
  { organizationId: ORG.nasa, missionId: MISSIONS.nasaGatewayFitout, skillId: NASA_SKILLS.lifeSupport },
  { organizationId: ORG.nasa, missionId: MISSIONS.nasaGatewayFitout, skillId: NASA_SKILLS.flightSoftware },
  { organizationId: ORG.nasa, missionId: MISSIONS.nasaGatewayFitout, skillId: NASA_SKILLS.roboticArm },
];

// ---------------------------------------------------------------------------
// Crew assignments
// ---------------------------------------------------------------------------

/**
 * Weeks are given as indices into the mission's own week list rather than as
 * dates, so a fixture can never book someone outside the mission it belongs to.
 * Omitting `weeks` means the whole mission.
 *
 * `DECLINED` and `WITHDRAWN` rows get no calendar entries — that is precisely
 * what those statuses mean.
 */
export interface SeedAssignment {
  missionId: string;
  userId: string;
  status: AssignmentStatus;
  weeks?: number[];
}

/**
 * Shaped to exercise the rules rather than to look busy:
 *
 *  - Every live mission has a Mission Lead, so each one can pass the gate that
 *    blocks DRAFT → PENDING_APPROVAL without one.
 *  - Wesley leads two *overlapping* NASA missions, which only works because
 *    leads do not consume weeks.
 *  - Amara is on two non-overlapping ASA missions, which is the ordinary case
 *    the calendar has to allow.
 *  - Artemis and Europa overlap in weeks, so their crews are disjoint — the
 *    partial unique index would reject the seed otherwise, which makes the
 *    fixtures self-checking.
 *  - Every assignment status appears at least once.
 */
export const assignments: SeedAssignment[] = [
  // --- ASA: Great Barrier Reef (COMPLETED, 6 weeks) -----------------------
  { missionId: MISSIONS.asaReefMonitor, userId: ASA.leadToby, status: 'ACCEPTED' },
  { missionId: MISSIONS.asaReefMonitor, userId: ASA_CREW.amara, status: 'ACCEPTED' },
  { missionId: MISSIONS.asaReefMonitor, userId: ASA_CREW.chloe, status: 'ACCEPTED', weeks: [0, 1, 2] },
  { missionId: MISSIONS.asaReefMonitor, userId: ASA_CREW.isla, status: 'ACCEPTED', weeks: [3, 4, 5] },

  // --- ASA: Kangaroo-1 (ACTIVE, 5 weeks) ----------------------------------
  { missionId: MISSIONS.asaKangaroo, userId: ASA.leadElise, status: 'ACCEPTED' },
  { missionId: MISSIONS.asaKangaroo, userId: ASA_CREW.dev, status: 'ACCEPTED' },
  { missionId: MISSIONS.asaKangaroo, userId: ASA_CREW.elena, status: 'ACCEPTED' },
  { missionId: MISSIONS.asaKangaroo, userId: ASA_CREW.liam, status: 'ACCEPTED', weeks: [0, 1, 2] },

  // --- ASA: Southern Cross Ground Relay (PENDING_APPROVAL, 5 weeks) -------
  { missionId: MISSIONS.asaGroundRelay, userId: ASA.leadHarun, status: 'ACCEPTED' },
  { missionId: MISSIONS.asaGroundRelay, userId: ASA_CREW.ben, status: 'PROPOSED' },
  { missionId: MISSIONS.asaGroundRelay, userId: ASA_CREW.grace, status: 'PROPOSED', weeks: [0, 1, 2] },
  { missionId: MISSIONS.asaGroundRelay, userId: ASA_CREW.hugo, status: 'PROPOSED', weeks: [3, 4] },
  // Asked and said no. Holds no weeks, and no longer sees the mission.
  { missionId: MISSIONS.asaGroundRelay, userId: ASA_CREW.jonas, status: 'DECLINED' },

  // --- ASA: Debris Census (DRAFT, 6 weeks) --------------------------------
  { missionId: MISSIONS.asaDebrisSweep, userId: ASA.leadToby, status: 'ACCEPTED' },
  { missionId: MISSIONS.asaDebrisSweep, userId: ASA_CREW.finn, status: 'PROPOSED' },
  { missionId: MISSIONS.asaDebrisSweep, userId: ASA_CREW.kiri, status: 'PROPOSED', weeks: [0, 1, 2] },
  // Also on the Reef survey, months earlier — different weeks, so no clash.
  { missionId: MISSIONS.asaDebrisSweep, userId: ASA_CREW.amara, status: 'PROPOSED' },

  // --- NASA: ISS Resupply (ACTIVE, 4 weeks) -------------------------------
  { missionId: MISSIONS.nasaIssResupply, userId: NASA.leadSofia, status: 'ACCEPTED' },
  { missionId: MISSIONS.nasaIssResupply, userId: NASA_CREW.caleb, status: 'ACCEPTED' },
  { missionId: MISSIONS.nasaIssResupply, userId: NASA_CREW.hana, status: 'ACCEPTED' },
  { missionId: MISSIONS.nasaIssResupply, userId: NASA_CREW.mateo, status: 'ACCEPTED', weeks: [0, 1] },

  // --- NASA: Artemis Sortie (APPROVED, 4 weeks) ---------------------------
  { missionId: MISSIONS.nasaArtemisSortie, userId: NASA.leadWesley, status: 'ACCEPTED' },
  { missionId: MISSIONS.nasaArtemisSortie, userId: NASA_CREW.aaron, status: 'ACCEPTED' },
  { missionId: MISSIONS.nasaArtemisSortie, userId: NASA_CREW.ethan, status: 'ACCEPTED' },
  { missionId: MISSIONS.nasaArtemisSortie, userId: NASA_CREW.idris, status: 'PROPOSED', weeks: [0, 1] },

  // --- NASA: Europa Study (REJECTED, 2 weeks) -----------------------------
  // Rejected missions keep their crew: they can go back to DRAFT and be
  // resubmitted, and re-staffing from scratch each time would be punishing.
  { missionId: MISSIONS.nasaEuropaStudy, userId: NASA.leadNadia, status: 'ACCEPTED' },
  // Overlaps Artemis in weeks. Allowed only because leads do not occupy.
  { missionId: MISSIONS.nasaEuropaStudy, userId: NASA.leadWesley, status: 'ACCEPTED' },
  { missionId: MISSIONS.nasaEuropaStudy, userId: NASA_CREW.farah, status: 'PROPOSED' },
  { missionId: MISSIONS.nasaEuropaStudy, userId: NASA_CREW.lena, status: 'PROPOSED' },

  // --- NASA: Gateway Fitout (CANCELLED, 6 weeks) --------------------------
  // Cancelling released everyone: the requests survive as history, the weeks
  // do not. Its window overlaps Artemis and Europa, which is only harmless
  // because nobody holds those weeks any more.
  { missionId: MISSIONS.nasaGatewayFitout, userId: NASA.leadSofia, status: 'WITHDRAWN' },
  { missionId: MISSIONS.nasaGatewayFitout, userId: NASA_CREW.gabriel, status: 'WITHDRAWN' },
];
