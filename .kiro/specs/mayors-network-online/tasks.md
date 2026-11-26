# Implementation Plan: Mayor's Network Online

## Overview

The implementation language is TypeScript (Next.js App Router, Route Handlers, `pg`, Zod, fast-check, Vitest), as set by the design. Work follows requirement phases A to E. The pure Engine in `lib/game/*` stays unchanged in behavior. The Game_Server is added as a layer in `lib/server/*` and `app/api/**`, and the Game_Client is rewired to call it.

Phase A manual items (cross-browser and viewport verification checklist, Requirements 3.1 to 3.7) cannot be done by a coding agent and are not included here. Only the code-changing parts of Phase A are tasks.

Property tests live in `lib/game/__tests__/mn-property-<N>.test.ts` (pure) or `lib/server/__tests__/property-<N>.test.ts` (database-backed). Each carries the comment `// Feature: mayors-network-online, Property N: <title>` and runs at least 100 cases.

Note: property tests under `lib/game/__tests__` use the `mn-` prefix (`mn-property-<N>.test.ts`) to avoid filename collisions with the earlier simcity-buildit-parity spec, which already uses `property-<N>.test.ts` there.

## Tasks

- [x] 1. Phase A: Baseline validation fixes
  - [x] 1.1 Make install, test and build pass from the lockfile
    - Run `pnpm install --frozen-lockfile`, `pnpm test` and `pnpm build`, and fix any failing test, type error or compile error in code
    - Write `.kiro/specs/mayors-network-online/validation-report.md` listing each fix with file path, failing test name and reason
    - Confirm property tests run at least 100 cases and print seed and counterexample on failure
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 2.1, 2.2, 2.3, 2.4_

  - [x] 1.2 Enforce 44 px touch targets at narrow viewports
    - In `app/game.css` and the panel components, set minimum 44x44 px size for Build_Menu and panel controls at widths of 480 px or less
    - _Requirements: 3.8_

  - [x] 1.3 Fail `pnpm start` when no production build exists
    - Update `scripts/start.mjs` to exit non-zero with a clear message if `.next` build output is missing
    - _Requirements: 2.6_

- [x] 2. Checkpoint - Phase A complete
  - Ensure all tests pass, ask the user if questions arise.

- [x] 3. Phase B: Server foundation
  - [x] 3.1 Add server dependencies and configuration
    - Add `pg`, `zod`, `@node-rs/argon2`, `node-pg-migrate`, `@types/pg` and dev dependency `@testcontainers/postgresql`, updating `pnpm-lock.yaml`
    - Create `lib/server/config.ts` reading secrets and `DATABASE_URL` from environment only, and `lib/shared/errorCodes.ts` with the shared error code enum
    - Make sure no secret, password or Session_Token is logged
    - _Requirements: 7.8, 7.9_

  - [x] 3.2 Implement database access and schema migrations
    - Create `lib/server/db.ts` with a lazy `pg.Pool` and `withTransaction(fn)` (BEGIN/COMMIT/ROLLBACK, retry on serialization failure)
    - Add ordered `node-pg-migrate` migrations for accounts, sessions, cities, ledger_entries, idempotency_keys, market_orders, trade_executions, trade_contracts, regions, region_projects, region_events, friends, clubs, club_members, login_attempts, rate_limit_windows and audit_log
    - Add case-insensitive unique indexes on username and email, CHECK constraints on status columns, and fail-fast startup if a migration fails
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.7, 8.8_

  - [x] 3.3 Add the test database lifecycle
    - Add a Vitest `globalSetup` in `lib/server/__tests__/setup.ts` that starts one PostgreSQL container, runs migrations, exposes the connection string, and removes the container after the last test whether tests pass or fail
    - Update `vitest.config.mjs` accordingly
    - _Requirements: 32.2_

  - [x] 3.4 Implement HTTP middleware helpers
    - Create `lib/server/http.ts` (`withAuth`, `withValidation`, `withRateLimit`, 256 KiB body limit returning 413, uniform `{ ok, error, fields }` responses) and `lib/server/rateLimit.ts` (`checkAndIncrement` using PostgreSQL upserts)
    - Add per-Account 120 Actions per 60 s and per-address 20 unauthenticated requests per 60 s limits with `Retry-After`
    - Add `logRejection()` writing one structured log line (request id, account id or empty, result code)
    - Add player text escaping/rejection helper for `<`, `>`, `&`, `"`, `'`
    - Use parameterized queries only
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7, 32.4_

  - [x] 3.5 Write property test for schema-invalid requests
    - Create `lib/server/__tests__/property-4.test.ts`
    - **Property 4: Schema-invalid requests are rejected without side effects**
    - **Validates: Requirements 7.10**

  - [x] 3.6 Implement health endpoint, audit log and database-unavailable handling
    - Create `app/api/health/route.ts` running `SELECT 1` with a 2 s timeout
    - Create `lib/server/audit.ts` writing audit rows in the same transaction as the event
    - Make handlers return 503 within 5 s and log when the database is unavailable
    - _Requirements: 32.5, 32.6, 32.7_

