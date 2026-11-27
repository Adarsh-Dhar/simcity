
# Implementation Plan: BuildIt Mechanics Parity Rebuild

## Overview

Implementation language is TypeScript (the design uses TypeScript and `fast-check`). Work follows the order in the requirements: source audit, then mechanics (Requirements 2-16), then visual recreation (Requirements 17-25).

Conventions used by every task:
- Pure logic lives in `lib/game/<system>.ts`. Each system's numeric catalogue lives in `lib/game/<system>.catalogue.ts`, so the parity-sources test (task 1.2) can scan `lib/game/**/*.catalogue.ts` without further edits.
- Every new or changed constant gets one row in `docs/parity-sources.md`, marked `sourced` (URL and YYYY-MM-DD date) or `unsourced` (reason and placeholder rationale). Look up sources on the SimCity BuildIt wiki and community documentation. Do not invent values and label them sourced.
- Every superseded behavior gets a `docs/parity-changes.md` entry.
- New `CityState` fields are optional. Action_Functions return `ActionResult`, reject without mutating state, and use `duplicateAction` and `withIdempotencyKey` for idempotency.
- Property tests use `fast-check` with `numRuns: 100` or more, in files named `lib/game/<name>.property.test.ts`. Each carries the comment `// Feature: buildit-mechanics-parity-rebuild, Property N: <title>` above the test.
- Systems share `engine.ts`, `cityActions.ts`, `accounts.ts` and `types.ts`. To avoid edit conflicts, only tasks 1.3, 3.3, 4.2, 4.3, 7.3, 13.1 and 13.2 edit those files.

## Tasks

- [x] 1. Source audit and traceability foundation
  - [x] 1.1 Create the audit documents
    - Create `docs/parity-audit.md` with 13 sections (areas A to M), each stating its findings or "no findings".
    - Extend `docs/parity-sources.md` with rows for every invented value: train generation, capacity and cost, Vu radii, points, cooldowns and costs, Pass thresholds and season length, Contest counts and cap, Hot Spot costs and growth, Architect_Shop slots and rotation, VIP rate, Port shipments.
    - Create `docs/parity-changes.md` entries for each superseded behavior known so far.
    - Add an "unsourced values, grouped by area" section.
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.8, 1.9_
  - [x] 1.2 Add enforcement tests for parity sources
    - Extend `lib/game/parity-sources.test.ts` to scan `lib/game/config.ts` and `lib/game/**/*.catalogue.ts` and name each constant with no row.
    - Add `lib/game/parity-sources-shape.test.ts`: `sourced` rows need an `http(s)` URL and a YYYY-MM-DD date. `unsourced` rows need a reason and a placeholder rationale. Name each offending row.
    - Add `lib/game/parity-audit.test.ts`: 13 audit sections exist, each unsourced row is listed under its area, empty areas say "none".
    - _Requirements: 1.6, 1.7, 1.9, 1.10_
  - [x] 1.3 Add optional CityState fields and bump the save version
    - In `lib/game/types.ts` add the optional fields from the design's Data Models: `regionMigratedAt`, `deliverySlots`, `massTransit`, `railMigratedAt`, `omega`, `omegaMigratedAt`, `festival`, `vip`, `vipMigratedAt`, `timeControlUnlocked`, `regionTimeSettings`. Change train line state to carry `TrainConfig`.
    - Bump `SAVE_VERSION` in `lib/accounts.ts`. Add the shared `MigrationStep` and `MigrationFailure` types only (steps are registered in 13.2).
    - Extend `PlacementError.code` with the new codes from the design's Error Handling section.
    - _Requirements: 2.4, 3.10, 6.9, 14.10_

- [x] 2. Regions
  - [x] 2.1 Implement Official_Regions
    - Rewrite `lib/game/regions.ts` and `lib/game/regions.catalogue.ts` with `OFFICIAL_REGIONS` (5, ordered 1-5), `RETIRED_REGION_MAP`, `regionGateMet`, `migrateRegion` and a "validate candidate catalogue, keep previous on failure" function that rejects a region with an unsourced building, resource or good.
    - Gates: Capital level 25, then population 15,000, 250,000, 1,000,000 and 10,000,000, with `>=` comparison.
    - Implement atomic `purchaseRegionalGood` through the existing regional currency helpers.
    - Add sourced rows. Update the placeholder-gate rows in `docs/parity-sources.md` and add Change_Log entries.
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 2.10_
  - [x] 2.2 Write property test for region migration
    - **Property 6: Migrations are idempotent and all-or-nothing** (region step)
    - File: `lib/game/regions-migration.property.test.ts`
    - **Validates: Requirements 2.4, 2.5**
  - [x] 2.3 Write property test for Regional_Good purchase
    - **Property 1: Purchases and upgrades are all-or-nothing** (Regional_Good)
    - File: `lib/game/regions-purchase.property.test.ts`
    - **Validates: Requirements 2.9, 2.10**
  - [x] 2.4 Write unit tests for region catalogue
    - Test count, order, gates, retired-region resolution and rejection of an unsourced definition.
    - _Requirements: 2.1, 2.2, 2.3, 2.5, 2.6_

