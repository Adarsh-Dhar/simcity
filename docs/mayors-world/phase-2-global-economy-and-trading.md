# Phase 2 — Global Economy & Trading (CC)

Status: implemented. Shared service + Devvit integration + UI + tests green.

## Audit (scope item 1)

Local economy files reviewed: `lib/server/treasury.ts`, `lib/shared/treasury.ts`,
`lib/server/community.ts`, `lib/game/config.ts`, `lib/server/ledger.ts`,
`lib/server/market.ts`, `lib/server/contracts.ts`, `lib/server/marketFees.ts`,
`lib/server/marketStats.ts`, market API routes, `components/global-trade-hq-panel.tsx`,
`marketplace-panel.tsx`, `economy-panel.tsx`, `src/server/index.ts`
(`DISABLED_API_PREFIXES = ["market","contracts","clubs","city-wars","region/links"]`).

Feature-gap matrix:

| Capability | Local (Redis, per-install) | Global (shared service) |
|---|---|---|
| Currency | Simoleons + City Cash, integer minor units | CC, integer minor units, separate ledger |
| Ledger | `lib/server/ledger.ts` doc-per-entry | `ledger` table, idempotency-keyed, conservation-tested |
| Daily limits | community allowance (`WORK_ORDERS_BY_RANK`) | city + member UTC-day CC spend limits, rank-tiered |
| Marketplace | local order book, Simoleons | global order book, CC, escrow settlement |
| Delivery | local instant | cross-installation delivery claims + ack saga |

Local code was NOT ported; the shared service is a separate Node ESM app
(`services/mayors-world-api/`) with its own SQLite store. Local treasury/market
logic is untouched — CC never merges with local currencies.

## What was built

### Shared service (`services/mayors-world-api/`)

- `src/domain/economy.js` (~700 lines):
  - **CC ledger**: `accounts` table with CHECK balance >= 0; every movement is a
    `ledger` row (`idem_key` unique → idempotent). Types: bootstrap, allocate,
    issue, burn, transfer, escrow_in, trade_settle, fee, trade_refund.
  - **Bootstrap**: `config.cc.initial_supply` (default 100,000,000 minor units =
    1,000,000 CC) minted exactly once into `reserve:unallocated` via a single
    `bootstrap:initial-supply` ledger entry; admin `allocate` moves funds to city
    treasuries. `issue`/`burn`/`allocate` are admin-token-only and audited in
    `admin_audit`.
  - **Conservation**: `issuedCc == SUM(accounts.balance)` asserted in tests;
    `treasurySummary` exposes `conserved` flag.
  - **Daily limits**: `city_daily_spend` + `member_daily_spend` tables keyed by
    UTC day. City limit: `city_economy.daily_spend_limit_cc` else config
    `limits.city_daily_cc` (default 500,000). Member limit:
    `limits.member_daily_cc` (50,000) × `limits.rank_multipliers`
    (newcomer 1 … steward 4). Rank is asserted by the member's installation
    (from the local verified reputation model) — documented trust boundary.
    Enforcement happens inside the settlement transaction on the ACTUAL spend.
  - **Marketplace**: `orders` table (buy: qty+maxUnitPrice; sell: qty+unitPrice),
    deterministic price-time matching (`ORDER BY price DESC/ASC, created_at ASC`),
    partial fills, per-fill escrow: buyer debit (total + import tariff) →
    `escrow:goods` → seller net (total − export tariff − fee) + `reserve:fees`
    (fee + both tariffs). Fill executes at the sell order's unit price.
    Trading fee `market.fee_bps` (default 100 = 1%); per-city
    `import_tariff_bps`/`export_tariff_bps`; restricted goods per-city
    (`city_economy.restricted_goods`) + network (`market.restricted_goods`).
    Recurring orders repost on fill (bounded by `everyMs`); expiry supported.
  - **Price history/index**: `price_points` per item per UTC day
    (trades/volume/avg/high/low/last); `marketStats` returns points +
    volume-weighted global price index.
  - **Deliveries**: `deliveries` rows (pending → delivered/failed) created per
    fill; buyer-city-only `ack` with `ack:<key>` idempotency. `failed` triggers
    the documented refund: claw seller net → fee pot → `reserve:unallocated`
    network guarantee; every source is a real account debit so conservation
    holds exactly; seller shortfall recorded in `admin_audit`.
