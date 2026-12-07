# Mayor's World — Claude Code Phase Prompts

Usage: open one Claude Code session per phase. Paste the **Master Preamble** once per session, then the prompt for the phase you are implementing. Each prompt assumes the Master Preamble rules apply (real implementation, no mock UI, honest reporting, no commits unless asked).

---

## MASTER PREAMBLE (paste at the top of every phase session)

```
You are the senior full-stack engineer implementing "Mayor's World" — a real
cross-subreddit multiplayer city network — in this repository. You have full
access to the code. Implement the phase described below: make the actual code
changes, add/update tests, run the relevant checks (pnpm typecheck, pnpm build,
relevant vitest/playwright suites), and leave the working tree with the
implementation in place.

HARD RULES:
- Inspect the real code first (package.json, devvit.json, src/server/index.ts,
  lib/server/**, components/**, app/api/**). The active Devvit/Vite/React/Hono/
  Redis architecture is the source of truth. Do NOT port anything to Next.js or
  PostgreSQL inside the Devvit bundle. Historical specs under .kiro/ or
  .env.example describing Next.js/Postgres are outdated — reconcile business
  rules only.
- Devvit Redis is namespaced per installation. Cross-subreddit state MUST live
  in a separate shared service (e.g. services/mayors-world-api/) with a durable
  transactional datastore. Devvit server talks to it via server-side HTTP with
  signed requests; secrets via Devvit settings/secrets, never in client code.
- COMMUNITY_CITY_ID ("community") is the LOCAL shared city key inside one
  installation's Redis. It is NOT a global ID. Global cities get their own
  stable cityId mapped to the immutable Reddit subredditId.
- Never trust client-supplied identity, balances, prices, roles or permissions.
  Reddit account/subreddit identity comes only from trusted server context.
- Public cross-city views are READ-ONLY. No endpoint may mutate another city's
  local state.
- Check src/server/index.ts DISABLED_API_PREFIXES before adding/mounting routes.
- All currency uses integer minor units; every movement needs a ledger entry and
  idempotency keys. No double-spend, no silent mint/burn.
- UI must be reachable from real navigation, reuse existing panels/styles, and
  show explicit loading/empty/error/offline states. No fake buttons.
- Do not regress existing local gameplay (local city, visits, market, treasury,
  competitions, daily allowances). Run existing regression tests.
- Do not commit or push. Write the phase report to docs/mayors-world/<file>
  covering: scope, feature status (Complete/Partial/Blocked/Not started), files
  changed, schema/migrations, API contracts, UI surfaces, security rules, tests
  run with exact commands and results, known limitations, deployment steps,
  and an honest statement of local vs integration vs live verification.
- If a production credential/domain is unavailable, implement config + local
  mock integration, document the gap, and report it — never claim live
  cross-subreddit verification.
```

---

## PHASE 1 — Global City Network, Discovery & Visits

