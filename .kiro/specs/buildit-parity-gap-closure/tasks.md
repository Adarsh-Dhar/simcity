# Implementation Plan: BuildIt Parity Gap Closure

## Overview

Implementation language is TypeScript (Next.js, React Three Fiber, PostgreSQL, vitest, fast-check), as used throughout the existing codebase. Milestones M1 to M10 are delivered in dependency order. Each milestone is followed by a checkpoint that runs `pnpm vitest run` and `pnpm tsc --noEmit`; both must exit 0 before the next milestone starts (Requirements 1.1, 1.2, 1.3).

Conventions that apply to every task:
- New `CityState` fields are optional and `CITY_SCHEMA_VERSION` is not changed (Requirements 1.5, 1.6, 1.7).
- Every new Action gets an Idempotency_Guard, a zod schema, a `cityActions.ts` dispatch case and a test file (Requirements 1.4, 1.8).
- Each new export of `lib/game/tuning.ts` gets a row in `docs/parity-sources.md` in the same milestone (Requirements 3.2, 3.6).
- Each change to shipped behavior or an existing test is logged in `docs/parity-changes.md` (Requirement 3.1).
- Property test sub-tasks each write their own file named `lib/game/__tests__/gap-property-<N>-<slug>.test.ts`, run at least 100 iterations, and carry the tag `Feature: buildit-parity-gap-closure, Property N: <title>`.

## Tasks

- [x] 1. M1 Region ladder
  - [x] 1.1 Implement the five-region ladder and the retired `tech` region
    - In `lib/game/tuning.ts` add `FIRST_REGION_CAPITAL_LEVEL = 25` and the population milestones 15,000, 250,000, 1,000,000 and 10,000,000 for `desert`, `industrial`, `tundra` and `island`
    - In `lib/game/config.ts` reorder `THEMED_REGIONS` to `forest, desert, industrial, tundra, island`, move `tech` to `RETIRED_REGIONS` with `retired: true`, and export `ALL_REGION_DEFS`
    - Update `themedRegionById` in `lib/game/themes.ts` and `regionUnlockStatus`/`checkSatelliteCreation` in `lib/game/satellite.ts` so `tech` returns `unknown_theme` for founding but still resolves for existing cities
    - Widen the region check in `lib/server/store.ts` to `ALL_REGION_DEFS` so `highland_bits` stays spendable
    - Update `docs/tuning.md`
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 4.9, 4.10, 4.11, 4.12, 4.13_

  - [x] 1.2 Update tests that index `THEMED_REGIONS` and start the Change_Log
    - Replace positional indexing with `THEMED_REGIONS.find(r => r.id === "...")` in `lib/server/__tests__/satellite.db.test.ts`, `lib/game/__tests__/mn-property-22.test.ts` and `lib/game/__tests__/bpc-property-27-31-region-ladder.test.ts`
    - Create `docs/parity-changes.md` with the M1 entries naming `mayors-network-online` and `buildit-parity-completion`
    - _Requirements: 4.14, 3.1_

  - [x] 1.3 Create `docs/parity-sources.md`
    - List every exported constant of `lib/game/tuning.ts` with value, status (sourced or unsourced) and source note
    - Record the M1 constants changed in `lib/game/config.ts`; mark placeholder values unsourced
    - _Requirements: 3.2, 3.3, 3.4, 3.6_

  - [x] 1.4 Write `lib/game/parity-sources.test.ts`
    - Import every export of `lib/game/tuning.ts` via `Object.keys`, read `docs/parity-sources.md`, and fail when an export has no row
    - _Requirements: 3.5_

  - [x] 1.5 Write property test for region ladder gating
    - **Property 1: Region ladder gating is monotonic in level and population**
    - **Validates: Requirements 4.6, 4.7, 4.8, 4.9**

  - [x] 1.6 Write property test for retired region
    - **Property 2: Retired region is unreachable but resolvable**
    - **Validates: Requirements 4.10, 4.11**

  - [x] 1.7 Write unit tests for the ladder
    - Assert ladder order and names, the `retired` flag, `RETIRED_REGIONS`, `ALL_REGION_DEFS`, and that `highland_bits` still exchanges
    - _Requirements: 4.1, 4.4, 4.5, 4.12_

- [x] 2. Checkpoint - M1 Test_Gate
  - Run `pnpm vitest run` and `pnpm tsc --noEmit`. Both must exit 0 before M2 starts. Ask the user if questions arise.
  - _Requirements: 1.2, 1.3_

