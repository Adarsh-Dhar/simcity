# Implementation Plan: SimCity BuildIt Parity

## Overview

The implementation language is TypeScript, as in the design. The plan extends the existing pure-function engine (`lib/game/engine.ts`), config (`lib/game/config.ts`), coverage module (`lib/game/coverage.ts`), persistence (`lib/accounts.ts`) and UI (`components/`). Foundations (types, config, test helpers) come first. Then each mechanic is added as an engine action with its settle hooks, and the UI is wired last. Every new action follows the existing pattern: validate first, then return `fail(err(...))` or the new state, with `duplicateAction`/`withIdempotencyKey` for idempotency.

Property tests (fast-check, minimum 100 runs) each live in their own file, `lib/game/__tests__/property-<N>.test.ts`, tagged `// Feature: simcity-buildit-parity, Property N: <title>`. Separate files let property tasks run in parallel.

## Tasks

- [x] 1. Foundations: types, config tables, test tooling
  - [x] 1.1 Add shared types, config tables and the fast-check dev dependency
    - Run `pnpm add -D fast-check`
    - In `lib/game/types.ts`: add `MaterialId`, `ItemId`, `SpecialItemId`, `BuildingPlan`, `BuildingPlanStage`, `Complaint`, `TradeListing`, `TradeOffer`, `AchievementProgress`, `EventInstance`, `TrafficState`; extend `CityState` (`simoleons`, `cityCash`, `schemaVersion`, `specialItems`, `unlockedPlots`, `tradeListings`, `tradeReturnQueue`, `globalOffers`, `globalOffersRefreshedAt`, `achievements`, `event`, `lastEventEndedAt`, `population`), `Building` (`plan`, `residents`, `abandoned`, `complaints`, `activeRecipeId`, `suspended`, `factoryUpgradeLevel`) and `ProductionJob` (`recipeId`)
    - Extend the error code union with `locked`, `slots_full`, `storage_full`, `already_settled`, `insufficient_input`, `occupied`, `not_found` where missing
    - In `lib/game/config.ts`: add `PLOTS`, `RESIDENTIAL_TIERS`, `FACTORY_RECIPES`, `ITEM_RECIPES`, `SERVICE_NETWORKS`, `SERVICE_PENALTIES`, `SPECIALIZATIONS`, `SPECIALIZATION_CAPS`, `COMPLAINT_TYPES`, `ABANDONMENT`, `TRAFFIC`, `ROAD_TYPES`, `SPECIAL_ITEMS`, `ACHIEVEMENTS`, `EVENT_TEMPLATES`, extended `OBJECTIVE_TEMPLATES`, currency cap, max level, trade settings. Every entry defines its `unlockLevel` or threshold.
    - _Requirements: 1.8, 2.11, 3.1, 3.2, 4.1, 6.1, 7.1, 7.6, 8.3, 10.2, 11.12, 12.1, 12.7, 14.4, 14.5, 15.1, 15.2, 16.1, 18.4_

  - [x] 1.2 Create fast-check arbitraries and city fixtures
    - Create `lib/game/test-utils.ts` with arbitraries for cities (a fold of random valid actions over `createInitialCity`), inventories, plots, placements, listings and timestamps
    - _Requirements: 18.5_

- [x] 2. Currencies, inventory and storage
  - [x] 2.1 Implement currency, inventory and speed-up helpers in `engine.ts`
    - `addCurrency` (cap at 999,999,999, Ledger records the amount actually credited), rename `coins` to `simoleons`, add `cityCash`
    - `specialItems` map with per-type caps, excluded from storage
    - `storageCapacity(city)` and `tryAddToInventory` as the single `storage_full` enforcement point
    - `discardItem` and `spendCityCashSpeedup`
    - _Requirements: 5.1, 5.2, 5.3, 5.5, 5.6, 5.7, 5.9, 12.1, 12.2, 12.3, 12.5, 12.6, 12.8, 12.10_

  - [x] 2.2 Write property test for warehouse capacity
    - **Property 13: Warehouse capacity increases by exactly the configured amount**
    - **Validates: Requirements 5.3**

  - [x] 2.3 Write property test for discard
    - **Property 14: Discard is a bounded, validated inventory reduction**
    - **Validates: Requirements 5.5, 5.6**

  - [x] 2.4 Write property test for currency awards
    - **Property 37: Currency awards credit exactly the configured amount, clamped at the cap, with a matching Ledger entry**
    - **Validates: Requirements 12.2, 12.3**

  - [x] 2.5 Write property test for City_Cash speed-up
    - **Property 38: City_Cash speed-up finishes a timer and deducts its exact cost**
    - **Validates: Requirements 12.5, 12.6**

  - [x] 2.6 Write property test for Special_Item caps
    - **Property 39: Special_Item awards are capped at the configured maximum held quantity**
    - **Validates: Requirements 12.8**

