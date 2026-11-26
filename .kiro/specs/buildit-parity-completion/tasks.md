# Implementation Plan: BuildIt Parity Completion

## Overview

This plan implements the 28 requirements in priority order, P0 to P3, in TypeScript. It extends the existing Engine (`lib/game/*`), server modules (`lib/server/*`), API routes (`app/api/*`), API client (`lib/client/api.ts`) and React client (`components/*`). It starts with the Contracts idempotency fix, because that fix changes server behavior that the client work depends on.

Conventions used by every task:
- Property tests use fast-check, one property per test, minimum 100 runs (10 to 50 for database-backed tests), tagged `// Feature: buildit-parity-completion, Property N: <title>`.
- Database-backed tests use the existing `*.db.test.ts` pattern with `@testcontainers/postgresql`.
- New mutating routes use `withDatabaseGuard(withAuth(... checkCsrf ... withValidation(...)))`, a strict Zod schema, `checkReplay`/`recordApplied`, and deterministic row-lock ordering.
- Property numbers refer to the headings in `design.md`.

## Tasks

## P0: Fix incomplete integrations (Requirements 1 to 9)

- [x] 1. Fix Contracts idempotency on the server
  - [x] 1.1 Thread an idempotency key through Contracts create and action routes
    - Add an `idempotencyKey` parameter to `proposeContract` and `actOnContract` in `lib/server/contracts.ts`
    - Call `checkReplay` before mutating work and `recordApplied` on the same client before `COMMIT`, matching `lib/server/pipeline.ts`
    - Accept the key from the body field or header in `app/api/contracts/route.ts` and `app/api/contracts/[id]/[action]/route.ts`, extending the strict Zod schemas
    - Map `IdempotencyMismatchError` to `400 invalid_request` with `{ idempotencyKey: "reused_with_different_content" }`
    - Return the first result unchanged on an identical replay
    - _Requirements: 2.2, 2.6, 2.7, 3.10, 3.11_

  - [x] 1.2 Write database property tests for Contract idempotency, terminal states and conservation
    - **Property 3: Contract creation is idempotent under retry**
    - **Property 6: A settled Contract accepts no further action**
    - **Property 7: Contract conservation**
    - **Validates: Requirements 2.6, 2.7, 3.10, 3.11**

  - [x] 1.3 Write database property test for Contract expiry
    - **Property 5: Expiry wins over settlement**
    - **Validates: Requirements 3.8**

- [x] 2. Add API client methods and friend search
  - [x] 2.1 Add Contract methods to `lib/client/api.ts`
    - Add list (with status filter), create, accept, decline and cancel methods with typed success and failure results
    - Generate the idempotency key once per call with `defaultIdempotencyKey()` and reuse it on at most 2 automatic retries
    - Return a failure result for network and database-unavailable errors that is distinct from every server rejection code, leaving local state unchanged
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5_

  - [x] 2.2 Add friend search to the server
    - Add `searchAccounts(query, limit)` to `lib/server/friends.ts`, returning at most 20 results for queries of 2 or more characters
    - Add `GET /api/friends/search?q=` with auth and validation
    - Confirm request validation rejects self, existing-friend and pending-request targets, and that acceptance makes both accounts appear in each other's list
    - _Requirements: 4.1, 4.2, 4.7, 4.8_

  - [x] 2.3 Add Friends methods to `lib/client/api.ts`
    - Add `searchAccounts`, `listFriends`, `sendFriendRequest`, `acceptFriendRequest`, `rejectFriendRequest` and `removeFriend`
    - Keep the existing daily gift method unchanged
    - _Requirements: 4.1, 4.9_

  - [x] 2.4 Write property test for retry key reuse
    - **Property 2: Idempotency key is generated once and reused across retries**
    - **Validates: Requirements 2.2, 2.5**

  - [x] 2.5 Write database property tests for friends
    - **Property 8: Friend search result count is bounded**
    - **Property 9: Friend request target validation**
    - **Property 10: Friend acceptance is symmetric**
    - **Validates: Requirements 4.2, 4.7, 4.8**

- [x] 3. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 4. Build the live Marketplace tab
  - [x] 4.1 Create `components/marketplace-panel.tsx` and replace the placeholder in `components/game-app.tsx`
    - Remove the "Release 2" text and empty table
    - Show the Order_Book (side, quantity, unit price, age), best buy and sell prices, statistics from `/api/market/stats/[itemId]`, and empty-state indicators per side
    - Add the order form with range validation (quantity 1 to 999,999, price 1 to 999,999,999), a unique idempotency key per submit, server-rejection messages that keep entered values, and cancel with error handling
    - Add Transaction_History pages of 25, newest first, with counterparty and timestamp
    - Refresh every 10 seconds or less while visible and stop within 1 second of hiding
    - Keep the last loaded data and show a retry control on network error or 10-second timeout
    - Update currency and inventory from matched-order responses without reload
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 1.10, 1.11, 1.12, 1.13_

  - [x] 4.2 Write property test for order validation
    - **Property 1: Order quantity and price validation is a hard range gate**
    - **Validates: Requirements 1.5, 1.6**