- [x] 3. M2 Trains and rail
  - [x] 3.1 Add rail tuning, state fields and building definitions
    - Add the `TRAINS` block to `lib/game/tuning.ts` (speed, dwell, passengers per 1,000 residents per hour, station capacity, `capacityByLevel`, Rail_Currency per passenger, buy cost, upgrade costs, max level, max trains, trips per settle)
    - Add optional `rail`, `railCurrency` and `railPendingCurrency` to `CityState` in `lib/game/types.ts`
    - Add `train_track` and a distinct `train_station` definition in `lib/game/config.ts`
    - _Requirements: 5.2, 5.5, 5.6_

  - [x] 3.2 Implement `lib/game/rail.ts`
    - Read `lib/game/streetcars.ts` first and note its adjacency and BFS behavior
    - Implement `findRailLines` generalized from `findStreetcarLines`; leave `streetcars.ts` unchanged
    - _Requirements: 2.2, 5.1, 5.3, 5.4, 5.7, 5.8_

  - [x] 3.3 Implement `lib/game/trains.ts` and wire `settleRail` into `settle`
    - Implement `buyTrain`, `upgradeTrain`, `collectRail` and `settleRail` with the Idempotency_Guard
    - Call `settleRail` from `settle` in `lib/game/engine.ts`, reusing `SIMULATION.settleCapHours`
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8, 6.9, 6.10, 6.11_

  - [x] 3.4 Add Action_Schemas and dispatch cases for rail
    - Extend `CityActionSchema` and `engineCallFor` in `lib/server/cityActions.ts` for `buyTrain`, `upgradeTrain` and `collectRail`
    - _Requirements: 1.4, 6.1_

  - [x] 3.5 Render trains and the separate station model
    - Split the shared `bus_stop`/`train_station` branch in `components/city-scene-3d.tsx` so `train_station` has its own model
    - Add `TrainLayer` to `components/city-scene-transit.tsx`
    - _Requirements: 6.12, 6.13_

  - [x] 3.6 Build `components/rail-panel.tsx` and mount it
    - Show lines, trains, pending Rail_Currency, and buy, upgrade and collect controls; mount it in `components/game-app.tsx`
    - _Requirements: 6.14_

  - [x] 3.7 Record M2 docs
    - Add `TRAINS` rows to `docs/parity-sources.md` as unsourced, including the level 6 capacity choice
    - Add a Change_Log entry for any streetcar test change
    - _Requirements: 3.1, 3.3, 3.4, 3.6, 5.8_

  - [x] 3.8 Write property test for rail line discovery
    - **Property 3: Rail line discovery matches connectivity**
    - **Validates: Requirements 5.3, 5.4**

  - [x] 3.9 Write property test for rail determinism
    - **Property 4: Rail discovery is deterministic**
    - **Validates: Requirements 5.7**

  - [x] 3.10 Write property test for train purchase
    - **Property 5: Train purchase is an affordability gate**
    - **Validates: Requirements 6.3, 6.4**

  - [x] 3.11 Write property test for train upgrade
    - **Property 6: Train upgrade is a currency-and-level gate**
    - **Validates: Requirements 6.5, 6.6**

  - [x] 3.12 Write property test for rail accrual
    - **Property 7: Rail accrual never exceeds capacity or the settle cap**
    - **Validates: Requirements 6.7, 6.8**

  - [x] 3.13 Write property test for rail collection
    - **Property 8: Rail currency collection is exact and idempotent**
    - **Validates: Requirements 6.9, 6.10**

  - [x] 3.14 Write property test for rail currency invariant
    - **Property 9: Rail currency invariant**
    - **Validates: Requirements 6.11**

  - [x] 3.15 Write unit tests for rail and trains
    - Cover `rail.ts`, `trains.ts`, the three Action_Contracts, and confirm existing streetcar tests pass unchanged
    - _Requirements: 1.4, 5.8, 6.15_

- [x] 4. Checkpoint - M2 Test_Gate
  - Run `pnpm vitest run` and `pnpm tsc --noEmit`. Both must exit 0 before M3 starts. Ask the user if questions arise.
  - _Requirements: 1.2, 1.3_

