# Design Document

## Overview

This milestone moves Mayor's Network from a single-player, `localStorage`-backed browser game to a server-authoritative online game, then layers a shared marketplace, a shared regional world, and additional content on top.

The existing codebase already contains the one piece that matters most: a pure, deterministic simulation core (`lib/game/engine.ts`, `lib/game/trade.ts`, `lib/game/config.ts`, `lib/game/types.ts`) built around `ActionResult`, idempotency keys, and a `settle(city, now)` function. That core does not know about HTTP, sessions, or a database — it only knows `CityState`. The design keeps that property and builds the online system as a thin, strict shell around it:

- The **Engine** (existing `lib/game/*` modules, extended for Requirements 25–31 content) stays a pure function of `(CityState, inputs, now) -> ActionResult`.
- A new **Game_Server** layer (Next.js Route Handlers under `app/api/**`) owns everything the Engine does not: authentication, sessions, the database, idempotency storage, rate limiting, and orchestration of multi-city systems (Marketplace, Regions, Clubs) that don't fit the single-`CityState` Engine model.
- The **Game_Client** (`components/game-app.tsx` and friends) is changed from "the thing that mutates and saves `CityState`" to "the thing that calls the API and renders whatever `CityState` and `ServerTime` the API returns."

This keeps the ~72 existing test files (66 of them property tests over the pure Engine) valid with no behavior change, and adds new modules and new tests for everything that is genuinely new: accounts, sessions, the database, the Marketplace, Regions, and the content requirements (24–31).

### Phased delivery

The requirements define five phases (A–E). This design is organized so each phase is an additive layer:

1. **Phase A (Req 1–3)** is process and verification, not new code; it is addressed in the Testing Strategy and Error Handling sections (lockfile/build/manual-verification gates), not as runtime architecture.
2. **Phase B (Req 4–12)** introduces the Game_Server, PostgreSQL, sessions, and cloud saves. This is the foundation everything else depends on.
3. **Phase C (Req 13–18)** introduces the Marketplace (listings, matching, contracts, history, abuse resistance).
4. **Phase D (Req 19–23)** introduces Regions, visits, friends, rankings, regional projects and events.
5. **Phase E (Req 24–31)** introduces additional content (shipments, deals, buildings/recipes, satellite cities, competitions, seasons, landmarks, disasters, clubs, City Wars, visual polish).

## Architecture

```mermaid
graph TB
    subgraph Browser["Game_Client (Next.js App Router, React)"]
        UI[game-app.tsx / panels]
        Sync[API client + clock-offset sync]
        UI --> Sync
    end

    subgraph Server["Game_Server (Next.js Route Handlers, Node runtime)"]
        AuthMW[Auth / CSRF / rate-limit middleware]
        Validate[Zod schema validation]
        Txn[Transaction orchestrators<br/>per Action]
        EngineCore["Engine (lib/game/*)<br/>pure functions"]
        Matching["Matching_Engine<br/>pure function"]
        AuthMW --> Validate --> Txn
        Txn --> EngineCore
        Txn --> Matching
    end

    subgraph DB["PostgreSQL (Database)"]
        T1[(accounts / sessions)]
        T2[(cities / ledger)]
        T3[(market_orders / trade_executions / contracts)]
        T4[(regions / friends / clubs / projects / events)]
    end

    Sync -- "HTTPS JSON, Session_Token cookie" --> AuthMW
    Txn --> DB
```

**Why Next.js Route Handlers instead of a separate backend service.** The project is already a single Next.js 16 application (`next.config.mjs`, `app/`), deployed as one unit (`scripts/start.mjs` runs `next build && next start`). Route Handlers (`app/api/**/route.ts`) run in the Node.js runtime, give direct access to `node:crypto`, a PostgreSQL driver, and cookies, and need no new deployment target, process manager, or inter-service network boundary. Introducing a separate Express/Fastify service would duplicate the build/deploy pipeline for no behavioral gain at this scale (single-region, server-authoritative game state, no requirement for independent scaling of API vs. UI). This also keeps `pnpm build` / `pnpm start` (Req 2) as the single build and run story for both client and server.

**Why the Engine stays pure and server-only invokes it.** Requirement 9 requires the server to be the only place that runs the Engine and the only source of time. Keeping `lib/game/engine.ts` as `(CityState, ..., now) -> ActionResult` (unchanged signature) means:
- The 66 existing property tests keep testing the real production code, not a mock.
- The server's job per Action is mechanical: load City → settle to Server_Time → call the Engine function → if `ok`, persist in a transaction → return. No business logic duplicates between client and server.
- Req 9.9's model-based property ("settling through the server equals calling the Engine directly") is satisfiable almost by construction, because the server literally calls `settle`.

## Research summary

