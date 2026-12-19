# Mission Control API

Base URL: `http://localhost:3000/api`
All requests and responses are JSON. Send `Content-Type: application/json` on any request with a body.

## Authentication

Login, signup, and invite acceptance return a JWT. Send it on every authenticated request:

```
Authorization: Bearer <token>
```

The token expires after `expiresIn` seconds (currently 28800 = 8 hours). There is no refresh
endpoint yet — when it expires, the user logs in again. The token cannot be revoked before it
expires, so a suspended user keeps access until then.

## Common shapes

**Session payload** — returned by login, signup, and invite acceptance:

```json
{
  "token": "eyJhbGciOi...",
  "expiresIn": 28800,
  "user": { "id": "uuid", "name": "Ada Vance", "email": "ada@orbital.example", "role": "DIRECTOR" },
  "organization": { "id": "orbital-dynamics", "name": "Orbital Dynamics" },
  "permissions": ["org:read", "member:invite", "..."]
}
```

**Validation failure** — any endpoint, status `400`:

```json
{
  "error": "validation_error",
  "issues": { "email": ["Invalid email address"], "password": ["Password must be at least 12 characters"] }
}
```

`issues` is keyed by field name. Nested fields (like `director.name`) appear under their top-level
key only, so show a general message for those rather than trying to map them to inputs.

**Other errors** are `{ "error": "<code>" }`, sometimes with an extra field. Codes are listed per
endpoint below.

## Roles and permissions

Three roles: `DIRECTOR`, `MISSION_LEAD`, `CREW_MEMBER`.

The `permissions` array in the session payload is what the UI should gate on — check for the
permission string rather than comparing the role, so the mapping can change server-side without a
UI release. The server enforces independently; hiding a control is a convenience, not a guarantee.

| Permission | DIRECTOR | MISSION_LEAD | CREW_MEMBER |
|---|:--:|:--:|:--:|
| `org:read`, `org:update` | ✅ | | |
| `member:read` | ✅ | ✅ | |
| `member:invite`, `member:update` | ✅ | | |
| `skill:read` | ✅ | ✅ | ✅ |
| `skill:create`, `skill:delete` | ✅ | | |
| `crew:read:any` | ✅ | ✅ | |
| `crew:update:any` | ✅ | | |
| `crew:read:own`, `crew:update:own` | ✅ | ✅ | ✅ |
| `crew:skill:approve` | ✅ | ✅ | |
| `mission:read:any` | ✅ | ✅ | |
| `mission:read:assigned` | | | ✅ |
| `mission:create` | ✅ | ✅ | |
| `mission:update:any` | ✅ | | |
| `mission:update:own` | | ✅ | |
| `mission:submit` | ✅ | ✅ | |
| `mission:approve` | ✅ | | |
| `match:run` | ✅ | ✅ | |
| `assignment:create`, `assignment:delete` | ✅ | ✅ | |
| `assignment:respond:own` | ✅ | ✅ | ✅ |
| `dashboard:org:read` | ✅ | ✅ | |

Permissions ending in `:own` mean the server will additionally check ownership of the specific
record. Holding `mission:approve` does not mean every mission is approvable — a Director cannot
approve a mission they authored.

---

# Endpoints

## `GET /health`

No auth. Liveness check.

**200** → `{ "status": "ok", "timestamp": "2026-08-11T10:15:56.355Z" }`

---

## `POST /organizations`

No auth. Creates an organization and its first Director together, and signs that Director in.
This is the signup form.

**Request**

| Field | Type | Rules |
|---|---|---|
| `organizationName` | string | 1–100 characters |
| `director.name` | string | 1–200 characters |
| `director.email` | string | Valid email, max 254 characters |
| `director.password` | string | 12–512 characters |

```json
{
  "organizationName": "Orbital Dynamics",
  "director": { "name": "Ada Vance", "email": "ada@orbital.example", "password": "correct-horse-battery" }
}
```

**201** → session payload. The new user's role is always `DIRECTOR`.

**400**

| `error` | Meaning |
|---|---|
| `validation_error` | See `issues` |
| `too_short` | The name reduces to fewer than 3 usable characters |
| `reserved` | The derived id is reserved (`api`, `admin`, `login`, …) |
| `taken` | An organization with that id already exists |
| `email_exists` | That email already has an account **in any organization** |

Every `400` except `validation_error` also includes `organizationId` — the id derived from the
name — so the form can show what would have been created.

Email addresses are globally unique. Someone who already belongs to another organization cannot
create a new one with the same address.

---