```
Implement Phase 1 of Mayor's World: a shared global registry of subreddit
cities plus directory, profiles, read-only cross-subreddit visits, and social
features (bookmarks, follows, reviews, comparison, visitor stats).

Scope — build ALL of:

1. AUDIT: Map existing code before editing — src/server/index.ts,
   devvit.json, lib/server/community.ts, lib/server/cities.ts,
   lib/server/visits.ts, lib/server/social.ts, lib/shared/community.ts,
   app/api/visits/**, components/visit-banner.tsx, components/game-app.tsx and
   navigation. Produce a short feature-gap matrix in the report.

2. SHARED SERVICE: Create services/mayors-world-api/ — independently deployable,
   documented runtime, durable transactional DB (PostgreSQL preferred), schema
   migrations, /health endpoint, local dev instructions (docker-compose if
   useful). Schema must store per city: immutable cityId, immutable
   subredditId (unique ownership key), subreddit name + display city name,
   app version, status (pending/active/inactive/suspended/deregistered),
   registeredAt/lastHeartbeatAt/lastSnapshotAt, specialisation/category,
   snapshot version + schema version, public snapshot payload, audit fields.
   Enforce: unique active registration per subredditId, no cityId claimed by
   two subreddits, idempotent re-registration, rename updates display name
   only, suspended/deregistered cities cannot mutate.

3. REGISTRATION & HEARTBEAT: Extend the existing /internal/install flow to
   ensure the local community city then register/heartbeat with the shared
   service using the verified installation identity (find the real Devvit API
   for subredditId — do not guess). Add a scheduled heartbeat via the existing
   Devvit scheduler. Derive online/offline status from heartbeat freshness.
   Suspension/deregistration: admin-only route + stale-heartbeat policy;
   document if no uninstall trigger exists in this SDK version.

4. PUBLIC SNAPSHOT: Publish an explicit allowlist snapshot of the LOCAL
   COMMUNITY_CITY_ID shared city (level, population, name, stats,
   specialisation, buildings/infrastructure data needed by the viewer,
   milestones). NO wallets, member records, sessions, or private fields.
   Add size limits, schema versioning, idempotent version-checked updates,
   and scheduled reconciliation.

5. DIRECTORY & PROFILES (shared service APIs + real UI in the game):
   - Global city directory: list, search by subreddit/city name, filter by
     category and status, sort by real published fields.
   - Public city profile: stats, specialisation, building showcase, milestones,
     public activity feed, basic rankings from published fields.
   - Side-by-side city comparison.
   - Offline/suspended/stale states shown accurately. NO seed/fake cities in
     production paths (test fixtures only in tests).

6. READ-ONLY GLOBAL VISITS: New unambiguous flow — open a city profile, click
   Visit, fetch that city's public snapshot, render via existing city-scene
   components in read-only mode. Must show owner subreddit, freshness, stats,
   and a return-to-own-city action. Handle missing/suspended/stale/incompatible
   snapshots. Do NOT change the existing /api/visits/:cityId contract for
   local player-city visits.

7. SOCIAL: Member bookmarks (save/unsave), follow/unfollow city + following
   feed, city reviews (one active review per member per city, editable,
   validated, rate-limited, sanitized), comparison, aggregated privacy-safe
   visitor analytics. Actor identity from trusted server context only.

ACCEPTANCE (must all pass):
- Install is idempotent; two test installations register two distinct cities.
- Rename does not change cityId or ownership.
- Directory search/filter/sort works from server data.
- Global visit renders another installation's COMMUNITY_CITY snapshot,
  read-only — verified by attempting mutation endpoints and confirming
  rejection.
- Snapshots contain no private data (verify by inspection/test).
- Bookmarks/follows/reviews/analytics persist scoped to member+city.
- Offline/suspended/stale states render correctly.
- All existing local gameplay regression tests still pass.
- Shared service runs locally with documented setup.

Deliverables: implementation + tests (unit for validation, integration for
persistence/auth/idempotency, API tests for success+rejection, Playwright for
critical flows where feasible) + report at
docs/mayors-world/phase-1-global-network-and-discovery.md
```

---

## PHASE 2 — Global Economy: CC, Treasury & International Marketplace