- [x] 4. Phase B: Accounts and sessions
  - [x] 4.1 Implement password hashing, sessions and CSRF checks
    - Create `lib/server/auth.ts`: `hashPassword`/`verifyPassword` (Argon2id with scrypt fallback, 16+ byte unique salt), `createSession` (256-bit `randomBytes`, store only token hash), `verifySession` (30-day idle expiry with deletion), token rotation on login, Origin/CSRF check
    - Add login failure tracking (5 failures in 15 minutes locks the username, reset on success) and constant-shape `invalid_credentials` responses with comparable timing
    - _Requirements: 5.6, 6.2, 6.3, 6.4, 6.5, 6.8, 6.10, 6.11, 6.12_

  - [x] 4.2 Implement auth routes and production demo-shortcut removal
    - Create `app/api/auth/register`, `login`, `logout`, `password` routes with Zod schemas and the validation order `invalid_username`, `invalid_email`, `invalid_password`, `already_exists`
    - Register creates Account and initial City (from `createInitialCity`, no extra grants) in one transaction, rolling back on failure
    - Set the cookie `HttpOnly; Secure; SameSite=Lax`; password change deletes other Sessions
    - Seed `demo_account` only in development; reject it and remove it in production
    - Remove the dev grant and `demo_account` references from the production client build
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 5.1, 5.2, 5.3, 5.4, 5.5, 5.7, 5.9, 5.10, 6.1, 6.6, 6.7, 6.9_

  - [x] 4.3 Write property test for register-then-login
    - Create `lib/server/__tests__/property-1.test.ts`
    - **Property 1: Register-then-login round trip**
    - **Validates: Requirements 5.8**

  - [x] 4.4 Write unit and integration tests for auth
    - Test each rejection code, duplicate case-insensitive username/email, concurrent same-username registration, lockout after 5 failures, session expiry, logout invalidation, token rotation, CSRF/Origin rejection, and demo account behavior in production
    - _Requirements: 4.3, 4.6, 5.2, 5.3, 5.4, 5.5, 5.9, 6.2, 6.5, 6.6, 6.8, 6.10, 6.11_