- [x] 5. Build the Contracts interface
  - [x] 5.1 Create `components/contracts-panel.tsx` and mount it in `components/game-app.tsx`
    - Add Incoming, Outgoing and History tabs
    - Add the create form requiring recipient, offered side, requested side and an expiry of 1h, 6h, 24h or 72h
    - Disable submit and show the shortfall when the offered side is not covered
    - Show "In escrow" on new outgoing Contracts, sender and time remaining on incoming Contracts, a confirmation step before accept, decline and cancel, and move settled Contracts to History
    - Hide actions on expired Contracts and show the current status after a rejected stale action
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.9, 3.10_

  - [x] 5.2 Write property test for proposal validation
    - **Property 4: Contract validation rejects malformed or unaffordable proposals**
    - **Validates: Requirements 3.2, 3.3**

- [x] 6. Build the Friends interface
  - [x] 6.1 Create `components/friends-panel.tsx` and mount it in `components/game-app.tsx`
    - Move the existing daily-gift UI into the panel
    - Add search with a debounce of at most 400 ms and up to 20 results showing name and level
    - Show "Request sent" and block repeat sends, incoming requests with accept and reject, and Friends with name, level, Population, last-active time and visit, gift and remove actions
    - Ask for confirmation before remove and show server rejection reasons
    - _Requirements: 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.9_

- [x] 7. Complete Visit Mode
  - [x] 7.1 Render visited cities and restrict visit data
    - Ensure `/api/visits/[cityId]` returns only layout, building types, levels, display name, level and Population via `toVisitSnapshot`
    - Extend Visit_Mode in `components/city-scene-3d.tsx` to render the visited buildings and roads with the existing renderer
    - Disable build, move, upgrade, collect, demolish and spend actions while `visitedCityId` is set
    - Add the banner (name, level, Population, return control), the visited Trade_Depot listing and purchase through the Marketplace API, error handling that returns to the own City, and camera restore on exit
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8_

  - [x] 7.2 Write property tests for Visit Mode
    - **Property 11: Visit_Mode disables every mutating action**
    - **Property 12: Visit snapshots expose only public fields**
    - **Validates: Requirements 5.2, 5.4**

- [x] 8. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 9. Implement City Wars combat
  - [x] 9.1 Add combat rules to the Engine
    - Extend `lib/game/cityWars.ts` and `CITY_WARS_CONFIG` with `ATTACK_ACTIONS`, `DISASTER_CARDS`, `applyAttackAction`, `applyDisasterCard`, defence reduction, cooldowns and repair cost
    - Make building, upgrade and production actions score 0 and combat actions score points
    - Make attacks deterministic given City state, action and a server seed
    - Add `damagedBuildings` to `CityState` in `lib/game/types.ts`
    - _Requirements: 7.2, 7.3, 7.4, 7.5, 7.8, 7.9, 7.10, 8.2, 8.5_

  - [x] 9.2 Write property tests for combat rules
    - **Property 16: Only combat actions score War_Round points**
    - **Property 17: Attack_Action state transition**
    - **Property 18: Attack cooldown enforcement**
    - **Property 21: Attack_Action determinism**
    - **Property 23: Disaster effect expiry restores pre-effect rules**
    - **Validates: Requirements 7.2, 7.3, 7.4, 7.5, 7.8, 7.10, 8.5**

  - [x] 9.3 Add combat orchestration, migration and routes
    - Add migration `0110_city_wars_combat.sql` with cooldown, damage, disaster effect, monster and contribution tables
    - Extend `lib/server/cityWars.ts` for attack, disaster play and repair, locking rows in ascending id order
    - Reject attacks on non-rival targets or outside an active round, and reject plays of unowned cards
    - Add `POST /api/city-wars/attack`, `/disaster` and `/repair` with idempotency and version checks
    - _Requirements: 7.1, 7.4, 7.5, 7.6, 7.7, 7.9, 8.2, 8.3, 8.5_

  - [x] 9.4 Write database property tests for combat orchestration
    - **Property 19: Attack target and round-state validation**
    - **Property 20: Repair clears damage for a cost**
    - **Property 22: Disaster_Card play state transition**
    - **Validates: Requirements 7.6, 7.7, 7.9, 8.2, 8.3**

  - [x] 9.5 Implement Monster_Trouble
    - Add the monster reducer to `lib/game/cityWars.ts` and orchestration in `lib/server/cityWars.ts`
    - Spawn one monster per round with configured health, track contributions, apply periodic damage to a random participating City, and grant proportional victory rewards or participation-only rewards
    - Grant each reward key at most once per account
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 9.7_

  - [x] 9.6 Write property tests for Monster_Trouble
    - **Property 24: Monster damage accumulates contribution**
    - **Property 25: Monster Trouble rewards are proportional and exclusive**
    - **Property 26: Reward grants are idempotent per account**
    - **Validates: Requirements 9.2, 9.4, 9.5, 9.7**

  - [x] 9.7 Implement matchmaking rules, cancel and schedule
    - Enforce the minimum member count from `CITY_WARS_CONFIG` and reject Clubs already in an active round
    - Add `DELETE /api/city-wars/matchmake` to leave the pool
    - Add a scheduled matchmaking run at an interval of 15 minutes or less that creates War_Rounds with start and end times
    - Guarantee each Club is in at most one active round
    - _Requirements: 6.3, 6.4, 6.5, 6.6, 6.7, 6.8_

  - [x] 9.8 Write database property tests for matchmaking
    - **Property 13: Matchmaking eligibility gate**
    - **Property 14: Cancelling matchmaking removes a Club from the pool**
    - **Property 15: Each Club is in at most one active War_Round**
    - **Validates: Requirements 6.5, 6.6, 6.7, 6.8**

  - [x] 9.9 Add City Wars methods to `lib/client/api.ts`
    - Add `matchmakeCityWar`, `cancelCityWarMatchmaking`, `listAttackActions`, `performAttack`, `playDisasterCard` and `repairDamage`
    - Use idempotency keys with the shared retry rules
    - _Requirements: 6.1, 7.1, 7.4, 8.2_

  - [x] 9.10 Extend `components/city-wars-panel.tsx` into the battle interface
    - Add the matchmaking control with a "Searching" state and the opponent, start time and countdown display
    - Show both Club scores, the round countdown, recent actions, available Attack_Actions and Disaster_Cards, and rival target Cities
    - Show building damage with repair, active disaster icon with remaining time and affected buildings, and the monster, its health bar and attack animation
    - Refresh every 5 seconds or less while a round is active, restore from server data on reload, and show the result with contributions and rewards
    - _Requirements: 6.2, 6.3, 6.5, 7.1, 7.9, 8.1, 8.4, 8.6, 8.7, 8.8, 9.6_