- [x] 5. M3 Vu Tower
  - [x] 5.1 Add Vu tuning, items, state and building
    - Add the `VU_TOWER` block to `lib/game/tuning.ts` and optional `vu` to `CityState`
    - Add `vu_circuit`, `vu_coil` and `vu_lens` and obtain them through the keyed reward tables
    - Add the `vu_tower` definition (unlock population 90,000, cost 40,000 Simoleons) in `lib/game/config.ts`
    - Add `VU_TOWER` rows to `docs/parity-sources.md` as unsourced
    - _Requirements: 7.1, 7.2, 7.3, 7.6, 3.4, 3.6_

  - [x] 5.2 Add Vu Tower placement rules
    - Read `validatePlacement` in `lib/game/engine.ts` first
    - Add the population gate (`locked`) and one-per-city rule (`occupied`) following the City Hall pattern
    - _Requirements: 2.4, 7.4, 7.5_

  - [x] 5.3 Implement `lib/game/vu.ts`
    - Implement `launchVuDisaster` (checks in order: tower, cooldown, level, items) and `upgradeVuTower` with the Idempotency_Guard
    - Damage only non-road buildings in radius, never the tower, and reuse `BuildingDamage` so `repairBuilding` works
    - _Requirements: 7.7, 7.8, 7.9, 7.10, 7.11, 7.12, 7.13, 7.14, 7.15, 7.16, 7.17, 7.18_

  - [x] 5.4 Add Action_Schemas and dispatch cases for Vu
    - Extend `lib/server/cityActions.ts` for `launchVuDisaster` and `upgradeVuTower`
    - _Requirements: 1.4, 7.7_

  - [x] 5.5 Build the Vu Tower panel, effects and legacy toggle label
    - Create `components/vu-tower-panel.tsx` and launched-disaster visual effects
    - Label the existing disaster toggle as legacy; keep it off by default
    - _Requirements: 7.19, 7.21_

  - [x] 5.6 Write unit tests for Vu
    - Cover the Action_Contracts, and confirm `disasters.test.ts` passes without change
    - _Requirements: 7.7, 7.20_

  - [x] 5.7 Write property test for Vu Tower placement
    - **Property 10: Vu Tower placement is population-and-uniqueness gated**
    - **Validates: Requirements 7.4, 7.5**

  - [x] 5.8 Write property test for the launch precondition gate
    - **Property 11: Launching a Vu disaster is a layered precondition gate**
    - **Validates: Requirements 7.8, 7.9, 7.10, 7.11**

  - [x] 5.9 Write property test for Vu damage scope
    - **Property 12: Vu disaster damage excludes roads and the tower**
    - **Validates: Requirements 7.12**

  - [x] 5.10 Write property test for Vu points
    - **Property 13: Vu points formula**
    - **Validates: Requirements 7.13**

  - [x] 5.11 Write property test for Vu cooldown
    - **Property 14: Vu disaster cooldown gate**
    - **Validates: Requirements 7.14**

  - [x] 5.12 Write property test for Vu Tower upgrade
    - **Property 15: Vu Tower upgrade is a currency-and-level gate**
    - **Validates: Requirements 7.15, 7.16**

  - [x] 5.13 Write property test for disaster unlock monotonicity
    - **Property 16: Tower level unlocks disaster types monotonically**
    - **Validates: Requirements 7.17**

- [x] 6. Checkpoint - M3 Test_Gate
  - Run `pnpm vitest run` and `pnpm tsc --noEmit`. Both must exit 0 before M4 starts. Ask the user if questions arise.
  - _Requirements: 1.2, 1.3_