- [x] 5. Phase B: Server-authoritative City and Action pipeline
  - [x] 5.1 Implement City serialization and repository
    - Create `lib/server/cities.ts` with `serializeCity`/`deserializeCity`, load, create, and versioned update (`WHERE version = $n`, increment by 1)
    - Return `newer_version` when `schema_version` exceeds the supported maximum
    - _Requirements: 8.4, 8.5, 8.6, 8.9, 8.10_

  - [x] 5.2 Write property test for City serialization round trip
    - Create `lib/server/__tests__/property-2.test.ts`
    - **Property 2: City serialization round trip**
    - **Validates: Requirements 8.10**

  - [x] 5.3 Implement idempotency and ledger writing
    - Create `lib/server/idempotency.ts` (`findApplied`, `recordApplied` with request hash, 24 h retention, mismatched content rejected) and `lib/server/ledger.ts` (diff a before/after City into one Ledger entry per changed currency or item)
    - _Requirements: 9.11, 9.12, 10.1, 10.7, 10.8_

  - [x] 5.4 Implement the Action pipeline and city routes
    - Create `lib/server/pipeline.ts`: auth, validate, `SELECT ... FOR UPDATE`, version check (`version_conflict` with current City), idempotency check, `settle` to Server_Time with `SIMULATION.settleCapHours`, Engine action, then commit City and Ledger together or roll back
    - Create `app/api/city/route.ts` (GET, settled City with `serverTime`) and `app/api/city/action/route.ts` dispatching by `kind` with Zod schemas built from `lib/game/config.ts` ids
    - Reject requests that set balances or system prices, ignore client timestamps, keep balances within 0 and caps
    - Failed Engine validation does not consume the Idempotency_Key
    - _Requirements: 8.5, 8.6, 8.11, 8.12, 9.1, 9.2, 9.3, 9.4, 9.5, 9.7, 9.8, 9.10, 9.13, 10.2, 10.3, 10.4, 10.6, 11.2, 11.3, 11.8, 11.9_

  - [x] 5.5 Write property test for server settlement
    - Create `lib/server/__tests__/property-3.test.ts`
    - **Property 3: Server settlement matches direct Engine settlement**
    - **Validates: Requirements 9.9**

  - [x] 5.6 Write property test for ledger conservation
    - Create `lib/server/__tests__/property-5.test.ts`
    - **Property 5: Ledger conservation**
    - **Validates: Requirements 10.5**

  - [x] 5.7 Write unit and integration tests for the pipeline
    - Test version conflict, idempotent replay, key reuse with different content, rollback on commit failure, rejected Action leaves City and Ledger unchanged, and concurrent Actions serialized
    - _Requirements: 9.7, 9.10, 9.11, 10.3, 10.4, 10.7, 10.8, 11.3_

- [x] 6. Phase B: Local save migration
  - [x] 6.1 Implement save migration endpoint
    - Create `app/api/city/migrate/route.ts`: validate strict v5 shape, cap values, strip dev grant and client grant flags, run `migrateCity`, replace only an unmodified Account City, once per Account
    - Return `city_exists`, `invalid_save`, `newer_version` as specified, leave City unchanged on any failure, and write an audit entry for success or failure
    - _Requirements: 12.3, 12.4, 12.5, 12.6, 12.7, 12.8, 12.10, 32.5_

  - [x] 6.2 Write property test for migration cap preservation
    - Create `lib/server/__tests__/property-6.test.ts`
    - **Property 6: Local_Save migration preserves state within caps**
    - **Validates: Requirements 12.11**

  - [x] 6.3 Write property test for migration idempotence
    - Create `lib/server/__tests__/property-7.test.ts`
    - **Property 7: Migration is idempotent**
    - **Validates: Requirements 12.12**

- [x] 7. Phase B: Game_Client online sync
  - [x] 7.1 Implement client API, clock and connection status
    - Create `lib/client/api.ts` (fetch wrapper attaching `cityVersion` and Idempotency_Key, one retry within 3 s on network error with the same key, replace City on `version_conflict`), `lib/client/clock.ts` (server time offset, at least 1 Hz countdown), and `useConnectionStatus()` (connection-lost within 2 s, reject new Actions locally, reload within 5 s on restore)
    - _Requirements: 9.6, 11.4, 11.5, 11.6, 11.7, 11.10_

  - [x] 7.2 Rewire the Game_Client to the API
    - Replace the hardcoded demo user in `components/account-gate.tsx` with login and registration screens
    - Update `components/game-app.tsx` to load and mutate City only through `lib/client/api.ts`, and stop calling `saveCity` and `createDebouncedSaver`
    - Repurpose `lib/accounts.ts` as a read-only Local_Save reader that is never read for live play
    - Add the upload prompt with accept and decline, keep the Local_Save under a backup key for 30 days after success, offer again after decline, and keep the Local_Save intact on failure
    - Show the connection-lost banner
    - _Requirements: 9.2, 11.1, 11.4, 12.1, 12.2, 12.8, 12.9_

  - [x] 7.3 Write unit tests for client sync logic
    - Test retry with the same Idempotency_Key, no retry on application errors, conflict replacement, offline Action rejection, and clock offset computation
    - _Requirements: 11.4, 11.6, 11.7, 11.10, 9.6_

- [x] 8. Checkpoint - Phase B complete
  - Ensure all tests pass, ask the user if questions arise.