- [x] 10. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## P1: Gameplay completeness (Requirements 10 to 17)

- [x] 11. Implement six Themed_Regions and the region ladder
  - [x] 11.1 Extend region configuration
    - Grow `THEMED_REGIONS` in `lib/game/config.ts` and `lib/game/themes.ts` to six regions, each with name, theme, original map layout, region-only materials, regional factories, zones and crafting shops, and a Regional_Currency
    - Add strictly increasing Regional_Population_Milestones
    - Add `regionalCurrency` to `CityState` in `lib/game/types.ts`
    - _Requirements: 10.1, 10.5, 10.9_

  - [x] 11.2 Replace the single-satellite rule
    - Replace `SATELLITE_UNLOCK_LEVEL` and the limit of one in `lib/game/satellite.ts` and `lib/server/satellite.ts` with the region ladder: Capital level 25 for the first region, total Population milestones for later regions
    - Allow one Satellite_City per region per account, reject locked regions with the unlock condition and progress, and keep existing satellites valid
    - Settle each City with its own `lastSettledAt` and keep Cities isolated
    - Keep the all-or-nothing item transfer rules
    - _Requirements: 10.2, 10.3, 10.4, 10.6, 10.10, 10.11, 10.12, 10.13_

  - [x] 11.3 Write property tests for the region ladder
    - **Property 27: Satellite_City count is capped at one per Themed_Region**
    - **Property 28: Region unlock is a monotonic threshold function**
    - **Property 29: Capital and Satellite settlement are isolated**
    - **Property 30: Inter-city transfer conserves item quantity**
    - **Property 31: Pre-existing Satellite_Cities remain valid under the new rule**
    - **Validates: Requirements 10.2, 10.3, 10.4, 10.6, 10.10, 10.11, 10.12, 10.13**

  - [x] 11.4 Extend `components/satellite-panel.tsx` and region rendering
    - List six regions with lock state, unlock condition and progress
    - Render each region's terrain, palette and props in `components/city-scene-3d.tsx`
    - Switch Cities within 3 seconds while leaving the other City unchanged
    - _Requirements: 10.1, 10.6, 10.7, 10.8_

- [x] 12. Implement Specializations, Worship and Hot_Spots
  - [x] 12.1 Extend specializations in the Engine
    - Add Worship (7 categories, at least 2 buildings each, original names and icons) and Hot_Spots (at least 6 buildings with radius and income, happiness or capacity bonus) to `lib/game/specializations.ts` and `config.ts`, with at least 6 buildings in each of the 8 Specializations
    - Apply Worship bonuses to operational buildings within radius, take the larger bonus once for overlapping same-type Hot_Spots, and gate placement on Population
    - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.5, 11.7_

  - [x] 12.2 Write property tests for specializations
    - **Property 32: Worship bonus applies only within radius to operational buildings**
    - **Property 33: Overlapping Hot_Spots of the same type do not stack**
    - **Property 34: Specialization placement is population-gated**
    - **Validates: Requirements 11.3, 11.5, 11.7**

  - [x] 12.3 Update the Build_Menu
    - Show each Specialization with unlock Population, owned count and total bonus
    - Show the required Population on rejection and draw the coverage radius for the selected building
    - _Requirements: 11.6, 11.7, 11.8_