- [x] 7. M4 Future District and OMEGA economy
  - [x] 7.1 Add Future District data
    - Add optional `neoCredits` to `CityState`
    - In `lib/game/config.ts` add `neo_exchange`, `neo_vault`, `neo_bank`, `courier_drone`, Omega residences, `omega_*` materials, items and recipes, a `future-only` flag on `BuildingDef`, and a `control` entry in `SERVICE_NETWORKS`
    - Use only the original names from Requirement 8.1
    - _Requirements: 8.1, 8.6, 8.9, 8.10, 8.11_

  - [x] 7.2 Implement `lib/game/future.ts`
    - Implement `checkFutureDistrictCreation` (Capital level 30, one per account), `FUTURE_DISTRICT_THEME`, the widened `themedRegionById`, Neo Exchange buy/sell Actions and delivery crediting of `neoCredits`
    - _Requirements: 8.2, 8.3, 8.4, 8.7, 8.8, 8.15_

  - [x] 7.3 Add the future-only placement rule
    - Read `validatePlacement` in `lib/game/engine.ts` first; reject future-only buildings outside a Future_District
    - _Requirements: 2.4, 8.5_

  - [x] 7.4 Add Control_Grid coverage and Courier_Drone collection
    - Read `lib/game/coverage.ts` first; append `control` to `NET_KINDS` and the `resolveNet` sequence
    - Auto-collect finished jobs during `settle` only for Courier_Drones covered by a powered Control_Grid
    - _Requirements: 2.1, 8.11, 8.12, 8.13_

  - [x] 7.5 Add Action_Schemas and dispatch cases for Future District
    - Extend `lib/server/cityActions.ts` for founding and Neo Exchange Actions
    - _Requirements: 8.15_

  - [x] 7.6 Build the Future District UI
    - Add the Future_District card with the level 30 requirement to `components/satellite-panel.tsx`
    - Create the Neo Exchange panel
    - _Requirements: 8.14_

  - [x] 7.7 Extend `config.test.ts` recipe checks
    - Cover the new `omega_*` recipe ids
    - _Requirements: 8.16_

  - [x] 7.8 Write property test for Future District founding
    - **Property 17: Future District founding is a level-and-uniqueness gate**
    - **Validates: Requirements 8.2, 8.3, 8.4**

  - [x] 7.9 Write property test for future-only placement
    - **Property 18: Future-only buildings are confined to the Future District**
    - **Validates: Requirements 8.5**

  - [x] 7.10 Write property test for Neo Credits
    - **Property 19: Neo Credits invariant**
    - **Validates: Requirements 8.7, 8.8**

  - [x] 7.11 Write property test for Courier Drone collection
    - **Property 20: Courier Drone collection is gated by powered Control Grid coverage**
    - **Validates: Requirements 8.12, 8.13**

  - [x] 7.12 Write unit tests for Future District
    - Cover naming constants, the Action_Contracts, and `.db.test.ts` cases for Neo Exchange persistence
    - _Requirements: 8.1, 8.15_

- [x] 8. Checkpoint - M4 Test_Gate
  - Run `pnpm vitest run` and `pnpm tsc --noEmit`. Both must exit 0 before M5 starts. Ask the user if questions arise.
  - _Requirements: 1.2, 1.3_

- [x] 9. M5 Weekly assignments and Contest of Mayors
  - [x] 9.1 Extract RNG helpers to `lib/game/rng.ts`
    - Move `hashString`, `rngFor` and `randInt` verbatim from `lib/game/disasters.ts` and import them back
    - _Requirements: 9.1, 9.2_

  - [x] 9.2 Add the `CONTEST` tuning block
    - Add `assignmentsPerWeek`, `weeklyPassPointCap`, `leagueCount` and `promotionFraction` to `lib/game/tuning.ts` and rows to `docs/parity-sources.md`
    - _Requirements: 9.3, 3.4, 3.6_

  - [x] 9.3 Implement `lib/game/contest.ts`
    - Implement `weekIndexAt`, `weekWindow`, `assignmentsForWeek`, `nextLeague` and `settleContestWeek` (idempotent via a settled-week stamp)
    - _Requirements: 9.4, 9.5, 9.6, 9.7, 9.8, 9.9, 9.13, 9.14, 9.15, 9.16, 9.17_

  - [x] 9.4 Implement Assignment claim with the Weekly_Pass_Cap
    - Wrap `addPassPoints` in `lib/game/mayorsPass.ts` so cumulative Assignment grants per Contest_Week never exceed `weeklyPassPointCap`; claiming twice grants once
    - _Requirements: 9.10, 9.11, 9.12_

  - [x] 9.5 Add the contest server layer
    - Create migration `0123_contest.sql`, `lib/server/contest.ts` (modeled on `lib/server/mayorsPass.ts`) and API routes for read and claim
    - _Requirements: 9.18_

  - [x] 9.6 Add Action_Schemas and dispatch cases for contest Actions
    - Extend `lib/server/cityActions.ts` for any new Action introduced in this milestone
    - _Requirements: 9.19_

  - [x] 9.7 Build the contest panel
    - Create the panel and mount it in `components/game-app.tsx`
    - _Requirements: 9.18_

  - [x] 9.8 Verify events and record changes
    - Confirm `Weekend Builders` and `Trade Festival` still work; log any change in `docs/parity-changes.md`
    - _Requirements: 9.20, 3.1_

  - [x] 9.9 Write property test for assignment determinism and size
    - **Property 21: Weekly assignments are deterministic and exactly sized**
    - **Validates: Requirements 9.5, 9.6**

  - [x] 9.10 Write property test for week windows
    - **Property 22: Contest week windows tile exactly**
    - **Validates: Requirements 9.7**

  - [x] 9.11 Write property test for assignment targets
    - **Property 23: Assignment targets are league-consistent and league-monotonic**
    - **Validates: Requirements 9.8, 9.9**

  - [x] 9.12 Write property test for the claim cap
    - **Property 24: Assignment claim is idempotent and cap-respecting regardless of order**
    - **Validates: Requirements 9.11, 9.12**

  - [x] 9.13 Write property test for league movement
    - **Property 25: League promotion and demotion bounds**
    - **Validates: Requirements 9.14, 9.15**

  - [x] 9.14 Write property test for settlement idempotency
    - **Property 26: Contest settlement is idempotent**
    - **Validates: Requirements 9.17**

  - [x] 9.15 Write unit and database tests for contest
    - Cover the unchanged disaster schedule after the RNG move, the Action_Contracts, and 1 to 3 `lib/server/contest.ts` cases in a `.db.test.ts`
    - _Requirements: 9.2, 9.18, 9.19_