## `GET /organizations/check-name`

No auth. Live availability feedback while the user types the organization name.

**Query**: `name` — string, 1–100 characters. Example: `/organizations/check-name?name=Orbital%20Dynamics`

**200**

```json
{ "name": "Orbital Dynamics", "organizationId": "orbital-dynamics", "available": true }
```

```json
{ "name": "API", "organizationId": "api", "available": false, "reason": "reserved" }
```

`reason` appears only when `available` is `false`, and is `too_short`, `reserved`, or `taken`.

An unusable name is a **200**, not an error — render it as inline field feedback. Only a malformed
query gives `400 validation_error`.

This is advisory. The name can be taken between the check and submitting the form, so
`POST /organizations` can still return `taken`. Handle both.

The derived id (`organizationId`) is the permanent identifier for the organization and is what the
user types when logging in — worth showing it during signup so they recognise it later.

---

## `POST /auth/login`

No auth.

**Request**

| Field | Type | Rules |
|---|---|---|
| `organizationId` | string | 1–63 characters, lowercase letters, digits and hyphens only |
| `email` | string | Valid email, max 254 characters |
| `password` | string | 1–512 characters |

```json
{ "organizationId": "orbital-dynamics", "email": "ada@orbital.example", "password": "correct-horse-battery" }
```

**200** → session payload.

**Errors**

| Status | `error` | Meaning |
|---|---|---|
| 400 | `validation_error` | See `issues` |
| 401 | `invalid_credentials` | Wrong password, unknown email, **or** unknown organization |
| 403 | `account_suspended` | Password was correct; the account is suspended |
| 403 | `organization_suspended` | Password was correct; the whole organization is suspended |

The three `401` causes are deliberately indistinguishable — show one message such as
"Check your organization, email and password."

A user who has been invited but has not accepted their link yet has no password, so they get
`401` too.

**UI note:** the user must supply their organization id to log in. Consider a route like
`/o/orbital-dynamics/login` so the field can be pre-filled from the URL and the link is shareable.

---

## `GET /users`

**Requires** `Authorization` header and the `member:read` permission (Directors and Mission Leads).

Every user in the caller's own organization, sorted by name. The organization comes from the token —
there is no parameter for it and no way to read another organization's users.

**200**

```json
{
  "users": [
    {
      "id": "uuid",
      "name": "Ada Vance",
      "email": "ada@orbital.example",
      "role": "DIRECTOR",
      "status": "ACTIVE",
      "lastLoginAt": null,
      "createdAt": "2026-08-11T10:15:56.303Z"
    }
  ]
}
```

`status` is `INVITED`, `ACTIVE`, or `SUSPENDED`. `INVITED` means the person has been sent a link but
has not set a password yet — show them as pending. `lastLoginAt` is `null` until they log in.

**Errors**

| Status | `error` | Meaning |
|---|---|---|
| 401 | `unauthenticated` / `invalid_token` | Missing, malformed, or expired token |
| 403 | `forbidden` | Role lacks the permission; response includes `"permission": "member:read"` |

Crew Members get `403`. There is no paging or filtering yet — the whole list comes back in one call.

---

## Crew skill profiles

A person's profile is a set of claims: *"I have this skill, at this level."* Each claim carries a
`competency` and an `approvedBy`.

`competency` is one of `BEGINNER`, `INTERMEDIATE`, `EXPERT` — in that order, which is meaningful:
`EXPERT` outranks `INTERMEDIATE`.

`approvedBy` is the user id of whoever vouched for the claim, or `null` while nobody has. Treat
`null` as "self-declared, unverified" and show it differently — the distinction is the whole point
of the field.

**Re-declaring a skill clears its approval.** An approval vouches for a *specific* level, so
changing `BEGINNER` → `EXPERT` resets `approvedBy` to `null` and the claim needs vouching again.
Warn the user before they overwrite an approved claim.

A claim object looks like:

```json
{
  "skillId": "uuid",
  "name": "Orbital Mechanics",
  "competency": "INTERMEDIATE",
  "approvedBy": "uuid-or-null",
  "updatedAt": "2026-08-16T09:00:03.323Z"
}
```

---

## `GET /users/me/skills`

**Requires** `Authorization` and `crew:read:own` — every role has it, including Directors, who may
also be assignable crew.

**200** → `{ "skills": [ <claim>, ... ] }`, sorted by skill name. Empty array if none declared.

---

## `PUT /users/me/skills`

**Requires** `Authorization` and `crew:update:own` — every role.