- [x] 3. Plots and expansion
  - [x] 3.1 Implement plots and expansion
    - Create `lib/game/plots.ts` (`plotIdForTile`, `isPlotUnlocked`, `adjacentUnlockedPlot`)
    - Seed 9 central plots in `createInitialCity`
    - Reject placement and move on locked plots in `validatePlacement`/`validateMove` with `locked`
    - Add `expandPlot` (edge adjacency, Special_Item deduction, missing-item report, Ledger entries)
    - _Requirements: 1.1, 1.2, 1.4, 1.5, 1.6, 1.7, 1.9_

  - [x] 3.2 Write property test for plot-locked placement
    - **Property 1: Placement respects locked plots**
    - **Validates: Requirements 1.2**

  - [x] 3.3 Write property test for plot expansion
    - **Property 2: Plot expansion is a correct, idempotent-on-rejection resource exchange**
    - **Validates: Requirements 1.4, 1.5, 1.6, 1.7**

- [x] 4. Road drawing, upgrading and bulldozing
  - [x] 4.1 Implement road actions
    - `planRoadPath` (pure preview, Manhattan routing, blocked flags, total cost)
    - `placeRoadPath` (atomic, one Ledger entry), `upgradeRoad`, `bulldozeRoadPath`, `bulldozeBuilding` (refund floored)
    - Recompute connectivity after removal
    - Read costs and refunds from `ROAD_TYPES`
    - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.5, 11.6, 11.7, 11.8, 11.9, 11.10, 11.11, 11.12, 11.14, 11.16_

  - [x] 4.2 Write property test for road path planning
    - **Property 31: Road path planning produces a single connected, non-repeating sequence**
    - **Validates: Requirements 11.16**

  - [x] 4.3 Write property test for road path placement
    - **Property 32: Road path placement is an atomic, validated transaction**
    - **Validates: Requirements 11.2, 11.3, 11.4, 11.5**

  - [x] 4.4 Write property test for road upgrades
    - **Property 33: Road upgrade gating and transition**
    - **Validates: Requirements 11.7, 11.8, 11.9**

  - [x] 4.5 Write property test for bulldoze refunds
    - **Property 34: Bulldoze refunds are an exact fraction of cost, floored**
    - **Validates: Requirements 11.10, 11.14**

  - [x] 4.6 Write property test for connectivity after road removal
    - **Property 35: Connectivity is recomputed correctly after road removal**
    - **Validates: Requirements 11.11**

- [x] 5. Residential zones and Building Plans
  - [x] 5.1 Implement Building Plans, material delivery and residential tax
    - Housing `placeBuilding` creates a `BuildingPlan` from `RESIDENTIAL_TIERS`
    - `deliverMaterial` with `insufficient_input` and `invalid_state` rejections
    - `settle`: start stage timer when delivered equals required, advance stages, complete zone and add Resident capacity once
    - Pause and resume a timer on connectivity loss using retained `remainingMs`
    - Tax accrual: `floor(taxPerResidentPerHour * residents * tierMultiplier * hours)`
    - _Requirements: 2.1, 2.3, 2.4, 2.5, 2.6, 2.7, 2.10, 2.11, 2.12, 2.13_

  - [x] 5.2 Implement `requestResidentialUpgrade`
    - New plan for the next tier while keeping current capacity and tax; `invalid_state` at max tier, `locked` below unlock level
    - _Requirements: 2.8, 2.9_

  - [x] 5.3 Write property test for plan creation and stage progression
    - **Property 3: Building Plan creation and stage progression**
    - **Validates: Requirements 2.1, 2.4, 2.5, 2.6**

  - [x] 5.4 Write property test for material delivery
    - **Property 4: Material delivery is a bounded, validated transfer**
    - **Validates: Requirements 2.3, 2.7**

  - [x] 5.5 Write property test for residential upgrade gating
    - **Property 5: Residential upgrade gating and continuity**
    - **Validates: Requirements 2.8, 2.9**

  - [x] 5.6 Write property test for residential tax accrual
    - **Property 6: Residential tax accrual is proportional and associative over settle windows**
    - **Validates: Requirements 2.10, 18.3**

  - [x] 5.7 Write property test for disconnect/reconnect timers
    - **Property 7: Disconnection pauses and reconnection resumes a Building_Plan timer without losing or gaining work**
    - **Validates: Requirements 2.12, 2.13**