- [x] 10. Checkpoint - M5 Test_Gate
  - Run `pnpm vitest run` and `pnpm tsc --noEmit`. Both must exit 0 before M6 starts. Ask the user if questions arise.
  - _Requirements: 1.2, 1.3_

- [x] 11. M6 Hot Spots and service taxonomy
  - [x] 11.1 Rework Hot Spots
    - Read `lib/game/specializations.ts` and `SPECIALIZATION_CAPS` handling first
    - Set `HOT_SPOTS.unlockPopulation` to 1,000, add five region-tied Hot_Spots with `nativeRegion` and levels, keep the six old ids as `retired` definitions, add `hotSpotBonusFactor`, and apply it before the max-not-sum logic in `specializationBonusFor`
    - _Requirements: 2.5, 10.1, 10.4, 10.5, 10.6, 10.7, 10.14_

  - [x] 11.2 Add `debitRegionalCurrency` and `upgradeHotSpot`
    - Add `debitRegionalCurrency` beside `creditRegionalCurrency` in `lib/server/store.ts` (or `lib/game/store.ts`), implement `upgradeHotSpot` with the Idempotency_Guard, and add its schema and dispatch case in `lib/server/cityActions.ts`
    - _Requirements: 10.8, 10.9, 10.10, 10.11, 10.12, 10.13, 1.4_

  - [x] 11.3 Group `ESSENTIAL_SERVICES`
    - Read `lib/game/coverage.ts` first; add `group` to each entry in `lib/game/config.ts` and render Basic, Emergency and Specialization headings in `components/game-app.tsx`
    - Do not change coverage distance behavior
    - _Requirements: 2.1, 11.1, 11.2, 11.3, 11.4, 11.5, 11.6, 11.7_

  - [x] 11.4 Record M6 docs
    - Log the 4000 to 1000 unlock change and the six-building replacement in `docs/parity-changes.md`; add `hotSpotBonusFactor` growth to `docs/parity-sources.md` as unsourced
    - _Requirements: 3.1, 3.3, 3.4, 10.14_

  - [x] 11.5 Write property test for the Hot Spots unlock boundary
    - **Property 27: Hot Spots unlock boundary**
    - **Validates: Requirements 10.2, 10.3**

  - [x] 11.6 Write property test for the bonus factor
    - **Property 28: Hot Spot bonus factor is increasing in level**
    - **Validates: Requirements 10.6**

  - [x] 11.7 Write property test for the specialization cap
    - **Property 29: Hot Spot bonus stays within the specialization cap**
    - **Validates: Requirements 10.7**

  - [x] 11.8 Write property test for Hot Spot upgrade
    - **Property 30: Hot Spot upgrade is a target-currency-level gate**
    - **Validates: Requirements 10.9, 10.10, 10.11, 10.12, 10.13**

  - [x] 11.9 Write property test for service grouping
    - **Property 31: Service grouping does not change coverage**
    - **Validates: Requirements 11.6**

  - [x] 11.10 Write unit tests for Hot Spots and groups
    - Assert one Hot_Spot per ladder region, `nativeRegion` ids exist, old saved Hot_Spots still load, and the group assignment per service id
    - _Requirements: 10.4, 10.5, 10.14, 11.2, 11.3, 11.4_

- [x] 12. Checkpoint - M6 Test_Gate
  - Run `pnpm vitest run` and `pnpm tsc --noEmit`. Both must exit 0 before M7 starts. Ask the user if questions arise.
  - _Requirements: 1.2, 1.3_

