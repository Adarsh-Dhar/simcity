# Phase 4 — Diplomacy, Treaties, Reputation & International Projects

Status: **complete** — shared service + Devvit integration + UI + tests.

## Scope

Cross-city diplomacy and cooperative infrastructure on top of the Phase 2 CC
economy: versioned bilateral treaties with bounded benefits, invitations and
diplomatic missions, treaty-violation reporting with appeals, verified-event
reputation scoring, and multi-city international projects funded in CC with
milestones, deadlines and one-time rewards.

## Shared service (`services/mayors-world-api/`)

### Migration `0005` (`src/db.js`)

Adds tables for: treaties + treaty versions + per-city approvals,
treaty violations + appeals, reputation events + per-city aggregates,
diplomatic invitations, missions + mission events, international projects +
contributions + material deliveries + milestone progress + project events,
and `econ_ledger` support for project escrow accounts
(`escrow:project:*`).

### Domain — `src/domain/diplomacy.js` (~1068 lines)

- **Treaties**: `proposeTreaty` creates a versioned treaty between two
  registered cities with a `kind` (`friendship | trade | transport |
  economic_alliance | exclusive_trade | defence | research`) and a bounded
  `benefits` map. Lifecycle:
  `sent → negotiating → awaiting_community_approval → active →
  expired | cancelled | rejected`. `decideTreaty` records per-city,
  per-version approvals — activation requires **both** endpoint cities to
  approve the **same** version; `reviseTreaty` bumps the version and resets
  approvals. High-impact treaties additionally require
  `communityApproveTreaty` (an installation/community gate).
- **Invitations & missions**: cities send invitations (`invite`,
  `respondInvitation`, `cancelInvitation`); missions track cooperative
  objectives with status transitions and events (`updateMission`).
- **Violations**: `reportViolation` files a category-tagged report against a
  counterparty; `appealViolation` opens an appeal reviewed via tick;
  `tickDiplomacy` expires treaties past `expiresAt` and resolves appeal
  windows.
- **Relations**: `listRelations` / `relationPair` compute per-pair
  relationship level (derived from treaty history + reputation deltas) and
  expose active treaties.

### Domain — `src/domain/reputation.js` (~90 lines)

Verified-event reputation: scores are computed only from ledger/service-side
events (trade fills, deliveries acked, treaty activations, project
completions, upheld violations) — never client-reported. Maintains a bounded
rolling score per city plus a public event history; `reputationBoard` ranks
cities. Diplomacy, economy and projects all feed events through this module
without import cycles.

### Domain — `src/domain/treatyBenefits.js` (~28 lines)

Bounded lookups: `tradeFeeDiscountBps(cityA, cityB)` and
`maintenanceDiscountBps(routeCityA, routeCityB)` aggregate active-treaty
benefits with hard caps, used by the economy and transport domains.

### Benefit hooks (Phase 2/3 integration)

- `economy.js` `executeFill`: trade fees are reduced by the bilateral treaty
  `tradeFeeDiscountBps` (capped); zero-fee trades skip the fee ledger leg.
- `transport.js` `payMaintenance`: route maintenance cost reduced by treaty
  `maintenanceDiscountBps` when both endpoints share an active transport /
  alliance treaty.

### Domain — `src/domain/projects.js` (~663 lines)

International projects: `proposeProject` accepts a template or custom
parameters (target CC, reward CC, duration, funding window, participant city
list, milestones, required materials). Lifecycle:
`proposed → approved → funding → active → completed | failed | cancelled`.
- Participants must approve; funding is CC escrow per city
  (`contributeProject`, `withdrawContribution` refundable pre-activation).
- On target reached → `active`; `tickProjects` checks funding deadlines
  (→ `failed` + escrow refunds) and duration (→ `completed` + one-time
  `rewardCc` distribution + reputation events).
- **Materials**: `requiredMaterials` entries are fulfilled by material
  deliveries dispatched through the Phase 2/3 delivery saga —
  `dispatchMaterial` / `ackMaterial` track per-delivery state.