Declares or re-declares the caller's own competency. `PUT`, not `POST`: sending the same `skillId`
twice updates the existing claim rather than creating a second one, so the client does not need to
know whether the claim already exists.

**Request**

| Field | Type | Rules |
|---|---|---|
| `skillId` | string | UUID of a skill in this organization |
| `competency` | string | `BEGINNER`, `INTERMEDIATE`, or `EXPERT` |

**200** → `{ "skill": <claim> }`. Note `approvedBy` comes back `null` — see above.

**Errors**

| Status | `error` | Meaning |
|---|---|---|
| 400 | `validation_error` | Bad UUID, or a competency outside the three values |
| 404 | `skill_not_found` | Unknown skill, or one belonging to another organization |
| 401 | `unauthenticated` / `invalid_token` | |

---

## `DELETE /users/me/skills/:skillId`

**Requires** `Authorization` and `crew:update:own` — every role.

Removes the caller's own claim. Callers can only ever delete their own.

**204** → removed, no body.

**400** `validation_error` if `:skillId` is not a UUID. **404** `not_found` if the caller had not
declared that skill — so a double-submit gives `404` on the second attempt, which is safe to treat
as success.

---

## `GET /users/:userId/skills`

**Requires** `Authorization` and `crew:read:any` (Directors and Mission Leads).

Another person's claims — what an approver reads before deciding to vouch.

**200** → `{ "skills": [ <claim>, ... ] }`

**Errors**

| Status | `error` | Meaning |
|---|---|---|
| 400 | `validation_error` | `:userId` is not a UUID |
| 404 | `not_found` | Unknown user, **or** one from another organization |
| 403 | `forbidden` | Crew Members get this; they can only read their own |

---

## `POST /users/:userId/skills/:skillId/approve`

**Requires** `Authorization` and `crew:skill:approve` (Directors and Mission Leads).

Vouches for someone's claim at its current level, setting `approvedBy` to the caller.

**200** → `{ "skill": <claim> }` with `approvedBy` now populated.

**Errors**

| Status | `error` | Meaning |
|---|---|---|
| 400 | `validation_error` | `:userId` or `:skillId` is not a UUID |
| 400 | `self_approval` | Nobody vouches for their own competency |
| 404 | `not_found` | No such claim in this organization |
| 403 | `forbidden` | Response includes `"permission": "crew:skill:approve"` |

There is no un-approve endpoint. To revoke, the claim has to be re-declared, which clears it.

**UI note:** hide or disable the approve control on the viewer's own profile — the server returns
`self_approval`, but it is a better experience not to offer it.

---

## `GET /skills`

**Requires** `Authorization` header and `skill:read` — every role has it.

The organization's skill taxonomy, sorted by name. Each organization defines its own; a skill named
"EVA Operations" in one organization is unrelated to one of the same name in another.

**200**

```json
{
  "skills": [
    { "id": "uuid", "name": "EVA Operations", "createdAt": "2026-08-12T07:07:48.768Z" }
  ]
}
```

A brand-new organization starts with an empty list. Mission requirements are built from these, so
prompt a Director to add skills before anything else works.

**Errors**: `401 unauthenticated` / `invalid_token`.

---

## `POST /skills`

**Requires** `Authorization` header and `skill:create` (Directors only).

**Request**

| Field | Type | Rules |
|---|---|---|
| `name` | string | 1–100 characters, whitespace trimmed |

**201** → `{ "skill": { "id": "uuid", "name": "EVA Operations", "createdAt": "..." } }`

**Errors**

| Status | `error` | Meaning |
|---|---|---|
| 400 | `validation_error` | See `issues` |
| 400 | `skill_exists` | A skill with that name already exists in this organization |
| 401 | `unauthenticated` / `invalid_token` | |
| 403 | `forbidden` | Response includes `"permission": "skill:create"` |

Names are compared **case-insensitively**, so `eva operations` collides with `EVA Operations`.
Mission Leads and Crew Members get `403` — only Directors change the taxonomy.

---

## `DELETE /skills/:id`

**Requires** `Authorization` header and `skill:delete` (Directors only).

`:id` must be a UUID; anything else is `400 validation_error`.

**204** → deleted, no response body.

**Errors**

| Status | `error` | Meaning |
|---|---|---|
| 400 | `validation_error` | `:id` is not a UUID |
| 400 | `in_use` | A mission still requires this skill |
| 401 | `unauthenticated` / `invalid_token` | |
| 403 | `forbidden` | Response includes `"permission": "skill:delete"` |
| 404 | `not_found` | Unknown id, **or** it belongs to another organization |

