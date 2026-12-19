# Roadmap

What the next versions add, with the design settled in advance. Work under way for this version is
tracked separately, under ["Not built yet"](api.md#not-built-yet) in the API reference.

## Interview stage

An interview between proposing someone and having them on the mission, so a lead can vet a candidate
before the assignment is settled.

`assignment_status` grows a stage: `PROPOSED → INTERVIEWING → ACCEPTED`, with two distinct failures —
candidate withdrew, and lead passed. They stay separate statuses, because the staffing history is
where that difference is worth keeping.

- An interview leaves the week free. `INTERVIEWING` writes `occupies = false`, so several missions
  can interview the same person for the same weeks; it flips to `true` on acceptance.
- Acceptance can therefore fail — first mission to accept books the week — returning the same
  conflict the assignment write path already reports.
- The matcher neither ranks nor counts an interviewing candidate as coverage, reporting them under a
  new exclusion reason so a lead sees "already talking to them".
- Interview outcomes join the cache invalidation set with the other request transitions.
- No scheduling, calendars or interviewer assignment: the stage records that an interview happened
  and how it ended.

## Sending invitations

Deliver invitations by email to the address on the invitation, adding a mail transport to the API.
Built alongside it: resend and revoke before acceptance; a pending-invitations view separate from the
users list; bulk invite from a list of addresses; and `APP_URL` as per-environment (probably
per-organization) configuration, since the link now leaves the building.

## Caching the matcher

Cache `GET /missions/:id/match` in Redis — the whole `MatchResult`, keyed by mission id — so a repeat
run skips recomputing the roster, calendar, requirements and every claim against them.

The key is the mission: the ranking is identical for everyone and only the right to see it varies, so
both gates (`match:run` at the route, `canEdit` inside `candidateAvailability`) run before the cache
is consulted. The key also carries an algorithm version, so retuning the weights in
`match.scoring.ts` cannot serve rankings computed under the old ones.

| Change | Why it invalidates |
|---|---|
| Mission `startsAt` or `endsAt` | Changes the week list, so availability, `availabilityFactor` and every score move |
| Requirement added or removed | Changes what is scored, coverage, and who counts as `no_required_skills` |
| Assignment request created, accepted, declined or withdrawn on this mission | Moves people between the coverage baseline and the ranking, and `already_assigned` with them |
| A `user_skills` row for a required skill — created, deleted, competency edited, approved or un-approved | Changes claims, and `approved` is worth a competency step |
| A skill's name | Appears in the output and orders `requirements`, which is the tiebreak input |
| A user's `status` leaving or entering `ACTIVE` | Adds or drops them from the roster entirely |
| A user's `name` | Output, and the last sort key |
| A user's `role` | Decides whether their weeks are consumed at all (`occupiesWeeks`) |
| **Any other mission's staffing or dates**, where its occupying weeks overlap this window | `busyWeeks` spans the whole organization's `crew_calendar`, so a decline elsewhere frees someone here |

That last row rules out busting the key on this mission's writes alone. Invalidation subscribes to
`crew_calendar` writes and fans out to every mission whose weeks overlap the touched ones.

Mission `name`, `description`, `createdBy` and status transitions do not invalidate; a cancel matters
only through the requests it releases, which the third row covers.

## Pagination

`limit`/`offset` on the users and missions list endpoints with a pager in the UI, so neither page
depends on the whole list fitting in one response. Server-side sorting and filtering land with it —
same query shape, one shared convention across both endpoints.

## Responsive layout

Take the UI through the small breakpoints and fix what breaks; this version was built and checked at
desktop width only, so phone and tablet layouts are unverified. The wide parts need the work — users
and missions tables, the mission detail's requirement and staffing lists, and the match results'
per-skill breakdown — each needing a call between horizontal scroll and stacked cards below the
breakpoint.

## Leave and time off

Record leave, so something other than an assignment can make a crew member unavailable.

- Availability becomes three-state — assigned, on leave, free — and the overlap rule in (2) checks
  leave as well as assignments.
- Skill and skill-gap supply counts drop crew who are away that week, so a mission cannot read as
  staffable against people on leave.
- Leave is recorded in whole weeks, per (3).

## Logging and audit trail

**Structured logging** for operations: one line per request with method, route, status, duration and
the caller's user and organization; errors with a stack and a request id tying the two together;
levels from configuration so production is not debug-noisy.

**An audit trail** for the domain: an append-only table of who did what to which record, written in
the same transaction as the change so a write cannot succeed without its audit row. It covers mission
transitions with from/to status — the record an approval decision needs, and the one a
rejected-then-resubmitted mission loses today — assignment requests including the interview outcomes
above, with the actor, who is not always the crew member the row is about; skill claims and approvals
with the approver; and role changes, status changes and invitations.

- Written from the service layer, so a new endpoint cannot forget it.
- Never deleted or cascaded away with its subject: outliving the record is the point, so it stores
  identifiers and a name at the time.
- `createdBy`, `approvedBy`, `assignedBy`, `submittedAt`, `respondedAt` stay on their tables, where
  they answer authorization inline.
- The changed field with its old and new value. No request bodies verbatim, and no PII beyond what
  the record already holds.
- Read access is `DIRECTOR` only; a viewer UI is not in scope with the table itself.

## Analytics / dashboard

Serve `/api/analytics`, gated on `dashboard:org:read` — already granted to `DIRECTOR` and
`MISSION_LEAD`.

| Metric | Definition |
|---|---|
| Missions | Count, scoped by access — `mission:read:any` sees the organization, everyone else only their own assignments |
| Missions awaiting approval | Count in `PENDING_APPROVAL` |
| Crew per skill | Crew holding each skill including skills nobody holds, split by competency, approved claims broken out from self-declared |
| Skill gap | `demand - supply`: non-terminal missions requiring the skill, against active crew who hold it |
| Users | Every user in the organization, including `INVITED` and `SUSPENDED` |
| Mission pipeline health | Count per status, missions starting in the next 30 days, currently active, and overdue (still `ACTIVE` after `endsAt`) |
| Understaffing and assignment health | Approved or active missions with a requirement nobody has accepted, plus assignments still `PROPOSED` and those `DECLINED` |

- Gate the module once at the router. Crew get `403` — there is no crew dashboard.
- One summary endpoint for the scalar counts, separate endpoints for the two table-shaped metrics.
- Supply counts self-declared claims as well as approved, and only users with status `ACTIVE`.
- Demand counts every non-terminal mission, `DRAFT` included, so an unstaffable mission surfaces
  before submission.

A version after that, each needing more than the dashboard itself:

- Crew utilisation and bench count.
- Approval queues split by what the caller can personally action (a Director cannot approve their own
  mission).
- A starting-soon staffing alert: missions about to start whose required skills the assigned crew do
  not cover. Waits on the skill gap metric proving itself first.
- A per-mission crew timeline — who is on a mission week by week, with crew joining partway through
  or leaving before it ends. Needs per-assignment start and end weeks, which moves the overlap rule
  in (2) from mission windows to assignment windows.