- [x] 9. Phase C: Matching engine
  - [x] 9.1 Implement the pure matching function
    - Create `lib/game/matching.ts` with `OrderBook`, `MatchResult` and `matchOrder`: price, then creation time, then order id priority; execute at the resting order's price; buyer price-improvement refund; fee `MARKET.sellFeeFraction` rounded down; partial fills keep original time and id; reject quantity 0 or price of 0 or less
    - Add `MarketOrder` and `TradeExecution` types
    - _Requirements: 13.12, 14.2, 14.3, 14.4, 14.5, 14.6, 14.9, 14.14_

  - [x] 9.2 Write property test for matching conservation
    - Create `lib/game/__tests__/mn-property-8.test.ts`
    - **Property 8: Matching conserves items and currency**
    - **Validates: Requirements 14.10, 14.11**

  - [x] 9.3 Write property test for no crossed resting orders
    - Create `lib/game/__tests__/mn-property-9.test.ts`
    - **Property 9: No crossed resting orders remain**
    - **Validates: Requirements 14.12**

  - [x] 9.4 Write property test for matching determinism
    - Create `lib/game/__tests__/mn-property-10.test.ts`
    - **Property 10: Matching is deterministic**
    - **Validates: Requirements 14.13**

- [x] 10. Phase C: Marketplace
  - [x] 10.1 Implement order placement, cancel and expiry
    - Create `lib/server/market.ts` and `app/api/market/orders` routes (GET, POST, DELETE, and `:id` Order_Book with 10 levels per side)
    - Require a Trade_Depot, move items or max payment into Escrow, enforce price band (`price_out_of_band`), quantity bounds, slots (`slots_full`), `self_trade`, 20 open orders, tradable item check, 31 create-or-cancel operations in 10 minutes triggering a 10-minute rate limit that still allows cancels
    - Match inside the same transaction with the resting book locked `FOR UPDATE`, roll back whole execution on any failure
    - Return remaining Escrow on cancel and expiry, with overflow items going to the return queue
    - Record buyer and seller account ids and write audit entries
    - _Requirements: 13.1, 13.2, 13.3, 13.4, 13.5, 13.6, 13.7, 13.8, 13.9, 13.10, 13.11, 13.12, 14.1, 14.7, 14.8, 18.1, 18.2, 18.3, 18.4, 18.5, 18.6, 18.7, 18.8, 32.5_

  - [x] 10.2 Write property test for database-backed matching
    - Create `lib/server/__tests__/property-11.test.ts`
    - **Property 11: Database-backed matching matches the pure function**
    - **Validates: Requirements 14.15**

  - [x] 10.3 Implement price statistics and trade history
    - Record each execution (item, region, quantity, unit price, Server_Time) in the execution transaction and roll back if recording fails
    - Create `app/api/market/stats/[itemId]/route.ts` (last, daily high and low, daily volume, 7-day volume-weighted average, with the empty-window fallbacks) and `app/api/market/history/route.ts` (descending, pages of 50, further-page indicator)
    - _Requirements: 17.1, 17.2, 17.3, 17.4, 17.5, 17.8, 17.9_

  - [x] 10.4 Write property test for price statistics range
    - Create `lib/game/__tests__/mn-property-13.test.ts`
    - **Property 13: Price statistics stay within the observed range**
    - **Validates: Requirements 17.10**

  - [x] 10.5 Write property test for daily volume
    - Create `lib/game/__tests__/mn-property-14.test.ts`
    - **Property 14: Daily volume equals the sum of same-day executions**
    - **Validates: Requirements 17.11**

- [x] 11. Phase C: Trade contracts
  - [x] 11.1 Implement Trade_Contract lifecycle
    - Create `lib/server/contracts.ts` and `app/api/contracts` routes (propose, accept, cancel, decline) with bounds checks, Escrow on propose, atomic exchange on accept, `insufficient_funds`/`insufficient_input`, Friend or same-Region recipients only, 10 pending proposals limit, expiry sweep within 60 s, exactly-one-wins under concurrency, and the `pending` to terminal state machine
    - Write audit entries on every status change
    - _Requirements: 16.1, 16.2, 16.3, 16.4, 16.5, 16.6, 16.7, 16.8, 16.9, 16.10, 16.11, 16.12, 16.13, 32.5_

  - [x] 11.2 Write property test for contract lifecycle conservation
    - Create `lib/server/__tests__/property-12.test.ts`
    - **Property 12: Trade_Contract lifecycle conserves items and currency**
    - **Validates: Requirements 16.14**