A skill referenced by any mission's requirements cannot be deleted — remove it from those missions
first. For `in_use`, tell the user the skill is still required by a mission rather than showing a
generic failure.

`404` deliberately covers both "does not exist" and "belongs to someone else", so ids cannot be
probed across organizations.

---

## Scheduling: weeks

Crew are scheduled by the **week**, and a week is identified by its **Monday** as `YYYY-MM-DD`
(`"2026-10-05"`). Everything is UTC — note that Monday 00:00 UTC is Monday 11:00 in Sydney, so an
Australian crew member's week starts mid-morning local.

**Missions occupy whole weeks.** `startsAt` must be a Monday and `endsAt` a Sunday; anything else is
`400 validation_error`. The API does **not** snap your dates — it rejects them, so nothing is ever
silently rewritten. Sending a start date plus a duration in weeks, then computing
`start + weeks * 7 - 1ms`, gives a valid pair.

**A crew member holds one mission per week.** Booking someone on a week they already hold is
refused. Two rules qualify this:

- **Mission Leads are exempt** — they run several missions at once, so their bookings are recorded
  but never block.
- Only `PROPOSED` and `ACCEPTED` hold weeks. Declining or being withdrawn releases them immediately.

A crew member's calendar stores **only booked weeks**. A week absent from the response is free —
there is no "available" record to look for.

---

## Missions

A mission has a name, a timeline, a set of required skills, and a status. Status changes go through
their own endpoint — `PATCH /missions/:id/status` — and never through mission creation or editing.

### Lifecycle

```
DRAFT ──▶ PENDING_APPROVAL ──▶ APPROVED ──▶ ACTIVE ──▶ COMPLETED
  │         │       │
  │         │       └──▶ REJECTED ──▶ DRAFT
  │         └──▶ DRAFT   (author withdraws)
  └──────────────────────────────────────────▶ CANCELLED
```

`COMPLETED` and `CANCELLED` are terminal. Anything before `COMPLETED` can be cancelled.

| From | Allowed next |
|---|---|
| `DRAFT` | `PENDING_APPROVAL`, `CANCELLED` |
| `PENDING_APPROVAL` | `APPROVED`, `REJECTED`, `DRAFT`, `CANCELLED` |
| `REJECTED` | `DRAFT`, `CANCELLED` |
| `APPROVED` | `ACTIVE`, `CANCELLED` |
| `ACTIVE` | `COMPLETED`, `CANCELLED` |
| `COMPLETED`, `CANCELLED` | — |

Anything not in this table is `400 invalid_transition`. The table is here for reference — don't
re-implement it client-side; detail responses carry a `transitions` array already filtered for the
caller.

### Who can make which move

| Move | Requirement |
|---|---|
| → `PENDING_APPROVAL` | `mission:submit`, edit rights, **and at least one Mission Lead on the crew** |
| → `APPROVED` / `REJECTED` | `mission:approve` (Directors), **and not the mission's author** |
| everything else | `mission:update:any`, or `mission:update:own` if the caller wrote it |

**Nobody approves or rejects a mission they created** — a Director who authored one gets
`400 self_approval` despite holding `mission:approve`. A second Director has to sign it off. This is
already reflected in `transitions`, so rendering from that array hides the controls for you.

**A mission cannot leave `DRAFT` without a Mission Lead on its crew.** Submitting one without gives
`400 missing_mission_lead`, and `transitions` omits `PENDING_APPROVAL` until a lead is assigned — so
gating on `transitions` is enough, and you never need to compute this rule client-side.

**Returning to `DRAFT` clears `submittedAt`, `approvedBy` and `approvedAt`**, so a mission that goes
back for edits must be re-submitted and re-approved. Don't cache those fields across a transition.

### Mission objects

List returns a summary:

```json
{
  "id": "uuid",
  "name": "Artemis IV",
  "status": "DRAFT",
  "startsAt": "2026-10-01T00:00:00.000Z",
  "endsAt": "2026-10-20T00:00:00.000Z",
  "createdBy": "uuid",
  "createdByName": "Jim Lovell",
  "createdAt": "2026-08-16T09:27:26.642Z"
}
```

Detail adds `description`, `submittedAt`, `approvedBy`, `approvedAt`, `updatedAt`, plus:

```json
{
  "transitions": [
    { "to": "PENDING_APPROVAL", "terminal": false },
    { "to": "CANCELLED", "terminal": true }
  ],
  "requirements": [{ "skillId": "uuid", "name": "Orbital Mechanics" }],
  "assignments": [
    { "userId": "uuid", "name": "Sally Ride", "status": "PROPOSED", "requirementId": null }
  ]
}
```