- [x] 6. Raw factories and commercial crafting
  - [x] 6.1 Implement Raw_Factory jobs
    - `startFactoryJob`, `collectFactoryJob`, `cancelFactoryJob` reusing `ProductionJob` with a `recipeId`
    - Generalize the `settle` job loop, with offline cap from `SIMULATION.settleCapHours`
    - Upgrade levels apply to jobs started after the upgrade
    - _Requirements: 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10, 3.11, 3.12_

  - [x] 6.2 Implement Commercial_Building crafting and sales
    - `startCraftJob`, `collectCraftJob`, `cancelCraftJob` (refund `floor(input * JOBS.cancelRefundFraction)`, no XP)
    - Sales income only when Population in the customer radius is above zero, with Ledger entries per batch
    - _Requirements: 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 4.9, 4.10, 4.11, 4.12_

  - [x] 6.3 Write property test for job start and collect
    - **Property 8: Factory and craft job lifecycle (start → collect/cancel)**
    - **Validates: Requirements 3.3, 3.4, 3.5, 3.7, 3.8, 3.9, 4.2, 4.3, 4.4, 4.5, 4.7, 4.8**

  - [x] 6.4 Write property test for job cancellation
    - **Property 9: Job cancellation refunds exactly the configured fraction**
    - **Validates: Requirements 3.10, 4.9**

  - [x] 6.5 Write property test for factory upgrades
    - **Property 10: Factory upgrades apply only to jobs started after the upgrade**
    - **Validates: Requirements 3.12**

  - [x] 6.6 Write property test for commercial sales gating
    - **Property 11: Commercial sales income is gated by in-radius Population**
    - **Validates: Requirements 4.11, 4.12**

- [x] 7. Service networks
  - [x] 7.1 Extend coverage with sewage, garbage and transport, penalties and maintenance
    - Add the three kinds to `NET_KINDS` in `coverage.ts`, with demand keyed to Residential_Zone capacity
    - Allocation by ascending distance, ties by id; unserved marking and re-serving
    - Tax and happiness penalties from `SERVICE_PENALTIES`
    - Hourly maintenance deduction with Ledger entries; `suspended` flag set and cleared, excluded from coverage while suspended
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.10, 6.11, 6.12_

  - [x] 7.2 Write property test for allocation
    - **Property 15: Service network capacity allocation is deterministic, distance-ordered, and capacity-respecting**
    - **Validates: Requirements 6.3, 6.4, 6.5**

  - [x] 7.3 Write property test for unserved penalties
    - **Property 16: Unserved sewage/garbage penalties are applied consistently**
    - **Validates: Requirements 6.6**

  - [x] 7.4 Write property test for maintenance and suspension
    - **Property 17: Service building maintenance deduction and suspension round-trip**
    - **Validates: Requirements 6.10, 6.11, 6.12**