```
Implement Phase 2 of Mayor's World on top of the Phase 1 shared service:
CC international currency, global treasury, city treasuries, daily spending
limits, and a real international marketplace with escrow-based cross-city
goods delivery.

Prerequisite: Phase 1 city registry + snapshot sync must exist. If it does
not, stop and say so — do not fake it.

Scope — build ALL of:

1. AUDIT: lib/server/treasury.ts, lib/shared/treasury.ts, lib/server/
   community.ts, lib/game/config.ts, lib/server/ledger.ts, lib/server/
   market.ts, lib/server/contracts.ts, lib/server/marketFees.ts,
   lib/server/marketStats.ts, market API routes, components/
   global-trade-hq-panel.tsx, marketplace-panel.tsx, economy-panel.tsx,
   src/server/index.ts (DISABLED_API_PREFIXES). Identify reusable pure logic
   vs Redis-tied code. Feature-gap matrix in report.

2. CC & GLOBAL TREASURY (shared service):
   - CC currency: integer minor units, reject non-finite/negative/fractional.
   - One global treasury: totalIssuedCC = sum(cityTreasuryBalances) +
     unallocatedReserveCC + outstandingEscrowCC (+ any other modelled bucket).
     Pick ONE accounting representation, document it, add reconciliation.
   - Independent per-city CC treasuries keyed by cityId; isolated — one city
     cannot change another's balance.
   - Configurable one-time bootstrap of initial supply (default 1,000,000 CC
     as config, NOT minted on every boot/migration). Documented allocation
     rule or funds stay in unallocated reserve until admin allocation.
   - Admin-only issuance/burn/allocation with explicit ledger entries.
   - Auditable ledger: id, type, from, to, amount, timestamp, approval,
     settlement state. Conservation tests.

3. DAILY INTERNATIONAL LIMITS: city-level and member-level daily CC spend
   limits, UTC-day boundary, server-side remaining-limit computation and
   enforcement on every spend path, rank-tiered member limits reusing the
   verified community rank model, admin-configurable, clear rejection
   messages. DISTINCT from local Simoleons/City Cash allowances — do not
   change local treasury logic.

4. INTERNATIONAL MARKETPLACE (shared service):
   - Global order book: export listings, import requests, buy orders
     (qty + max price), sell orders (qty + unit price).
   - Deterministic matching of compatible orders (price-time priority or
     documented rule); partial fills; direct city-to-city contracts; bulk
     orders; recurring orders with schedule/cancel/failure handling.
   - Trading fees, per-city import/export tariffs, restricted-goods rules.
   - Price history + global price index, trade rankings, volume/revenue/
     demand stats. All values server-authoritative.

5. CROSS-INSTALLATION DELIVERY — explicit saga, not fake atomicity:
   - Seller installation: validate stock, reserve/debit locally, write durable
     local outbox with idempotency key, submit export to shared service.
   - Shared service: place goods in global escrow, confirm once.
   - Matched order: escrow buyer CC, settle seller payment + fees + tariffs
     per rules, goods become a delivery claim for buyer city.
   - Buyer installation: validate capacity, idempotently credit via local
     inbox record, ack delivery to shared service.
   - States: pending export → exported/escrowed → listed → partially filled →
     filled → delivery pending → delivered / cancelled / refunded / failed.
   - Crash-safe retries at every boundary; no double-credit of goods or CC;
     documented refund/compensation for cancellation/expiry/failure.
   - Implement local outbox/inbox persistence using lib/server/db.ts Redis
     abstraction + global idempotency keys in the shared service.

6. UI: CC balance, treasury, transfers, daily allowances, marketplace, order
   book, contracts, shipment status, price history, stats — integrated into
   existing navigation/panels, visually distinct from local Simoleons/City
   Cash screens. All order states explicit; confirm dialogs for irreversible
   actions; no optimistic client-side truth.

ACCEPTANCE (all must pass):
- Initial supply bootstraps exactly once; conservation holds across
  allocation/transfer/escrow/fee/tariff/burn/refund/settlement.
- City balances isolated; limits enforced server-side on all spend routes
  with UTC rollover and rank tiers.
- Local currencies never merged into CC.
- Deterministic matching; no invalid-price crosses; partial fills correct.
- Seller can't oversell reserved stock; buyer can't double-import; escrow
  can't double-spend.
- Crash/retry at every handoff boundary is idempotent (test it).
- Fees/tariffs/restricted goods/price index server-authoritative.
- All existing local economy/market/rank/allowance tests still pass.

Deliverables: implementation + tests (unit for matching/limits/ledger,
integration for persistence/idempotency/concurrency/rollback, API tests for
all paths, property tests for conservation invariant) + report at
docs/mayors-world/phase-2-global-economy-and-trading.md
```

---

## PHASE 3 — Global Transportation & Intercity Infrastructure