`transitions` is the status moves **this caller** may make on **this mission** right now — the
lifecycle table already filtered by permission and authorship. Render one control per entry and send
`to` to `PATCH /missions/:id/status`; an empty array means no moves are open. `terminal` marks a
status nothing follows, worth a confirmation prompt. It is computed per request, so refetch after
every transition rather than caching it.

Assignment `status` is `PROPOSED`, `ACCEPTED`, `DECLINED`, or `WITHDRAWN`. Assignments are readable
here but there is **no endpoint to create or change them yet**.

---

## `POST /missions`

**Requires** `Authorization` and `mission:create` (Directors and Mission Leads).

**Request**

| Field | Type | Rules |
|---|---|---|
| `name` | string | 1–200 characters |
| `description` | string | Optional, max 5000 characters |
| `startsAt` | string | ISO 8601 date-time falling on a **Monday** (UTC) |
| `endsAt` | string | ISO 8601 date-time falling on a **Sunday** (UTC), after `startsAt` |
| `skillIds` | string[] | Optional, defaults to `[]`. UUIDs of skills in this organization, max 50 |

**201** → `{ "mission": <detail> }`. Always created as `DRAFT` — status cannot be set here.

**Errors**

| Status | `error` | Meaning |
|---|---|---|
| 400 | `validation_error` | Includes `endsAt` when the timeline is backwards |
| 404 | `skill_not_found` | A skill id is unknown or belongs to another organization |
| 403 | `forbidden` | Crew Members get this |

Duplicate ids in `skillIds` are collapsed, so sending the same skill twice is harmless.

---

## `GET /missions`

**Requires** `Authorization` and `mission:read:any` **or** `mission:read:assigned` — every role
qualifies, but they see different things.

- Directors and Mission Leads (`mission:read:any`) see every mission in the organization.
- Crew Members (`mission:read:assigned`) see **only missions they are assigned to** — an empty array
  until someone assigns them.

**200** → `{ "missions": [<summary>] }`, newest `startsAt` first.

No filtering or paging yet; filter client-side on `status` for now.

---

## `GET /missions/:id`

**Requires** `Authorization` and `mission:read:any` or `mission:read:assigned`.

**200** → `{ "mission": <detail> }`

**404** `not_found` covers unknown, another organization's, **and** a mission the caller isn't
assigned to when they only hold `mission:read:assigned`. A crew member is never told a mission
exists but is off-limits. **400** `validation_error` if `:id` is not a UUID.

---

## `PATCH /missions/:id/status`

**Requires** `Authorization` and `mission:read:any` or `mission:read:assigned` to reach the endpoint;
the move itself is then checked against the tables above.

**Request**: `{ "status": "PENDING_APPROVAL" }` — one of the seven statuses.

**200** → `{ "mission": <detail> }` with the new status and any updated timestamps.

**Errors**

| Status | `error` | Meaning |
|---|---|---|
| 400 | `validation_error` | Not one of the seven statuses, or `:id` is not a UUID |
| 400 | `invalid_transition` | That move is not allowed from the current status |
| 400 | `self_approval` | Approving or rejecting your own mission |
| 403 | `forbidden` | The move is valid but this role may not make it |
| 404 | `not_found` | Unknown mission, or another organization's |

`invalid_transition` also comes back if someone else changed the status between your read and your
write — refetch the mission and show the current state rather than retrying.

**UI note:** `invalid_transition` and `forbidden` mean different things. The first is "that button
shouldn't have been there"; the second is "you're not the right person". The status is checked before
permissions, so a terminal mission returns `invalid_transition` even to someone who lacks permission
anyway.

---

## `PUT /missions/:id/crew/:userId`

**Requires** `assignment:create`. Directors staff any mission; Mission Leads only missions they
created — otherwise `403 forbidden`.

Books a person onto a set of the mission's weeks, **replacing** whatever they held before. Sending
the same request twice changes nothing, and shrinking someone's weeks is the same call as growing
them.

**Request**

| Field | Type | Rules |
|---|---|---|
| `weeks` | string[] | 1–104 Mondays as `YYYY-MM-DD`. **Required** — there is no "whole mission" default |
| `requirementId` | uuid \| null | Optional. Which skill requirement this person fills |

**200** → `{ "weeks": ["2026-10-05", "2026-10-12"] }`

**Errors**