- [x] 13. M7 Currency and economy
  - [x] 13.1 Add `CURRENCY_LABELS` and relabel City Cash
    - Add `CURRENCY_LABELS` to `lib/game/config.ts` and replace every visible "City Cash" string in `components/` and `app/`
    - Leave the `cityCash` field, ledger kinds and DB columns unchanged
    - _Requirements: 12.1, 12.2, 12.3_

  - [x] 13.2 Implement Temp_Storage
    - Read the `storageCapacity` signature in `lib/game/engine.ts` first
    - Add optional `tempStorage` to `CityState` and `MAYORS_PASS.premiumPlusStorageBoost` to `lib/game/tuning.ts`
    - Extend `storageCapacity` with `tempStorage` and `now`, update its call sites, set `tempStorage` on `premium_plus` purchase, and clear it in `settle` at expiry
    - Keep purchases simulated in City Cash
    - _Requirements: 2.6, 12.4, 12.5, 12.6, 12.7, 12.10_

  - [x] 13.3 Make Mayor's Pass thresholds and rewards explicit
    - Replace `MAYORS_PASS_THRESHOLDS` with a literal 30-number array and `MAYORS_PASS_REWARDS` with literal per-tier, per-track rewards
    - Update dependent tests and log the change in `docs/parity-changes.md`
    - _Requirements: 12.8, 12.9, 12.11, 3.1_

  - [x] 13.4 Write property test for Temp_Storage
    - **Property 32: Temp Storage boost is time-gated and additive**
    - **Validates: Requirements 12.5, 12.6, 12.7**

  - [x] 13.5 Write property test for tier functions
    - **Property 33: Mayor's Pass tier functions are consistent with the threshold array**
    - **Validates: Requirements 12.8**

  - [x] 13.6 Write unit tests for currency labels
    - Assert `CURRENCY_LABELS` values, no visible "City Cash" string remains, and the `premium_plus` purchase sets `tempStorage`
    - _Requirements: 12.1, 12.2, 12.5_

- [x] 14. Checkpoint - M7 Test_Gate
  - Run `pnpm vitest run` and `pnpm tsc --noEmit`. Both must exit 0 before M8 starts. Ask the user if questions arise.
  - _Requirements: 1.2, 1.3_

- [x] 15. M8 Meteorology Center, lighting, Architect's Shop, VIP Club
  - [x] 15.1 Implement `lib/game/lighting.ts`
    - Add `LIGHTING_PRESETS`, `TimeOfDayMode`, `lightingAt`, and optional `CityState.timeOfDay`
    - _Requirements: 13.1, 13.2, 13.3, 13.4, 13.7_

  - [x] 15.2 Implement the VIP Club server layer
    - Create migration `0124_vip_club.sql` and server logic that adds VIP points on City Cash spend and grants each milestone once
    - _Requirements: 14.5, 14.6, 14.7_

  - [x] 15.3 Implement the Architect's Shop
    - Add `ARCHITECT_SHOP` to `lib/game/tuning.ts`, `lib/game/architect.ts` with `architectWindow` and `architectOffers`, and the `architect` store section value
    - _Requirements: 14.1, 14.2, 14.3, 14.4_

  - [x] 15.4 Add the Meteorology Center, `setTimeOfDay` and Festival of Lights data
    - Add the `meteorology_center` definition and implement `setTimeOfDay` (requires an active, connected center)
    - Define the shore building, canal landscape item, light-themed buildings and expanded weekly Assignment templates as data with original names
    - _Requirements: 13.5, 13.6, 14.8_

  - [x] 15.5 Add Action_Schemas and dispatch cases
    - Extend `lib/server/cityActions.ts` for `setTimeOfDay`, Architect purchases and VIP milestone claims
    - _Requirements: 13.5, 14.9_

  - [x] 15.6 Build M8 UI
    - Derive ambient light, sun light and sky in the 3D scene from the city's Lighting_Preset
    - Add the time-of-day control, Architect's Shop panel and VIP Club panel
    - _Requirements: 13.8, 14.1, 14.5_

  - [x] 15.7 Record M8 docs
    - Add `ARCHITECT_SHOP` and VIP rate rows to `docs/parity-sources.md` as unsourced
    - _Requirements: 3.3, 3.4, 3.6_

  - [x] 15.8 Write property test for paused lighting
    - **Property 34: Paused cycle lighting is time-invariant**
    - **Validates: Requirements 13.2**

  - [x] 15.9 Write property test for fixed-mode lighting
    - **Property 35: Fixed-mode lighting matches its preset**
    - **Validates: Requirements 13.3**

  - [x] 15.10 Write property test for the Meteorology Center gate
    - **Property 36: Time-of-day change requires an active Meteorology Center**
    - **Validates: Requirements 13.6**

  - [x] 15.11 Write property test for Architect offers
    - **Property 37: Architect offers are deterministic and exactly sized**
    - **Validates: Requirements 14.3, 14.4**

  - [x] 15.12 Write property test for VIP points
    - **Property 38: VIP points and milestone claims**
    - **Validates: Requirements 14.6, 14.7**

  - [x] 15.13 Write unit tests for M8
    - Cover the Action_Contracts, per-city `timeOfDay`, and Festival of Lights data shape
    - _Requirements: 13.5, 13.7, 14.8, 14.9_