- [x] 13. Implement essential service coverage
  - [x] 13.1 Extend `lib/game/coverage.ts`
    - Compute coverage for the eight services, add at least 3 service buildings of increasing radius per service, and add the 0 to 100 percentage helper
    - Apply the configured happiness penalty for uncovered zones and abandon zones lacking power or water beyond the configured delay
    - Recompute coverage in the same action when service buildings are placed, moved or demolished
    - _Requirements: 12.1, 12.2, 12.4, 12.5, 12.7, 12.8_

  - [x] 13.2 Write property tests for coverage
    - **Property 35: Uncovered zones receive the configured happiness penalty**
    - **Property 36: Sustained loss of power or water abandons a zone**
    - **Property 37: Coverage recomputes in the same action and stays in range**
    - **Validates: Requirements 12.4, 12.5, 12.6, 12.7, 12.8**

  - [x] 13.3 Add the service overlay and HUD percentages
    - Add the per-service overlay in `components/city-scene-overlays.tsx` showing covered and uncovered zones
    - Show per-service coverage percentage in the HUD
    - _Requirements: 12.3, 12.6_

- [x] 14. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 15. Implement the Port and Cargo_Ship
  - [x] 15.1 Add the Port engine and migration
    - Add `lib/game/port.ts` with one active ship per Port, 6 to 12 Crates per arrival, all-or-nothing loading, full-load and timeout rewards, and skip cost
    - Add migration `0120_port_crates.sql` with `cargo_ships` and `cargo_crates`
    - _Requirements: 13.1, 13.2, 13.4, 13.5, 13.6, 13.7, 13.8_

  - [x] 15.2 Add the Port server module and routes
    - Add `lib/server/port.ts` and `GET /api/port`, `POST /api/port/load`, `POST /api/port/skip`
    - Lock the Crate row so a Crate loads at most once and apply idempotency keys
    - _Requirements: 13.4, 13.5, 13.6, 13.7, 13.8, 13.9_

  - [x] 15.3 Write property tests for the Port
    - **Property 38: At most one active Cargo_Ship per Port**
    - **Property 39: Generated Cargo_Ships have well-formed Crates**
    - **Property 40: Loading a Crate is an all-or-nothing inventory transition**
    - **Property 41: Full and partial Cargo_Ship departure rewards**
    - **Property 42: Crate loading is idempotent under retry**
    - **Validates: Requirements 13.1, 13.2, 13.4, 13.5, 13.6, 13.7, 13.9**

  - [x] 15.4 Add the Port client
    - Add `getPort`, `loadCrate` and `skipCargoShipWait` to `lib/client/api.ts`
    - Create `components/port-panel.tsx` and render the ship and Crates (pending or loaded) with a loading animation in the scene, then mount the panel in `components/game-app.tsx`
    - Show the missing quantity on rejection
    - _Requirements: 13.3, 13.4, 13.5, 13.8_

- [x] 16. Implement Design_Challenges
  - [x] 16.1 Add the Design_Challenge engine and migration
    - Add `lib/game/designChallenges.ts` with 3 to 8 objectives per challenge, one-time Design_Currency grants, reward-track claims, at least 5 ordered Leagues, and top and bottom 20 percent promotion
    - Add migration `0130_design_challenges.sql`
    - Create original objectives, names and rewards, including Blueprints and decorative buildings
    - _Requirements: 14.1, 14.2, 14.4, 14.5, 14.6, 14.7, 14.8, 14.10_

  - [x] 16.2 Add the server module and routes
    - Add `lib/server/designChallenges.ts`, `GET /api/design-challenges` and `POST /api/design-challenges/claim`
    - Settle League results in one transaction when a challenge ends
    - Grant Blueprints into the Build_Menu unlock set
    - _Requirements: 14.1, 14.2, 14.5, 14.6, 14.8, 14.9_

  - [x] 16.3 Write property tests for Design_Challenges
    - **Property 43: Scheduled Design_Challenges have well-formed objective sets**
    - **Property 44: Objective completion grants Design_Currency exactly once**
    - **Property 45: Reward-track claim is an all-or-nothing currency transition**
    - **Property 46: League promotion and demotion is an exact top/bottom 20% partition**
    - **Validates: Requirements 14.1, 14.2, 14.5, 14.6, 14.8**

  - [x] 16.4 Add the Design_Challenge client
    - Add `getDesignChallenge` and `claimChallengeReward` to `lib/client/api.ts`
    - Create `components/design-challenge-panel.tsx` showing objectives with progress, target and reward, the reward track and Leagues, and mount it in `components/game-app.tsx`
    - Add granted Blueprint designs to the Build_Menu
    - _Requirements: 14.3, 14.4, 14.7, 14.9_