```
Implement Phase 3 of Mayor's World: a shared global route graph connecting
registered cities, with joint proposal/approval, CC-funded construction,
capacity, maintenance, disruptions, and shipment routing on top of Phase 2
deliveries.

Prerequisites: Phase 1 registry, Phase 2 CC ledger/marketplace/shipments.
Audit first; stop honestly if missing.

Scope — build ALL of:

1. AUDIT: lib/server/regionLinks.ts, regions.ts, port.ts, airport.ts,
   market.ts, game transport types/config, transport panels, map/scene
   components. Separate LOCAL in-city roads/rail/ports/airports and
   same-installation region links from the new global network — do not
   relabel local links as global routes. Feature-gap matrix in report.

2. GLOBAL ROUTE GRAPH (shared service):
   - City nodes keyed by cityId; route edges: stable ID, endpoints, mode
     (road/railway/sea/air/bridge), status, participants, construction
     contributions, capacity, current usage, duration, maintenance config,
     timestamps.
   - Statuses: proposed → awaiting approvals → funded → under construction →
     active → (suspended | disrupted | maintenance overdue | retired).
     Enforce legal transitions server-side; reject self-routes, duplicates,
     invalid modes, negative capacity; canonicalise endpoint pairs.
   - Graph queries: connectivity, modes, capacity, route selection.

3. PROPOSALS & BILATERAL APPROVAL:
   - Either endpoint city's authorised rep proposes: endpoints, mode,
     capacity, duration, construction cost + CC cost-share, maintenance
     allocation, required approvals, expiry.
   - BOTH cities must approve the SAME proposal version; counterproposal or
     edit creates a new version and invalidates stale approvals.
   - Reject/withdraw/expire paths release reserved funds cleanly.

4. CONSTRUCTION, CAPACITY, MAINTENANCE:
   - Joint CC construction contributions via Phase 2 ledger (escrow →
     settle on activation); no negative balances; auditable.
   - Configurable delivery timers/ETA (server time), capacity reservation,
     congestion near/over capacity, upgrades, disruption/suspension/
     restoration, retirement with final accounting.
   - Maintenance fees with shared responsibility and a DOCUMENTED
     non-payment policy (warning/grace → reduced capacity → suspension),
     all config-driven.

5. SHIPMENTS ON ROUTES:
   - Phase 2 deliveries select an active route or multi-edge path; reserve
     capacity on every edge; store path/departure/ETA/state; progress via
     server-time reconciliation (scheduler), not client clocks; release
     capacity on arrival/cancel/disruption; explicit hold/re-route/refund
     policy when a route fails mid-transit.
   - Deterministic route selection for equivalent state; document cost
     model (time/fee/congestion). Abstract route properties only — do NOT
     invent geographic distances/ETAs.

6. UI: global network map (nodes + routes with mode/status, driven by
   shared-service data, not hardcoded), city-to-city route detail, funding/
   construction progress, capacity, maintenance state, active shipments,
   disruptions; logistics dashboard with filters and honest empty/error
   states. Reuse existing map/scene components without hurting city-scene
   performance.

ACCEPTANCE (all must pass):
- Two cities propose → both approve same version → funded → active.
- Unauthorised/stale approvals rejected.
- Contributions escrowed/settled via ledger; conservation holds.
- Active routes in graph/map; inactive/suspended/disrupted reject shipments.
- Capacity reservations prevent overbooking under concurrency.
- ETA consistent after reload/retry (server time).
- Maintenance/upgrade/disruption auditable, no CC created or lost.
- Mid-transit disruption follows documented policy without duplicating
  cargo/payment.
- Multi-edge shipment paths reserve/release correctly.
- Local transport/region systems unchanged; regression tests pass.

Deliverables: implementation + tests (unit for state machines/route
selection, integration for concurrency/capacity/ledger, API tests,
scheduler idempotency) + report at
docs/mayors-world/phase-3-global-transportation.md
```

---

## PHASE 4 — Diplomacy, Treaties, Alliances & International Projects