| Status | `error` | Meaning |
|---|---|---|
| 400 | `validation_error` | A week is not a Monday, or `weeks` is empty |
| 400 | `mission_closed` | The mission is `COMPLETED` or `CANCELLED` |
| 400 | `weeks_outside_mission` | A week falls outside the mission's own window |
| 400 | `weeks_unavailable` | See `conflicts` below |
| 403 | `forbidden` | A Mission Lead staffing someone else's mission |
| 404 | `not_found` | Mission or user unknown, or in another organization |

A clash is **all-or-nothing** — nothing is booked — and names the mission in the way:

```json
{
  "error": "weeks_unavailable",
  "conflicts": [
    { "week": "2026-10-05", "missionId": "uuid", "missionName": "Southern Cross Ground Relay Upgrade" }
  ]
}
```

**Two behaviours to design around:**

- **Changing an `ACCEPTED` person's weeks resets them to `PROPOSED`.** Agreeing to weeks 34–36 is
  not agreeing to 34–40, so their consent lapses and they are asked again. Warn before saving.
- **Assigning yourself is `ACCEPTED` immediately** — you do not ask yourself for permission. This is
  the normal path for a Mission Lead putting themselves on their own mission.

---

## `DELETE /missions/:id/crew/:userId`

**Requires** `assignment:delete`, plus the same ownership rule as above.

Takes the person off and frees their weeks. The request survives as `WITHDRAWN` history.

**204** → removed, no body.

**400** `last_mission_lead` — a mission may never lose its only Mission Lead, because it could then
never be submitted. Assign another lead first. **404** `not_found` if they hold no live assignment.

---

## `GET /missions/:id/crew/availability`

**Requires** `assignment:create`, plus the same ownership rule.

Everyone in the organization with the mission weeks they **cannot** take — what a crew picker needs
to grey out options before the user selects them, rather than failing on save.

**200**

```json
{
  "weeks": ["2026-10-05", "2026-10-12", "2026-10-19"],
  "candidates": [
    { "userId": "uuid", "name": "Isla Mackenzie", "role": "CREW_MEMBER", "busyWeeks": ["2026-10-12"] },
    { "userId": "uuid", "name": "Elise Fontaine", "role": "MISSION_LEAD", "busyWeeks": [] }
  ]
}
```

`weeks` is the mission's own week list. `busyWeeks` is always empty for Mission Leads, who are
exempt. Weeks the person already holds **on this mission** are not counted as busy, so re-editing an
existing assignment shows their current weeks as selectable.

---

## `GET /missions/:id/match`

**Requires** `match:run` (Directors and Mission Leads), plus the same ownership rule as the crew
endpoints — a Lead may only match their own missions.

The auto-matching engine. Ranks the organization's crew against the skills this mission still needs.
Read-only: it proposes nobody, it only says who is worth proposing. Act on it with
`PUT /missions/:id/crew/:userId`, then call this again — the ranking moves as the mission fills up.

**200**

```json
{
  "weeks": ["2026-09-21", "2026-09-28"],
  "coverage": [
    {
      "requirementId": "uuid",
      "skillId": "uuid",
      "name": "EVA Operations",
      "coveredBy": [
        { "userId": "uuid", "name": "Aaron Delgado", "competency": "EXPERT",
          "approved": true, "status": "ACCEPTED" }
      ]
    },
    { "requirementId": "uuid", "skillId": "uuid", "name": "Guidance, Navigation and Control",
      "coveredBy": [] }
  ],
  "candidates": [
    {
      "userId": "uuid",
      "name": "Bianca Rossi",
      "role": "CREW_MEMBER",
      "score": 3,
      "newSkillsCovered": 1,
      "availabilityFactor": 1,
      "availableWeeks": ["2026-09-21", "2026-09-28"],
      "busyWeeks": [],
      "matched": [
        { "skillId": "uuid", "name": "Guidance, Navigation and Control", "competency": "EXPERT",
          "approved": true, "alreadyCovering": 0, "weight": 1, "contribution": 3 }
      ],
      "missing": [{ "skillId": "uuid", "name": "EVA Operations" }]
    }
  ],
  "leads": [],
  "excluded": [
    { "userId": "uuid", "name": "Aaron Delgado", "reason": "already_assigned" }
  ]
}
```

### How the ranking works

The goal is **coverage**: every required skill held by at least one person. Several people may hold
the same skill, but that is worth less than filling a skill nobody holds.

So candidates sort by `newSkillsCovered` first — required skills they would be the first on the
mission to cover — and only then by `score`. Someone who closes a gap always outranks someone
doubling up, however qualified. Ties break on name, so the order is stable between calls.