- [x] 17. Implement Mayor's Pass, keys, special items and the Premium_Store
  - [x] 17.1 Add the Engine modules and migration
    - Add `lib/game/mayorsPass.ts` (30 or more tiers on Free, Premium and Premium_Plus tracks, threshold-based tiers, claim gating) and `lib/game/store.ts` (atomic purchase, regional exchange with rate and daily limit)
    - Extend `SPECIAL_ITEMS` in `lib/game/config.ts` to at least 25 original items, including Platinum_Keys, Golden_Keys, Storage_Expansion_Items and Land_Expansion_Items, and add `storageExpansionsUsed` to `CityState`
    - Add migration `0140_mayors_pass_store.sql`
    - Keep the free track completable without purchase and use no payment provider
    - _Requirements: 15.1, 15.2, 15.4, 15.9, 16.1, 16.4, 16.5, 17.2, 17.5, 17.7, 17.8_

  - [x] 17.2 Add server modules and routes
    - Add `lib/server/mayorsPass.ts` and `lib/server/store.ts`
    - Add `GET /api/mayors-pass`, `POST /api/mayors-pass/claim`, `POST /api/mayors-pass/purchase`, `GET /api/store`, `POST /api/store/purchase`, `POST /api/store/exchange`, and routes for keyed rewards, storage expansion and land expansion
    - Write purchases and exchanges with ledger entries in one transaction
    - Stop new claims at season end while keeping granted content, and credit Regional_Currency only to the earning region
    - _Requirements: 15.3, 15.5, 15.6, 15.7, 16.2, 16.3, 16.6, 16.7, 16.8, 17.3, 17.4, 17.6, 17.8, 17.9_

  - [x] 17.3 Write property tests for Mayor's Pass
    - **Property 47: Pass tier is a monotonic function of points, and the Free track needs no purchase**
    - **Property 48: Pass claim gating is purchase- and idempotence-correct**
    - **Property 49: Season end preserves granted content but blocks new claims**
    - **Validates: Requirements 15.2, 15.3, 15.5, 15.6, 15.7, 15.9**

  - [x] 17.4 Write property tests for keys and expansion items
    - **Property 50: Keyed reward spend is an all-or-nothing key transition**
    - **Property 51: Storage expansion is additive and item-consuming**
    - **Property 52: Land expansion requires adjacency to an unlocked Plot**
    - **Validates: Requirements 16.2, 16.3, 16.6, 16.7, 16.8**

  - [x] 17.5 Write property tests for the store and regional currency
    - **Property 53: Store purchase is an atomic, ledgered balance transition**
    - **Property 54: Regional currency credit is isolated per region**
    - **Property 55: Regional currency exchange respects rate and daily limit**
    - **Property 56: Ledger entries conserve balance changes**
    - **Validates: Requirements 17.3, 17.4, 17.6, 17.8, 17.9**

  - [x] 17.6 Add the client panels
    - Add the Mayor's Pass, Store and exchange methods to `lib/client/api.ts`
    - Create `components/mayors-pass-panel.tsx` (parallel tracks with claimed, claimable and locked states), `components/premium-store-panel.tsx` (keys, storage, land, passes and bundles, all labelled "Simulated") and the Special_Item inventory view with counts, descriptions and use controls, then mount them in `components/game-app.tsx`
    - Add an audit check that no payment provider, card data or payment tokens exist in the code
    - _Requirements: 15.8, 16.9, 17.1, 17.2, 17.5_

- [x] 18. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## P2: Visual and simulation parity (Requirements 18 to 22)

- [x] 19. Expand the catalogue and residential evolution
  - [x] 19.1 Grow the catalogue in `lib/game/config.ts`
    - Add original buildings and products to reach at least 40 factory, store and crafting types and 60 materials and products
    - Define cost, build time, inputs, outputs and unlock level for each entry
    - _Requirements: 18.1, 18.2, 18.6_

  - [x] 19.2 Write property tests for the catalogue
    - **Property 57: Every catalogue entry is fully specified**
    - **Property 60: Recipe referential integrity**
    - **Validates: Requirements 18.2, 18.8**

  - [x] 19.3 Add Procedural_Models and Evolution_Stages
    - Generate every catalogue building as a Procedural_Model in `components/city-scene-3d.tsx` from code parameters
    - Add at least 3 variants per residential type and at least 4 Evolution_Stages per residential type tied to upgrade level
    - Use no imported EA mesh, texture, icon, sound or text
    - _Requirements: 18.3, 18.4, 18.5, 18.6_

  - [x] 19.4 Write property tests for models and evolution
    - **Property 58: Residential evolution stage is a monotonic function of level**
    - **Property 59: Every catalogue building type renders without error**
    - **Validates: Requirements 18.5, 18.7**