- **Password hashing.** `lib/accounts.ts` currently hashes with double FNV-1a, explicitly commented as "cosmetic." Requirement 5.6 requires Argon2id (or scrypt as fallback) with a unique 16+ byte salt. Node's built-in `crypto.scrypt` is available with zero new dependencies and is already FIPS-acceptable as a fallback; the design picks a package providing Argon2id as primary. [OWASP Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) recommends Argon2id as the first choice, with scrypt as an acceptable alternative when Argon2id is unavailable — matching Req 5.6 exactly. The design uses `@node-rs/argon2` (native binding, no WASM startup cost, actively maintained, used by Lucia/Auth.js ecosystems) with a `node:crypto.scrypt` fallback path for environments where native bindings cannot be installed (satisfies 5.6's "or scrypt where Argon2id is unavailable").
- **Session tokens.** Req 6.1/6.3 require `HttpOnly`, `Secure`, `SameSite=Lax` cookies and 128+ bits of entropy. `node:crypto.randomBytes(32)` (256 bits) read through Node's standard `crypto` module needs no new dependency and exceeds the entropy bar. The cookie is set via the Route Handler's `Response` / `cookies()` API in Next.js, which supports all three attributes natively.
- **PostgreSQL driver.** The project has no DB driver yet. Candidates: `pg` (node-postgres, the long-standing low-level driver) vs. `postgres` (`porsager/postgres`, modern, promise-native, fast) vs. an ORM (Prisma, Drizzle). Given the domain has genuinely relational, transaction-heavy logic (escrow, matching, ledgers — Req 8.11, 13.3, 14.5, 16.3/16.5) where the design needs tight control over explicit `BEGIN`/`COMMIT`/row locking (`SELECT ... FOR UPDATE`) for Req 10.4's "apply concurrent Actions one at a time" and Req 14.8's concurrent-match serialization, a thin driver is preferable to a heavy ORM's abstraction over transactions. The design uses **`pg`** (node-postgres): it is the most widely deployed Node PostgreSQL driver, has first-class support for parameterized queries (Req 7.4), transactions, and connection pooling (`pg.Pool`), and pairs well with hand-written, reviewable SQL and migrations. Query building uses tagged parameterized SQL (`pool.query(text, params)`) exclusively — never string concatenation — to satisfy Req 7.4 directly.
- **Schema migrations.** Req 8.7/8.8 require ordered, versioned, exactly-once migrations with rollback on failure. `node-pg-migrate` is a minimal, dependency-light migration runner for `pg` that tracks applied migrations in a table, runs each exactly once in ascending order, and wraps each migration in a transaction so a failure rolls back cleanly — directly matching 8.7/8.8 without hand-rolling a migration runner.
- **Request validation.** Req 7.1/7.2 require schema validation (types, ranges, lengths, enums) before any state read for mutation, with structured field-level errors. **Zod** is used: it is the de facto standard for this in the Next.js/TypeScript ecosystem, gives precise per-field error paths (needed for 7.2's "names of all failing fields"), and composes well with the existing `StorableId`/`ResourceId` union types already defined in `lib/game/types.ts` and `lib/game/config.ts` (Zod enums can be generated from those const arrays, so there is exactly one source of truth for valid ids).
- **Rate limiting.** Req 6.11, 7.6, 7.7, 18.6 need fixed/rolling-window counters per Account or per IP. Given a single PostgreSQL instance is already mandatory for correctness-critical counters (login failures must survive restarts to be meaningful — Req 6.11 "until 15 minutes after the most recent failure"), the design stores rate-limit counters as rows in PostgreSQL (`login_attempts`, `rate_limit_windows`) rather than adding a Redis dependency. This avoids a second stateful service for a feature at this traffic scale, at the cost of doing counter upserts in the hot path — acceptable because every Action already round-trips to PostgreSQL in this architecture.
- **Property-based testing library.** The project already uses **fast-check** (`devDependencies`, `lib/game/test-utils.ts` arbitraries, 66 existing `property-N.test.ts` files). All new property tests reuse fast-check and, where sensible, the existing `arbCity`/`arbCityAction`/`arbStorableStock` arbitraries from `lib/game/test-utils.ts`, extended with new arbitraries for accounts, orders, contracts, and so on.
- **Test database.** Req 32.2 requires creating a fresh PostgreSQL instance before DB-backed tests and tearing it down after. [`@testcontainers/postgresql`](https://node.testcontainers.org/modules/postgresql/) starts a disposable, ephemeral PostgreSQL Docker container per test run (or per file) and exposes a connection string; this is the standard mechanism in the Node ecosystem for exactly this requirement and avoids hand-rolling Docker lifecycle management.

## Components and Interfaces

### 1. API surface (Next.js Route Handlers)

All endpoints live under `app/api/**/route.ts`, return JSON, and share three middleware-style wrappers composed in a small `withAuth`/`withValidation`/`withRateLimit` helper (`lib/server/http.ts`, new). Every response carries `{ ok: true, ... }` or `{ ok: false, error: string, fields？: Record<string,string> }`, mirroring the existing client-side `ActionResult` shape so the client's error handling stays uniform.

| Endpoint | Method | Auth | Purpose (Requirement) |
|---|---|---|---|
| `/api/auth/register` | POST | none (rate-limited by IP) | Req 5 |
| `/api/auth/login` | POST | none (rate-limited by username + IP) | Req 6.1–6.3, 6.11–6.12 |
| `/api/auth/logout` | POST | session | Req 6.6 |
| `/api/auth/password` | POST | session | Req 6.7 |
| `/api/city` | GET | session | Req 9.5, load + settle |
| `/api/city/action` | POST | session | Req 9.4, 9.7, 9.10–9.13, 10.*; dispatches to Engine functions by `kind` |
| `/api/city/migrate` | POST | session | Req 12 (Save_Migration) |
| `/api/market/orders` | GET, POST, DELETE | session | Req 13, 18 |
| `/api/market/orders/:id` | GET | session | Req 13.11 (Order_Book) |
| `/api/market/stats/:itemId` | GET | session | Req 17 |
| `/api/market/history` | GET | session | Req 17.8–17.9 |
| `/api/contracts` | GET, POST | session | Req 16 |
| `/api/contracts/:id/accept|cancel|decline` | POST | session | Req 16.5–16.10 |
| `/api/region` | GET | session | Req 19.3 |
| `/api/region/change` | POST | session | Req 19.6–19.7 |
| `/api/visits/:cityId` | GET | session | Req 20.1–20.4 |
| `/api/friends` | GET, POST, DELETE | session | Req 20.5–20.9 |
| `/api/friends/gift` | POST | session | Req 20.10–20.11 |
| `/api/leaderboards/:metric` | GET | session | Req 21 |
| `/api/region/projects/:id/contribute` | POST | session | Req 22 |
| `/api/region/events` | GET | session | Req 23 |
| `/api/clubs/**` | GET, POST, DELETE | session | Req 29 |
| `/api/city-wars/**` | GET, POST | session | Req 30 |
| `/api/health` | GET | none | Req 32.6 |

**Server Action pipeline (Req 9.4, 9.7, 9.10–9.13, 10.*).** Every state-changing endpoint under `/api/city/action` and the Marketplace/contract endpoints runs the same pipeline, implemented once in `lib/server/pipeline.ts`:

```mermaid
sequenceDiagram
    participant C as Game_Client
    participant MW as Middleware (auth, CSRF, rate-limit, body-size)
    participant V as Zod schema validation
    participant DB as PostgreSQL (BEGIN)
    participant E as Engine (settle + action fn)

    C->>MW: POST body, Session_Token cookie, cityVersion
    MW->>MW: reject if no/expired session, bad Origin/CSRF, >256KiB, >120 req/60s
    MW->>V: parsed body
    V->>V: reject 400 invalid_request with field list if schema fails
    V->>DB: BEGIN; SELECT city FOR UPDATE WHERE id=? 
    DB->>DB: check stored version == client cityVersion else ROLLBACK, return version_conflict
    DB->>DB: check idempotencyKey already applied for Account else proceed
    DB->>E: settle(storedCity, ServerTime)
    E->>E: engineActionFn(settledCity, ..., ServerTime, idempotencyKey)
    E-->>DB: ActionResult
    alt ok
        DB->>DB: UPDATE city SET state=.., version=version+1; INSERT ledger rows; INSERT idempotency row; COMMIT
        DB-->>C: 200 { ok: true, city, serverTime }
    else error
        DB->>DB: ROLLBACK
        DB-->>C: 200 { ok: false, error }
    end
```

This single pipeline is what makes Req 9.4 (settle-then-apply), 9.7 (engine rejection leaves city unchanged and does not consume the key), 9.10 (version conflict), 9.11–9.12 (idempotency), 10.1 (ledger in the same transaction), and 10.4 (serialized concurrent application via `SELECT ... FOR UPDATE` row locking) hold for every Action by construction rather than per-endpoint reimplementation.

### 2. Pure matching function (Req 14.14)

```ts
// lib/game/matching.ts (new, pure — no DB, no Date.now())
export interface OrderBook {
  itemId: StorableId
  regionId: string
  buys: MarketOrder[]   // resting, sorted desc by price then asc by (createdAt, id)
  sells: MarketOrder[]  // resting, sorted asc by price then asc by (createdAt, id)
}

export interface MatchResult {
  book: OrderBook
  executions: TradeExecution[]
}

export function matchOrder(book: OrderBook, incoming: MarketOrder): MatchResult
```

`matchOrder` is deterministic and total: given the same `book` and `incoming`, it always returns the same `MatchResult` (Req 14.13). It encodes price-time-id priority (Req 14.2–14.4, 14.6, 14.9), executes at the resting order's price, computes escrow refunds for partial-fill price improvement, and never partially applies — on an internal invariant violation it would be a programming bug, not a runtime error path, since inputs are pre-validated by the caller.

The `/api/market/orders` Route Handler's transaction loads the resting `OrderBook` for `(itemId, regionId)` with `FOR UPDATE`, calls `matchOrder`, and persists `executions` and the updated `book` in the same transaction — this is the "Database-backed Matching_Engine" referenced by Req 14.15, and it is required to produce the same executions as calling `matchOrder` directly, which the model-based property test (Property 10) verifies.

### 3. Server Action pipeline helpers

- `lib/server/db.ts` — exports a lazily-initialized `pg.Pool` and a `withTransaction(fn)` helper that runs `fn(client)` inside `BEGIN`/`COMMIT`/`ROLLBACK`, retried on serialization failure.
- `lib/server/auth.ts` — `hashPassword`, `verifyPassword` (Argon2id/scrypt), `createSession`, `verifySession` (hash lookup, expiry check per Req 6.5, token rotation per Req 6.8), CSRF/Origin check (Req 6.10).
- `lib/server/rateLimit.ts` — `checkAndIncrement(key, limit, windowMs)` backed by a single upsert-and-compare SQL statement per call, used for Req 6.11, 7.6, 7.7, 18.6.
- `lib/server/idempotency.ts` — `findApplied(accountId, key)` / `recordApplied(accountId, key, requestHash, result)`; enforces Req 10.7 (replay returns identical result) and 10.8 (same key, different content, is rejected) by storing a hash of the normalized request body alongside the key.
- `lib/server/schemas/*.ts` — one Zod schema per endpoint, generated against the existing `StorableId`, `ResourceId`, item/building id unions from `lib/game/config.ts` and `lib/game/types.ts` so the server never hand-maintains a second list of valid ids.

### 4. Client synchronization

`components/game-app.tsx` changes from "the state owner that mutates `CityState` locally and debounces a `localStorage` write" to a thin API client:

- A new `lib/client/api.ts` wraps `fetch` for every endpoint, attaches the `cityVersion` it last received, retries exactly once on network failure with the same Idempotency_Key (Req 11.6), and surfaces `version_conflict` by replacing local `CityState` with the server-returned one (Req 11.10).
- A new `lib/client/clock.ts` keeps `serverTimeOffset = serverTime - Date.now()` updated on every response; countdown displays read `Date.now() + serverTimeOffset` at ≥1 Hz (Req 9.6) and are overwritten by the next real server value.
- `useConnectionStatus()` (new hook) flips to "lost" when a request throws a network error and has not succeeded within 2 seconds, driving the connection-lost banner (Req 11.4) and triggering a reload-on-restore (Req 11.5).
- `GameApp` no longer calls `saveCity`/`createDebouncedSaver` from `lib/accounts.ts` for City state (Req 9.2, 11.1) — those functions and the `localStorage` save path are retired from the live-play path. `lib/accounts.ts` is repurposed (see Data Models) into the **Local_Save reader** used only by the one-time Save_Migration prompt (Req 12.1), never as a write target during play.

### 5. Regions, Marketplace UI, friends, clubs (client)

`components/game-app.tsx`'s `region` and `rankings` placeholders are replaced by new panel components (`region-panel.tsx`, `rankings-panel.tsx`, new) that call the corresponding API endpoints; `trade-depot-panel.tsx` and `global-trade-hq-panel.tsx` are updated to call `/api/market/orders` instead of the local `createListing`/`buyGlobalOffer` Engine functions (those Engine functions are removed from the client call path but their pure logic is reused server-side where it still applies, e.g. Trade_Depot slot/validation rules).

## Data Models

### PostgreSQL schema (Req 8.1)

```mermaid
erDiagram
    accounts ||--o| cities : owns
    accounts ||--o{ sessions : has
    accounts ||--o{ idempotency_keys : used
    accounts ||--o{ ledger_entries : attributed_to
    accounts }o--o{ friends : links
    accounts ||--o{ club_members : belongs_to
    clubs ||--o{ club_members : has
    regions ||--o{ cities : contains
    cities ||--o{ market_orders : places
    market_orders ||--o{ trade_executions : fills
    accounts ||--o{ trade_contracts : proposes_or_receives
    regions ||--o{ region_projects : hosts
    regions ||--o{ region_events : hosts

    accounts {
        uuid id PK
        text username
        text username_lower
        text email
        text email_lower
        text password_hash
        text password_algo
        timestamptz created_at
    }
    sessions {
        uuid id PK
        uuid account_id FK
        text token_hash
        timestamptz created_at
        timestamptz last_seen_at
        timestamptz expires_at
    }
    cities {
        uuid id PK
        uuid account_id FK
        uuid region_id FK
        integer schema_version
        integer version
        jsonb state
        timestamptz last_settled_at
        timestamptz region_changed_at
    }
    ledger_entries {
        bigint id PK
        uuid account_id FK
        uuid city_id FK
        text resource
        bigint delta
        bigint balance
        text reason
        timestamptz server_time
    }
    idempotency_keys {
        uuid account_id FK
        text key
        text request_hash
        jsonb result
        timestamptz applied_at
    }
    market_orders {
        uuid id PK
        uuid account_id FK
        uuid city_id FK
        uuid region_id FK
        text item_id
        text side
        integer quantity
        integer filled_quantity
        numeric unit_price
        text status
        timestamptz created_at
        timestamptz expires_at
    }
    trade_executions {
        uuid id PK
        uuid buy_order_id FK
        uuid sell_order_id FK
        uuid buyer_account_id FK
        uuid seller_account_id FK
        uuid region_id FK
        text item_id
        integer quantity
        numeric unit_price
        numeric fee
        timestamptz executed_at
    }
    trade_contracts {
        uuid id PK
        uuid proposer_account_id FK
        uuid recipient_account_id FK
        jsonb offered
        jsonb requested
        text status
        timestamptz created_at
        timestamptz expires_at
    }
    regions {
        uuid id PK
        integer city_count
        timestamptz created_at
    }
    region_projects {
        uuid id PK
        uuid region_id FK
        jsonb required
        jsonb contributed
        jsonb contributors
        text status
        timestamptz deadline
    }
    region_events {
        uuid id PK
        uuid region_id FK
        text template_id
        timestamptz starts_at
        timestamptz ends_at
        jsonb scores
        jsonb rewarded_accounts
    }
    friends {
        uuid account_id FK
        uuid friend_account_id FK
        text status
        timestamptz created_at
    }
    clubs {
        uuid id PK
        text name
        uuid owner_account_id FK
        timestamptz created_at
    }
    club_members {
        uuid club_id FK
        uuid account_id FK
        text role
        timestamptz joined_at
    }
```

**Design notes:**
- `cities.state` stores the full `CityState` (unchanged shape from `lib/game/types.ts`, plus the new Requirement 25–31 fields) as `jsonb`. This keeps the Engine's existing pure-function contract (`CityState in, CityState out`) intact; the server does not need a relational decomposition of building/job/complaint data to run the Engine, only to persist and reload it atomically. `cities.version` is the optimistic-concurrency counter (Req 8.4–8.6); `cities.schema_version` is checked against the server's max supported version on load (Req 8.9).
- `username_lower`/`email_lower` are generated columns (`GENERATED ALWAYS AS (lower(username)) STORED`) with unique indexes, giving case-insensitive uniqueness (Req 5.5, 8.2) without relying on query-time `LOWER()` matching an index.
- `ledger_entries` is append-only (no UPDATE/DELETE grants at the application layer) to satisfy Req 10.1/10.5's ledger-as-source-of-truth requirement.
- `idempotency_keys` is keyed by `(account_id, key)`; a unique index enforces Req 10.8 (same key, different content, rejected) by comparing `request_hash` on conflict.
- `market_orders.status` and `trade_contracts.status` are constrained by a `CHECK` constraint to their valid enum values, with the application layer enforcing the state-machine transition rules of Req 16.13 (a status may only move `pending → {completed, cancelled, declined, expired}`), since cross-row state-machine transitions are easier to express and unit-test in TypeScript than in SQL triggers.

### Key TypeScript types (new, alongside existing `lib/game/types.ts`)

```ts
// lib/server/types.ts (new)
export interface Account { id: string; username: string; email: string; createdAt: number }
export interface Session { id: string; accountId: string; expiresAt: number }
export interface ServerActionRequest { kind: string; payload: unknown; cityVersion: number; idempotencyKey: string }
export interface ServerActionResponse {
  ok: boolean
  city?: CityState       // present when ok, or on version_conflict
  serverTime: number
  error?: string
  fields?: Record<string, string>
}
```

`lib/game/types.ts` gains additive fields only (no breaking change to the 66 existing property tests): `CityState.regionId`, `CityState.satelliteOf?`, and the Requirement 24–31 state (`cargoShipments`, `citizenDeals`, `landmarks`, `clubId`, `seasonProgress`, etc.), all optional/defaulted so `createInitialCity` and existing arbitraries keep working unchanged.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Register-then-login round trip

For any valid username, email and password that pass validation, registering an account and then logging in with the same username (or email) and password succeeds and authenticates that account.

**Validates: Requirements 5.8**

### Property 2: City serialization round trip

For any valid `CityState`, deserializing the database row produced by serializing that `CityState` produces a `CityState` equal to the original in every field.

**Validates: Requirements 8.10**

### Property 3: Server settlement matches direct Engine settlement (model-based)

For any `CityState` and any Server_Time value T, settling the city to T through the Game_Server's settlement pipeline produces a `CityState` equal to the one produced by calling `settle(city, T)` directly.

**Validates: Requirements 9.9**

### Property 4: Schema-invalid requests are rejected without side effects (error condition)

For any request body generated to violate an endpoint's declared Zod schema (wrong types, out-of-range numbers, over-length strings, invalid enum values, or missing required fields), the Game_Server returns a 4xx response and leaves the Database unchanged.

**Validates: Requirements 7.10**

### Property 5: Ledger conservation

For any sequence of Actions applied to a City, for each currency and item, the sum of that resource's Ledger entry signed amounts equals the final balance minus the initial balance.

**Validates: Requirements 10.5**

### Property 6: Local_Save migration preserves state within caps (invariant)

For any valid Local_Save of Schema_Version 1 to 5, the migrated cloud City preserves all buildings, inventory quantities and progression, with every balance, quantity and level at or below its configured maximum.

**Validates: Requirements 12.11**

### Property 7: Migration is idempotent

For any valid Local_Save, migrating it and then migrating the result again produces a City equal to migrating it once.

**Validates: Requirements 12.12**

### Property 8: Matching conserves items and currency

For any Order_Book and any sequence of incoming orders processed by the pure matching function, the total quantity of each item across Inventories, Escrow and return queues is unchanged by matching, and the total Simoleons across balances, Escrow and fees is unchanged by matching.

**Validates: Requirements 14.10, 14.11**

### Property 9: No crossed resting orders remain (invariant)

For any Order_Book produced by the pure matching function after processing any sequence of orders, there is no resting Buy_Order and Sell_Listing pair for the same item and Region where the buy price is greater than or equal to the sell price.

**Validates: Requirements 14.12**

### Property 10: Matching is deterministic

For any Order_Book and any sequence of orders submitted in a fixed order, running the pure matching function over that sequence twice produces identical Trade_Executions both times.

**Validates: Requirements 14.13**

### Property 11: Database-backed matching matches the pure function (model-based)

For any Order_Book, the executions and resulting Order_Book produced by the Database-backed Matching_Engine are equal to the executions and resulting Order_Book produced by calling the pure matching function directly on the same inputs.

**Validates: Requirements 14.15**

### Property 12: Trade_Contract lifecycle conserves items and currency

For any Trade_Contract lifecycle (propose, then exactly one of accept, cancel, decline, or expire), the total quantity of each item and each currency across the two Accounts' Inventories and Escrow is equal before and after the lifecycle, except for the sell fee deducted on completion.

**Validates: Requirements 16.14**

### Property 13: Price statistics stay within the observed range (invariant)

For any set of Trade_Executions within a 7-day window for one item and Region, the volume-weighted 7-day average price is greater than or equal to the lowest unit price and less than or equal to the highest unit price in that window, and the daily low is less than or equal to the daily high.

**Validates: Requirements 17.10**

### Property 14: Daily volume equals the sum of same-day executions

For any set of Trade_Executions for one item and Region, the reported daily volume equals the sum of the executed quantities of Trade_Executions in the 24-hour period ending at the current Server_Time.

**Validates: Requirements 17.11**

### Property 15: Regions never exceed their city cap, and contributions are conserved (invariant)

For any sequence of registrations and Region changes, no Region holds more Cities than `MARKET.regionMaxCities`.

**Validates: Requirements 19.8**

### Property 16: Friend links are symmetric

For any sequence of friend-request, accept and remove operations, Account A is a Friend of Account B if and only if Account B is a Friend of Account A.

**Validates: Requirements 20.12**

### Property 17: Leaderboard ranks form a strict total order

For any set of Player metric values on one Leaderboard, every Player holds a unique rank from 1 to the number of Players on that Leaderboard, with no two distinct Players sharing a rank.

**Validates: Requirements 21.9**

### Property 18: Increasing a metric never worsens rank (metamorphic)

For any Leaderboard snapshot and any Player on it, increasing that Player's metric value while holding every other Player's metric fixed never results in a worse (higher-numbered) rank for that Player once the Leaderboard reflects the change.

**Validates: Requirements 21.10**

### Property 19: Regional_Project contributions are capped and conserved

For any sequence of contributions to a Regional_Project, the contributed quantity of each item never exceeds its required quantity, and the sum of all Players' per-item contributions equals the total contributed quantity of that item.

**Validates: Requirements 22.8, 22.9**

### Property 20: Event rewards are granted at most once (idempotence)

For any Regional_Event's set of participant scores, processing the event's end logic any number of times, including repeated or concurrent processing, grants each participant at most one reward.

**Validates: Requirements 23.6**

### Property 21: Added recipes change only their configured inputs and outputs (invariant)

For any added recipe defined in Config and any starting Inventory that satisfies the recipe's input requirements, running the recipe removes exactly the configured input quantities, adds exactly the configured output quantities, and leaves every other item quantity unchanged.

**Validates: Requirements 25.7**

### Property 22: Inter-city transfers conserve item quantity

For any successful transfer of items between a City and its Satellite_City, the total quantity of each transferred item across the two Inventories is the same before and after the transfer.

**Validates: Requirements 26.10**

### Property 23: A Player casts at most one vote per submission (invariant)

For any sequence of vote attempts (including repeats and self-votes) against Design_Competition submissions, each Player's recorded vote count for any single submission never exceeds 1.

**Validates: Requirements 27.13**

### Property 24: A Season tier reward is claimable at most once (idempotence)

For any sequence of Season progress increments and claim attempts, each tier reward is granted at most once across the whole sequence.

**Validates: Requirements 27.14**

### Property 25: Repairing every damaged building reverses a Disaster (round trip)

For any City and any Disaster event applied to it, repairing every building that the Disaster damaged returns the City to a state equal to the state before the Disaster, except for the Simoleons spent on repair costs.

**Validates: Requirements 28.13**

### Property 26: Club membership invariants hold after any sequence of operations

For any sequence of Club create, join, leave, remove-member and ownership-transfer operations, every Player belongs to at most one Club, and every Club that still exists has exactly one owner.

**Validates: Requirements 29.18**

### Property 27: City_Wars rewards are granted at most once per type (idempotence)

For any City_Wars round's final scores, processing the round's end logic any number of times, including repeated or concurrent processing, grants each member at most one participation reward and at most one winner reward.

**Validates: Requirements 30.9**

### Property 28: Club score equals the sum of member scores (invariant)

For any sequence of scoring Actions during an active City_Wars round, the Club's score is equal to the sum of its members' scores at every point in the sequence.

**Validates: Requirements 30.10**

### Property 29: Building variant index is always in range (invariant)

For any building id, the variant index selected for that building is an integer between 0 and (the number of defined variants for that building's tier or type minus 1), inclusive.

**Validates: Requirements 31.8**

## Error Handling

The error model extends the existing `ActionResult`/`PlacementError` pattern (`lib/game/types.ts`) rather than replacing it, so Engine-originated errors (e.g. `insufficient_input`, `storage_full`) flow through the API layer unchanged and new server-originated error codes (`invalid_username`, `already_exists`, `rate_limited`, `version_conflict`, `unauthenticated`, `forbidden_origin`, `city_exists`, `newer_version`, `invalid_save`, `self_trade`, `price_out_of_band`, `slots_full`, `club_full`, `forbidden`, `invalid_message`, `not_found`, `read_only`, `gift_unavailable`, `limit_exceeded`, `storage_full`) are added as a flat string enum shared between client and server (`lib/shared/errorCodes.ts`, new) so the client can switch on them without parsing free-text messages.

**Transactional safety.** Every error path that the requirements describe as "leave X unchanged" is implemented as an early `ROLLBACK` before any `UPDATE`/`INSERT` in that request's transaction — PostgreSQL transactions make "leave unchanged on error" the default behavior rather than something that needs bespoke compensation logic, which is why Req 8.11–8.12, 13.2–13.8, 16.2–16.4/16.6, and 22.4 are implemented as "validate fully, then do all writes, and only commit if every check passed," never as "write, then undo on failure."

**Optimistic concurrency and row locking.** Two concurrency hazards are distinguished:
- *Client/server version skew* (Req 9.10, 11.9): the client's believed `cityVersion` differs from the stored one. Detected by a `WHERE version = $clientVersion` clause on the `UPDATE`; zero rows affected means skew, triggering `ROLLBACK` and a `version_conflict` response with the current row.
- *Concurrent requests for the same City/order/contract* (Req 10.4, 13.*, 14.8, 16.9): serialized with `SELECT ... FOR UPDATE` on the relevant row(s) at the start of the transaction, so concurrent transactions queue rather than race; the requirement that "the total executed quantity against a resting order never exceeds its remaining quantity" (14.8) follows from locking the resting order's row before reading its remaining quantity.

**Idempotency replay vs. conflict** (Req 10.7–10.8): the idempotency check happens before the Engine call. If `(accountId, key)` exists with a matching `request_hash`, the stored `result` is returned unchanged with no new writes (10.7). If it exists with a different `request_hash`, the request is rejected with `invalid_request` before any Engine call or write (10.8).

**Degraded Database availability** (Req 32.7): a connection-pool health check wraps every Route Handler; if acquiring a client fails or times out, the handler responds `503` within 5 seconds without attempting partial work, and logs a structured entry. `/api/health` (Req 32.6) performs a lightweight `SELECT 1` with a 2-second timeout.

**Client-side degraded connectivity** (Req 11.4–11.7): `lib/client/api.ts` classifies fetch failures as network errors (no response) vs. application errors (response with `ok: false`); only network errors trigger the connection-lost banner and the single automatic retry with the same Idempotency_Key, matching Req 11.4 and 11.6 precisely (an application-level rejection is not a "connection lost" condition and must not be retried, to avoid accidentally duplicating Action intent beyond what idempotency already guards against).

**Logging and audit** (Req 32.4–32.5): rejections and auth failures write one structured log line (request id, account id or empty, result code) through a single `logRejection()` helper called at every rejection point in the pipeline, guaranteeing the "within 1 second" bound by being synchronous with the response. Audit-worthy state transitions (Trade_Execution, Trade_Contract status change, Save_Migration outcome) write one row to an `audit_log` table in the same transaction as the state change, so the audit entry can never be committed without the event it describes (and vice versa).

## Testing Strategy

**Unit and integration tests** (existing pattern, extended):
- Specific examples and edge cases for each new error code (one test per rejection reason per endpoint): invalid username/email/password shapes (Req 5.2–5.4), duplicate username/email (Req 5.5), login timing-safety bound as a single integration assertion on response-time difference (Req 6.2), CSRF/Origin rejection (Req 6.10), body-size rejection (Req 7.3), migration rejection paths (Req 12.4–12.5, 12.7, 12.10).
- Integration tests (1–3 examples, per the workflow's INTEGRATION classification) for infrastructure-shaped acceptance criteria that are not properties: migration-script rollback-on-failure (Req 8.8), health-endpoint behavior (Req 32.6), structured log line presence (Req 32.4–32.5), and the `pnpm install --frozen-lockfile` / `pnpm build` / `pnpm start` checks from Requirements 1–2, which are process gates validated by running the actual commands in CI, not unit tests.
- Concurrency integration tests (Req 32.3): three scenarios — concurrent matching, concurrent Trade_Contract acceptance, concurrent Inventory-changing Actions — each firing at least 50 simultaneous conflicting requests at a running Route Handler backed by the test PostgreSQL instance, then asserting total item quantity and total coin amount across all affected Accounts are unchanged from their pre-request values.

**Property-based tests** (fast-check, ≥100 runs each, reusing and extending `lib/game/test-utils.ts` arbitraries):
- Each of the 29 properties above is implemented as exactly one fast-check property test, tagged in a comment as `// Feature: mayors-network-online, Property N: <title>` immediately above the `test`/`it` call, and configured with `{ numRuns: 100 }` (or higher where the property's input space is large, e.g. matching sequences).
- Properties over pure functions (3, 5, 8, 9, 10, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 23, 24, 25, 26, 28, 29) run against in-memory implementations with no network or Database — fast-check's shrinking works best here and iteration cost is negligible.
- Properties that inherently need the Database (1, 2, 6, 7, 11, 20, 27) run against the ephemeral test PostgreSQL instance (see below); these use a reduced but still-compliant run count floor of 100 and reuse one started container across the file's tests (not one per run) to keep wall-clock cost acceptable, consistent with the workflow's "use mocks or representative examples when the cost of 100+ iterations against a real dependency is high" guidance — here the cost is kept low by running every DB-backed property's 100 iterations against the one already-running container rather than re-provisioning it, so the per-iteration marginal cost is just SQL round trips, not container startup.
- Each test lives in `lib/game/__tests__/property-<N>.test.ts` (pure) or `lib/server/__tests__/property-<N>.test.ts` (DB-backed), continuing the existing numbering sequence from the 34 files already present under `lib/game/__tests__/`.

**Test database lifecycle** (Req 32.2): a `vitest.config.mjs` global setup (`lib/server/__tests__/setup.ts`, new) uses `@testcontainers/postgresql` to start one PostgreSQL container before any Database-backed test file runs, runs the `node-pg-migrate` migrations against it once, exposes the connection string via an environment variable to all test workers, and a global teardown stops and removes the container after the last Database-backed test completes — using Vitest's `globalSetup` so this runs exactly once per `vitest run` invocation regardless of pass/fail outcome (teardown runs in a `finally`-equivalent hook).

**Why PBT is not used for infrastructure-shaped criteria.** Consistent with the workflow's PBT applicability rules, criteria that describe one-time configuration (demo-account seeding gated by environment, Req 4.1–4.6), fixed external timing/UI behavior (cookie attributes, countdown display cadence, Req 6.1/9.6), or declarative schema/migration shape (Req 8.1, 8.7) are covered by unit/integration tests with 1–3 representative examples rather than property tests, because their behavior does not vary meaningfully with input and 100 generated cases would not exercise more logic than one well-chosen case.

**Regression guard for the existing suite** (Req 32.8): the existing 34+ pure-Engine test files are left untouched in both file content and import paths; `CityState`'s new fields are optional/defaulted precisely so `createInitialCity` and every existing `arb*` generator in `lib/game/test-utils.ts` keep producing valid values without modification, which is what guarantees `pnpm test` continues to report the same or a larger passing count for those files after this milestone.