- [x] 8. Traffic, complaints and abandonment
  - [x] 8.1 Implement traffic
    - Create `lib/game/traffic.ts` with `computeTraffic`, run once per settle segment
    - Congested if and only if load is strictly greater than capacity; empty-road edge case
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.7, 10.10, 10.11_

  - [x] 8.2 Implement complaints and abandonment
    - Create `lib/game/complaints.ts` (`evaluateNeeds`), diff complaints per settle step, create and clear them, including high-traffic complaints from congested adjacent segments
    - Happy-resident tax multiplier; keep all Complaints regardless of the display cap
    - Abandonment after the grace period, with the offline cap; restoration; Population excludes abandoned zones and is recomputed in the same settle pass
    - _Requirements: 8.1, 8.2, 8.3, 8.7, 8.8, 8.9, 8.10, 9.1, 9.2, 9.3, 9.6, 9.7, 9.8, 10.5, 10.6_

  - [x] 8.3 Write property test for traffic and congestion
    - **Property 29: Traffic load is non-negative and congestion is a pure function of load and capacity**
    - **Validates: Requirements 10.1, 10.3, 10.4, 10.10**

  - [x] 8.4 Write property test for high-traffic complaints
    - **Property 30: High-traffic complaints track congestion state**
    - **Validates: Requirements 10.5, 10.6**

  - [x] 8.5 Write property test for complaint lifecycle
    - **Property 23: Complaint lifecycle tracks unmet needs**
    - **Validates: Requirements 8.2, 8.7**

  - [x] 8.6 Write property test for the happy-resident bonus
    - **Property 24: Zero-complaint zones receive the happy-resident tax bonus**
    - **Validates: Requirements 8.8**

  - [x] 8.7 Write property test for complaint retention
    - **Property 25: The Engine retains every Complaint regardless of display cap**
    - **Validates: Requirements 8.9**

  - [x] 8.8 Write property test for abandonment and restoration
    - **Property 26: Abandonment and restoration are inverse transitions driven by Complaint duration**
    - **Validates: Requirements 9.1, 9.2, 9.3**

  - [x] 8.9 Write property test for offline grace accrual
    - **Property 27: Offline grace-period accrual is capped like other offline settlement**
    - **Validates: Requirements 9.6**

  - [x] 8.10 Write property test for Population
    - **Property 28: Population excludes abandoned Residents**
    - **Validates: Requirements 9.7**

- [x] 9. Specializations
  - [x] 9.1 Implement specializations
    - Create `lib/game/specializations.ts` and hook into `placeBuilding` (Population unlock, level, affordability gating)
    - Operational check (complete, connected, not suspended), radius-based happiness and tax bonuses, once-per-building Population capacity bonus
    - Additive stacking capped by `SPECIALIZATION_CAPS`
    - Transportation traffic reduction floored at zero
    - _Requirements: 7.2, 7.3, 7.4, 7.5, 7.7, 7.8, 7.9, 7.10, 7.11_

  - [x] 9.2 Write property test for specialization unlock
    - **Property 18: Specialization unlock is a monotonic function of Population**
    - **Validates: Requirements 7.2**

  - [x] 9.3 Write property test for placement gating
    - **Property 19: Specialization building placement gating**
    - **Validates: Requirements 7.3, 7.4, 7.5**

  - [x] 9.4 Write property test for bonus application
    - **Property 20: Specialization bonuses apply only when operational and in range**
    - **Validates: Requirements 7.7, 7.8, 7.9**

  - [x] 9.5 Write property test for bonus stacking
    - **Property 21: Same-type specialization bonuses stack additively up to a cap**
    - **Validates: Requirements 7.10**

  - [x] 9.6 Write property test for traffic reduction
    - **Property 22: Transportation traffic reduction is bounded below by zero**
    - **Validates: Requirements 7.11**

- [x] 10. Trade Depot and Global Trade HQ
  - [x] 10.1 Implement trade
    - Create `lib/game/trade.ts`: `createListing`, `collectListingProceeds`, `cancelListing`, `buyGlobalOffer`
    - Simulated purchases in settle using `MARKET` and `MARKET_REFERENCE_PRICES`, with fee `floor(sale * (1 - sellFeeFraction))`
    - Expiry to the Inventory or return queue; offer refresh once per elapsed interval
    - `market_trade` Ledger entries
    - _Requirements: 13.1, 13.2, 13.3, 13.4, 13.5, 13.6, 13.7, 13.8, 13.9, 13.10, 13.11, 13.12, 13.13, 13.14, 13.15, 13.16, 13.17, 13.18, 13.19_

  - [x] 10.2 Write property test for listing creation
    - **Property 41: Trade_Listing creation validates price band, quantity, and slot availability**
    - **Validates: Requirements 13.2, 13.3, 13.4, 13.5**

  - [x] 10.3 Write property test for simulated purchases
    - **Property 42: Simulated listing purchases follow the price-rate curve and conserve accounting**
    - **Validates: Requirements 13.6, 13.7**

  - [x] 10.4 Write property test for proceeds, cancel and expiry
    - **Property 43: Proceeds collection and listing cancellation/expiry round-trip correctly**
    - **Validates: Requirements 13.8, 13.9, 13.10, 13.11, 13.12**

  - [x] 10.5 Write property test for offer refresh
    - **Property 44: Global_Trade_HQ offers refresh exactly once per elapsed interval**
    - **Validates: Requirements 13.14**

  - [x] 10.6 Write property test for offer purchases
    - **Property 45: Global_Trade_HQ offer purchase validates affordability, storage, and offer validity**
    - **Validates: Requirements 13.15, 13.16, 13.17, 13.18**

  - [x] 10.7 Write property test for trade quantity conservation
    - **Property 46: Trade quantity is conserved across every trade operation**
    - **Validates: Requirements 13.19**