- [x] 20. Replace aggregate traffic with Vehicles and Routes
  - [x] 20.1 Add `lib/game/vehicles.ts`
    - Create Vehicles with lowest-cost Routes (length plus congestion penalty), reroute only to strictly cheaper alternatives, record unreachable-destination Complaints, cap the Vehicle count and scale trips
    - Make simulation deterministic from City state, elapsed time and seed, and make Routes use only connected road segments
    - Add the cap and tuning values to `lib/game/config.ts`
    - _Requirements: 19.1, 19.2, 19.3, 19.4, 19.6, 19.8, 19.9, 19.10_

  - [x] 20.2 Write property tests for vehicles
    - **Property 61: Vehicle routing is cost-minimal**
    - **Property 62: Rerouting only happens when strictly cheaper**
    - **Property 63: Disconnected destinations record a Complaint**
    - **Property 64: Vehicle count never exceeds the configured cap**
    - **Property 65: Vehicle simulation is deterministic**
    - **Property 66: Routes use only connected road segments**
    - **Validates: Requirements 19.2, 19.3, 19.4, 19.6, 19.8, 19.9, 19.10**

  - [x] 20.3 Render Vehicles and the congestion overlay
    - Switch consumers of `lib/game/traffic.ts` to the new module and retire the aggregate model
    - Render Vehicles moving along Routes at a Congestion-dependent speed, and add a heat overlay with at least three colour levels
    - _Requirements: 19.1, 19.5, 19.7_

- [x] 21. Implement Streetcars, intersections and road upgrades
  - [x] 21.1 Add `lib/game/streetcars.ts` and road upgrades
    - Add Streetcar_Stops and Streetcar_Line pieces, a Streetcar that runs between at least two stops, and the road-demand reduction factor from config
    - Add road upgrades that raise capacity to the next type for a cost and reject upgrades at the highest type
    - _Requirements: 20.1, 20.2, 20.3, 20.5, 20.6_

  - [x] 21.2 Write property tests for streetcars and road upgrades
    - **Property 67: An active Streetcar_Line runs a Streetcar between its stops**
    - **Property 68: Streetcar service reduces served zones' road demand**
    - **Property 70: Road upgrade is a capacity-and-cost transition bounded by the top tier**
    - **Validates: Requirements 20.2, 20.3, 20.5, 20.6**

  - [x] 21.3 Render streetcars, intersections and upgraded roads
    - Add placement controls for stops and lines and render moving Streetcars in `components/city-scene-3d.tsx`
    - Render Intersections as end, corner, T or cross and update the road mesh and adjacent Intersections in the same frame on upgrade
    - _Requirements: 20.1, 20.2, 20.4, 20.7_

  - [x] 21.4 Write property test for intersection shapes
    - **Property 69: Intersection shape matches connected direction count**
    - **Validates: Requirements 20.4**

- [x] 22. Complete mobile, touch and visual effects
  - [x] 22.1 Implement the Compact_Layout and touch input
    - Add the bottom navigation and full-screen panels below 768 px, and the desktop side-panel layout at 1024 px and wider
    - Support one-finger pan, two-finger pinch and tap select, tap-to-place with confirm and cancel, 44 by 44 px minimum controls, no hover or keyboard dependence, orientation re-layout within 500 ms keeping selection, and no horizontal scroll from 320 to 1920 px
    - _Requirements: 21.1, 21.2, 21.3, 21.4, 21.5, 21.6, 21.7, 21.8_

  - [x] 22.2 Implement the Visual_Effect system
    - Add effects for production completion (0.5 to 2 seconds), construction scaffolding, upgrade completion and HUD trade changes
    - Add static indicators for reduced motion, a 30-effect cap that drops the lowest priority, and exactly-once resource disposal
    - _Requirements: 22.1, 22.2, 22.3, 22.4, 22.5, 22.6, 22.7_

  - [x] 22.3 Write property tests for effects
    - **Property 72: Reduced motion replaces animated effects with static indicators**
    - **Property 73: Effect queue enforces its cap by priority**
    - **Property 74: Every completed effect disposes its resources exactly once**
    - **Validates: Requirements 22.5, 22.6, 22.7**

- [x] 23. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## P3: Verification (Requirements 23 to 28)

