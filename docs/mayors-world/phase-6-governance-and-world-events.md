# Phase 6 — World Governance, Global Council & World Events

Status: **complete** — shared service + Devvit integration + UI + tests.
Known partials are listed honestly under "Gaps".

## Scope

Network-wide governance (versioned constitution, Global Council, enacted
rules, treasury admin, disputes, arbitration, sanctions, public audits) and
a shared world-events engine whose effects integrate with Phases 2–5
through the same service records those phases already consume.

## Audit

Existing local admin/moderation code (`lib/server/admin*`, audit, clubs)
is per-installation and unrelated to cross-city governance; scheduler
patterns come from `server.js` `setInterval` ticks (transport, diplomacy,
projects, competitions). The shared service is the single source of truth
for all Phase 6 state. Feature gaps found and closed: no governance,
dispute, sanction or event primitives existed anywhere — all built new.

## Shared service (`services/mayors-world-api/`)

### Migration `0007` (`src/db.js`)

`constitution_versions`, `council_seats`, `council_proposals` (+
`council_votes`, one row per city per proposal), `gov_rules` (versioned,
effective-dated, `UNIQUE(domain, rkey, version)`), `treasury_ops`,
`disputes` + `dispute_events` (evidence payloads separate from
`public_summary`), `sanctions` (kind CHECK, bounded window, status),
`audit_reports`, `world_events` + `event_participants` + `event_effects`.

### `src/domain/sanctionState.js` (~70 lines)

Cycle-free module so every domain can enforce sanctions and read enacted
rules without import cycles. `activeSanctions`, `assertNotSanctioned`
(`suspend_participation` covers all capabilities), `expireSanctions`,
`activeRuleValue` (newest `active` rule with `effective_at <= t`).

### `src/domain/governance.js` (~575 lines)

- **Safety invariants**: `SAFETY_INVARIANTS` are code constants — no
  proposal kind can touch them. Amendable policy lives in
  `constitution_versions` (admin-amended, versioned) and `gov_rules`.
- **Council**: explicit `council_seats` (admin-appointed or via approved
  `appointment` proposals). One city one vote — `council_votes` PK
  `(proposal_id, city_id)`, re-vote updates in place. Eligibility =
  active city, active/no seat, no `suspend_participation` sanction.
- **Proposals**: kinds `rule_change | appointment | sanction | event |
  treasury`; quorum + `thresholdBps` of yes/(yes+no); server-side window;
  ties/below-quorum reject; settlement recomputes tallies
  authoritatively. Approved proposals materialise: rule → `gov_rules`
  row (supersedes prior, `effective_at = settle time`), appointment →
  seat change, sanction → bounded `sanctions` row, event → scheduled
  `world_events` row.
- **Treasury admin**: `treasury_ops` require propose → approve by a
  DIFFERENT actor (admin token or seated council city, never the
  proposer) → execute through the audited ledger path (`issue`,
  `allocate`, `burn`, `reserve_move`). Every step writes `admin_audit`.
- **Audits**: `auditReport(kind)` generates reconciled reports —
  `cc_supply` (Σ accounts == `cc.total_issued`), `treasury`, `trade`,
  `infrastructure`, `diplomacy_projects`, `governance`,
  `disputes_events` — persisted to `audit_reports` with a `reconciled`
  flag; `auditHistory` lists them.
- **Tick**: settles due proposals, expires sanctions. Idempotent.

### `src/domain/disputes.js` (~262 lines)

Flow `open → response (7d window) → admin-assigned reviewer → decision →
appeal (once) → closure`. COI enforced: reviewer cannot be either party.
Outcomes `upholds | dismisses | sanctions`; sanctions are
`restrict_trade | suspend_treaties | suspend_participation`, duration
clamped to [1h, 90d], reason-coded, created by `reviewer:<id>`. Evidence
lives in `dispute_events` and is only returned by the party-scoped
detail endpoint; `/public` returns `public_summary` only.

### `src/domain/events.js` (~445 lines)

Four deterministic templates covering the spec's event taxonomy:

| template | covers | effect |
|---|---|---|
| `route_disruption` | shipping disruptions, natural disasters | targeted/`allActive` routes → `status='disrupted'` (excluded from `findPath`; Phase 3 tick reroutes in-transit shipments); reverted at settle — only routes this event disrupted are restored |
| `market_modifier` | commodity shortages, trade booms, recessions, fuel prices | `feeBpsDelta` + `restrictedItems` aggregate into `economyConfig` via `event.*` config keys (recomputed from all live events — self-healing, reverts at settle) |
| `research_campaign` | research campaigns, global missions | cities contribute CC to shared `targetCc`; met → pro-rata reward pool + reputation; missed → full refunds |
| `festival` | festivals, sporting/seasonal events | open participation; equal reward split + reputation |

