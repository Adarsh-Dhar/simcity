# Phase 5 — Global Competitions, Leagues & City Rankings

Status: **complete** — shared service + Devvit integration + UI + tests.

## Scope

Verified global metrics, normalised rankings, seasonal leagues, design
competitions, challenges, championships, awards and once-only CC rewards —
all ranking `cityId` records via the shared service. No client-submitted
score is ever accepted.

## Audit

Local `lib/server/competitions.ts`, `leaderboards.ts`, `reputation.ts` are
per-installation systems ranking Reddit accounts inside one community — not
reusable for cross-city ranking. Phase 5 therefore builds a parallel
cityId-keyed system in the shared service; local competitions/leaderboards
are untouched (regression: 1293 tests pass).

## Shared service (`services/mayors-world-api/`)

### Migration `0006` (`src/db.js`)

`metric_samples` (versioned per-city metric values with inputs +
methodology), `seasons`, `season_metrics` (frozen inputs),
`season_rankings` (immutable standings, `UNIQUE(season_id, category,
city_id)`), `league_entries`, `design_submissions`, `design_votes`
(`PRIMARY KEY(season_id, voter_key)` — one vote per member),
`challenge_entries`, `reward_grants` (`idem_key UNIQUE`), `city_awards`,
`world_news`.

### Domain — `src/domain/metrics.js` (~285 lines)

Ten documented metrics, each with source / unit / window / freshness /
normalisation:

| metric | source |
|---|---|
| level, population, happiness | authenticated versioned snapshot |
| population_growth_pct | `snapshots` history over 7d window |
| trade_volume_cc, trade_count | `trades` (Phase 2) |
| deliveries_completed | `deliveries` acked (Phase 2/3) |
| routes_active | `routes` (Phase 3) |
| treaties_active | `treaties` (Phase 4) |
| projects_completed | `ip_projects` (Phase 4) |
| reputation_score | `city_reputation` (Phase 4) |

Missing source data → `NULL` (UNAVAILABLE), never a proxy. `greenest` is
documented as a happiness proxy pending a real environmental metric.
`refreshMetrics` writes bucketed `metric_samples`; `latestSamples` feeds
live boards.

### Domain — `src/domain/competitions.js` (~790 lines)

- **Normalisation `percentile-v1`**: each metric → percentile score within
  the eligible cohort (midrank tie handling, 0–100). Composites are weighted
  means renormalised over present metrics; cities below `minCoverage` (0.5)
  are ineligible. Single-metric categories exclude cities lacking the
  metric. Ordering: score DESC, `city_id` ASC — deterministic tie-break,
  recorded per row. Division-by-zero impossible (percentile denominator is
  cohort size; cohorts < 2 produce no rankings). This demonstrably lets
  small/new cities compete — tested.
- **Seasons**: kinds `ranking | league | design | challenge |
  championship`. Admin creates; scheduler (`tickCompetitions`, also on the
  15-min interval and `POST /v1/competitions/tick`) activates due seasons
  and settles ended ones. Activation **reserves the reward pool**:
  `reserve:unallocated` → `escrow:rewards:<seasonId>` with a `reward_reserve`
  ledger entry; insufficient reserve blocks activation.
- **Settlement** computes metrics over the frozen `[starts_at, ends_at]`
  window only from authoritative records, persists inputs to
  `season_metrics`, writes `season_rankings` once (`ON CONFLICT DO
  NOTHING`), then grants rewards. Re-settling is a no-op.
- **Rewards**: `config.rewards` tiers `{category, rankFrom, rankTo,
  amountCc}`; each grant uses deterministic idem key
  `reward:<season>:<city>:<kind>:<rank>` and ledger type `reward_grant` —
  restart-safe, granted at most once, escrow-bounded.
- **Design seasons**: one submission per city (`UNIQUE(season_id,
  city_id)` + idem key); submission window closes at
  `config.votingOpensAt`; votes require an authenticated `memberRef`
  (`<cityId>:<redditUserId>` validated against the calling installation),
  one per member per competition (`PRIMARY KEY(season_id, voter_key)`,
  re-vote updates), self-votes rejected; tie-break = votes desc →
  `created_at` asc → `submission_id` asc.
- **Challenge seasons**: `config.targets[{metric, op, value}]`; progress =
  fraction of targets met, recomputed server-side live and frozen at
  settlement; completers ranked for rewards.
- **League seasons**: ranked by `leagueMetric` (default composite),
  divided into `config.divisions` by score share; promotion/relegation
  flags vs the previous settled league of the same title.
- **News**: `world_news` records season lifecycle + winners (Phase 6
  reuses the feed for world events).

### Routes (`src/server.js`)

`GET /v1/metrics`, `GET /v1/leaderboard`, `GET /v1/news`,
`GET /v1/awards`, `GET /v1/cities/:cityId/awards`,
`GET|POST /v1/seasons`, `GET /v1/seasons/:seasonId`,
`POST /v1/seasons/:seasonId/activate|settle` (admin/global-secret),
`GET|POST /v1/seasons/:seasonId/submissions`,
`POST /v1/seasons/:seasonId/vote`,
`GET /v1/seasons/:seasonId/challenge`,
`POST /v1/competitions/tick` (admin/global-secret).

### Tests — `test/competitions.test.js` (8 tests)

Metric docs endpoint; live percentile leaderboard; season escrow → frozen
settlement → reward once → idempotent re-settle → immutable history;
small-city growth win (normalisation); design submit/vote uniqueness,
self-vote block, anonymous-vote block, vote change, winner + award;
challenge progress/completion; league divisions; tick activate+settle+
sample refresh. Full service suite: **51/51 pass**.

## Devvit integration

- `lib/server/globalCompetitions.ts` (~82 lines) — proxies metrics,
  leaderboard, seasons, submissions/votes (memberRef asserted from local
  verified state), challenge progress, news, awards.
- API routes: `app/api/global/{leaderboard,metrics,news,awards}`,
  `cities/[cityId]/awards`, `seasons` (+ `[seasonId]`,
  `[seasonId]/submissions` GET+POST, `[seasonId]/vote`,
  `[seasonId]/challenge`). Mutations CSRF-checked.
- `lib/client/api.ts`: Phase 5 types + 12 interface methods +
  implementations (new `globalGet` typed-GET helper; mutations auto-key
  idempotency).
- `components/world-competitions.tsx` (new): category-tabbed live board,
  season calendar (open + settled archives), season detail with standings
  grouped by category, design submission/vote flow, challenge progress,
  rewards granted, world news. Mounted in `world-panel.tsx`; asset-ledger
  regenerated.
- `lib/server/__tests__/globalCompetitions.test.ts`: 7 tests covering
  request shaping, memberRef on votes/submits, unauthenticated rejection.

## Verification

- Service: `npm test` → 51/51 pass.
- Devvit: `pnpm typecheck` clean; `pnpm vitest run` → 1293 pass;
  `pnpm build` succeeds.