- [x] 11. Progression, achievements and events
  - [x] 11.1 Extend progression
    - Multi-level XP crossing with surplus carry, `maxLevel` cap, each level reward granted once
    - New objective kinds (`deliver_material`, `craft_item`, `complete_trade`, `unlock_plot`)
    - `already_settled` on repeat claims; reroll limit rejection with `invalid_state`
    - Generic `locked` rejection on level-gated actions
    - _Requirements: 14.1, 14.2, 14.3, 14.7, 14.8, 14.9, 14.10, 14.11, 14.12_

  - [x] 11.2 Implement achievements
    - Create `lib/game/achievements.ts` with `bumpAchievement` (monotonic, multi-tier crossing) and `claimAchievementTier`
    - Call it at the same sites as `bumpObjective`
    - _Requirements: 15.3, 15.4, 15.5, 15.6, 15.7, 15.8, 15.10_

  - [x] 11.3 Implement events
    - Create `lib/game/events.ts` with deterministic `currentEventWindow`, `bumpEventTask`, `claimEventReward`
    - Settle hooks: open and close windows, expire tasks, forfeit unclaimed rewards at the next start
    - _Requirements: 16.2, 16.3, 16.4, 16.5, 16.6, 16.7, 16.8, 16.9, 16.12_

  - [x] 11.4 Write property test for leveling
    - **Property 47: Leveling carries surplus XP and grants each crossed level's reward exactly once**
    - **Validates: Requirements 14.1, 14.2, 14.3**

  - [x] 11.5 Write property test for rerolls
    - **Property 48: Objective reroll is gated by the daily limit and resets progress**
    - **Validates: Requirements 14.9, 14.10**

  - [x] 11.6 Write property test for objective claims
    - **Property 49: Objective claim is a single-use state transition**
    - **Validates: Requirements 14.12**

  - [x] 11.7 Write property test for achievement metrics
    - **Property 50: Achievement metrics are monotonic and never decrease**
    - **Validates: Requirements 15.3**

  - [x] 11.8 Write property test for tier readiness
    - **Property 51: Achievement tiers become ready exactly when crossed, including multi-tier jumps**
    - **Validates: Requirements 15.4**

  - [x] 11.9 Write property test for tier claims
    - **Property 52: Achievement tier claim is a validated, single-use state transition**
    - **Validates: Requirements 15.5, 15.6, 15.7, 15.8**

  - [x] 11.10 Write property test for the event lifecycle
    - **Property 53: Event lifecycle — single active instance, in-window task progress, claimable reward**
    - **Validates: Requirements 16.2, 16.3, 16.4**

  - [x] 11.11 Write property test for event reward claims
    - **Property 54: Event reward claim is a validated, single-use state transition**
    - **Validates: Requirements 16.5, 16.6, 16.7**

  - [x] 11.12 Write property test for event window close
    - **Property 55: Event window close expires unfinished tasks and preserves claimable rewards until forfeiture**
    - **Validates: Requirements 16.8, 16.9**

  - [x] 11.13 Write property test for event windows
    - **Property 56: Event windows are a deterministic function of template and timestamp**
    - **Validates: Requirements 16.12**