- [x] 3. Trains, delivery, Mass Transit
  - [x] 3.1 Rewrite train cars, config and shop
    - In `lib/game/trains.ts` and `trains.catalogue.ts`: 11 `TRAIN_CARS`, `TrainConfig`, `validateTrainConfig` (including max cars), purchase of trains and cars by currency or Rail_Token, idempotency via `duplicateAction`.
    - Remove passive passenger and Rail Currency generation (`settleRail`, `passengersPerThousandResidentsPerHour`).
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 5.4, 5.5, 5.6_
  - [x] 3.2 Implement delivery dispatch
    - Create `lib/game/railDispatch.ts` with `generateDeliveryTask` (pure, using `rngFor`), `dispatchTrain` (checks in order: train away, rail line, requirements, expiry) and `settleTrains` return and expiry replacement.
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 4.9, 4.10_
  - [x] 3.3 Implement Mass Transit rank, Rail_Tokens and Train_Pass; hook settlement into the engine
    - Create `lib/game/massTransit.ts` and `massTransit.catalogue.ts` (rank thresholds, XP, token and pass amounts per task).
    - Credit XP, tokens and pass progress on return. Implement `claimTrainPassTier` with exactly-once semantics.
    - Replace the `settleRail` call in `engine.ts` `settle()` with `settleTrains`.
    - _Requirements: 4.4, 5.1, 5.2, 5.3, 5.7, 5.8, 5.9, 5.11_
  - [x] 3.4 Implement train migration step
    - Create `lib/game/trainMigration.ts`: convert each train to a default `TrainConfig`, refund consumed Rail Currency as Rail_Tokens, guard with `railMigratedAt`, return a typed failure, and log each refund.
    - _Requirements: 3.10, 3.11_
  - [x] 3.5 Write property test for Train_Shop purchases
    - **Property 1: Purchases and upgrades are all-or-nothing** (Train_Shop, Rail_Token)
    - File: `lib/game/trains-shop.property.test.ts`
    - **Validates: Requirements 3.3, 3.4, 3.5, 3.7, 5.4, 5.5, 5.6**
  - [x] 3.6 Write property test for config satisfiability
    - **Property 14: Delivery_Task config satisfiability is monotonic**
    - File: `lib/game/trains-satisfiability.property.test.ts`
    - **Validates: Requirements 4.1, 4.12**
  - [x] 3.7 Write property test for dispatch validation
    - **Property 15: Delivery dispatch validates the full requirement set**
    - File: `lib/game/trains-dispatch.property.test.ts`
    - **Validates: Requirements 4.2, 4.3**
  - [x] 3.8 Write property test for task replacement
    - **Property 16: Expired or returned Delivery_Tasks are always replaced**
    - File: `lib/game/trains-replacement.property.test.ts`
    - **Validates: Requirements 4.5, 4.6**
  - [x] 3.9 Write property test for rank
    - **Property 17: Mass_Transit_Rank equals the count of reached thresholds** (with a reference implementation)
    - File: `lib/game/massTransit-rank.property.test.ts`
    - **Validates: Requirements 5.2**
  - [x] 3.10 Write property test for delivery task generator
    - **Property 5: Generators are pure functions of their documented inputs** (`generateDeliveryTask`)
    - File: `lib/game/trains-generator.property.test.ts`
    - **Validates: Requirements 4.10**
  - [x] 3.11 Write property test for exactly-once delivery rewards
    - **Property 2: Rewards and credits are granted exactly once** (Delivery_Task return, rank, Train_Pass claim)
    - File: `lib/game/trains-rewards.property.test.ts`
    - **Validates: Requirements 4.4, 5.1, 5.3, 5.7, 5.8, 5.9**
  - [x] 3.12 Write property test for rejected dispatch
    - **Property 4: Rejected requests leave the entire city state unchanged** (train away, expired task, no rail)
    - File: `lib/game/trains-rejection.property.test.ts`
    - **Validates: Requirements 4.7, 4.8, 4.9**
  - [x] 3.13 Write property test for purchase idempotency
    - **Property 3: Idempotency-key replay never double-applies an effect** (Train_Shop purchase)
    - File: `lib/game/trains-idempotency.property.test.ts`
    - **Validates: Requirements 3.8**
  - [x] 3.14 Write property test for train migration
    - **Property 6: Migrations are idempotent and all-or-nothing** (train step)
    - File: `lib/game/trains-migration.property.test.ts`
    - **Validates: Requirements 3.10, 3.11**

