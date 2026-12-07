# Phase 3 — Global Transportation & Infrastructure

Status: **complete** — shared service + Devvit integration + UI + tests.

## Scope

A world-scale transport network on top of the Phase 2 CC economy: cities
propose bilateral routes, both endpoints must approve, construction is funded
jointly in CC via escrow, and completed routes carry shipments that reuse the
Phase 2 delivery saga for settlement.

## Shared service (`services/mayors-world-api/`)

### Domain — `src/domain/transport.js` (~744 lines)

- **Route graph**: nodes are registered cities; edges are routes with a
  transport `mode` (`road | railway | sea | air | bridge`), `capacity`,
  `durationMs`, `costCc`, `fundedCc`, and lifecycle status
  `proposed → awaiting_approvals → approved → funded → under_construction →
  active → suspended | disrupted | maintenance_overdue | retired`.
- **Bilateral approvals**: a proposal requires approval from *both* endpoint
  cities (each installation acts for its own city; the requester city counts
  as one approval). Reject requires the same dual gate. Proposals are
  versioned — any parameter change bumps `version` and resets approvals.
- **CC construction funding**: after both approvals, either city contributes
  CC toward `costCc`. Contributions are escrowed (ledger entries, refundable
  via withdraw while unfunded). When `fundedCc >= costCc` the route moves to
  `under_construction` and a `durationMs`-based build completes on tick →
  `active`.
- **Shipments**: `proposeShipment(deliveryId)` binds a Phase 2 pending
  delivery to a route path (Dijkstra over active edges, capacity-aware).
  States: `booked → in_transit → arrived → ack` (ack reuses the delivery
  claim/ack path), `held` on mid-transit disruption, `cancelled` refunds.
  Capacity is reserved on booked edges; overlapping shipments on the same
  edge beyond capacity are rejected or rerouted.
- **Disruptions & maintenance**: `setRouteStatus` supports `disrupt`,
  `restore`, `retire`; `payMaintenance` pays `maintenanceFeeCc` and resets the
  maintenance clock. `tickTransport(t)` is a scheduler that advances
  construction, checks maintenance intervals (routes go
  `maintenance_overdue` → `suspended` when unpaid), holds in-transit
  shipments on disrupted edges, and attempts reroutes over alternate active
  paths; returns counts (`routesActivated`, `shipmentsRerouted`, …).

### Routes (`src/server.js`)

`/v1/routes` (list, graph, detail), `/v1/routes/propose`,
`/v1/routes/proposals` (+ `[id]`, `/decide`, `/contribute`, `/revise`,
`/withdraw`), `/v1/routes/:routeId` (+ `/status`, `/maintain`),
`/v1/shipments` (+ `[id]/cancel`), `/v1/transport/tick`.

### Tests — `test/transport.test.js` (9 tests, all pass)

Covers: dual-approval gating, versioned revisions resetting approvals,
CC escrow contributions + withdraw refund, construction→active on tick,
shipment booking/routing/arrival/ack, capacity reservation, mid-transit
disruption → hold → reroute over alternate path, maintenance overdue →
suspended → pay → restore, retire rules, and conservation of CC across all
moves. One notable fix during development: a lifecycle test's 1h maintenance
interval legitimately suspended a route mid-tick, so maintenance params were
removed from that fixture (correct system behavior, bad test data).

Full service suite: **28/28 pass** via `node --test test/*.test.js`.

## Devvit integration

- `lib/server/globalTransport.ts` (~112 lines): typed client for all
  transport endpoints; authenticates via the installation's `installKey`,
  asserts `memberRef`/`rank` exactly like `globalEconomy.ts`. Read-only
  endpoints (route list/graph, proposals, shipments) require only
  registration; mutations require a logged-in member where the service
  demands it.
- API routes under `app/api/global/`:
  - `routes/route.ts` (list + graph), `routes/propose/route.ts`,
    `routes/proposals/route.ts`, `routes/proposals/[proposalId]/route.ts`
    (+ `/decide`, `/contribute`, `/revise`, `/withdraw`),
    `routes/[routeId]/route.ts` (+ `/status`, `/maintain`)
  - `shipments/route.ts` (+ `[shipmentId]/cancel`)
  All proxy through `globalServiceCall` with the install token; errors map
  to `{ ok: false, error }` for the client.
- `lib/client/api.ts`: types (`GlobalRouteView`, `GlobalProposalView`,
  `GlobalShipmentView`, result envelopes) and client methods for every
  endpoint (~lines 415+, 1347+, 2492+).
- `components/world-panel.tsx`: new **Routes & logistics** card —
  route list with status/capacity/ETA, proposal list with
  approve/reject/contribute/withdraw actions, a propose-route form
  (destination city id, mode, capacity, duration, CC cost), pending
  deliveries with a **Ship** action, active shipments with cancel, and
  per-route disrupt/restore/retire/maintain controls. Registered in
  `docs/asset-ledger.md` already (existing component, edited in place).

## Invariants

- CC remains integer minor units, never merged with local Simoleons/City
  Cash; every CC movement is a ledger entry (conservation verified by tests).
- Cross-subreddit state lives only in the shared service; Devvit Redis holds
  only per-installation outbox/inbox dedupe records.
- Route/shipment authorization is enforced service-side against the
  caller's installed city — the client never asserts its own cityId.

## Verification

- `pnpm typecheck` — clean
- `pnpm test` — 1286 passed / 1 skipped (305 files)
- `pnpm build` — succeeds
- `node --test` in `services/mayors-world-api` — 28/28

## Known limitations / follow-ups

- The scheduler `tick` endpoint exists but nothing calls it automatically
  yet; Phase 6 (governance/world events) or an ops cron should invoke it.
- UI shows truncated city ids (`cty_…`); a city-name lookup would improve
  readability once Phase 5 rankings/directory data is leveraged.
- Shipment reroute picks the first alternate path found; multi-path cost
  optimization is a possible future refinement.