- [x] 16. Checkpoint - M8 Test_Gate
  - Run `pnpm vitest run` and `pnpm tsc --noEmit`. Both must exit 0 before M9 starts. Ask the user if questions arise.
  - _Requirements: 1.2, 1.3_

- [x] 17. M9 Visual catalogue and visual regression
  - [x] 17.1 Split the model chain into a registry
    - Move the model chain of `components/city-scene-3d.tsx` into `components/buildings/*.tsx` with `BUILDING_MODEL_REGISTRY`, a `GenericBox` fallback and a `KNOWN_FALLBACKS` set
    - _Requirements: 15.1, 15.3_

  - [x] 17.2 Add models until `KNOWN_FALLBACKS` is empty
    - Add a model for every shipped building id so no shipped id renders with `GenericBox`
    - _Requirements: 15.3, 15.4_

  - [x] 17.3 Add water, canal and bridge
    - Add `water`, `canal` and `bridge` definitions and an animated water material
    - _Requirements: 15.6_

  - [x] 17.4 Add night bloom
    - Apply bloom only to windows and lamps when the preset has `nightLights` true
    - _Requirements: 15.5_

  - [x] 17.5 Render regional props and palettes
    - Render `mapLayout.props` per region and apply `mapLayout.palette` to ground and water
    - _Requirements: 15.7, 15.8_

  - [x] 17.6 Add mobile controls
    - Extend `components/use-layout-mode.ts`; show the build menu as a bottom sheet below 768 px, add pinch zoom and one-finger pan, and size touch targets to at least 44 px
    - _Requirements: 15.9, 15.10, 15.11_

  - [x] 17.7 Install and configure Playwright
    - Add Playwright as a dependency and create a working `playwright.config.ts`
    - _Requirements: 16.1_

  - [x] 17.8 Write `components/building-models.test.ts`
    - Assert every id that renders with `GenericBox` is in `KNOWN_FALLBACKS`, and that `KNOWN_FALLBACKS` is empty after M9
    - _Requirements: 15.2, 15.3, 15.4_

  - [x] 17.9 Write `e2e/visual.spec.ts` and commit baselines
    - Load fixed fixtures (one per region and one night scene), assert with `toHaveScreenshot()`, and commit the Visual_Baseline files with no EA screenshots
    - _Requirements: 16.2, 16.3, 16.4, 16.5_

- [x] 18. Checkpoint - M9 Test_Gate
  - Run `pnpm vitest run` and `pnpm tsc --noEmit`. Both must exit 0 before M10 starts. Ask the user if questions arise.
  - _Requirements: 1.2, 1.3_

- [x] 19. M10 Traffic model
  - [x] 19.1 Rewrite `computeTraffic`
    - Read `lib/game/traffic.ts` and its callers in `lib/game/engine.ts` first
    - Keep the signature and return type; route each residential zone to its nearest job or shop through `buildRoadGraph` and `findRoute`, assign load along the path, and assign none when unreachable
    - _Requirements: 2.3, 17.1, 17.2, 17.3, 17.4, 17.5, 17.6_

  - [x] 19.2 Feed Trip_Load into vehicle cost and speed
    - Pass the load into `segmentCost` and `vehicleSpeed` in `lib/game/vehicles.ts`; leave `vehicles.property.test.ts` unchanged
    - _Requirements: 17.7, 17.8_

  - [x] 19.3 Write property test for path-confined load
    - **Property 39: Trip load is confined to the routed path**
    - **Validates: Requirements 17.3**

  - [x] 19.4 Write property test for parallel roads
    - **Property 40: Adding a parallel path lowers peak load on the original path**
    - **Validates: Requirements 17.4**

  - [x] 19.5 Write property test for traffic determinism
    - **Property 41: Traffic model is deterministic**
    - **Validates: Requirements 17.5**

  - [x] 19.6 Write property test for unreachable zones
    - **Property 42: Unreachable zones carry no load**
    - **Validates: Requirements 17.6**

  - [x] 19.7 Write unit tests for traffic
    - Cover a single home and shop on a straight road, and confirm `vehicles.property.test.ts` passes unchanged
    - _Requirements: 17.3, 17.8_

  - [x] 19.8 Write cross-milestone regression tests
    - Load a CityState saved before this feature and assert defaults for each new field, assert repeated idempotency keys return the recorded result, scan source and assets for EA names, and confirm City Wars, clubs, order book and escrow tests pass
    - _Requirements: 1.6, 1.7, 1.8, 1.9, 1.10_