- [x] 4. OMEGA, NeoMall, ControlNet, drones and Sky Bridges
  - [x] 4.1 Implement OMEGA buildings, Lab and Research Center
    - Create `lib/game/omega.ts` and `omega.catalogue.ts` with `OMEGA_UPGRADE_LEVELS`, `placeOmegaBuilding`, `upgradeOmegaBuilding`, timed Lab and Research Center slots, and blocked-slot handling when storage is full.
    - Delete `lib/game/future.ts` and its `BUILDINGS` entries (`neo_exchange`, `neo_vault`, `neo_bank`, `courier_drone`, generic OMEGA products). Delete `components/neo-exchange-panel.tsx` and remove its imports.
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8, 6.11, 6.12_
  - [x] 4.2 Implement NeoMall, NeoBank, ControlNet and NeoStorage
    - Add `sellToNeoMall`, `collectNeoBank` (zero rejects, capped accrual, idempotency key) and `controlNetCoverageFor` (reuse `coverage.ts`) to `omega.ts`.
    - Add NeoStorage to `storageCapacity()` in `engine.ts`. Show NeoSimoleons in the currency bar when an OMEGA_Building exists.
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7, 7.8, 7.9, 7.10_
  - [x] 4.3 Implement Emergency Drones and Sky Bridges
    - Create `lib/game/omegaServices.ts` with `dispatchDroneIfAvailable`, `requestSkyBridge` (validation order from the design) and `removeSkyBridgesAnchoredTo`.
    - Call `removeSkyBridgesAnchoredTo` from the demolish path in `engine.ts`. Call drone dispatch from the fire, crime and health event start.
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.8, 8.9_
  - [x] 4.4 Implement Future District to OMEGA migration step
    - Create `lib/game/omegaMigration.ts` with `migrateFutureDistrict`. Log conversions and unconvertible items, guard with `omegaMigratedAt`, and return a typed failure.
    - _Requirements: 6.9, 6.10_
  - [x] 4.5 Write property test for OMEGA placement and upgrade
    - **Property 1: Purchases and upgrades are all-or-nothing** (OMEGA place and upgrade)
    - File: `lib/game/omega-actions.property.test.ts`
    - **Validates: Requirements 6.1, 6.2, 6.4, 6.7**
  - [x] 4.6 Write property test for NeoBank accrual
    - **Property 7: NeoBank accrual is capped and credited atomically**
    - File: `lib/game/omega-neobank.property.test.ts`
    - **Validates: Requirements 7.2, 7.5**
  - [x] 4.7 Write property test for ControlNet coverage
    - **Property 8: ControlNet coverage determines OMEGA service effects**
    - File: `lib/game/omega-controlnet.property.test.ts`
    - **Validates: Requirements 7.6, 7.7**
  - [x] 4.8 Write property test for drone dispatch
    - **Property 9: Emergency Drone dispatch depends on coverage and availability**
    - File: `lib/game/omega-drones.property.test.ts`
    - **Validates: Requirements 8.1, 8.2**
  - [x] 4.9 Write property test for Sky Bridge demolition
    - **Property 10: Sky Bridge demolition removes the bridge and refunds atomically**
    - File: `lib/game/omega-skybridge-demolish.property.test.ts`
    - **Validates: Requirements 8.6**
  - [x] 4.10 Write property tests for Sky Bridge and NeoBank idempotency and atomicity
    - **Property 3: Idempotency-key replay never double-applies an effect** (NeoBank collect, Sky Bridge request)
    - **Property 1: Purchases and upgrades are all-or-nothing** (Sky Bridge creation)
    - File: `lib/game/omega-idempotency.property.test.ts`
    - **Validates: Requirements 7.3, 7.9, 8.3, 8.4, 8.5, 8.8, 8.9**
  - [x] 4.11 Write property test for OMEGA migration
    - **Property 6: Migrations are idempotent and all-or-nothing** (Future District step)
    - File: `lib/game/omega-migration.property.test.ts`
    - **Validates: Requirements 6.9, 6.10**

- [x] 5. Dr. Vu disasters
  - [x] 5.1 Rewrite the Vu catalogue and launch
    - Rewrite `lib/game/vu.ts` with `vu.catalogue.ts` (`DISASTER_CATALOGUE`). Remove `vu_blackout`, `vu_tremor`, `vu_meltdown` and `VU_TOWER.disasters`.
    - Keep the ordered checks and atomic apply in `launchVuDisaster`. Add tower upgrade with Vu_Points. Reuse `withinDisaster` from `disasters.ts` for the affected set.
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.7, 9.8, 9.9, 9.12, 9.13_
  - [x] 5.2 Implement the Recovery_Loop
    - Add `completeRecoveryAction`: store a pre-disaster snapshot, list actions per damaged building, restore the exact snapshot and credit the recovery reward once on full completion.
    - _Requirements: 9.10, 9.11_
  - [x] 5.3 Write property test for launch validation
    - **Property 11: Vu Disaster launch validation and application**
    - File: `lib/game/vu-launch.property.test.ts`
    - **Validates: Requirements 9.3, 9.4, 9.5, 9.6**
  - [x] 5.4 Write property test for recovery
    - **Property 12: Recovery completion restores pre-disaster state**
    - File: `lib/game/vu-recovery.property.test.ts`
    - **Validates: Requirements 9.10, 9.11**
  - [x] 5.5 Write property test for radius
    - **Property 13: Affected buildings never exceed the disaster radius**
    - File: `lib/game/vu-radius.property.test.ts`
    - **Validates: Requirements 9.2, 9.14**
  - [x] 5.6 Write property test for exactly-once Vu rewards
    - **Property 2: Rewards and credits are granted exactly once** (Vu_Disaster resolution and recovery)
    - File: `lib/game/vu-rewards.property.test.ts`
    - **Validates: Requirements 9.7, 9.11**
  - [x] 5.7 Write property tests for Vu idempotency and tower upgrade
    - **Property 3: Idempotency-key replay never double-applies an effect** (launch)
    - **Property 1: Purchases and upgrades are all-or-nothing** (Dr_Vu_Tower upgrade)
    - File: `lib/game/vu-idempotency.property.test.ts`
    - **Validates: Requirements 9.8, 9.9, 9.12**