`score` is built from parts, all returned so you can show *why* rather than a bare number:

| Part | Meaning |
|---|---|
| `competency` | `BEGINNER` 1, `INTERMEDIATE` 2, `EXPERT` 3 |
| `approved` | an approved claim counts full, a self-declared one 0.6 — worth about one competency step |
| `weight` | `1 / (1 + alreadyCovering)` — the second person on a skill is worth half, the third a third |
| `contribution` | the three multiplied: what this one skill added |
| `availabilityFactor` | multiplies the total; see below |

`availabilityFactor` reaches its maximum of `1` once the person is free for **half** the mission or
more, then falls away linearly below that (a quarter of the weeks free → `0.5`). Partial
availability is normal rather than a defect — `PUT /missions/:id/crew/:userId` books an explicit
week list — so someone free for most of a mission ranks level with someone free for all of it.
`availableWeeks` is exactly what you can book them for.

### Mission Lead

A mission cannot be submitted without a Mission Lead, so while it has no live lead every unassigned
Mission Lead is listed in `leads`, ranked the same way as `candidates`. Leads without any required
skill are included with a `score` of 0. While `leads` is filled, those leads appear only there.
Once a lead is assigned, `leads` is empty.

### Who is left out

`excluded` says why, so "where did that person go" always has an answer:

| `reason` | Meaning |
|---|---|
| `already_assigned` | holds a live `PROPOSED` or `ACCEPTED` request on this mission |
| `no_required_skills` | holds none of the mission's required skills, so adds no coverage |
| `fully_booked` | has the skills, but every mission week is taken by another mission |

Checked in that order. A mission with no requirements returns empty `coverage` and `candidates`,
with everyone excluded — there is nothing to match on.

**Errors**

| Status | `error` | Meaning |
|---|---|---|
| 400 | `validation_error` | `:id` is not a UUID |
| 403 | `forbidden` | Crew Members, or a Lead on a mission they did not author |
| 404 | `not_found` | Unknown mission, or another organization's |

---

## `PATCH /missions/:id`

**Requires** `mission:create`, and edit rights on the mission.

Edits name, description, dates and requirements. Body is the same shape as `POST /missions` with
`skillIds` required.

**200** → `{ "mission": <detail> }`

**Errors**

| Status | `error` | Meaning |
|---|---|---|
| 400 | `validation_error` | Same week rules as create |
| 400 | `mission_not_editable` | Only `DRAFT` and `REJECTED` can be edited |
| 400 | `weeks_outside_mission` | New dates would strand an existing booking — see `stranded` |
| 403 | `forbidden` | |
| 404 | `not_found` / `skill_not_found` | |

An approved mission is frozen apart from its status: editing it would invalidate the approval it was
granted under. And moving the dates never truncates someone's booking silently — the edit is
refused, naming who would have been affected:

```json
{ "error": "weeks_outside_mission", "stranded": [{ "name": "Isla Mackenzie", "week": "2026-10-26" }] }
```

---

## `GET /users/me/assignments`

**Requires** `Authorization` only.

Everything the caller has been asked to do, including answered and withdrawn requests.

**200**

```json
{
  "assignments": [
    {
      "requestId": "uuid",
      "missionId": "uuid",
      "missionName": "Kangaroo-1 Commissioning",
      "missionStatus": "ACTIVE",
      "status": "PROPOSED",
      "weeks": ["2026-08-03", "2026-08-10"]
    }
  ]
}
```

`weeks` is empty for `DECLINED` and `WITHDRAWN`.

---

## `PATCH /users/me/assignments/:requestId`

**Requires** `assignment:respond:own` (every role — anyone can be put on a mission).

The caller's own accept or decline — their only agency over their schedule.

**Request**: `{ "status": "ACCEPTED" }` or `{ "status": "DECLINED" }`

**204** → recorded.

**400** `already_answered` if it is not `PROPOSED` — a decision is final, and re-asking is the
lead's job. **400** `last_mission_lead` if the caller is the mission's only Mission Lead and
declines — the same rule as removing them; assign another lead first. **404** `not_found` for another person's request.

Accepting changes nothing about the calendar: a `PROPOSED` request already held the weeks.
**Declining releases them**, and they immediately become available to someone else.

---

## `GET /users/me/calendar` and `GET /users/:userId/calendar`

**Requires** `crew:read:own` for your own, `crew:read:any` for someone else's.

**Query**: `from` and `to`, both Mondays as `YYYY-MM-DD`. Both required.