- [x] 12. Phase C: Marketplace client and legacy trade conversion
  - [x] 12.1 Move Trade_Depot and Global_Trade_HQ to player orders
    - Disable `settleTrade` simulated purchases when the Marketplace is enabled
    - Update `components/trade-depot-panel.tsx` and `components/global-trade-hq-panel.tsx` to call `/api/market/orders` (quantity 1 to 999, price 1 to 999,999, error display on rejection); HQ shows other Players' Sell_Listings, not `generateOffers`, and buys via a Buy_Order
    - Add municipal-exchange Special_Item fallback with `municipalExchangeSpread`
    - Convert open Trade_Listings to Sell_Listings keeping proceeds collectable, expire `globalOffers` with no refund, and keep `depotUnlockLevel` and HQ `unlockLevel`
    - _Requirements: 15.1, 15.2, 15.3, 15.4, 15.5, 15.6, 15.7, 15.8, 15.9, 15.10_

  - [x] 12.2 Add price statistics and history to the trade UI
    - Show Price_Statistics and a 7-point daily price history within 2 s of item selection, with an error and retry after 5 s, in the trade panels
    - _Requirements: 17.6, 17.7_

- [x] 13. Phase C: Concurrency verification
  - [x] 13.1 Write concurrency tests
    - Add integration tests under `lib/server/__tests__/` for matching, Trade_Contract acceptance and Inventory-changing Actions, each with at least 50 simultaneous conflicting requests, asserting total item quantity and total coins across affected Accounts are unchanged
    - _Requirements: 14.8, 16.9, 10.4, 32.3_

- [x] 14. Checkpoint - Phase C complete
  - Ensure all tests pass, ask the user if questions arise.

- [x] 15. Phase D: Regions
  - [x] 15.1 Implement Region assignment and change
    - Create `lib/server/regions.ts`: assign new Cities to a Region under `MARKET.regionMaxCities` (create a new Region if all are full, persisted before the register response), change-Region with 30-day cooldown and full-Region rejection, `GET /api/region`, `POST /api/region/change`
    - Update the register route to call region assignment
    - _Requirements: 19.1, 19.2, 19.6, 19.7_

  - [x] 15.2 Write property test for Region cap
    - Create `lib/game/__tests__/mn-property-15.test.ts` against the pure region assignment logic
    - **Property 15: Regions never exceed their city cap**
    - **Validates: Requirements 19.8**

  - [x] 15.3 Build the Region_Map panel
    - Create `components/region-panel.tsx` listing owner name, level and integer Population within 2 s, with an error and retry state that never shows partial entries; replace the Region placeholder in `components/game-app.tsx`
    - _Requirements: 19.3, 19.4, 19.5_

- [x] 16. Phase D: Visits and friends
  - [x] 16.1 Implement friends
    - Create `lib/server/friends.ts` and `app/api/friends` routes: request, accept, remove (both directions), 100 friends and 50 pending limits (`limit_exceeded`), `invalid_request` for self, unknown and duplicate, notification within 5 s
    - _Requirements: 20.5, 20.6, 20.7, 20.8, 20.9_

  - [x] 16.2 Write property test for friend symmetry
    - Create `lib/game/__tests__/mn-property-16.test.ts`
    - **Property 16: Friend links are symmetric**
    - **Validates: Requirements 20.12**

  - [x] 16.3 Implement visits and daily gifts
    - Create `app/api/visits/[cityId]/route.ts` returning a read-only snapshot (buildings, level, Population only; `not_found`; `read_only` for other Actions) and `app/api/friends/gift/route.ts` (once per Friend per UTC day, `gift_unavailable` otherwise)
    - Add the Visit view in `components/region-panel.tsx` with every Action control disabled
    - _Requirements: 20.1, 20.2, 20.3, 20.4, 20.10, 20.11_