- [x] 12. Persistence and save migration
  - [x] 12.1 Implement the v4→v5 migration and save guards in `lib/accounts.ts`
    - Bump `SAVE_VERSION` to 5 and write `schemaVersion` into every saved city
    - `migrateCity`: `coins`→`simoleons` (invalid values reset to the starting value with a reset message), `cityCash`, `unlockedPlots`, housing upgrades to `BuildingPlan`, empty collections for new state
    - Newer-version guard leaves the save untouched; corrupt data is copied to a timestamped backup key; a migration error leaves the original save and loads nothing
    - Write retry once within 5 seconds, then an error message; debounced save within 2 seconds
    - `seedDemoFixtures` for `demo_account`
    - _Requirements: 1.9, 12.11, 12.12, 15.10, 17.1, 17.2, 17.3, 17.4, 17.5, 17.6, 17.7, 17.8, 17.10, 17.11_

  - [x] 12.2 Write property test for coins migration
    - **Property 40: Legacy `coins` save migration is correct for both valid and invalid values**
    - **Validates: Requirements 12.11, 12.12**

  - [x] 12.3 Write property test for migration preservation
    - **Property 57: Schema migration preserves all City data while upgrading the version**
    - **Validates: Requirements 17.3**

  - [x] 12.4 Write property test for newer-version saves
    - **Property 58: Saves from a newer schema version are never loaded or altered**
    - **Validates: Requirements 17.4**

  - [x] 12.5 Write property test for corrupt saves
    - **Property 59: Corrupt or invalid saves are backed up and replaced with a fresh City**
    - **Validates: Requirements 17.5**

  - [x] 12.6 Write property test for the schema version field
    - **Property 60: Every serialized City carries an integer schema version**
    - **Validates: Requirements 17.7**

  - [x] 12.7 Write property test for serialization round-trip
    - **Property 61: City serialization round-trips**
    - **Validates: Requirements 17.9**

- [x] 13. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 14. User interface
  - [x] 14.1 Create panel components
    - New files under `components/`: `inventory-panel.tsx`, `trade-depot-panel.tsx`, `global-trade-hq-panel.tsx`, `achievements-panel.tsx`, `events-panel.tsx`
    - Inventory shows "used / total"; Achievements lists metric, next threshold and tier states; Events shows name, a 1 s countdown, task progress, reward, and next start time when idle
    - _Requirements: 5.4, 15.9, 16.10, 16.11_

  - [x] 14.2 Render new mechanics in the 3D scene (`components/city-scene-3d.tsx`)
    - Locked plot overlays, Opinion_Bubble billboards (capped, oldest first, hidden when abandoned), abandoned-zone visual state, traffic vehicles with congested recoloring
    - Road tool drag preview with blocked tiles and the service coverage preview (100 ms budget)
    - _Requirements: 1.3, 6.9, 8.4, 8.9, 8.10, 9.5, 10.8, 11.1, 11.6, 19.10_

  - [x] 14.3 Wire menus, HUD and panels in `components/game-app.tsx`
    - Seven Build_Menu categories (each building under exactly one) with cost and lock state; Specialization groups with threshold and current Population
    - HUD with Simoleons, City_Cash, level, XP out of needed, Population, and the traffic toggle (200 ms)
    - Panels exclusive with each other (300 ms), with the placed-building gate for Trade_Depot and Global_Trade_HQ
    - Bulldoze confirmation prompt, road and upgrade tools, level-up unlock notice (1 s)
    - Toast on every error code within 300 ms naming the missing requirement
    - _Requirements: 1.3, 6.9, 7.12, 10.9, 11.13, 11.15, 12.9, 14.6, 14.7, 19.1, 19.2, 19.3, 19.4, 19.9_

  - [x] 14.4 Add the building info panel and responsive styling (`components/game-app.tsx`, `app/game.css`)
    - Info panel (300 ms): state, jobs or plan stages with required and delivered, available actions, per-network served/unserved pills, service load and range highlight
    - Opinion_Bubble tap message and Build_Menu category highlight; abandoned-zone complaint list
    - Timer countdown with speed-up button (disabled with cost when City_Cash is short)
    - Layouts under 768 px with no horizontal scroll and 44×44 px touch targets
    - _Requirements: 6.7, 6.8, 8.5, 8.6, 9.4, 19.5, 19.6, 19.7, 19.8, 19.11, 19.12_

  - [x] 14.5 Write unit tests for UI logic
    - Build_Menu category mapping, panel exclusivity and gating, speed-up button state
    - _Requirements: 19.1, 19.3, 19.4, 19.7_

