# Design decisions

Assumptions behind the domain rules, and where each is enforced.

## 1. Mission status list and lifecycle

Seven statuses, with the transitions in one table in `api/src/modules/mission/mission.policy.ts`.

| From | To |
|---|---|
| `DRAFT` | `PENDING_APPROVAL`, `CANCELLED` |
| `PENDING_APPROVAL` | `APPROVED`, `REJECTED`, `DRAFT` (author withdraws), `CANCELLED` |
| `REJECTED` | `DRAFT`, `CANCELLED` |
| `APPROVED` | `ACTIVE`, `CANCELLED` |
| `ACTIVE` | `COMPLETED`, `CANCELLED` |
| `COMPLETED`, `CANCELLED` | — terminal |

- `APPROVED` and `ACTIVE` are separate: missions are scheduled, so sign-off precedes the start date.
- Nothing moves on the clock. Passing `startsAt`/`endsAt` changes no status, so "overdue" is a query.
- Rejection is not terminal; cancellation is one-way and available from any non-terminal state.
- The state machine is checked before authorization, so an impossible move reads as
  `invalid_transition`.
- Approving and rejecting are one privilege (`mission:approve`), closed to the mission's author.
  Separation of duties needs the service, since it turns on who wrote the mission.
- `DRAFT → PENDING_APPROVAL` needs a live assignment request for a `MISSION_LEAD`, denied as
  `missing_mission_lead`. Checked after authorization, so a caller who may not submit is told that
  first.

## 2. A crew member is on only one mission at a time

A `CREW_MEMBER` holds at most one assignment over any given week — no concurrent missions, no
fractional allocation. Sequential missions are fine. Mission Leads are exempt: leading a mission does
not consume availability, so a lead may run several at once.

- Only `PROPOSED` and `ACCEPTED` count. `PROPOSED` counts so two leads cannot both quietly propose
  the same person and discover the clash at acceptance; `DECLINED`/`WITHDRAWN` stay for history only.
- The rule attaches to the assignment: `crew_calendar.occupies` is set from the person's role at
  assignment time and never re-derived. Leads book with `occupies = false`.
- Enforced in the database: a partial unique index on (`userId`, `weekStart`) where `occupies` makes
  a second occupying row for the same week impossible.

This is what makes "understaffed" meaningful — supply per skill is a headcount.

## 3. Time is assigned in weeks

A mission occupies a whole number of weeks and crew are booked in whole weeks. No part-weeks, days
or hours.

- Weeks run Monday to Sunday, UTC, backed by check constraints (`missions_starts_monday`,
  `missions_ends_sunday`). The API rejects anything else.
- The overlap rule in (2) therefore compares weeks, so crew cannot be split across two missions
  inside one week even if the dates only touch at the edges.
- Absence means free: only booked weeks get calendar rows, so the grid is a `generate_series` left
  join at read time and availability never depends on when a write happened.
- Reporting windows quoted in days ("starting in the next 30 days") are read-side conveniences over
  the same timestamps.