```
Implement Phase 4 of Mayor's World: formal city-to-city diplomacy (treaties,
relationships, reputation, violations) and shared international projects
with multi-city funding and rewards. Uses Phase 1 registry, Phase 2 CC
ledger, Phase 3 routes.

Prerequisites: Phases 1–3 in place. Audit first; stop honestly if missing.

Scope — build ALL of:

1. AUDIT: existing social/diplomacy-adjacent code, lib/server/projects.ts,
   regionEvents.ts, competitions.ts, treasury/market hooks, community rank/
   approval mechanisms. Reuse pure logic only; local Redis persistence is
   not reusable across installations. Feature-gap matrix in report.

2. TREATY DATA MODEL (shared service):
   - Diplomatic invitation/mission; relationship status per city pair;
     treaty/agreement: version, participants, terms, benefits, obligations,
     duration, renewal, cancellation, status, start/end, approvals;
     violation records with evidence refs; reputation history; delegation
     records.
   - Relationship levels derived from ACTIVE agreements: Independent →
     Friendly → Trade Partners → Allies → Economic Union. Never settable
     directly by client.

3. NEGOTIATION & LIFECYCLE:
   - Treaty types: friendship, trade, transport, economic alliance,
     exclusive trade, defence/mutual-assistance, research.
   - Proposals carry cities, proposer, version, terms, benefits, duration,
     renewal, cancellation conditions, approval requirements, expiry.
   - Both cities' authorised reps approve the SAME version; community vote
     where configured must pass first. Counterproposal → new version →
     stale approvals invalidated.
   - States: draft → sent → negotiating → awaiting community approval →
     awaiting counterparty → active → expired/cancelled/rejected/suspended.
     Server-enforced transitions; every revision + approval recorded.
   - Renewal, expiry (server time), cancellation with notice/penalty rules,
     suspension during disputes or city suspension.

4. REAL BOUNDED BENEFITS: treaty benefits may only modify explicitly
   configured terms — e.g. reduced trading fees within bounds, discounted
   transport capacity/maintenance, joint-project participation, shared
   research progress. NO arbitrary currency grants, NO bypassing daily
   spend limits, tariffs, restricted goods, or hidden inventory transfers.
   Every benefit: explicit terms, server-validated, expiring, auditable.

5. REPUTATION & VIOLATIONS: violation reporting with evidence/reference
   records, review outcomes, appeal route; reputation computed ONLY from
   verified events (fulfilment, timely payment, substantiated violations)
   via documented scoring — never client-editable, every adjustment audited.
   Diplomatic missions/delegations records.

6. INTERNATIONAL PROJECTS (shared service):
   - Project board + filters; proposals (title, type, purpose, participating
     cities, required CC/materials, target, reward, phases/milestones,
     deadline); approval by all required communities; CC funding + material
     contributions via Phase 2 escrow/delivery flow; per-city/contributor
     tracking; phases + progress; deadlines/overdue; completion evaluation
     + one-time rewards; ownership/participants; joint maintenance
     obligations; cancellation/withdrawal with documented refund/forfeiture;
     contributor leaderboard/history.
   - Project templates (Global Railway, World Trade Port, International
     Airport, Global Research Centre, Renewable Energy Grid, International
     Stadium, World Trade Centre, Megabridge) as CONFIGURABLE templates —
     cities submit real proposals, nothing pre-completed.
   - Contributions counted exactly once (idempotent); promised ≠ received;
     materials count only after delivery+ack; progress server-side; refunds
     from actual remaining escrow per documented policy; rewards granted at
     most once.

7. UI: diplomacy/relations area (city-pair status, invitations, treaty
   negotiation, active treaties, next required action), global project
   board (detail, participants, contributions, milestones, deadlines,
   progress, funding, history). Integrated into existing navigation; no
   duplicated panels.

ACCEPTANCE (all must pass):
- Invite → negotiate → both approve current version; unauthorised actors
  rejected at every step.
- Counterproposals invalidate stale approvals; version enforcement works.
- Duration/renewal/expiry/cancellation/suspension driven by server time.
- Relationship status derived correctly from active treaties.
- Benefits only affect configured terms; cannot bypass security rules.
- Violations/reputation evidence-linked, auditable, not client-editable.
- Multi-city project propose/approve/contribute works; contributions
  counted once; cancel/fail settles per documented rules; rewards once.
- Milestones/deadlines/progress/rewards consistent after retry/restart.
- Local projects/events and SimCity mechanics unchanged; regressions pass.

Deliverables: implementation + tests (unit for state machines/derivation,
integration for approvals/idempotency/concurrency, API tests, scheduler
idempotency) + report at
docs/mayors-world/phase-4-diplomacy-and-projects.md
```

---