- [x] 6. Contest of Mayors and Festival assignments
  - [x] 6.1 Rewrite the assignment catalogue, choices, rerolls and ranking
    - Rewrite `lib/game/contest.ts` with `contest.catalogue.ts`. Remove `ASSIGNMENT_TEMPLATES` and the five fixed assignments.
    - Add `assignmentChoicesForSlot` (pure, seeded), `pickAssignmentChoice`, `reroll`, assignment timer and failure, weekly point cap, and League ranking with promotion and demotion.
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.7, 10.8, 10.9, 10.10, 10.11_
  - [x] 6.2 Add Festival assignments, choice and reroll counts, and season-end clamp
    - Extend `contest.ts` and `lib/game/festival.ts` with `FESTIVAL_ASSIGNMENT_IDS`, `choicesPerSlot`, `rerollsPerWeek`, the festival token credit on completion, the reroll clamp `max(0, min(remaining, standard - used))`, and exclusion of festival assignments after the season ends.
    - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.5, 11.6, 11.7, 11.9, 13.4_
  - [x] 6.3 Update server contest orchestration
    - Update `lib/server/contest.ts` for week rollover, ranking, reward claim idempotency and the new catalogue, inside the existing transaction wrapper.
    - _Requirements: 10.9, 10.12_
  - [x] 6.4 Write property test for choice generator
    - **Property 5: Generators are pure functions of their documented inputs** (`assignmentChoicesForSlot`, Architect offers are covered in 11.5)
    - File: `lib/game/contest-generator.property.test.ts`
    - **Validates: Requirements 10.10**
  - [x] 6.5 Write property test for reroll
    - **Property 18: Reroll replaces the assignment and decrements the counter**
    - File: `lib/game/contest-reroll.property.test.ts`
    - **Validates: Requirements 10.6, 10.7**
  - [x] 6.6 Write property test for weekly cap
    - **Property 19: Weekly Contest points never exceed the sourced cap**
    - File: `lib/game/contest-cap.property.test.ts`
    - **Validates: Requirements 10.8**
  - [x] 6.7 Write property test for League ranking
    - **Property 20: League ranking matches a reference sort**
    - File: `lib/game/contest-ranking.property.test.ts`
    - **Validates: Requirements 10.9**
  - [x] 6.8 Write property test for festival slots
    - **Property 21: Festival assignments appear in every slot while the season is active**
    - File: `lib/game/contest-festival.property.test.ts`
    - **Validates: Requirements 11.2, 11.3, 11.4, 11.8**
  - [x] 6.9 Write property test for reroll clamp
    - **Property 22: Mid-week festival-end reroll clamp**
    - File: `lib/game/contest-clamp.property.test.ts`
    - **Validates: Requirements 11.7**
  - [x] 6.10 Write property test for rejected picks
    - **Property 4: Rejected requests leave the entire city state unchanged** (duplicate or unoffered pick)
    - File: `lib/game/contest-rejection.property.test.ts`
    - **Validates: Requirements 10.4**
  - [x] 6.11 Write property test for contest rewards
    - **Property 2: Rewards and credits are granted exactly once** (assignment and League reward)
    - File: `lib/game/contest-rewards.property.test.ts`
    - **Validates: Requirements 10.8, 10.12**

- [x] 7. Mayor's Pass
  - [x] 7.1 Rewrite the season calendar, tracks and rewards
    - Rewrite `lib/game/mayorsPass.ts` with `mayorsPass.catalogue.ts` (`SEASON_CALENDAR`). Remove the fixed 30-day epoch.
    - `passSeasonAt` returns `undefined` outside every season (start inclusive, end exclusive, UTC). Add `nextSeasonAfter`, zero-progress reset per season, weekly cap with clamping, claimability (threshold and unlocked track) and exactly-once claims. Reject claims for ended seasons.
    - _Requirements: 12.1, 12.2, 12.3, 12.4, 12.5, 12.6, 12.7, 12.8, 12.9, 12.10, 12.16_
  - [x] 7.2 Update server and panel for the undefined-season case
    - Update `lib/server/mayorsPass.ts` and `components/mayors-pass-panel.tsx`: disable accrual, show the next season's start date or "no upcoming season".
    - _Requirements: 12.3_
  - [x] 7.3 Implement Premium+ purchase and storage boost
    - Add the simulated City Cash Premium+ activation with a "simulated" label, `Premium_Plus_Boost` expiry, and the boost in `storageCapacity()` in `engine.ts`. Block additions above reduced capacity without deleting stock.
    - _Requirements: 12.11, 12.12, 12.13, 12.14, 12.15_
  - [x] 7.4 Write property test for season lookup
    - **Property 23: Pass season lookup matches interval containment** (with a linear-scan reference)
    - File: `lib/game/pass-season.property.test.ts`
    - **Validates: Requirements 12.2, 12.3**
  - [x] 7.5 Write property test for ended-season claims
    - **Property 24: Ended-season rewards are never claimable**
    - File: `lib/game/pass-ended.property.test.ts`
    - **Validates: Requirements 12.4**
  - [x] 7.6 Write property test for season reset
    - **Property 25: New season progress always starts at zero**
    - File: `lib/game/pass-reset.property.test.ts`
    - **Validates: Requirements 12.5**
  - [x] 7.7 Write property test for weekly cap
    - **Property 26: Weekly point awards are capped, never truncated below zero**
    - File: `lib/game/pass-cap.property.test.ts`
    - **Validates: Requirements 12.8**
  - [x] 7.8 Write property test for claimability
    - **Property 27: Reward claimability requires both threshold and track unlock**
    - File: `lib/game/pass-claimable.property.test.ts`
    - **Validates: Requirements 12.9**
  - [x] 7.9 Write property test for the Premium+ storage boost
    - **Property 28: Premium+ storage boost is time-gated and capacity-safe**
    - File: `lib/game/pass-boost.property.test.ts`
    - **Validates: Requirements 12.13, 12.14**
  - [x] 7.10 Write property test for Premium+ activation
    - **Property 1: Purchases and upgrades are all-or-nothing** (Premium+ activation)
    - File: `lib/game/pass-premium.property.test.ts`
    - **Validates: Requirements 12.11, 12.12**
  - [x] 7.11 Write property test for Pass claims
    - **Property 2: Rewards and credits are granted exactly once** (Pass tier claim)
    - File: `lib/game/pass-claims.property.test.ts`
    - **Validates: Requirements 12.10**