- [x] 20. Final checkpoint - M10 Test_Gate
  - Run `pnpm vitest run` and `pnpm tsc --noEmit`. Both must exit 0. Ask the user if questions arise.
  - _Requirements: 1.2, 1.3_

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP. This includes the test files the requirements name (`parity-sources.test.ts`, `building-models.test.ts`, `e2e/visual.spec.ts`), so skipping them leaves Requirements 3.5, 15.2 and 16.2 to 16.5 unmet.
- Each checkpoint is the Test_Gate for its milestone. A milestone stays open until the gate passes (Requirement 1.3).
- Property tests validate universal properties from design.md. Unit tests validate examples and edge cases.
- The dependency graph orders waves by milestone because later milestones edit files shared with earlier ones (`tuning.ts`, `config.ts`, `engine.ts`, `cityActions.ts`, `game-app.tsx`, `city-scene-3d.tsx`).

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.3"] },
    { "id": 2, "tasks": ["1.4", "1.5", "1.6", "1.7"] },
    { "id": 3, "tasks": ["3.1"] },
    { "id": 4, "tasks": ["3.2"] },
    { "id": 5, "tasks": ["3.3", "3.8", "3.9"] },
    { "id": 6, "tasks": ["3.4", "3.5", "3.7", "3.10", "3.11", "3.12", "3.13", "3.14"] },
    { "id": 7, "tasks": ["3.6", "3.15"] },
    { "id": 8, "tasks": ["5.1"] },
    { "id": 9, "tasks": ["5.2", "5.3"] },
    { "id": 10, "tasks": ["5.4", "5.7", "5.8", "5.9", "5.10", "5.11", "5.12", "5.13"] },
    { "id": 11, "tasks": ["5.5", "5.6"] },
    { "id": 12, "tasks": ["7.1"] },
    { "id": 13, "tasks": ["7.2", "7.3"] },
    { "id": 14, "tasks": ["7.4", "7.5", "7.7", "7.8", "7.9"] },
    { "id": 15, "tasks": ["7.6", "7.10", "7.11", "7.12"] },
    { "id": 16, "tasks": ["9.1", "9.2"] },
    { "id": 17, "tasks": ["9.3"] },
    { "id": 18, "tasks": ["9.4", "9.9", "9.10", "9.11", "9.13", "9.14"] },
    { "id": 19, "tasks": ["9.5", "9.12"] },
    { "id": 20, "tasks": ["9.6", "9.7", "9.8", "9.15"] },
    { "id": 21, "tasks": ["11.1"] },
    { "id": 22, "tasks": ["11.2", "11.3", "11.5", "11.6", "11.7"] },
    { "id": 23, "tasks": ["11.4", "11.8", "11.9", "11.10"] },
    { "id": 24, "tasks": ["13.1"] },
    { "id": 25, "tasks": ["13.2", "13.3"] },
    { "id": 26, "tasks": ["13.4", "13.5", "13.6"] },
    { "id": 27, "tasks": ["15.1", "15.2"] },
    { "id": 28, "tasks": ["15.3", "15.8", "15.9", "15.12"] },
    { "id": 29, "tasks": ["15.4", "15.11"] },
    { "id": 30, "tasks": ["15.5", "15.7", "15.10"] },
    { "id": 31, "tasks": ["15.6", "15.13"] },
    { "id": 32, "tasks": ["17.1"] },
    { "id": 33, "tasks": ["17.2", "17.3"] },
    { "id": 34, "tasks": ["17.4", "17.7", "17.8"] },
    { "id": 35, "tasks": ["17.5"] },
    { "id": 36, "tasks": ["17.6"] },
    { "id": 37, "tasks": ["17.9"] },
    { "id": 38, "tasks": ["19.1"] },
    { "id": 39, "tasks": ["19.2", "19.3", "19.4", "19.5", "19.6"] },
    { "id": 40, "tasks": ["19.7", "19.8"] }
  ]
}
```