- [x] 17. Phase D: Leaderboards
  - [x] 17.1 Implement leaderboards
    - Create `lib/game/leaderboard.ts` (pure ranking: value desc, earliest time reaching value, lowest Account id) and `lib/server/leaderboards.ts` with `/api/leaderboards/[metric]` for Population, level, achievements and trade volume, per Region and all Regions, top 100 plus the caller's own rank, updated within 60 s of metric changes
    - _Requirements: 21.1, 21.2, 21.3, 21.4, 21.5, 21.6_

  - [x] 17.2 Write property test for rank total order
    - Create `lib/game/__tests__/mn-property-17.test.ts`
    - **Property 17: Leaderboard ranks form a strict total order**
    - **Validates: Requirements 21.9**

  - [x] 17.3 Write property test for rank monotonicity
    - Create `lib/game/__tests__/mn-property-18.test.ts`
    - **Property 18: Increasing a metric never worsens rank**
    - **Validates: Requirements 21.10**

  - [x] 17.4 Build the Rankings panel
    - Create `components/rankings-panel.tsx` showing the top 100, own rank as a separate entry when outside it, and an error state that keeps prior data with retry; replace the Rankings placeholder in `components/game-app.tsx`
    - _Requirements: 21.2, 21.3, 21.4, 21.7, 21.8_

- [x] 18. Phase D: Regional projects and events
  - [x] 18.1 Implement Regional_Projects
    - Create `lib/game/projects.ts` (pure contribution logic: clamp to remaining quantity, reject invalid) and `lib/server/projects.ts` with `/api/region/projects/[id]/contribute`, 0 to 3 active projects per Region, completion within 1 s with proportional rewards and minimum reward, failure at the deadline with items returned to the return queue
    - _Requirements: 22.1, 22.2, 22.3, 22.4, 22.5, 22.6_

  - [x] 18.2 Write property test for project contributions
    - Create `lib/game/__tests__/mn-property-19.test.ts`
    - **Property 19: Regional_Project contributions are capped and conserved**
    - **Validates: Requirements 22.8, 22.9**

  - [x] 18.3 Implement Regional_Events
    - Create `lib/game/regionEvents.ts` (deterministic start and end from template and Server_Time) and `lib/server/regionEvents.ts` with scoring within 2 s, ranking via the Requirement 21.5 rule, exactly-once rewards by tier, zero-score exclusion, late Actions ignored, and `/api/region/events`
    - _Requirements: 23.1, 23.2, 23.3, 23.4, 23.7_

  - [x] 18.4 Write property test for event reward idempotence
    - Create `lib/server/__tests__/property-20.test.ts`
    - **Property 20: Event rewards are granted at most once**
    - **Validates: Requirements 23.6**

  - [x] 18.5 Show projects and events in the Region panel
    - Update `components/region-panel.tsx` with project progress, contributors and time remaining (refresh within 5 s), plus event name, countdown, own score and top 10 (refresh every 5 s, only scores above zero)
    - _Requirements: 22.7, 23.5, 23.8_

- [x] 19. Checkpoint - Phase D complete
  - Ensure all tests pass, ask the user if questions arise.

- [x] 20. Phase E: Content, shipments and deals
  - [x] 20.1 Add buildings, items, recipes and Config validation
    - Extend `lib/game/config.ts` and `lib/game/types.ts` with added buildings, items and recipes; add optional, defaulted `CityState` fields so `createInitialCity` and existing arbitraries still work
    - Add Config validation failing on non-storable recipe items or outputs unreachable within 10 recipe steps; ensure Engine placement and recipe runs reuse existing validation and reject with unchanged state
    - _Requirements: 25.1, 25.2, 25.3, 25.4, 25.5, 25.6, 25.8_

  - [x] 20.2 Write property test for added recipes
    - Create `lib/game/__tests__/mn-property-21.test.ts`
    - **Property 21: Added recipes change only their configured inputs and outputs**
    - **Validates: Requirements 25.7**

  - [x] 20.3 Implement Cargo_Shipments and Citizen_Deals
    - Add deterministic generation from Account id, level and time slot in `lib/game/shipments.ts` and Engine actions to fulfill, with expiry replacement, `insufficient_input`, an expired-shipment error, and Achievement progress counting
    - _Requirements: 24.1, 24.2, 24.3, 24.4, 24.5, 24.6, 24.7, 24.8_