- [x] 8. Festival of Lights content
  - [x] 8.1 Register seasonal buildings and upgrades
    - Extend `lib/game/festival.ts` and `festival.catalogue.ts`. Register Serenity_Shore and Small_Canal in `BUILDINGS` and the Build Menu data, with per-level costs (materials and Festival_Tokens), reward tiers, UTC season window, token-expiry rule and post-season placement rejection.
    - Resolve every Lantern Pier or Glimmer Canal reference and log it in the Change_Log.
    - Add a test that fails when a seasonal building is missing from `BUILDINGS` or the Build Menu data.
    - _Requirements: 13.1, 13.2, 13.3, 13.5, 13.6, 13.7, 13.8, 13.9, 13.10, 13.11, 13.12_
  - [x] 8.2 Write property test for token expiry
    - **Property 29: Festival_Token balance resets by the sourced expiry rule**
    - File: `lib/game/festival-expiry.property.test.ts`
    - **Validates: Requirements 13.8**
  - [x] 8.3 Write property test for festival upgrades
    - **Property 1: Purchases and upgrades are all-or-nothing** (Serenity_Shore, Small_Canal)
    - File: `lib/game/festival-upgrade.property.test.ts`
    - **Validates: Requirements 13.3, 13.10**
  - [x] 8.4 Write property test for token and tier rewards
    - **Property 2: Rewards and credits are granted exactly once** (festival token credit, tier claim)
    - File: `lib/game/festival-rewards.property.test.ts`
    - **Validates: Requirements 13.4, 13.5, 13.11**

- [x] 9. VIP Club
  - [x] 9.1 Rewrite VIP as monthly tiers
    - Rewrite `lib/game/vip.ts` with `vip.catalogue.ts` (`VIP_MONTHLY_TIERS`). Remove `VIP_MILESTONES` and `VIP_RATE`.
    - Add `eligiblePurchasePoints`, `vipMonthKey`, `rolloverVipMonth` (idempotent per month, guarded by `lastRolloverMonth`), `convertPermanentVipPoints` (guarded by `vipMigratedAt`), tier claim rules and next-tier and time-remaining helpers.
    - _Requirements: 14.1, 14.2, 14.3, 14.4, 14.5, 14.6, 14.7, 14.8, 14.10, 14.11_
  - [x] 9.2 Update server rollover and panel
    - Update `lib/server/vipClub.ts` to call `rolloverVipMonth` inside the existing transaction wrapper and award points in the purchase transaction. Update the VIP panel to show monthly points, the next tier and the time remaining, or "no next tier".
    - _Requirements: 14.1, 14.4, 14.8, 14.9_
  - [x] 9.3 Write property test for rollover
    - **Property 30: VIP monthly points reset and reward delivery is idempotent per month**
    - File: `lib/game/vip-rollover.property.test.ts`
    - **Validates: Requirements 14.3, 14.4, 14.8**
  - [x] 9.4 Write property test for VIP rewards
    - **Property 2: Rewards and credits are granted exactly once** (eligible purchase points, tier claim)
    - File: `lib/game/vip-rewards.property.test.ts`
    - **Validates: Requirements 14.1, 14.2, 14.6, 14.7**
  - [x] 9.5 Write property test for VIP migration
    - **Property 6: Migrations are idempotent and all-or-nothing** (VIP conversion)
    - File: `lib/game/vip-migration.property.test.ts`
    - **Validates: Requirements 14.10**