## PHASE 5 — Global Competitions, Leagues & City Rankings

```
Implement Phase 5 of Mayor's World: verified global metrics, normalised
rankings, seasonal leagues, design competitions, challenges, championships,
awards and tournament history — all ranking cityId records via the shared
service, never client-submitted scores.

Prerequisites: Phases 1–4 (uses snapshots + Phase 2–4 authoritative records).
Audit first; stop honestly if missing.

Scope — build ALL of:

1. AUDIT: lib/server/competitions.ts, leaderboards.ts, reputation.ts, local
   competition rules/types/routes/panels. Identify reusable pure scoring vs
   per-installation logic. Global rankings rank CITIES, not members (unless
   a competition is explicitly member-based). Feature-gap matrix in report.

2. VERIFIED METRIC SNAPSHOTS (shared service):
   - Versioned global city metric record. Candidate metrics: population,
     economic performance, industrial production, export/import activity,
     happiness, environmental/green score, infrastructure, growth rate,
     design/aesthetic score, overall score.
   - For EACH metric document: source (trusted snapshot or Phase 2–4
     records), unit, snapshot interval, valid range, freshness policy.
   - Never accept browser-submitted scores. If the local game lacks a
     defensible metric, mark it UNAVAILABLE rather than inventing a proxy.
   - Versioned snapshots so settled seasons are reproducible.

3. SCORING & NORMALISATION:
   - Prevent large cities auto-winning: documented per-metric approach —
     per-capita/per-level measures, growth rate over defined period,
     efficiency/quality, percentile/cohort scoring, minimum data/freshness
     requirements. Document formula + rationale per ranking; version the
     methodology; store version used per settled season.
   - "World's Best City" = transparent composite of named metrics +
     configurable weights, FROZEN for the season duration.
   - Handle division-by-zero, missing/stale data, outliers deterministically.

4. RANKINGS & RECORDS: global city rankings for every roadmap metric plus
   fastest-growing, economic powerhouse, industrial giant, trade champion,
   greenest, happiest, infrastructure champion, best designed, world's best.
   Show rank, score, measured values, period, methodology version, freshness,
   eligible-city count; filters by season/category; links to city profiles;
   immutable historical results (never recompute old seasons with today's
   metrics).

5. COMPETITIONS:
   - Design competitions: submission snapshots, defined voting window,
     one valid vote per authenticated Reddit account per submission/
     competition, rate limits, duplicate prevention, documented tie-break.
   - City challenges: measurable targets, clear start/end, server-side
     progress.
   - Seasonal leagues: entry requirements, divisions/cohorts,
     promotion/relegation rules.
   - Global championships, city awards + achievement history, tournament
     archives.
   - For EACH competition define BEFORE activation: eligibility, submission
     period, scoring, voting, tie-break, disputes, reward amounts,
     settlement time, cancellation. Server time; freeze eligible snapshot
     data at deadline. Competing cities cannot manipulate measured metrics.

6. REWARDS: reserve reward pool from global treasury before competition
   starts; grant each reward AT MOST ONCE; store final ranking, scoring
   version, source metrics, tie-break decision, ledger references;
   scheduler restarts must not re-award.

7. UI: global rankings/competitions area — category tabs, city rows/cards,
   competition detail, submission/voting flow, live status, rewards,
   standings, archives; city names link to profiles; explain how each score
   is calculated; flag missing/stale inputs honestly.

ACCEPTANCE (all must pass):
- Rankings use only verified published metrics/authoritative records.
- Metric definitions/periods/freshness/scoring versions documented.
- Normalisation demonstrably lets small/new cities compete (test it).
- Missing/stale metrics flagged and handled consistently.
- Current-season scores update from valid snapshots; settled seasons
  immutable and reproducible.
- Design competition: deadlines, submission rules, unique voting,
  tie-breaking all enforced server-side.
- Challenges/leagues: eligibility/progress/results server-side.
- Rewards funded, granted once, full ledger trail; restart-safe.
- History/awards/tournaments queryable.
- Existing local competitions/leaderboards unchanged; regressions pass.

Deliverables: implementation + tests (unit for scoring/normalisation/voting,
integration for seasons/idempotency/rewards, API tests, scheduler restart
tests) + report at
docs/mayors-world/phase-5-global-competitions-and-rankings.md
```