- [x] 24. Reconcile the test suite
  - [x] 24.1 Add the Test_Manifest tooling
    - Create `scripts/test-manifest.mjs` to list every `*.test.ts` and `*.test.tsx` file
    - Wrap the test command to diff executed files against the manifest, fail with the missing files, and print executed and skipped file and test counts
    - Separate PostgreSQL-backed projects from pure projects in `vitest.config.mjs` and run both in CI
    - Find the cause of 72 reported files versus 142 on disk, fix it where it is a configuration change, and record each excluded file with a reason in a document
    - _Requirements: 23.1, 23.2, 23.3, 23.4, 23.5, 23.6, 23.7_

  - [x] 24.2 Write property test for manifest reconciliation
    - **Property 75: Test_Manifest mismatches are detected and reported**
    - **Validates: Requirements 23.4**

- [x] 25. Add concurrency tests
  - [x] 25.1 Write order concurrency tests
    - **Property 76: Concurrent order conservation**
    - **Property 77: Matching price and time priority hold under concurrency**
    - Submit at least 50 concurrent Orders against one item with `Promise.all`
    - **Validates: Requirements 25.1, 25.2, 25.3, 25.4**

  - [x] 25.2 Write Contract and Crate concurrency tests
    - **Property 78: Exactly one concurrent terminal Contract action succeeds**
    - **Property 79: Exactly one concurrent Crate load succeeds**
    - **Validates: Requirements 25.5, 25.6**

- [x] 26. Verify offline progression and cross-device saves
  - [x] 26.1 Verify and fix settlement and version handling
    - Confirm each City settles up to the offline cap from its own `lastSettledAt`
    - Confirm both devices read the same state and that a stale `cityVersion` returns `version_conflict`, with the client reloading the latest state
    - Fix any gap found in `lib/server/pipeline.ts` or the settlement code
    - _Requirements: 26.1, 26.3, 26.4_

  - [x] 26.2 Write property tests for settlement and saves
    - **Property 80: Offline settlement respects the per-city cap**
    - **Property 81: Settlement is confluent**
    - **Property 82: Repeated reads without an intervening write are consistent**
    - **Property 83: Optimistic concurrency rejects the losing concurrent write**
    - **Property 84: Save round-trip is lossless**
    - **Validates: Requirements 26.1, 26.2, 26.3, 26.4, 26.6**

- [x] 27. Add browser tests
  - [x] 27.1 Set up Playwright
    - Add configuration for a production build, a disposable database, two-account and two-context fixtures, desktop (1440x900) and mobile (390x844) projects, touch support and failure screenshots
    - _Requirements: 24.1, 27.1, 27.2, 27.5_

  - [x] 27.2 Write P0 workflow browser tests
    - Cover a two-account Marketplace trade, Contract accept and decline with Escrow release, the Friend flow (search, request, accept, visit, gift, remove), Visit_Mode render with disabled build actions, and a City Wars match, attack, Disaster_Card and settlement
    - _Requirements: 24.1, 24.2, 24.3, 24.4, 24.5_

  - [x] 27.3 Write P1 workflow browser tests
    - Cover Satellite_City founding and production, Cargo_Ship loading, Design_Challenge claiming, Mayors_Pass claiming and Premium_Store purchase
    - _Requirements: 24.6_

  - [x] 27.4 Write cross-device and layout browser tests
    - **Property 71: No horizontal overflow across the supported viewport range**
    - Assert no horizontal scroll at 320, 390, 768, 1024 and 1440 px, panel usability for Marketplace, Contracts, Friends, Visit_Mode and City_Wars on both layouts, touch tap, drag and pinch, and visibility on device B of an action from device A after refresh
    - **Validates: Requirements 21.8, 26.5, 27.1, 27.2, 27.3, 27.4, 27.5**

- [x] 28. Verify build, deployment and migrations
  - [x] 28.1 Harden health, config and migration handling
    - Make `/api/health` succeed only when the database is reachable and the schema version is current
    - Make `lib/server/migrate.ts` roll back a failing migration and report the failing step
    - Add a production startup check in `lib/server/config.ts` that refuses to start when a required variable is missing, and add a documented `.env.example`
    - Confirm production has no demo accounts or shortcuts
    - _Requirements: 28.1, 28.4, 28.6, 28.7, 28.8_

  - [x] 28.2 Write migration and smoke tests
    - Apply all migrations to an empty database and to a previous-release snapshot with no row loss, test the failing-migration rollback fixture, and run a post-build smoke test (register, one action per major panel, read `/api/health`)
    - _Requirements: 28.2, 28.3, 28.5, 28.6_