Rewards: pool escrowed from `reserve:unallocated` at activation
(`escrow:events:<id>`), granted via `reward_grants` (`idem_key UNIQUE`,
reused `season_id` column) + audited ledger rows — at most once, remainder
returns to reserve. Cancel refunds contributions + pool. Scheduler
(`tickEvents`) activates due / settles ended; every step idempotent and
restart-safe (verified by tests).

### Cross-phase integration

- `economyConfig` now resolves, in order: static config → **enacted
  `gov_rules` (domain `economy`)** → **live event modifiers**. Effective-
  dated lookup means rule changes never rewrite past behaviour.
- `assertNotSanctioned` wired into: `placeOrder`, `transfer`,
  `proposeShipment`, `contributeProject`, `dispatchMaterial`
  (`restrict_trade`); `proposeTreaty`, `reviseTreaty`, `invite`
  (`suspend_treaties`); `proposeRoute`, `reviseProposal`, `contribute`,
  `proposeProject`, `submitDesign`, `voteDesign`, event `participate`,
  governance `propose`/`vote`/`proposeTreasuryOp`
  (`suspend_participation`). Cancellations, responses, maintenance
  payments and obligation-management paths stay open.
- Route disruption reuses Phase 3's `disrupted` status — shipments
  reroute via the existing `tickTransport` path; no parallel mechanism.
- Event settlement writes `world_news` rows and reputation deltas
  (`event_participation`, `event_completed` — added to
  `REPUTATION_REASONS`).

### Routes (`src/server.js`)

Governance (constitution, council, proposals, rules, treasury-ops,
audit, tick), disputes (party-scoped + public), sanctions, events
(calendar/detail/participate/admin lifecycle/tick). Scheduler-gated
endpoints accept admin or global secret, same as prior phases. Ticks
added to the 15-minute `setInterval`.

## Devvit integration

- `lib/server/globalGovernance.ts` (~115 lines): proxies public reads +
  authenticated city calls; admin/scheduler endpoints deliberately not
  exposed (service-ops only).
- 19 API routes under `app/api/global/{governance,disputes,sanctions,
  events}` with zod validation + CSRF, following the Phase 4/5 pattern.
- `lib/client/api.ts`: Phase 6 types (~90 lines), 25 interface methods,
  implementations with auto idempotency keys.
- `components/world-governance.tsx`: council seats, proposal list +
  detail + yes/no/abstain voting + propose, enacted rules, events
  calendar + detail + participate/contribute, disputes (open/respond/
  appeal) + party-scoped event log, active sanctions, transparency
  report browser (7 audit kinds + history). Wired into `world-panel.tsx`.
- `docs/asset-ledger.md` updated for the new component.

## Tests

- `test/governance.test.js` — **8/8**: constitution/amend auth, seats,
  proposal→vote→settle→`gov_rules`→`economyConfig` consumption +
  non-retroactivity, quorum rejection, treasury role separation, full
  dispute flow with COI check + sanction enforcement + appeal + lift,
  sanction blocks vote/propose, audit endpoints.
- `test/events.test.js` — **6/6**: festival rewards exactly once +
  idempotent settle + tick no-op, research met (pro-rata) / missed
  (refund), route disruption + revert, market modifier apply/revert,
  admin-only creation + inactive participation rejection, cancel refunds.
- Service suite: **65/65 pass** (all prior phases regression-clean).
- `lib/server/__tests__/globalGovernance.test.ts` — **7/7**.
- Devvit suite: **1300 pass**, `tsc --noEmit` clean, `vite build` clean.

## Bugs found & fixed during Phase 6

1. `gov_rules` INSERT placeholder misalignment (`'active'` literal bound
   to `version`) — proposals failed at settle; caught by test.
2. `settleEventNow` nested `txn` (would throw on activate-then-settle).
3. `market_modifier` effects applied before `status='active'`, so the
   aggregate recompute excluded the event itself.
4. `disputeDetail` called `requireInstallation` with no city hint —
   always 404; now accepts query hints.
5. `RULE_DOMAINS` lacked `"economy"` — council economy rules were
   un-proposable.

## Gaps (honest)

- **Council elections**: seats are admin-appointed or filled by approved
  `appointment` proposals — transparent replacement exists, but there is
  no candidate/election workflow. Spec allows "elections **or**
  replacement under transparent rules".
- **Proposal discussion**: proposals carry `doc` + status + news items;
  there is no threaded discussion surface.
- **Rule consumption**: all domains are versioned/auditable, but only
  `economy.*` keys are currently consumed (`market.fee_bps`,
  `market.restricted_goods`, `limits.*`, `cc.initial_supply_minor`).
  `routes`/`treaties`/`projects`/`governance`/`events` rules are stored
  and effective-dated; wiring additional consumers is future work.
- **Event catalogue**: 4 templates parameterised by config cover the
  spec's list (mapping documented above); there is no per-template UI
  creator (admin API only, by design).
- **Devvit scheduler**: lifecycle endpoints are service-ops; the shared
  service's own 15-minute tick drives activation/settlement. A
  serverless deployment needs an external cron hitting the
  admin/global-secret-gated tick routes (same pattern as prior phases).