---

## PHASE 6 — World Governance, Global Council & World Events

```
Implement Phase 6 of Mayor's World — the final phase: network-wide
governance (constitution, Global Council, regulations, disputes, sanctions,
transparency) and a shared world-events simulation with deterministic,
bounded effects integrated into Phases 2–5.

Prerequisites: Phases 1–5. Audit first; stop honestly if missing.

Scope — build ALL of:

1. AUDIT: existing admin/moderation/rank code, scheduler patterns in
  devvit.json, shared-service structure from prior phases, market/route/
  treaty/project/ranking integration points. Feature-gap matrix in report.

2. CONSTITUTION & RULE VERSIONING (shared service):
   - Versioned global constitution/rulebook: network rules, registration/
     suspension rules, currency/treasury principles, marketplace/trade
     standards, route standards, treaty/project rules, voting/dispute
     procedures, audit/transparency requirements.
   - Separate IMMUTABLE safety/integrity rules (ownership validation, ledger
     conservation, auth, audit) from amendable policy rules. No vote may
     disable security invariants.

3. GLOBAL COUNCIL:
   - Council of eligible registered cities; initial rule = one city one
     vote (configurable for later, no weighted votes without governance
     approval).
   - Representative assignment/identity verification; elections or
     replacement under transparent rules; proposal submission +
     discussion/status/documents; voting — one valid vote per city per
     proposal; quorum, approval threshold, voting window, tie handling;
     approved rules published with effective date; full proposal/vote
     history.
   - Authority matrix: subreddit moderator vs city representative vs global
     admin — different roles, explicitly defined.

4. REGULATIONS & TREASURY ADMIN:
   - Proposals/enacted versioned rules for: trade regs/standards, currency
     issuance/burn/allocation, fee ceilings/tariff standards, treasury
     reserve/allocation admin, registration/verification/suspension policy,
     route standards, governance/event rules.
   - Approved proposal → versioned rule (proposer, vote record, result,
     effective timestamp, superseded rule, audit ref). Apply only at
     effective time — NEVER retroactively mutate settled transactions,
     seasons or contracts.
   - Treasury admin: role separation, approval thresholds, complete audit
     log; no single action silently rewrites supply/balances.

5. DISPUTES, ARBITRATION & SANCTIONS:
   - Case system for: marketplace/order/delivery disputes, treaty
     violations, route maintenance/funding disagreements, project
     contribution/reward disputes, governance/election complaints.
   - Flow: open → evidence/reference attach → response window → assigned
     neutral reviewers (conflict-of-interest check — a city cannot arbitrate
     its own dispute) → decision → appeal → closure.
   - Sanctions: proportionate, time-bounded, reason-coded, appealable,
     auditable (e.g. restrict new proposals/trades, suspend a treaty,
     temporary global-participation suspension). NEVER silently seize local
     assets or local currencies.
   - Public case summaries separate from confidential evidence/private data.

6. GLOBAL AUDITS & TRANSPARENCY:
   - Immutable auditable records + public reports for: CC supply/
     allocations/reserves/escrow/burns; city treasury balances + flows;
     trade volume/fees/tariffs; route funding/maintenance/capacity; treaty/
     project activity; council proposals/turnout/decisions; disputes/
     sanctions (privacy-safe); event schedules/impacts/rewards.
   - Reports must reconcile with ledgers/source records; label estimates/
     delayed snapshots/unavailable metrics; paginated or downloadable
     history.

7. WORLD EVENTS ENGINE (shared service):
   - Events calendar; types: commodity shortages, trade booms, recessions,
     fuel price changes, shipping disruptions, natural disasters,
     environmental crises, festivals, sporting events, research campaigns,
     global missions, seasonal events; world news feed; event rewards;
     historical archive.
   - Each event: unique ID, type/template, affected cities, start/end,
     config, effect calculation, participation rules, status, reward pool,
     settlement history. Server time; deterministic config so every
     installation sees identical definitions/effects.
   - Effects must be clear-scope, reversible, bounded — e.g. shipping
     disruption reduces capacity on selected route edges for a bounded
     period; commodity shortage alters market supply/pricing rules; research
     campaign sets a shared contribution target. NO direct local CityState
     mutation unless via validated local action with reversible tested rule.
   - Scheduler/reconciliation activates/progresses/ends/settles events;
     idempotent across restarts and concurrent runs; participation recorded;
     rewards granted at most once.

8. CROSS-PHASE INTEGRATION: connect active rules/events to Phase 2 market
   matching/tariffs/fees/price index, Phase 3 routes/capacity/ETA/
   disruption, Phase 4 treaties/projects/research, Phase 5 competitions/
   event challenges. Every effect traceable to an active rule/event
   version. No event bypasses treasury, delivery, daily-limit, treaty or
   competition-integrity controls.

9. UI: World Council area (reps, proposals, voting, results,
   constitution/rules); transparency/audit/dispute pages with correct
   permissions; world events calendar (active/upcoming/past, affected
   cities, effects, participation, rewards); global news/activity feed.
   Clear distinction: Diplomacy = city-to-city; Governance = network-wide
   rules; World events = time-limited shared conditions.

ACCEPTANCE (all must pass):
- Eligible cities get documented one-city-one-vote representation.
- One valid vote per city per proposal; quorum/threshold/deadline/tie/
  effective-date enforced server-side.
- Regulations versioned + auditable; old settlements never rewritten.
- Treasury admin has role separation; cannot bypass ledger invariants.
- Disputes: evidence, responses, neutral review, decisions, appeals;
  sanctions reasoned/bounded/auditable.
- Transparency reports reconcile to authoritative records.
- Events shared consistently, deterministic bounded effects, scheduler
  restart-safe, rewards once.
- Event impacts integrate with market/routes/treaties/projects/rankings
  without bypassing controls.
- Governance/event history queryable.
- ALL previous phases' regressions pass.

Deliverables: implementation + tests (unit for voting/rules/events,
integration for idempotency/scheduler/concurrency, API tests, restart
tests) + report at docs/mayors-world/phase-6-governance-and-world-events.md
AND update docs/mayors-world/implementation-status.md covering all six
phases with Complete/Partial/Blocked status and live-deployment
verification state.
```