- `contributorBoard` ranks cities by total CC + material contributions.

### Routes (`src/server.js`)

`/v1/diplomacy/relations` (+ `/:cityA/:cityB`), `/v1/diplomacy/treaties`
(+ `[id]`, `/revise`, `/decide`, `/community-approve`, `/withdraw`,
`/cancel`), `/v1/diplomacy/invitations` (+ `[id]/respond`, `/cancel`),
`/v1/diplomacy/missions` (+ `[id]/status`), `/v1/diplomacy/violations`
(+ `[id]`, `/appeal`), `/v1/diplomacy/reputation` (+ `/:cityId`),
`/v1/diplomacy/tick` (admin/global-secret, also on the 15-min interval),
`/v1/projects` (+ `[id]`, `/respond`, `/contribute`, `/withdraw`,
`/cancel`, `/materials/:deliveryId/dispatch|ack`, `/contributors`),
`/v1/projects/templates`, `/v1/projects/tick`.

### Tests — `test/diplomacy.test.js` (9) + `test/projects.test.js` (6)

Treaty dual-version approval gating, revision reset, community-approval
gate, invitation accept/decline, violation report/appeal, reputation events
from verified actions only, project lifecycle, CC escrow funding + refund on
failure, milestone/material delivery flow, contributor board, tick-driven
expiry/completion. Full service suite: **43/43 pass**.

## Devvit integration

### Server modules

- `lib/server/globalDiplomacy.ts` (~104 lines) — wraps the `/v1/diplomacy/*`
  surface: relations, treaties (propose/decide/revise/withdraw/cancel/
  community-approve/detail), invitations, missions, violations/appeal,
  reputation views.
- `lib/server/globalProjects.ts` (~82 lines) — templates, list/detail,
  contributors board, propose/respond/contribute/withdraw/cancel,
  material dispatch/ack.

### API routes (`app/api/global/`)

`diplomacy/relations`, `diplomacy/relations/[cityA]/[cityB]`,
`diplomacy/treaties` (+ `[treatyId]` GET, `decide`, `revise`,
`community-approve`, `withdraw`, `cancel`), `diplomacy/invitations`
(+ `[invitationId]/respond`, `cancel`), `diplomacy/missions`
(+ `[missionId]/status`), `diplomacy/violations` (+ `[violationId]`,
`appeal`), `diplomacy/reputation` (+ `board`),
`projects/templates`, `projects` (+ `[projectId]` GET, `respond`,
`contribute`, `withdraw`, `cancel`, `contributors`,
`materials/[deliveryId]/dispatch`, `materials/[deliveryId]/ack`),
`projects/contributors`. All mutations are CSRF-checked via `checkCsrf` and
proxied through `globalResponse`/`withAuth` like earlier phases.

### Client (`lib/client/api.ts`)

Phase 4 types (`GlobalTreatyView`, `GlobalRelationPairResult`,
`GlobalInvitationView`, `GlobalViolationView`, `GlobalReputationBoardResult`,
`GlobalProjectView`, `GlobalProjectDetailResult`, …) plus interface methods
and implementations; mutations auto-generate idempotency keys via
`newKey()`. Phase 3 transport mutations were also retrofitted with
auto-generated idempotency keys (the service requires them).

### UI (`components/world-diplomacy.tsx`, new)

- `WorldDiplomacy` card: relationship list, pending invitations with
  accept/decline, open treaties with approve/reject/community-approve/
  cancel/withdraw/detail actions, treaty proposal form (counterparty,
  kind, fee-discount bps), violations with appeal, reputation board.
- `WorldProjects` card: project board with progress, project detail with
  CC funding, participant approve, proposer cancel, material-delivery ack,
  and a propose form (template picker or custom title/target/participants).
- Mounted in `components/world-panel.tsx` after the economy/logistics cards;
  registered in `docs/asset-ledger.md`.

## Verification

- Service: `npm test` → 43/43 pass.
- Devvit: `pnpm typecheck` clean; `pnpm vitest run` → 1286 pass; `pnpm build`
  succeeds.
