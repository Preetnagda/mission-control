# Mission Control

Mission planning platform for space agencies: approve missions, schedule crew by the week, and match
the right skills to every role.

## Highlights

- **Multi-tenant RBAC** — organizations, roles and fine-grained permissions checked per route.
- **Mission lifecycle** — seven statuses with every transition in one table
  ([`mission.policy.ts`](api/src/modules/mission/mission.policy.ts)); authors cannot approve their
  own missions.
- **No double-booking** — a crew member holds one mission per week, enforced by a partial unique
  index in Postgres.
- **Crew matcher** — ranks available crew against a mission's skill requirements by competency,
  approval and availability ([`match.scoring.ts`](api/src/modules/match/match.scoring.ts)).

## Tech stack

React 19 · Vite · Express 5 · TypeScript · PostgreSQL · Drizzle ORM · Zod · JWT · argon2

## Quick start

Requires Node 24+ and Docker.

```bash
cp api/.env.example api/.env
npm install       # installs both workspaces
npm run db:up     # starts postgres
npm run db:reset  # applies the schema and seeds fixtures
npm run dev       # api on :3000, ui on :5173
```

Sign in with any seeded account from [test credentials](docs/test-credentials.md).

## Docs

- [API reference](docs/api.md) — auth, roles and permissions, every endpoint, known gaps.
- [Design decisions](docs/design-decisions.md) — mission lifecycle, crew availability, week-based scheduling.
- [Test credentials](docs/test-credentials.md) — seeded organizations and fixtures.
- [Roadmap](docs/roadmap.md) — designed features for upcoming versions.