---

## PART C — Final Audit Prompt (run only after all 6 phases report complete)

```
Perform a full end-to-end implementation audit of Mayor's World across
Phases 1–6 in this repository. Treat source code, database and tests as
evidence — do not trust earlier completion reports.

Verify that two or more independently isolated Devvit installations can
register and interact through the same deployed or locally running shared
service. Test the real cross-installation boundary, not fake records from
one installation.

Audit every global flow: registration/snapshot sync; directory + read-only
visits; follows/bookmarks/reviews; CC issuance/allocation/transfers/daily
limits; marketplace export/matching/escrow/fees/tariffs/delivery; route
proposal/approval/construction/capacity/maintenance/disruption; treaty
negotiation/benefits/expiry/violations; project funding/materials/
completion/refunds/rewards; metric snapshots/rankings/seasons/votes/
rewards; council proposals/voting/rule activation; disputes/sanctions;
event activation/effects/settlement/rewards/archive.

Specifically test: concurrency, retries, stale versions, crashes between
outbox/inbox steps, duplicated scheduler runs, city suspension, subreddit
rename, unavailable global service, invalid signatures, replayed requests,
unauthorised actor/city IDs, private-data leakage, backward compatibility
with the existing local game.

Verify all accounting invariants and reconciliation: every CC movement has
ledger entries, every goods movement has traceable reservation/delivery
records, every reward granted at most once.

Run the full relevant test suite, typecheck, production build, E2E and
parity/regression tests. Do not claim a check passed unless its command
actually ran successfully. Fix defects found. Update
docs/mayors-world/implementation-status.md with evidence and exact
blockers. Distinguish: code complete / locally tested / integration
tested / live multi-subreddit verified. Do not rewrite working modules or
make unrelated changes — only fix verified defects, then report files
changed, tests run, and remaining deployment/manual checks.
```
