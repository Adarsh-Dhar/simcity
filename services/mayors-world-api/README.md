# Mayor's World shared service

The shared backend for the cross-subreddit "Mayor's World" network. It owns the
global city registry, public snapshots, directory/social data, and (in later
phases) the CC economy, routes, diplomacy, rankings, governance and world
events. Each Devvit installation keeps its own local Redis; this service is the
only place cross-installation state lives.

## Runtime

- Node.js >= 22.5 (uses `node:sqlite`, `node:http`, `node:test` — **zero npm
  dependencies**).
- Durable store: SQLite (WAL) at `MW_DATABASE_PATH`
  (default `./data/mayors-world.db`). Migrations are plain SQL applied in
  order and recorded in `schema_migrations`. The schema is standard SQL; a
  Postgres port only needs a driver swap in `src/db.js`.

## Run locally

```bash
cd services/mayors-world-api
MW_GLOBAL_SECRET=dev-secret MW_ADMIN_TOKEN=dev-admin node src/server.js
# listens on :8787 (PORT env to change)
```

Optional env:

| var | default | purpose |
| --- | --- | --- |
| `MW_DATABASE_PATH` | `./data/mayors-world.db` | SQLite file (`:memory:` for tests) |
| `MW_GLOBAL_SECRET` | — | required for `POST /v1/registry/register` (`X-MW-Key` header) |
| `MW_ADMIN_TOKEN` | — | enables `/v1/admin/*` (`Authorization: Bearer`) |
| `MW_VISITOR_SALT` | `mayors-world` | salt for privacy-safe visitor hashes |
| `MW_ONLINE_WINDOW_MS` | `10800000` (3h) | heartbeat freshness window for `online` |
| `MW_SNAPSHOT_MAX_BYTES` | `98304` | max serialized snapshot payload |
| `MW_STALE_HEARTBEAT_MS` | `93600000` (26h) | sweeper demotes active→inactive |

Health: `GET /health`. Migrations: `node src/migrate.js`.

## Trust model

- **Installations** register once with `MW_GLOBAL_SECRET`, receive a per-city
  `installKey` (stored hashed), and use it as a bearer token afterwards. The
  key is rotated on every registration.
- **Members** are identified by `memberRef = "<homeCityId>:<redditUserId>"`
  asserted by their own installation; the service rejects memberRefs whose
  home city is not the authenticated installation's city.
- **Public** routes are GET-only and read-only.
- **Admins** use `MW_ADMIN_TOKEN`; every privileged change is written to
  `admin_audit`.

## API surface (Phase 1)

Public: `GET /v1/cities` (directory: search/category/status/sort/limit/offset),
`GET /v1/cities/:cityId` (profile + aggregates), `GET /v1/cities/:cityId/snapshot`,
`GET /v1/cities/:cityId/reviews`, `GET /v1/compare?cities=a,b`,
`POST /v1/cities/:cityId/visit` (anonymous or attributed).

Installation (`Bearer <installKey>`): `POST /v1/heartbeat`,
`PUT /v1/snapshot` (monotonic version-checked, allowlisted payload),
`PUT /v1/cities/:id/bookmark`, `PUT /v1/cities/:id/follow`,
`PUT|DELETE /v1/cities/:id/review`, `GET /v1/me/bookmarks`,
`GET /v1/me/following`.

Admin (`Bearer <MW_ADMIN_TOKEN>`): `POST /v1/admin/cities/:cityId/status`.

Tests: `node --test test/` (11 tests covering registration idempotency,
snapshot versioning/allowlist, directory, social lifecycle, visits, admin,
stale-heartbeat sweep).

## Deploying for Devvit playtest (required for global features)

Devvit server-side `fetch` is domain-allowlisted: custom domains in
`devvit.json → permissions.http.domains` are reviewed by Reddit on
upload/playtest (1–2 business days) and personal/tunnel domains
(`*.ngrok-free.app`, trycloudflare, etc.) are not approvable. Until the
deployment domain is approved, every global call fails with
`global_unreachable`.

1. Deploy this service to a host with a stable HTTPS domain, e.g.:
   - `fly deploy` / `railway up` / `render.com` using the included
     `Dockerfile` (mount a volume at `/data` for `MW_DATABASE_PATH`), or
   - any VPS: `MW_GLOBAL_SECRET=… MW_ADMIN_TOKEN=… PORT=8787 node src/server.js`
     behind Caddy/nginx with a real domain + TLS.
2. Set `MW_GLOBAL_SECRET` (shared with the Devvit setting
   `mayors_world_secret`) and `MW_ADMIN_TOKEN`.
3. Add the exact hostname (no scheme, no wildcards) to
   `permissions.http.domains` in `devvit.json` for **each** app copy, then
   `devvit upload`/playtest to submit the domain for review.
4. Set the app's `mayors_world_api_url` setting to `https://<domain>`.
5. Check approval at https://developers.reddit.com/apps/<app-slug>/developer-settings.

## Local two-city testing (no Reddit allowlist)

`pnpm dev:two-cities` (scripts/dev-two-cities.sh) runs two local dev
servers — city A on http://localhost:3100, city B on http://localhost:3101 —
each with its own account, memory Redis and `DEV_SUBREDDIT_*` identity. Both
register with the same shared service (configured via `MAYORS_WORLD_API_URL`
/ `MAYORS_WORLD_SECRET` in `.env.local`) and can trade with each other.
`DEV_GLOBAL_RANK=proven` is set for both so marketplace trades are not
rank-gated while testing.