- [x] 29. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 30. Close follow-up gaps
  - [x] 30.1 Raise housing evolution to 4 reachable Evolution_Stages
    - Make `HOUSING_UPGRADES.maxLevel` reach all 4 stages in `lib/game/config.ts`, either by adding level 4 `costScale` and `timeScale` values or by mapping levels to stages with `evolutionStage(level, maxLevel)`
    - Update `lib/game/models.ts` and the existing tests so stage 3 is reachable in play
    - Update the test for Property 58 to assert that stage 3 is reachable
    - _Requirements: 18.5_

  - [x] 30.2 Enforce Design_Challenge reward building grants on the server
    - In `lib/game/engine.ts` and the server action path, reject placing any `designReward` building (`deco_*`, `bp_*`) that the account has not been granted through claimed reward-track rewards
    - Add property tests and database tests that cover both rejection of ungranted buildings and acceptance of granted buildings
    - _Requirements: 14.5, 14.6_

  - [x] 30.3 Enrich the Friends list and add Visit
    - Extend `FriendEntryView` and the server friend list with `cityId`, `level`, `population` and `lastActiveAt`
    - Add the matching fields to `lib/client/api.ts`
    - Add a Visit button and these stats to `components/friends-panel.tsx`, entering Visit_Mode through the existing visit flow
    - Add tests for the server friend list fields and the Visit action
    - _Requirements: 4.3, 4.4, 5.1_

  - [x] 30.4 Show real Contract counterparty names
    - Add proposer and recipient usernames to `ContractView` in `lib/server/contracts.ts` by joining the accounts table
    - Update the types in `lib/client/api.ts`
    - Update `components/contracts-panel.tsx` to show these usernames instead of "Player <id prefix>"
    - Add tests for the server view and the panel
    - _Requirements: 3.4_

  - [x] 30.5 Make order placement idempotent on the server
    - Thread `idempotencyKey` through `placeOrder` in `lib/server/market.ts` and `app/api/market/orders/route.ts`
    - Call `checkReplay` before mutating work and `recordApplied` in the same transaction
    - Map key reuse with different content to `400 invalid_request`
    - Add database property tests showing that the same key returns the first result with no double fill
    - _Requirements: 1.8_

  - [x] 30.6 Centralize tunable design values
    - Move the invented values into one documented module, `lib/game/tuning.ts`: regional `populationMilestone` values, Port timings and skip pricing, streetcar values, attack, disaster and monster tuning, and Mayor's Pass prices
    - Re-export them from the existing config consumers without any behavior change
    - Add a document that lists each value, its meaning and its default
    - Add a test that guards the default values
    - _Requirements: 10.5, 13.8, 15.1, 20.3_

  - [x] 30.7 Align Visual_Effect positions with isometric buildings
    - Project building tile coordinates through the 3D scene camera into screen space, or render effects inside the three.js scene, so `components/visual-effects.tsx` places effects over the actual building
    - Keep the reduced-motion behavior
    - Add a pure projection helper with property tests
    - _Requirements: 22.1, 22.2, 22.3, 22.4, 22.5_

  - [x] 30.8 Checkpoint - Ensure all tests pass
    - Ensure all tests pass, including `tsc`, unit tests, database tests and Playwright, and ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP.
- Each task references specific requirements for traceability.
- Checkpoints ensure incremental validation.
- Property tests validate the universal correctness properties from the design.
- Unit tests and static audits for the example-based criteria in the design's testing strategy can be added alongside the tasks that implement them.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.3", "2.1", "2.2"] },
    { "id": 2, "tasks": ["2.3", "2.4", "2.5"] },
    { "id": 3, "tasks": ["4.1", "9.1"] },
    { "id": 4, "tasks": ["4.2", "5.1", "9.2", "9.3"] },
    { "id": 5, "tasks": ["5.2", "6.1", "9.4", "9.5"] },
    { "id": 6, "tasks": ["7.1", "9.6", "9.7"] },
    { "id": 7, "tasks": ["7.2", "9.8", "9.9"] },
    { "id": 8, "tasks": ["9.10", "11.1"] },
    { "id": 9, "tasks": ["11.2", "12.1"] },
    { "id": 10, "tasks": ["11.3", "11.4", "12.2", "13.1"] },
    { "id": 11, "tasks": ["12.3", "13.2", "15.1"] },
    { "id": 12, "tasks": ["13.3", "15.2", "16.1"] },
    { "id": 13, "tasks": ["15.3", "15.4", "16.2"] },
    { "id": 14, "tasks": ["16.3", "16.4", "17.1"] },
    { "id": 15, "tasks": ["17.2", "19.1"] },
    { "id": 16, "tasks": ["17.3", "17.4", "17.5", "17.6", "19.2", "19.3", "20.1"] },
    { "id": 17, "tasks": ["19.4", "20.2", "20.3", "21.1"] },
    { "id": 18, "tasks": ["21.2", "21.3"] },
    { "id": 19, "tasks": ["21.4", "22.1"] },
    { "id": 20, "tasks": ["22.2", "24.1"] },
    { "id": 21, "tasks": ["22.3", "24.2", "25.1", "25.2", "26.1"] },
    { "id": 22, "tasks": ["26.2", "27.1", "28.1"] },
    { "id": 23, "tasks": ["27.2", "27.3", "27.4", "28.2"] },
    { "id": 24, "tasks": ["30.1", "30.2", "30.3", "30.5", "30.7"] },
    { "id": 25, "tasks": ["30.4", "30.6"] }
  ]
}
```