**200**

```json
{
  "weeks": [
    {
      "week": "2026-08-03",
      "missionId": "uuid",
      "missionName": "Kangaroo-1 Commissioning",
      "status": "ACCEPTED",
      "occupies": true
    }
  ]
}
```

**Only booked weeks appear.** A week missing from the range is free — build the calendar grid
client-side from `from`/`to` and fill it in from this list.

`occupies: false` means the booking does not block other work; that is how Mission Leads appear.

---

## `POST /invitations`

**Requires** `Authorization` header and the `member:invite` permission (Directors only).

Creates a user in the `INVITED` state with no password, plus a single-use link. The link is
returned to the *inviter*, who passes it to the new person themselves — nothing is emailed.

**Request**

| Field | Type | Rules |
|---|---|---|
| `name` | string | 1–200 characters |
| `email` | string | Valid email, max 254 characters |
| `role` | string | `DIRECTOR`, `MISSION_LEAD`, or `CREW_MEMBER` |

The organization is taken from the caller's token and cannot be specified.

**201**

```json
{
  "user": { "id": "uuid", "name": "Ken Mattingly", "email": "ken@orbital.example", "role": "CREW_MEMBER" },
  "invite": { "url": "http://localhost:5173/invite#xx4gtemSi4s...", "expiresAt": "2026-08-13T10:15:56.355Z" }
}
```

**Errors**

| Status | `error` | Meaning |
|---|---|---|
| 400 | `validation_error` | See `issues` |
| 400 | `email_exists` | That email already has an account in any organization |
| 401 | `unauthenticated` / `invalid_token` | Missing, malformed, or expired token |
| 403 | `forbidden` | Role lacks the permission; the response includes `"permission": "member:invite"` |

**UI notes**

- The link is shown **once** and cannot be retrieved again. Present it with a copy button and make
  clear it won't be shown twice.
- The token lives in the URL **fragment** (after `#`). That is deliberate — fragments are never
  sent to a server, so the token stays out of logs. Do not move it into the path or query string.
- It expires 48 hours after creation.
- There is no endpoint yet to list pending invitations or regenerate an expired link.

---

## `POST /invitations/lookup`

No auth. Reads the invitation so the setup page can show who is being invited, and to what.

Call this when the invite page loads: read the token from `window.location.hash.slice(1)` and post it.

**Request**: `{ "token": "..." }` — string, 1–512 characters.

**200**

```json
{
  "name": "Ken Mattingly",
  "email": "ken@orbital.example",
  "role": "CREW_MEMBER",
  "organization": { "id": "orbital-dynamics", "name": "Orbital Dynamics" }
}
```

**400**

| `error` | Meaning |
|---|---|
| `validation_error` | See `issues` |
| `invalid_invitation` | Unknown, expired, already used, or superseded — all the same response |

Show one message for `invalid_invitation`, such as "This invitation is no longer valid. Ask whoever
invited you for a new link."

---

## `POST /invitations/accept`

No auth. Consumes the invitation, sets the password, and signs the user in.

**Request**

| Field | Type | Rules |
|---|---|---|
| `token` | string | 1–512 characters, from the URL fragment |
| `password` | string | 12–512 characters |

**200** → session payload. The user is signed in; no separate login step is needed.

**400** — `validation_error`, or `invalid_invitation` with the same meaning as above.

A link works exactly once. A second attempt with the same token returns `invalid_invitation`, so if
the user refreshes after submitting, treat it as "already set up — please log in" rather than an error.

---

# Not built yet

These do not exist, so don't build screens against them:

- Logout (the client just discards the token), password reset, token refresh
- Updating a user, listing pending invitations, regenerating an invite link
- Suspending a user or organization
- Updating or renaming a skill (create and delete only, for now)
- Un-approving a skill claim, and editing another person's claims on their behalf
- Editing a mission once it is past `REJECTED` — approved and later missions are frozen apart from
  status.
- Declared unavailability (leave, training). Availability is derived purely from assignments, so a
  crew member with no bookings reads as free every week.
- Un-declining an assignment. A decline is final; the lead has to re-assign.
- Dashboards.

# Known gaps

- **Unhandled server errors return an HTML page**, not JSON. Guard your response parsing — check
  `response.ok` and `content-type` before calling `.json()`.
- **No rate limiting** on any endpoint yet.
- **`APP_URL` defaults to `http://localhost:5173`**, which is what invite links are built from. If
  the UI runs elsewhere, that env var needs setting on the API or the links will point at the wrong host.