- [x] 10. Meteorology Center
  - [x] 10.1 Implement per-Region time control
    - Extend `lib/game/lighting.ts`: `regionTimeSettings`, `timeControlUnlocked`, validated `setTimeOfDay` (hour 0.00-23.99, numeric, owned Region, unlocked) with rounding to the sourced step, and presets mapped to fixed hours.
    - Unlock on placing a road-connected Meteorology_Center. Keep settings and unlock after it is demolished or moved. Apply the Time_Setting to sun, sky and windows in the scene state.
    - _Requirements: 15.1, 15.2, 15.3, 15.4, 15.5, 15.6, 15.7, 15.8, 15.9_
  - [x] 10.2 Write property test for Time_Setting validation
    - **Property 31: Time_Setting submissions are validated and rounded consistently**
    - File: `lib/game/lighting-validation.property.test.ts`
    - **Validates: Requirements 15.1, 15.7, 15.8**
  - [x] 10.3 Write property test for save and load round trip
    - **Property 32: Time_Setting round-trips through save and load**
    - File: `lib/game/lighting-roundtrip.property.test.ts`
    - **Validates: Requirements 15.10**
  - [x] 10.4 Write property test for Center removal
    - **Property 33: Meteorology Center removal preserves unlock and settings**
    - File: `lib/game/lighting-removal.property.test.ts`
    - **Validates: Requirements 15.5**
  - [x] 10.5 Write property test for rejected Time_Setting changes
    - **Property 4: Rejected requests leave the entire city state unchanged** (locked, out-of-range, non-numeric, unowned Region)
    - File: `lib/game/lighting-rejection.property.test.ts`
    - **Validates: Requirements 15.6, 15.7**

- [x] 11. Hot Spots, Architect Shop, City Wars and Port
  - [x] 11.1 Replace Hot Spot values and add the placement rule
    - Update `lib/game/hotspots.ts` and `hotspots.catalogue.ts`. Remove `HOT_SPOT_UPGRADE_COSTS` and the 15% growth, with no remaining references.
    - Add sourced native regions, upgrade currency, bonus and max level, an atomic `upgradeHotSpot`, and the pure predicate `hotSpotPlacementAllowed`.
    - _Requirements: 16.1, 16.2, 16.3, 16.4, 16.5, 16.6_
  - [x] 11.2 Rebuild the Architect Shop
    - Update `lib/game/architect.ts` and `architect.catalogue.ts`: sourced slot count and rotation interval, offers derived only from the rotation index, purchase-once-per-rotation per player, and rejection reasons.
    - _Requirements: 16.7, 16.8, 16.9, 16.10_
  - [x] 11.3 Audit City Wars and Port values
    - Compare `cityWars.ts` and `port.ts` values with sourced data. Replace values or record Unsourced_Value rows, and record each City Wars difference as a sourced change or a documented intentional deviation.
    - _Requirements: 16.11, 16.12, 16.13_
  - [x] 11.4 Write property test for Hot Spot upgrade and placement
    - **Property 1: Purchases and upgrades are all-or-nothing** (Hot Spot upgrade and rejected placement)
    - File: `lib/game/hotspots.property.test.ts`
    - **Validates: Requirements 16.2, 16.3, 16.4, 16.5**
  - [x] 11.5 Write property test for Architect rotation
    - **Property 5: Generators are pure functions of their documented inputs** (Architect_Shop offers)
    - File: `lib/game/architect-generator.property.test.ts`
    - **Validates: Requirements 16.8**
  - [x] 11.6 Write property test for Architect purchases
    - **Property 1: Purchases and upgrades are all-or-nothing** (Architect_Shop)
    - File: `lib/game/architect-purchase.property.test.ts`
    - **Validates: Requirements 16.9, 16.10**

- [x] 12. Base catalogue and omitted systems
  - [x] 12.1 Add catalogue diff and building-source test
    - Add the catalogue diff (present, changed or missing) to `docs/parity-audit.md`. Add a test that fails and names each `BUILDINGS` key with no catalogue row in `docs/parity-sources.md`.
    - Fill sourced footprint, unlock level, cost, production time, output and service range per building, or record Unsourced_Value rows. Cover residential upgrades, service coverage, specialization bonuses and the level progression table.
    - _Requirements: 17.1, 17.2, 17.3, 17.4, 17.5, 17.6, 17.7_
  - [x] 12.2 Record decisions for omitted systems
    - In `docs/parity-audit.md` add one section each for the Airport, cargo planes, city destinations, Epic Projects and Maxis Manor, with a cited description, a decision (implement, defer or exclude) and a reason of 1 to 500 characters. List deferred items as open items with their missing sources.
    - If a system is marked implement, add a follow-up task to this plan before building it. Otherwise confirm no user-facing operation of excluded systems exists.
    - _Requirements: 18.1, 18.2, 18.4, 18.5_