- [x] 21. Phase E: Satellite cities
  - [x] 21.1 Implement Satellite_City and Themed_Region
    - Add one Satellite_City per Account at the unlock level with its own grid, Inventory and settlement time, themed production modifiers applied only to the Satellite_City, and `app/api/city/transfer` for atomic transfers with `storage_full` and quantity validation
    - _Requirements: 26.1, 26.2, 26.3, 26.4, 26.5, 26.6, 26.7, 26.8, 26.9_

  - [x] 21.2 Write property test for transfers
    - Create `lib/game/__tests__/mn-property-22.test.ts`
    - **Property 22: Inter-city transfers conserve item quantity**
    - **Validates: Requirements 26.10**

- [x] 22. Phase E: Design competitions and Seasons
  - [x] 22.1 Implement Design_Competitions and Seasons
    - Create `lib/game/competitions.ts` and `lib/game/seasons.ts` with submission snapshot, duplicate and closed rejection, one vote per submission and no self-votes, ranking with earliest-submission tie-break, exactly-once rewards, empty-competition close, Season progress, tier crossing, single claim, and forfeit with reset at Season end; add server routes
    - _Requirements: 27.1, 27.2, 27.3, 27.4, 27.5, 27.6, 27.7, 27.8, 27.9, 27.10, 27.11, 27.12_

  - [x] 22.2 Write property test for votes
    - Create `lib/game/__tests__/mn-property-23.test.ts`
    - **Property 23: A Player casts at most one vote per submission**
    - **Validates: Requirements 27.13**

  - [x] 22.3 Write property test for Season tier claims
    - Create `lib/game/__tests__/mn-property-24.test.ts`
    - **Property 24: A Season tier reward is claimable at most once**
    - **Validates: Requirements 27.14**

- [x] 23. Phase E: Landmarks and Disasters
  - [x] 23.1 Implement Landmarks
    - Add Landmark config and Engine bonus application under the Specialization stacking and caps, applied on the tick it becomes operational and not applied while non-operational
    - _Requirements: 28.1, 28.2, 28.3_

  - [x] 23.2 Implement Disasters and repair
    - Add `lib/game/disasters.ts` with deterministic schedule from Account id and time slot, setting disabled means none, damage only within the radius (inclusive), repair-state buildings contributing 0 to coverage, production and tax, repair restoring prior state, `insufficient_funds` rejection, service-network repair discount rounded down, and no building or item removal
    - _Requirements: 28.4, 28.5, 28.6, 28.7, 28.8, 28.9, 28.10, 28.11, 28.12_

  - [x] 23.3 Write property test for Disaster round trip
    - Create `lib/game/__tests__/mn-property-25.test.ts`
    - **Property 25: Repairing every damaged building reverses a Disaster**
    - **Validates: Requirements 28.13**

- [x] 24. Phase E: Clubs and chat
  - [x] 24.1 Implement Club membership
    - Create `lib/game/clubs.ts` (pure membership rules) and `lib/server/clubs.ts` with `/api/clubs` routes: create (`invalid_name`), join (`already_in_club`, `club_full`, `forbidden`), 30-member cap, roles, removal by rank, ownership transfer, owner-leave succession by service length, deletion when empty
    - _Requirements: 29.1, 29.2, 29.3, 29.4, 29.5, 29.6, 29.11, 29.12, 29.13, 29.14, 29.15_

  - [x] 24.2 Write property test for Club invariants
    - Create `lib/game/__tests__/mn-property-26.test.ts`
    - **Property 26: Club membership invariants hold after any sequence of operations**
    - **Validates: Requirements 29.18**

  - [x] 24.3 Implement Club_Chat
    - Add message send (1 to 280 characters, escaped per Requirement 7.5, `invalid_message`, `forbidden` for non-members, `rate_limited` above 10 per 10 s), delivery to online members within 2 s, and own-Club history of up to 100 messages oldest first
    - _Requirements: 29.7, 29.8, 29.9, 29.10, 29.16, 29.17_

- [x] 25. Phase E: City_Wars
  - [x] 25.1 Implement City_Wars
    - Create `lib/game/cityWars.ts` and `lib/server/cityWars.ts`: matchmaking within 5 members (unmatched Clubs wait), scoring while active only with Club score equal to member score sum, winner and tie determination, participation and winner rewards granted once with up to 3 retries at 10 s intervals and recorded failure
    - _Requirements: 30.1, 30.2, 30.3, 30.4, 30.5, 30.6, 30.7, 30.8_

  - [x] 25.2 Write property test for City_Wars reward idempotence
    - Create `lib/server/__tests__/property-27.test.ts`
    - **Property 27: City_Wars rewards are granted at most once per type**
    - **Validates: Requirements 30.9**

  - [x] 25.3 Write property test for Club score invariant
    - Create `lib/game/__tests__/mn-property-28.test.ts`
    - **Property 28: Club score equals the sum of member scores**
    - **Validates: Requirements 30.10**

