# Test credentials

Local development only. Everything below is created by `npm run db:seed` in `api/`.
Never reuse this password anywhere real.

`docs/` is gitignored, so this file is not committed.

## Password

Every seeded account shares one password:

```
mission-control-dev
```

## Signing in

Login needs three fields — the organization id, the email, and the password.

```bash
curl -s -X POST http://localhost:3000/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"organizationId":"australian-space-agency","email":"marcus@asa.example","password":"mission-control-dev"}'
```

Grab a token for subsequent calls:

```bash
TOKEN=$(curl -s -X POST http://localhost:3000/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"organizationId":"nasa","email":"diane@nasa.example","password":"mission-control-dev"}' \
  | python3 -c 'import json,sys; print(json.load(sys.stdin)["token"])')

curl -s http://localhost:3000/api/missions -H "Authorization: Bearer $TOKEN"
```

Tokens last 8 hours.

## Australian Space Agency — `australian-space-agency`

| Email | Name | Role |
|---|---|---|
| `marcus@asa.example` | Marcus Whitlock | DIRECTOR |
| `priya@asa.example` | Priya Raman | DIRECTOR |
| `toby@asa.example` | Toby Nguyen | MISSION_LEAD |
| `elise@asa.example` | Elise Fontaine | MISSION_LEAD |
| `harun@asa.example` | Harun Osei | MISSION_LEAD |

Crew (14): `amara`, `ben`, `chloe`, `dev`, `elena`, `finn`, `grace`, `hugo`, `isla`, `jonas`,
`kiri`, `liam`, `maya`, `noah` — all `@asa.example`.

## NASA — `nasa`

| Email | Name | Role |
|---|---|---|
| `diane@nasa.example` | Diane Colefax | DIRECTOR |
| `ray@nasa.example` | Ray Okafor | DIRECTOR |
| `sofia@nasa.example` | Sofia Marchetti | MISSION_LEAD |
| `wesley@nasa.example` | Wesley Kim | MISSION_LEAD |
| `nadia@nasa.example` | Nadia Haddad | MISSION_LEAD |

Crew (15): `aaron`, `bianca`, `caleb`, `daria`, `ethan`, `farah`, `gabriel`, `hana`, `idris`,
`julia`, `kwame`, `lena`, `mateo`, `nora`, `omar` — all `@nasa.example`.

## Fixtures worth knowing about

**Two Directors per organization.** Nobody may approve a mission they wrote, so a single Director
would make every mission they authored permanently unapprovable. To exercise approval: sign in as
`toby@asa.example` (who authored the DRAFT mission), submit it, then approve as `marcus` or `priya`.

**The two skill taxonomies share no entries.** ASA is ground-segment and Earth observation, NASA is
human spaceflight. If an ASA skill ever appears for a NASA user, that is a tenant leak.

**All seven mission statuses are represented:**

| Organization | Mission | Status |
|---|---|---|
| ASA | Low Earth Orbit Debris Census | DRAFT |
| ASA | Southern Cross Ground Relay Upgrade | PENDING_APPROVAL |
| ASA | Kangaroo-1 Commissioning | ACTIVE |
| ASA | Great Barrier Reef Bleaching Survey | COMPLETED |
| NASA | Artemis Surface Sortie Rehearsal | APPROVED |
| NASA | Europa Sample Handling Study | REJECTED |
| NASA | ISS Resupply Choreography 42 | ACTIVE |
| NASA | Lunar Gateway Habitation Fitout | CANCELLED |

**22 of 64 crew skill claims are unapproved** (`approvedBy: null`), so both the vouched and
self-declared states are visible in the UI.

**Cross-tenant testing:** sign in as a NASA director, request an ASA resource id, expect `404`.

## Resetting

```bash
cd api
npm run db:seed     # truncate and reseed
npm run db:reset    # push schema, then seed
```

The seed refuses to run unless `DATABASE_URL` points at `localhost`/`127.0.0.1` and `NODE_ENV` is
not `production` — its first act is to truncate every table.

Missions and crew have no assignments yet, so every mission shows an empty crew list.
