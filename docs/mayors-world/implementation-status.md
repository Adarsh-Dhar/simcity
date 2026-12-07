# Mayor's World — Implementation Status

Audit date: current session (post-Phase-6). Evidence = source, tests that
actually ran, and this file. Statuses distinguish **code complete** /
**locally tested** / **integration tested** / **live multi-subreddit
verified**.

## Verification evidence (this session)

| Check | Command | Result |
|---|---|---|
| Service unit+integration tests | `cd services/mayors-world-api && npm test` | **75/75 pass** (registry 11, economy 8, transport 9, diplomacy 9, projects 6, competitions 8, governance 8, events 6, cross-install audit 10) |
| Cross-installation boundary | `test/crossinstall.test.js` — two isolated installs (distinct subredditId/installKey/memberRef) over real HTTP | **10/10 pass**: auth isolation, idempotent registration + key rotation, independent snapshots, marketplace escrow conservation, social graph, bilateral treaty, council rule → live fee change, dispute → sanction → lift, event rewards-once, audit reconciliation |
| Devvit unit tests | `npm test` (vitest) | **1300 pass**, 1 skipped, 0 fail |
| Typecheck | `npx tsc --noEmit` | clean |
| Production build | `npm run build` | clean (pre-existing chunk warnings only) |
| Asset ledger | `scripts/asset-ledger.test.ts` | pass (new component registered) |

**Live multi-subreddit verification: NOT performed** — no deployed shared
service or real Devvit installs were exercised; all evidence is local.
Deployment checklist at bottom.

## Phase status

| Phase | Scope | Status | Evidence |
|---|---|---|---|
| 1 — Global network & discovery | registry, snapshots, directory, visits, follows/bookmarks/reviews | **Complete — locally + integration tested** | `phase-1-*.md`; registry.test.js 11/11; cross-install covers register/snapshot/social |
| 2 — Global economy & trading | CC ledger, treasuries, daily limits, marketplace, escrow deliveries | **Complete — locally + integration tested** | `phase-2-*.md`; economy.test.js 8/8; cross-install escrow/conservation |
| 3 — Transport & infrastructure | route proposals/approvals/construction, capacity, maintenance, shipments, disruption reroute | **Complete — locally + integration tested** | `phase-3-*.md`; transport.test.js 9/9 |
| 4 — Diplomacy & projects | treaties (versioned, benefits), reputation, missions, violations, international projects | **Complete — locally + integration tested** | `phase-4-*.md`; diplomacy.test.js 9/9, projects.test.js 6/6; cross-install treaty |
| 5 — Competitions & rankings | verified metrics, percentile rankings, seasons, design votes, challenges, leagues, once-only rewards | **Complete — locally + integration tested** | `phase-5-*.md`; competitions.test.js 8/8 |
| 6 — Governance, council, disputes, world events | constitution, council one-city-one-vote, versioned rules → economy, treasury role separation, disputes/sanctions, audits, event engine | **Complete — locally + integration tested** | `phase-6-*.md`; governance.test.js 8/8, events.test.js 6/6, cross-install 10/10 |

## Cross-phase integration verified

- Enacted council rules (`gov_rules`, domain `economy`) flow into
  `economyConfig` — effective-dated, never retroactive (test asserts
  lookup at `effective_at - 1` returns null).
- World-event `market_modifier` aggregates fee deltas + restricted items
  into market config during the live window only; reverts at settle.
- World-event `route_disruption` flips routes to `disrupted`, which
  Phase 3 `findPath` already excludes and `tickTransport` reroutes.
- Sanctions (`restrict_trade`, `suspend_treaties`,
  `suspend_participation`) enforced at domain entry points across
  economy, transport, diplomacy, projects, competitions, events,
  governance — never touching local assets.
- Event/diplomacy/project/competition rewards all settle through the
  same audited ledger + `reward_grants` once-only mechanism.
- Ledger conservation (`Σ accounts == cc.total_issued`) asserted after
  every mutating cross-install test.

## Known partials (documented, not blockers)

- Council has admin-appointed seats + appointment proposals; no election
  workflow (spec permits "elections or replacement under transparent
  rules").
- Proposals carry `doc`/status/news but no threaded discussion.
- Only `economy.*` rule keys are consumed by live config; other domains'
  rules are versioned/auditable but not yet wired to consumers.
- World events: 4 deterministic templates parameterised by config cover
  the spec taxonomy; admin API only (no client creator).
- Devvit exposes no admin/scheduler endpoints; lifecycle ticks are
  service-side (15-min interval) or external cron on the gated tick
  routes.

## Remaining deployment / manual checks

1. Deploy `services/mayors-world-api` (set `MW_GLOBAL_SECRET`,
   `MW_ADMIN_TOKEN`, persistent SQLite volume) and point each Devvit
   install's `mayors_world_api_url`/`mayors_world_secret` settings at it.
2. Configure a cron hitting `POST /v1/{routes,projects,diplomacy,
   competitions,governance,events}/tick` with admin or `x-mw-key` if the
   service isn't long-running (its own `setInterval` covers self-hosting).
3. Live-verify with ≥2 real subreddit installs: register → snapshot →
   follow/review → CC transfer → marketplace fill+ack → treaty →
   council vote → dispute → event — then re-run `test/crossinstall.test.js`
   shape against the deployment.
4. Back up the service SQLite DB; ledger/audit tables are the
   reconciliation source of truth.