- [x] 26. Phase E: Visual polish
  - [x] 26.1 Implement building variant selection
    - Add a pure `variantIndex(buildingId, variantCount)` in `lib/game/variants.ts` and define at least 3 variants per residential tier and commercial type
    - _Requirements: 31.1, 31.2_

  - [x] 26.2 Write property test for variant range
    - Create `lib/game/__tests__/mn-property-29.test.ts`
    - **Property 29: Building variant index is always in range**
    - **Validates: Requirements 31.8**

  - [x] 26.3 Add construction visuals, traffic animation and adaptive effects
    - Update `components/city-scene-3d.tsx` and `components/city-scene-overlays.tsx`: construction visual within 500 ms of a stage start, completion animation up to 2 s, vehicles per segment bounded by traffic load, stepwise effect reduction when below 30 fps for 5 s (checked every 1 s), and reduced-motion handling with static construction visuals
    - _Requirements: 31.3, 31.4, 31.5, 31.6, 31.7_

- [x] 27. Phase E: Client panels for new content
  - [x] 27.1 Add panels for Phase E features
    - Add client panels wired in `components/game-app.tsx` for shipments and deals, satellite city and transfers, competitions and Season track, disaster repair, Clubs with chat, and City_Wars
    - _Requirements: 24.1, 26.1, 27.1, 27.9, 28.8, 29.7, 30.3_

- [x] 28. Final checkpoint - Phase E complete
  - Ensure all tests pass, ask the user if questions arise. Confirm the existing Engine tests still report zero failures and zero skips with at least the previous test count (Requirement 32.8).

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP
- Each task references specific requirements for traceability
- Checkpoints close each phase
- Property tests validate the 29 correctness properties in the design; unit and integration tests cover examples and edge cases
- Manual cross-browser verification from Requirement 3 is outside this plan

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2", "1.3"] },
    { "id": 1, "tasks": ["3.1"] },
    { "id": 2, "tasks": ["3.2", "3.4"] },
    { "id": 3, "tasks": ["3.3", "3.6", "4.1", "5.1", "5.3"] },
    { "id": 4, "tasks": ["4.2", "5.2", "5.4"] },
    { "id": 5, "tasks": ["3.5", "4.3", "4.4", "5.5", "5.6", "5.7", "6.1"] },
    { "id": 6, "tasks": ["6.2", "6.3", "7.1"] },
    { "id": 7, "tasks": ["7.2", "7.3"] },
    { "id": 8, "tasks": ["9.1"] },
    { "id": 9, "tasks": ["9.2", "9.3", "9.4", "10.1"] },
    { "id": 10, "tasks": ["10.2", "10.3", "11.1"] },
    { "id": 11, "tasks": ["10.4", "10.5", "11.2", "12.1"] },
    { "id": 12, "tasks": ["12.2", "13.1"] },
    { "id": 13, "tasks": ["15.1"] },
    { "id": 14, "tasks": ["15.2", "15.3", "16.1", "17.1", "18.1"] },
    { "id": 15, "tasks": ["16.2", "16.3", "17.2", "17.3", "17.4", "18.2", "18.3"] },
    { "id": 16, "tasks": ["18.4", "18.5"] },
    { "id": 17, "tasks": ["20.1"] },
    { "id": 18, "tasks": ["20.2", "20.3"] },
    { "id": 19, "tasks": ["21.1"] },
    { "id": 20, "tasks": ["21.2", "22.1", "23.1"] },
    { "id": 21, "tasks": ["22.2", "22.3", "23.2", "24.1"] },
    { "id": 22, "tasks": ["23.3", "24.2", "24.3"] },
    { "id": 23, "tasks": ["25.1"] },
    { "id": 24, "tasks": ["25.2", "25.3", "26.1"] },
    { "id": 25, "tasks": ["26.2", "26.3", "27.1"] }
  ]
}
```