- [x] 15. Cross-cutting engine properties and example tests
  - [x] 15.1 Write property test for inventory bounds
    - **Property 12: Inventory quantities stay within capacity bounds across any action sequence**
    - **Validates: Requirements 5.1, 5.2, 5.8**

  - [x] 15.2 Write property test for currency bounds
    - **Property 36: Currency balances stay within configured bounds**
    - **Validates: Requirements 12.1**

  - [x] 15.3 Write property test for input immutability
    - **Property 62: Action functions do not mutate their input City**
    - **Validates: Requirements 18.1, 18.7**

  - [x] 15.4 Write property test for settle idempotence
    - **Property 63: `settle` is idempotent at a fixed timestamp**
    - **Validates: Requirements 18.2**

  - [x] 15.5 Write property test for settle confluence
    - **Property 64: `settle` is confluent across intermediate timestamps**
    - **Validates: Requirements 18.3**

  - [x] 15.6 Write property test for idempotency keys
    - **Property 65: Idempotency keys suppress re-application of an action**
    - **Validates: Requirements 18.6**

  - [x] 15.7 Write property test for determinism
    - **Property 66: Engine calls are deterministic**
    - **Validates: Requirements 18.8**

  - [x] 15.8 Write config shape unit tests
    - `lib/game/config.test.ts`: plot cost ordering, tier fields, recipe ranges and counts, Item_Recipe outputs cover plan materials, service network completeness, road capacity ordering, achievements, event templates, unlock levels, starting storage covers starting inventory, 9 central plots, demo-account fixtures
    - _Requirements: 1.1, 1.8, 2.11, 3.1, 3.2, 4.1, 4.10, 5.9, 6.1, 7.1, 7.6, 8.3, 10.2, 11.12, 14.4, 14.5, 14.11, 15.1, 15.2, 16.1, 17.10_

  - [x] 15.9 Write integration tests for persistence and offline settle
    - Mocked `localStorage`: write retry then error, migration failure leaves the save untouched, offline factory gap respects the cap, daily objectives on a new day
    - _Requirements: 3.11, 14.8, 17.2, 17.6, 17.11_

- [x] 16. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP
- Each task references specific requirements for traceability
- Property tests live in `lib/game/__tests__/property-<N>.test.ts`, use fast-check with at least 100 runs, and carry the tag `// Feature: simcity-buildit-parity, Property N: <title>`
- Run tests with `pnpm test` (`vitest run`)

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2"] },
    { "id": 2, "tasks": ["2.1"] },
    { "id": 3, "tasks": ["3.1", "2.2", "2.3", "2.4", "2.5", "2.6"] },
    { "id": 4, "tasks": ["4.1", "3.2", "3.3"] },
    { "id": 5, "tasks": ["5.1", "4.2", "4.3", "4.4", "4.5", "4.6"] },
    { "id": 6, "tasks": ["5.2", "5.3", "5.4", "5.6", "5.7"] },
    { "id": 7, "tasks": ["6.1", "5.5"] },
    { "id": 8, "tasks": ["6.2", "6.5"] },
    { "id": 9, "tasks": ["7.1", "6.3", "6.4", "6.6"] },
    { "id": 10, "tasks": ["8.1", "7.2", "7.3", "7.4"] },
    { "id": 11, "tasks": ["8.2", "8.3"] },
    { "id": 12, "tasks": ["9.1", "8.4", "8.5", "8.6", "8.7", "8.8", "8.9", "8.10"] },
    { "id": 13, "tasks": ["10.1", "9.2", "9.3", "9.4", "9.5", "9.6"] },
    { "id": 14, "tasks": ["11.1", "10.2", "10.3", "10.4", "10.5", "10.6", "10.7"] },
    { "id": 15, "tasks": ["11.2", "11.4", "11.5", "11.6"] },
    { "id": 16, "tasks": ["11.3", "11.7", "11.8", "11.9"] },
    { "id": 17, "tasks": ["12.1", "11.10", "11.11", "11.12", "11.13"] },
    { "id": 18, "tasks": ["12.2", "12.3", "12.4", "12.5", "12.6", "12.7", "14.1", "14.2", "15.1", "15.2", "15.3", "15.4", "15.5", "15.6", "15.7", "15.8", "15.9"] },
    { "id": 19, "tasks": ["14.3"] },
    { "id": 20, "tasks": ["14.4"] },
    { "id": 21, "tasks": ["14.5"] }
  ]
}
```