- [x] 13. Server wiring, migrations and panels
  - [x] 13.1 Wire actions and engine hooks
    - In `lib/server/cityActions.ts` add strict zod cases and `engineCallFor` entries for train shop and dispatch, Train_Pass claim, OMEGA place, upgrade and collect, NeoMall sale, Sky Bridge, Vu launch, recovery and tower upgrade, Time_Setting, Hot Spot upgrade, Architect purchase and Festival upgrade.
    - Remove the `buyNeoCredits` and `sellNeoCredits` cases.
    - In `engine.ts` call `hotSpotPlacementAllowed` from `placeBuilding`.
    - _Requirements: 3.3, 4.2, 5.7, 6.1, 6.4, 7.3, 8.3, 9.3, 9.10, 13.3, 15.1, 16.2, 16.4, 16.9_
  - [x] 13.2 Register the migration chain
    - Register the region, train, Future District and VIP steps in order in `migrateCity` in `lib/accounts.ts`. Wire `lib/server/saveMigration.ts` to commit only after every step returns ok, inside `withTransaction`, and to write one `writeAudit` entry per conversion.
    - _Requirements: 2.4, 3.10, 3.11, 6.9, 6.10, 14.10_
  - [x] 13.3 Build train and OMEGA panels
    - Add the Train_Shop and Delivery_Tasks panels, showing rank, Rail_Token balance and Train_Pass progress. Add the OMEGA, NeoMall, NeoBank and Sky Bridge panels. All use the shared panel layout, with the sheet layout below 768 px.
    - _Requirements: 3.1, 4.1, 5.10, 7.10, 23.3, 23.4, 23.5_
  - [x] 13.4 Build Vu, Contest, Pass, VIP, Meteorology and Architect panels
    - Update or add the Dr_Vu_Tower, Contest of Mayors (choose, timer and reroll), Mayor's Pass, VIP_Club, Meteorology_Center (hour control and presets) and Architect_Shop panels. They share the panel layout from 13.3's shared components.
    - _Requirements: 9.10, 10.2, 10.3, 10.6, 12.15, 14.9, 15.8, 16.7, 23.3_
  - [x] 13.5 Write unit tests for action schemas and removals
    - Test that each new zod schema rejects extra and malformed fields. Assert that `buyNeoCredits`, `sellNeoCredits`, the Neo Exchange panel and the three removed Vu ids are unreachable.
    - _Requirements: 6.8, 9.1_
  - [x] 13.6 Write migration integration tests
    - In `lib/server/__tests__/`, add one happy-path and one failure-injection DB test per migration step. Confirm transactional rollback with a real `withTransaction`.
    - _Requirements: 2.4, 3.11, 6.10, 14.10_

- [x] 14. Checkpoint - Mechanics complete
  - Ensure all tests pass, ask the user if questions arise.

- [x] 15. Visual recreation
  - [x] 15.1 Complete the building model registry
    - In `components/building-models.tsx` add dedicated models for every building id, each residential and OMEGA level, and each seasonal level. `KNOWN_FALLBACKS` must be empty. Render a visible placeholder for an unregistered id.
    - _Requirements: 19.1, 19.2, 19.5, 19.7_
  - [x] 15.2 Add regional styles
    - Create `components/region-styles.ts`: at least one region-specific material and one architectural part per Official_Region.
    - _Requirements: 19.4_
  - [x] 15.3 Add road piece models and selection
    - Create `components/road-models.ts` and extend `components/road-intersections.ts` to map the 4-neighbour connection pattern to a model id and a 90-degree-multiple rotation. Cover straight, curve, T, four-way, end and each upgrade level.
    - _Requirements: 20.1, 20.2_
  - [x] 15.4 Add vehicle and train models
    - Create `components/vehicle-models.ts` (cars, buses, trucks, service vehicles) and `components/train-models.tsx` (Train and 11 Train_Cars, distinct silhouette or colour). Render cars in `TrainConfig` order. Use a placeholder and an error indication for a missing car model.
    - _Requirements: 20.3, 20.4, 20.5, 20.9_
  - [x] 15.5 Add landscaping and water
    - Create `components/landscaping.ts`: 3 or more tree species per region with 3 size variants differing by 20% or more, 2 parks, 2 plazas, shoreline blend, water animation, regional terrain materials, Festival landscaping, a low-power profile that keeps placement unchanged, and default placeholders.
    - _Requirements: 21.1, 21.2, 21.3, 21.4, 21.5, 21.6, 21.7_
  - [x] 15.6 Add construction, effects and night lighting
    - Create `components/construction-fx.tsx` and `components/night-lighting.ts`: scaffolding with 3 or more stages, 1-3 s upgrade animation, deterministic 30-70% lit windows from a hash of the building id, street lamps and headlights, Vu and festival effects removed within 2 s, reduced-motion static fallback, and a fallback to the final state on render failure.
    - _Requirements: 22.1, 22.2, 22.3, 22.4, 22.5, 22.6, 22.7, 22.8, 22.9_
  - [x] 15.7 Create the icon set
    - Create `components/icon-set/` with one original icon per currency, item, building, service and event token (including Rail_Token, NeoSimoleons, Festival_Token) at 32 and 64 px.
    - _Requirements: 23.1_
  - [x] 15.8 Create the camera controller
    - Create `components/camera-controller.ts` with one config source recording each value's origin: zoom 0.5-2.0x, tilt 30-60 degrees, rotation in 90-degree steps. Add pinch, one-finger pan, move-mode drag, double-tap centring within 500 ms, and clamping to the city bounds as a pure function.
    - _Requirements: 24.1, 24.2, 24.3, 24.4, 24.5, 24.6, 24.7_
  - [x] 15.9 Wire the visual modules into the scene
    - In `city-scene-3d.tsx` use the registry, region styles, road and vehicle models, landscaping, construction and night effects, and the camera controller. Add the frustum culling and frame-budget vehicle reduction (never trains, never the central 50% of the screen). Apply the Time_Setting to sun, sky and windows. Render Sky_Bridges and drones.
    - Wire the HUD layout (currency bar, build bar, event area, notification area) with no overlap from 360 to 3840 px.
    - _Requirements: 7.7, 15.9, 19.3, 20.6, 20.7, 20.8, 23.2_
  - [x] 15.10 Add the full-city visual and performance tests
    - Create the seeded `City_Fixture`, 4 or more `Reference_Angle`s, and `e2e/visual-fullcity.spec.ts` (4 angles × day and night). Missing baselines fail without being created. Record thresholds (0-5%) in `docs/parity-sources.md` and write the camera reference sheet in `docs/`.
    - Add a performance test: average frame time of 33 ms or less over 300 frames after a 60-frame warm-up.
    - _Requirements: 25.1, 25.2, 25.3, 25.4, 25.5, 25.6, 25.7, 25.10, 25.11_
  - [x] 15.11 Create the Asset Ledger
    - Create `docs/asset-ledger.md` with one entry per new model and icon (id, author, originality statement of 500 characters or fewer) and a statement that no EA asset is used.
    - _Requirements: 19.8, 23.6, 25.8_
  - [x] 15.12 Write model variety test
    - Create `components/model-variety.test.ts`. It fails when two ids with the same footprint share a geometry hash (except an intentional-variant list), and names missing ids.
    - _Requirements: 19.6, 19.7_
  - [x] 15.13 Write camera gesture tests
    - Playwright tests at 390x844 touch: pan, pinch beyond each zoom limit, pan beyond bounds and double-tap. Assert zoom, position, tilt and rotation.
    - _Requirements: 24.8_
  - [x] 15.14 Write icon and ledger tests
    - Fail on an icon with no ledger entry, a ledger entry with no icon, a panel rendering a missing icon id, or a Visual_Catalogue file not listed in the ledger. Name each offender.
    - _Requirements: 23.7, 23.8, 25.9_