- `src/server.js`: routes `/v1/economy/balance`, `/v1/economy/treasury`,
  `/v1/treasury/transfer`, `/v1/market/orders` (+cancel, my-orders, book, stats),
  `/v1/deliveries` (+ack), `/v1/admin/cc`.
- `src/db.js`: migration adds `accounts`, `ledger`, `orders`, `trades`,
  `deliveries`, `price_points`, `city_economy`, `city_daily_spend`,
  `member_daily_spend`, `admin_audit`, `config` seeding.
- `test/economy.test.js`: 8 tests — bootstrap/conservation, matching+fees+
  delivery, price history, daily limits, order idempotency, restricted goods,
  refund conservation, admin audit. **19/19 service tests pass.**

### Devvit app

- `lib/server/global.ts`: exported `globalServiceCall` (raw signed client).
- `lib/server/globalEconomy.ts`: typed wrappers — balance, treasury, transfer,
  place/cancel/my-orders, order book, stats, deliveries, ack. Member identity =
  `memberRef "<cityId>:<userId>"`; rank read from local `getRank()` (verified
  reputation model). Local durability: `global_outbox` (per idempotency key)
  and `global_delivery_inbox` (per deliveryId) docs in Redis; acks short-circuit
  locally AND dedupe on the service.
- API routes under `app/api/global/` (all `withAuth` + `withDatabaseGuard` +
  CSRF check on mutations; NOT under `DISABLED_API_PREFIXES`):
  `economy/balance`, `economy/treasury`, `treasury/transfer`,
  `market/orders` (+`[orderId]/cancel`, `my-orders`, `book`, `stats`),
  `deliveries` (+`[deliveryId]/ack`).
- `lib/client/api.ts`: types + client methods for all of the above.
- `components/world-panel.tsx`: new "Global economy (CC)" card — balance +
  daily limits, order placement form (buy/sell, qty, price — all explicit, no
  optimistic truth), order book, my orders with cancel, incoming deliveries
  with Received/Report-failed ack buttons, global price index.
- `lib/server/__tests__/globalEconomy.test.ts`: 8 tests (request shaping,
  member requirement, idempotency keys, outbox/inbox records, ack short-circuit).

## Acceptance mapping

- Bootstrap once + conservation: `bootstrap:initial-supply` single ledger row;
  `totalAccounts == issued` asserted after every mutation class in tests. ✓
- City isolation: per-city `accounts` rows; debit/credit only via ledgered moves. ✓
- Limits server-side on all spend paths (transfer + every fill) with UTC day
  rollover and rank tiers. ✓
- Local currencies never merged: CC lives only in the shared service; Devvit
  routes are thin signed proxies. ✓
- Deterministic matching; fills only at compatible prices; partial fills
  tracked via `filled_quantity`. ✓
- Escrow can't double-spend: escrow account CHECK >= 0 inside the txn; fills
  debit buyer once. ✓ (Seller-side local stock reservation is NOT implemented —
  orders are city-level claims; see limitations.)
- Crash/retry idempotency: order/transfer/ack all carry idempotency keys
  deduped in `orders.idem_key`, `ledger.idem_key`, `deliveries.idempotency_key`;
  local outbox/inbox records survive Redis restarts. ✓
- Fees/tariffs/restricted goods/price index server-authoritative (client only
  sends intent). ✓
- Local economy tests unaffected: full `pnpm test` green (1285 pass; the only
  failure during development was a UI copy string tripping the
  currency-labels guard — fixed). ✓

## Limitations / documented decisions

- Orders are **city-level** (treasury + member attribution), not per-item local
  inventory reservations. Local stock validation for exports is deferred — the
  delivery saga (Phase 3 shipments) is where physical goods movement lands.
- Refund guarantee: if seller + fee pot can't cover a failed delivery, the
  remainder comes from `reserve:unallocated`; exhaustion → 409 (admin must
  issue). Shortfalls are audited.
- Rank is asserted by the installation (signed request); a malicious install
  could overstate rank — bounded by admin-configurable multipliers and the
  city-level cap. Documented trust boundary.
- Recurring orders repost immediately on fill (no scheduler delay); cancel
  applies to the newest reposted order.

## Test evidence

- `cd services/mayors-world-api && npm test` → 19/19 pass.
- `pnpm vitest run lib/server/__tests__/globalEconomy.test.ts` → 8/8 pass.
- `pnpm typecheck` clean; `pnpm build` clean; `pnpm test` full suite green.
