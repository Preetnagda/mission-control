import { userRole } from "../db/schema/user";

export type UserRole = (typeof userRole.enumValues)[number];

/**
 * Every permission the API recognises, named `resource:action[:scope]`.
 *
 * The `:own` / `:any` scope split is deliberate. Middleware runs before the
 * target row is loaded, so it can only answer "may this role ever do X".
 * Which variant a role holds is then used by a policy function in the service
 * layer, once the record exists, to apply the ownership check.
 */
export const PERMISSIONS = [
  "org:read",
  "org:update",

  "member:read",
  "member:invite",
  "member:update",

  "crew:read:any",
  "crew:read:own",
  "crew:update:any",
  "crew:update:own",

  "mission:read:any",
  "mission:read:assigned",
  "mission:create",
  "mission:update:any",
  "mission:update:own",
  "mission:submit",
  "mission:approve",

  "match:run",

  "assignment:create",
  "assignment:delete",
  "assignment:respond:own",

  "dashboard:org:read",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

/**
 * `satisfies Record<UserRole, ...>` makes adding a role to the schema enum a
 * compile error here until its permissions are assigned.
 */
const ROLE_PERMISSIONS = {
  DIRECTOR: [
    "org:read",
    "org:update",
    "member:read",
    "member:invite",
    "member:update",
    "crew:read:any",
    "crew:update:any",
    "mission:read:any",
    "mission:create",
    "mission:update:any",
    "mission:submit",
    // Holding this is not sufficient to approve: a policy check additionally
    // rejects approving a mission you authored.
    "mission:approve",
    "match:run",
    "assignment:create",
    "assignment:delete",
    "dashboard:org:read",
  ],
  MISSION_LEAD: [
    "member:read",
    "crew:read:any",
    "mission:read:any",
    "mission:create",
    "mission:update:own",
    "mission:submit",
    "match:run",
    "assignment:create",
    "assignment:delete",
    "dashboard:org:read",
  ],
  CREW_MEMBER: [
    "crew:read:own",
    "crew:update:own",
    "mission:read:assigned",
    "assignment:respond:own",
  ],
} as const satisfies Record<UserRole, readonly Permission[]>;

const LOOKUP: Record<UserRole, ReadonlySet<Permission>> = {
  DIRECTOR: new Set<Permission>(ROLE_PERMISSIONS.DIRECTOR),
  MISSION_LEAD: new Set<Permission>(ROLE_PERMISSIONS.MISSION_LEAD),
  CREW_MEMBER: new Set<Permission>(ROLE_PERMISSIONS.CREW_MEMBER),
};

export const can = (role: UserRole, permission: Permission): boolean =>
  LOOKUP[role].has(permission);

export const permissionsFor = (role: UserRole): readonly Permission[] =>
  ROLE_PERMISSIONS[role];