- [x] 16. Closeout
  - [x] 16.1 Rewrite tests that assert superseded behavior
    - Rewrite, not delete, tests that assert the old train auto-income, Future District, three Vu disasters, five fixed assignments, 30-day Pass epoch, old region ids, permanent VIP and `HOT_SPOT_UPGRADE_COSTS`. Record each in `docs/parity-changes.md` with the old behavior, the new behavior and the test file names.
    - Run `pnpm vitest run` and `pnpm tsc --noEmit` and fix failures.
    - _Requirements: 1.8, 25.12_
  - [x] 16.2 Finish the audit report
    - Finalize the unsourced listing grouped by area. Finalize the closing table of 12 acceptance checklist items, each with a status (done, partial or open) and links to evidence.
    - _Requirements: 1.9, 25.13_

- [x] 17. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise. Run the Playwright suite as well.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP. Task 1.2 is not optional because it enforces Requirement 1.
- Property tests cover the 33 properties in the design. Properties 1-6 are generic patterns, so each is instantiated once per system in separate files.
- The visual layer (tasks 15.x) has no property tests, per the design.
- Source lookups happen inside each mechanic task. A mechanic is complete only when its `docs/parity-sources.md` rows exist.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.3"] },
    { "id": 2, "tasks": ["2.1", "3.1", "4.1", "5.1", "6.1", "7.1", "8.1", "9.1", "10.1", "11.1", "11.2", "11.3", "12.2"] },
    { "id": 3, "tasks": ["2.2", "2.3", "2.4", "3.2", "3.4", "3.5", "3.13", "4.2", "4.4", "4.5", "5.2", "5.3", "5.5", "6.2", "6.4", "6.5", "6.6", "6.7", "6.10", "7.2", "7.4", "7.5", "7.6", "7.7", "7.8", "7.11", "8.2", "8.3", "9.2", "9.4", "9.5", "10.2", "10.3", "10.4", "10.5", "11.4", "11.5", "11.6", "12.1"] },
    { "id": 4, "tasks": ["3.3", "3.6", "3.7", "3.10", "3.12", "3.14", "4.6", "4.7", "4.11", "5.4", "5.6", "5.7", "6.3", "6.8", "6.9", "8.4", "9.3"] },
    { "id": 5, "tasks": ["3.8", "3.9", "3.11", "4.3", "6.11"] },
    { "id": 6, "tasks": ["4.8", "4.9", "4.10", "7.3"] },
    { "id": 7, "tasks": ["7.9", "7.10", "13.1", "13.2"] },
    { "id": 8, "tasks": ["13.3", "13.4", "13.5", "13.6", "15.1", "15.2", "15.3", "15.4", "15.5", "15.6", "15.7", "15.8"] },
    { "id": 9, "tasks": ["15.9", "15.11", "15.12"] },
    { "id": 10, "tasks": ["15.10", "15.13", "15.14", "16.1"] },
    { "id": 11, "tasks": ["16.2"] }
  ]
}
```
