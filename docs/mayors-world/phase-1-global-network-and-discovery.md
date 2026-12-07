# Phase 1 — Global City Network, Discovery & Visits — Report

## Scope delivered

Shared service `services/mayors-world-api/` (zero-dependency Node >= 22.5,
`node:sqlite` + `node:http`) plus Devvit-side client, scheduler wiring and a
real "World" UI screen.

## Feature status

| Feature | Status |
| --- | --- |
| Shared service runtime + durable DB + migrations + /health | Complete |
| City registry (cityId ↔ subredditId, idempotent re-registration, rename-safe) | Complete |
| Registration via verified installation identity (`context.subredditId`) | Complete |
| Per-city installKey (hashed at rest, rotated on re-register) | Complete |
| Hourly heartbeat + stale-heartbeat sweeper → online/offline | Complete |
| Admin suspend/deregister (audited) | Complete |
| Public allowlisted snapshot, version-checked idempotent publish | Complete |
| Directory (search/category/status/sort/pagination) | Complete |
| Public profile (stats, specialisation, buildings, milestones, activity, review aggregate, visitor aggregates) | Complete |
| Side-by-side compare (≤4 cities) | Complete |
| Read-only global visit rendering via existing city-scene | Complete |
| Bookmarks / follows / following feed | Complete |
| Reviews (one active per member, editable ≤10 versions, rate-limited, sanitized) | Complete |
| Privacy-safe visitor analytics (salted hashes only) | Complete |
| Offline/suspended/stale UI states | Complete |
| Live multi-installation verification | **Not done** — needs deployed service + 2 real installs |

## Audit / feature-gap matrix (pre-implementation)

- `src/server/index.ts`: Hono app auto-mounts `app/api/**/route.ts`; internal
  triggers at `/internal/*`; scheduler tasks in `devvit.json`. No global
  network existed.
- `lib/server/community.ts`: `COMMUNITY_CITY_ID="community"` local shared city
  in per-installation Redis — confirmed it is a LOCAL key, mapped to a global
  cityId by the new client.
- `lib/server/visits.ts` + `app/api/visits/[cityId]`: local player-city visits
  — **unchanged**; global visits are a separate `/api/global/*` flow.
- `components/game-app.tsx`: screen-based navigation (`SCREENS`,
  `SCREEN_GROUPS`); added `world` screen under "Explore".
- `components/visit-banner.tsx` / `visit-logic.ts`: visit rendering is
  snapshot-driven and already read-only; reused as-is for global cities
  (`ownerId` prefixed `global:` suppresses the local gift button).

## Files changed / added

Service (`services/mayors-world-api/`):
- `package.json`, `README.md`, `src/db.js` (sqlite + migrations),
  `src/migrate.js`, `src/util.js`, `src/auth.js`, `src/server.js`,
  `src/domain/registry.js`, `src/domain/social.js`, `test/registry.test.js`.

Devvit app:
- `lib/server/global.ts` (service client: register/heartbeat/snapshot/social),
- `lib/server/globalSnapshot.ts` (allowlisted snapshot builder),
- `lib/server/globalHttp.ts` (response mapping),
- `lib/server/__tests__/globalSnapshot.test.ts`,
- `app/api/global/**` (12 route files),
- `src/server/index.ts` (install + daily snapshot + `/internal/global/heartbeat`),
- `devvit.json` (hourly `global-heartbeat-hourly` scheduler task),
- `lib/client/api.ts` (typed client methods + view types),
- `components/world-panel.tsx` (new UI),
- `components/game-app.tsx` (navigation + global-visit gift suppression),
- `docs/asset-ledger.md` (regenerated for the new component).

## Schema (migration `0001_registry_social`)

`cities` (city_id PK, subreddit_id UNIQUE, names, app_version, category,
status CHECK, install_key_hash, registered/heartbeat/snapshot timestamps,
snapshot_version/schema/json, promoted level/population), `snapshots`
(versioned payload history), `bookmarks`, `follows`, `reviews` (partial
unique index = one active review per member+city), `city_visitors` +
`city_stats` (privacy-safe aggregates), `admin_audit`.

## API contracts

See `services/mayors-world-api/README.md`. Public GETs are read-only; all
mutations require either the per-city `installKey` (installation calls,
memberRef home-city enforced) or `MW_ADMIN_TOKEN` (admin).

## Security rules enforced

- Identity only from `context.subredditId` / `context.userId` server-side;
  clients never supply identity.
- memberRef home-city prefix must equal the authenticated installation's city.
- Snapshot payloads reject non-allowlisted keys (wallets/members/sessions
  cannot be published); size-capped at 96 KiB.
- Suspended/deregistered cities cannot mutate; public reads still work and
  report status accurately.
- Snapshot versions are monotonic; stale writes get 409.
- Public surface is GET-only (verified: POST to public snapshot path → 404).

## Tests run (exact commands + results)

- `cd services/mayors-world-api && node --test test/registry.test.js`
  → **11/11 pass** (registration idempotency + key rotation, two-city
  distinctness, heartbeat/online, snapshot versioning + allowlist rejection,
  directory search/filter/sort, public profile/snapshot privacy, compare,
  bookmark/follow/review lifecycle + wrong-home rejection, attributed +
  anonymous visits + unique-visitor stats, suspension mutation block + admin
  auth, stale-heartbeat sweep).
- `pnpm vitest run lib/server/__tests__/globalSnapshot.test.ts` → **3/3 pass**
  (allowlist purity, no private fields incl. wallets/ledger/inventory,
  bounds on buildings/milestones/activity).
- `pnpm test:pure` → 1277 pass, **1 fail**: `scripts/asset-ledger.test.ts`
  required the new component be added to the asset ledger — fixed by
  `pnpm ledger` (regenerated `docs/asset-ledger.md`). 39 manifest files not
  executed is a pre-existing manifest-selection artifact, unrelated.
- `pnpm typecheck` → clean. `pnpm build` → clean (chunking warnings only).

## Known limitations

- **No live cross-subreddit verification.** Requires deploying the service,
  setting `mayors_world_api_url` + `mayors_world_secret` in Devvit app
  settings on two installations, and exercising a real visit.
- SQLite chosen over Postgres for zero-infra local runs; schema is portable.
  Postgres preferred per spec — flagged as a deployment decision.
- Devvit SDK 0.15.6 exposes no uninstall trigger; deregistration is
  admin-only + stale-heartbeat policy (documented).
- Global visit reuses local visit rendering; depot/gift/social-banner hooks
  are local-only and inert for `global:` cities.
- Visitor "unique" counts are per salted hash, retained indefinitely
  (privacy-safe but not GDPR-erased per user).

## Deployment steps

1. `cd services/mayors-world-api && MW_GLOBAL_SECRET=… MW_ADMIN_TOKEN=… node src/server.js` (or containerize; set `MW_DATABASE_PATH` on a volume).
2. In each Devvit app's settings: `mayors_world_api_url`, `mayors_world_secret` (= `MW_GLOBAL_SECRET`).
3. Install/reinstall triggers `/internal/install` → registration; hourly `global-heartbeat-hourly` keeps cities online; daily scheduler publishes snapshots.
