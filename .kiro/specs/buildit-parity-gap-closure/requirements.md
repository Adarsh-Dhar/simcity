# Requirements Document

## Introduction

This feature closes the gaps found in an audit of the Game against SimCity BuildIt, using the ten-milestone code change plan (M1 to M10) as the scope. The reference date is 27 November 2026. Milestones are delivered in dependency order: M1 region ladder, M2 trains and rail, M3 Vu Tower, M4 Future District and OMEGA, M5 weekly assignments and Contest of Mayors, M6 Hot Spots and service taxonomy, M7 currency and economy, M8 seasonal systems, M9 visual catalogue, M10 traffic.

Decisions that apply to every milestone:

- The plan wins over the three existing specs (`simcity-buildit-parity`, `mayors-network-online`, `buildit-parity-completion`). Where the plan conflicts with shipped behavior, the shipped behavior and its tests are updated, and each change is recorded.
- Original region names are kept. No EA artwork, names, audio, text or icons are used.
- Purchases stay simulated in City Cash. No real-money payment is added.
- City Wars, clubs, the order book and escrow contracts are kept.
- New CityState fields are optional, and CITY_SCHEMA_VERSION is not changed.
- Constants the plan marks TUNE or SRC? are placeholders and are recorded as unsourced.
- EA does not publish most costs, timers and drop rates, so the Game delivers the correct structure and mechanics and does not claim numeric equivalence.

## Glossary

- **Game**: The Next.js, React Three Fiber, PostgreSQL and vitest application in this repository.
- **CityState**: The serialized state of one city, defined in `lib/game/types.ts`.
- **Capital**: The player's primary city.
- **Satellite_City**: A secondary city founded in a region, created through `lib/game/satellite.ts`.
- **Region_Ladder**: The ordered list of regions a player can found, with a gate for each.
- **Retired_Region**: A region definition flagged `retired` that stays resolvable but cannot be founded. The `tech` region is the only Retired_Region.
- **Total_Population**: The sum of population across the Capital and all Satellite_Cities of an account.
- **Action**: A state-changing operation on a CityState, dispatched through `lib/server/cityActions.ts`.
- **Action_Function**: A pure function with signature `(city, ...args, now, idempotencyKey?) => ActionResult` that implements one Action.
- **Idempotency_Guard**: The pattern in which an Action_Function begins with the `duplicateAction` check and ends with `withIdempotencyKey`.
- **Action_Schema**: The zod schema for an Action in `lib/server/cityActions.ts`.
- **Dispatch_Case**: The `case` in the dispatch of `lib/server/cityActions.ts` that routes an Action to its Action_Function.
- **Action_Contract**: An Action_Function with Idempotency_Guard, an Action_Schema, a Dispatch_Case and a test file, plus a property test where an invariant holds for all inputs.
- **Test_Gate**: The run of `pnpm vitest run` and `pnpm tsc --noEmit`, both of which exit with code 0.
- **Parity_Sources_Doc**: The file `docs/parity-sources.md`, listing each constant, its value, its status (sourced or unsourced) and a source note.
- **Change_Log**: The file `docs/parity-changes.md`, recording each shipped behavior and test changed because the plan won over an existing spec.
- **Rail_Line**: A connected sequence of `train_station` and `train_track` buildings discovered by `lib/game/rail.ts`.
- **Rail_Currency**: The currency stored in `CityState.railCurrency`, earned by train trips and spent on train upgrades.
- **Vu_Tower**: The `vu_tower` building through which a player launches disasters on the player's own city.
- **Vu_Points**: Points stored in `CityState.vu`, earned by launching disasters and spent on upgrading the Vu_Tower.
- **Legacy_Disaster_Scheduler**: The existing random disaster scheduler in `lib/game/disasters.ts`.
- **Future_District**: A Satellite_City with theme id `future`.
- **Neo_Credits**: The currency stored in `CityState.neoCredits`, used only inside a Future_District.
- **Control_Grid**: A service network with id `control`, covering buildings within a radius of powered Control Grid buildings.
- **Courier_Drone**: A building that collects finished production jobs automatically while covered by a Control_Grid.
- **Assignment**: A weekly task generated deterministically for a week and a League.
- **Contest_Week**: A week window computed by `weekIndexAt` and `weekWindow`.
- **League**: One of six tiers, indexed 0 to 5, in which players are ranked for a Contest_Week.
- **Weekly_Pass_Cap**: The maximum Mayor's Pass points obtainable from Assignments in one Contest_Week.
- **Hot_Spot**: A building of the `hot_spots` specialization that has a native region and levels.
- **Regional_Currency**: A per-region currency debited through `debitRegionalCurrency`.
- **SimCash**: The display label for the `cityCash` field, defined in `CURRENCY_LABELS`.
- **Temp_Storage**: The optional `CityState.tempStorage` value, `{ amount, until }`, that adds storage capacity until `until`.
- **Meteorology_Center**: The `meteorology_center` building that permits changing the time of day of its city.
- **Lighting_Preset**: An entry of `LIGHTING_PRESETS` in `lib/game/lighting.ts`.
- **VIP_Club**: The Mayor's VIP Club loyalty system, which awards points for City Cash spent.
- **KNOWN_FALLBACKS**: The list in `components/building-models.test.ts` of building ids that render with the `GenericBox` fallback model.
- **Visual_Baseline**: A committed Playwright baseline screenshot produced by `e2e/visual.spec.ts`.
- **Traffic_Model**: The function in `lib/game/traffic.ts` that `lib/game/engine.ts` calls to produce road load.
- **Trip_Load**: The trips per hour assigned to each road segment by the Traffic_Model.

## Requirements

### Requirement 1: Delivery process and shared conventions

**User Story:** As a maintainer, I want every milestone delivered in order with the same checks and conventions, so that regressions are caught early and the work stays consistent.

#### Acceptance Criteria

1. THE Game SHALL deliver milestones in the order M1, M2, M3, M4, M5, M6, M7, M8, M9, M10.
2. WHEN a milestone is complete, THE Game SHALL pass the Test_Gate before work on the next milestone begins.
3. IF the Test_Gate fails for a milestone, THEN THE Game SHALL keep that milestone open until the failure is fixed.
4. THE Game SHALL provide an Action_Contract for every new Action introduced by M2 to M9.
5. THE Game SHALL declare every new CityState field as optional.
6. THE Game SHALL keep the value of CITY_SCHEMA_VERSION unchanged.
7. WHEN a CityState saved before this feature is loaded, THE Game SHALL load the CityState without migration and treat each absent new field as its default value.
8. WHEN an Action_Function receives an idempotency key that was already applied, THE Action_Function SHALL return the previously recorded result and leave the CityState unchanged.
9. THE Game SHALL contain no EA artwork, names, audio, text or icons in source, assets or committed screenshots.
10. THE Game SHALL keep City Wars, clubs, the order book and escrow contracts working, and the existing tests for those features SHALL pass.

### Requirement 2: Pre-edit code reading

**User Story:** As a maintainer, I want the code the plan did not read to be read before editing, so that edits fit real behavior and not assumptions.

#### Acceptance Criteria

1. WHEN a milestone edits distance code in `lib/game/coverage.ts`, THE Game SHALL have that code read and its behavior noted before the edit.
2. WHEN M2 generalizes line discovery, THE Game SHALL have the line walk in `lib/game/streetcars.ts` read and its behavior noted before the edit.
3. WHEN M10 replaces the Traffic_Model body, THE Game SHALL have `lib/game/traffic.ts` read, including the return type of the function that `lib/game/engine.ts` calls, before the edit.
4. WHEN M3 or M4 adds a placement rule, THE Game SHALL have the placement validation in `lib/game/engine.ts` read before the edit.
5. WHEN M6 changes Hot_Spot bonuses, THE Game SHALL have the specialization bonus summation and `SPECIALIZATION_CAPS` handling read before the edit.
6. WHEN M7 adds Temp_Storage, THE Game SHALL have the signature of `storageCapacity` read before the edit.

### Requirement 3: Conflict recording and unsourced constants

**User Story:** As a maintainer, I want every override of shipped behavior and every placeholder number recorded, so that nothing silently diverges from the existing specs or claims false parity.

#### Acceptance Criteria

1. WHEN a milestone changes shipped behavior or an existing test that an existing spec defined, THE Game SHALL add an entry to the Change_Log naming the spec, the old behavior, the new behavior and the changed test files.
2. THE Parity_Sources_Doc SHALL list every exported constant of `lib/game/tuning.ts`, with its value, a status of sourced or unsourced, and a source note.
3. THE Parity_Sources_Doc SHALL list every constant that M1 to M10 add or change in `lib/game/config.ts`.
4. WHEN a constant is marked TUNE or SRC? in the plan, THE Parity_Sources_Doc SHALL record the constant with status unsourced.
5. THE Game SHALL include a test, `lib/game/parity-sources.test.ts`, that fails when an exported constant of `lib/game/tuning.ts` has no row in the Parity_Sources_Doc.
6. WHEN a new export is added to `lib/game/tuning.ts`, THE Game SHALL add the matching row to the Parity_Sources_Doc in the same milestone.

### Requirement 4: M1 Region ladder

**User Story:** As a player, I want five regions that unlock in the BuildIt order, so that regional progression follows the real game's pacing.

#### Acceptance Criteria

1. THE Region_Ladder SHALL contain the regions `forest`, `desert`, `industrial`, `tundra` and `island`, in that order.
2. THE Region_Ladder SHALL gate `forest` at Capital level 25.
3. THE Region_Ladder SHALL gate `desert`, `industrial`, `tundra` and `island` at Total_Population of 15,000, 250,000, 1,000,000 and 10,000,000 respectively.
4. THE Game SHALL keep the original names and themes of the five regions.
5. THE Game SHALL mark the `tech` region with a `retired` field, and SHALL expose `RETIRED_REGIONS` and `ALL_REGION_DEFS`, where `ALL_REGION_DEFS` contains the five ladder regions and the Retired_Region.
6. WHEN a player with Capital level 24 requests to found any region, THE Game SHALL reject the request.
7. WHEN a player with Capital level 25 requests to found `forest`, THE Game SHALL accept the request.
8. WHEN a player has Total_Population one below a gate, THE Game SHALL reject a request to found the region of that gate.
9. WHEN a player has Total_Population equal to a gate, THE Game SHALL accept a request to found the region of that gate.
10. IF a request to found `tech` is made, THEN THE Game SHALL reject the request with error `unknown_theme`.
11. WHEN a Satellite_City in `tech` already exists, THE Game SHALL load, settle and save the Satellite_City as before.
12. WHILE a Retired_Region exists, THE Game SHALL keep its Regional_Currency, `highland_bits`, spendable in the regional store.
13. THE Game SHALL update `lib/game/tuning.ts`, `lib/game/config.ts`, `lib/game/themes.ts`, `lib/server/store.ts`, `lib/game/satellite.ts` and `docs/tuning.md` to reflect the ladder.
14. THE Game SHALL update the existing tests that index `THEMED_REGIONS`, including `lib/server/__tests__/satellite.db.test.ts`, `lib/game/__tests__/mn-property-22.test.ts` and `lib/game/__tests__/bpc-property-27-31-region-ladder.test.ts`, and SHALL record the changes in the Change_Log.

### Requirement 5: M2 Rail discovery

**User Story:** As a player, I want stations connected by track to form train lines, so that I can build a rail network.

#### Acceptance Criteria

1. THE Game SHALL provide `lib/game/rail.ts` with line discovery generalized from the line walk in `lib/game/streetcars.ts`.
2. THE Game SHALL provide `train_track` and `train_station` building definitions, where `train_station` is distinct from `bus_stop`.
3. WHEN two `train_station` buildings are joined by contiguous `train_track` buildings, THE Game SHALL form one Rail_Line containing both stations.
4. WHEN a `train_station` has no joined `train_track` path to another station, THE Game SHALL form no Rail_Line for that station.
5. THE Game SHALL provide a `TRAINS` tuning block in `lib/game/tuning.ts`.
6. THE Game SHALL provide the optional fields `CityState.rail` and `CityState.railCurrency`.
7. WHEN rail discovery runs twice on the same buildings, THE Game SHALL return the same Rail_Lines.
8. WHEN the generalization of the line walk is complete, THE existing streetcar tests SHALL pass unchanged, or the Change_Log SHALL record each change.

### Requirement 6: M2 Train operation and rail progression

**User Story:** As a player, I want to buy, run and upgrade trains that earn rail currency, so that mass transit is a working progression system.

#### Acceptance Criteria

1. THE Game SHALL provide the Actions `buyTrain`, `upgradeTrain` and `collectRail`, each with an Action_Contract.
2. THE Game SHALL provide `settleRail`, which accrues waiting passengers and Rail_Currency.
3. WHEN `buyTrain` is requested for a Rail_Line, THE Game SHALL deduct the train price in Simoleons and add a level 1 train to that Rail_Line.
4. IF Simoleons are less than the train price, THEN THE Game SHALL reject `buyTrain` and leave the CityState unchanged.
5. WHEN `upgradeTrain` is requested, THE Game SHALL deduct the upgrade cost in Rail_Currency and increase the train level by 1.
6. IF Rail_Currency is less than the upgrade cost or the train is at maximum level, THEN THE Game SHALL reject `upgradeTrain` and leave the CityState unchanged.
7. WHILE a train runs a Rail_Line, THE Game SHALL load each round trip with passengers up to the train capacity from the stations of that Rail_Line and accrue Rail_Currency.
8. WHILE a player is offline, THE Game SHALL accrue passengers for no more than `settleCapHours` hours.
9. WHEN `collectRail` is requested, THE Game SHALL add exactly the pending Rail_Currency to `railCurrency` and set the pending amount to zero.
10. WHEN `collectRail` is repeated with the same idempotency key, THE Game SHALL add the pending Rail_Currency once.
11. THE Game SHALL keep `railCurrency` and the pending amount at zero or above after every Action.
12. THE Game SHALL render `train_station` and `bus_stop` with separate 3D models.
13. THE Game SHALL render running trains through a TrainLayer in `components/city-scene-transit.tsx`.
14. THE Game SHALL provide `components/rail-panel.tsx`, which shows lines, trains, pending Rail_Currency and the buy, upgrade and collect controls.
15. THE Game SHALL provide unit tests and property tests for `lib/game/rail.ts` and `lib/game/trains.ts`.

### Requirement 7: M3 Vu Tower

**User Story:** As a player, I want to collect special items and launch chosen disasters from a tower that I upgrade, so that disasters are a player-driven progression loop.

#### Acceptance Criteria

1. THE Game SHALL provide a `VU_TOWER` tuning block in `lib/game/tuning.ts`.
2. THE Game SHALL provide three special items, `vu_circuit`, `vu_coil` and `vu_lens`, obtainable through the keyed reward tables.
3. THE Game SHALL provide a `vu_tower` building with `unlockPopulation` of 90,000 and a cost of 40,000 Simoleons.
4. IF the population of the city is below 90,000, THEN THE Game SHALL reject placement of the `vu_tower` with error `locked`.
5. IF a `vu_tower` already exists in the city, THEN THE Game SHALL reject placement of a second `vu_tower`.
6. THE Game SHALL provide the optional field `CityState.vu` holding Vu_Points and tower level.
7. THE Game SHALL provide `launchVuDisaster` and `upgradeVuTower` in `lib/game/vu.ts`, each with an Action_Contract.
8. IF `launchVuDisaster` is requested without a Vu_Tower in the city, THEN THE Game SHALL reject the request with error `invalid_state`.
9. IF the tower level is below the level the chosen disaster type requires, THEN THE Game SHALL reject `launchVuDisaster` with error `locked`.
10. IF the city lacks the items the chosen disaster type requires, THEN THE Game SHALL reject `launchVuDisaster` with error `unaffordable` and leave the items unchanged.
11. WHEN `launchVuDisaster` succeeds, THE Game SHALL consume exactly the items the disaster type requires.
12. WHEN `launchVuDisaster` succeeds, THE Game SHALL damage only non-road buildings inside the disaster radius around the target tile, and SHALL leave the `vu_tower` undamaged.
13. WHEN `launchVuDisaster` succeeds, THE Game SHALL add to Vu_Points the base points of the disaster type plus the points-per-building amount multiplied by the number of newly damaged buildings.
14. IF `launchVuDisaster` is requested within the cooldown of the previous launch, THEN THE Game SHALL reject the request.
15. WHEN `upgradeVuTower` succeeds, THE Game SHALL deduct exactly the upgrade cost in Vu_Points and increase the tower level by 1.
16. IF Vu_Points are less than the upgrade cost, THEN THE Game SHALL reject `upgradeVuTower` and leave the CityState unchanged.
17. WHEN the tower level increases, THE Game SHALL unlock the next disaster type.
18. WHEN a building is damaged by a launched disaster, THE Game SHALL let the player restore the building through the existing repair flow.
19. THE Game SHALL keep the Legacy_Disaster_Scheduler as an opt-in toggle that is off by default, and SHALL label the toggle as legacy in the UI.
20. THE existing `disasters.test.ts` SHALL pass without change.
21. THE Game SHALL provide a Vu Tower panel and visual effects for launched disasters.

### Requirement 8: M4 Future District and OMEGA economy

**User Story:** As a player at level 30, I want a Future District with its own currency, goods, services and automation, so that the late game has the depth of the real game's Future Cities.

#### Acceptance Criteria

1. THE Game SHALL use only original names for Future_District features: Neo Credits, Neo Exchange, Neo Vault, Neo Bank, Control Grid, Courier Drones, Omega goods and Omega residences.
2. WHEN a player with Capital level 30 requests to found a Future_District, THE Game SHALL accept the request.
3. IF the Capital level is 29 or lower, THEN THE Game SHALL reject a request to found a Future_District.
4. IF an account already has a Future_District, THEN THE Game SHALL reject a request to found a second Future_District.
5. IF a future-only building is placed in a city that is not a Future_District, THEN THE Game SHALL reject the placement.
6. THE Game SHALL provide the optional field `CityState.neoCredits`.
7. THE Game SHALL keep `neoCredits` at zero or above after every Action.
8. THE Game SHALL change `neoCredits` only through a Future_District delivery or a Neo Exchange transaction.
9. THE Game SHALL provide `omega_*` materials and items, and recipes for them that resolve through `ITEM_RECIPES` or `FACTORY_RECIPES`.
10. THE Game SHALL provide Omega residences as a residential tier set, and Neo Exchange, Neo Vault and Neo Bank buildings.
11. THE Game SHALL provide the Control_Grid as a service network with id `control` that takes part in coverage like the existing service networks.
12. WHILE a Courier_Drone is covered by a powered Control_Grid, THE Game SHALL collect finished production jobs of that city automatically during settle.
13. IF a Courier_Drone is not covered by a powered Control_Grid, THEN THE Game SHALL leave finished production jobs uncollected.
14. THE Game SHALL provide a Future_District card in `components/satellite-panel.tsx` that shows the level 30 requirement, and a Neo Exchange panel.
15. THE Game SHALL provide an Action_Contract for every new Action in this milestone.
16. THE Game SHALL extend the consistency checks in `config.test.ts` to cover the new recipe ids.

### Requirement 9: M5 Weekly assignments and Contest of Mayors

**User Story:** As a player, I want weekly assignments and a league contest tied to Mayor's Pass points, so that weekly play has structure, a cap and rewards.

#### Acceptance Criteria

1. THE Game SHALL move `hashString`, `rngFor` and `randInt` from `lib/game/disasters.ts` to `lib/game/rng.ts`, and SHALL import them back into `lib/game/disasters.ts`.
2. WHEN the helpers are moved, THE Legacy_Disaster_Scheduler SHALL produce the same schedule as before for every seed, and the existing disaster schedule tests SHALL pass without change.
3. THE Game SHALL provide a `CONTEST` tuning block, including `assignmentsPerWeek` and `weeklyPassPointCap`.
4. THE Game SHALL provide `lib/game/contest.ts` with `assignmentsForWeek`, `weekIndexAt`, `weekWindow`, `nextLeague` and `settleContestWeek`.
5. WHEN `assignmentsForWeek` is called twice with the same week and League, THE Game SHALL return the same Assignments.
6. THE Game SHALL return exactly `assignmentsPerWeek` distinct Assignment templates for each week.
7. THE Game SHALL set the `endsAt` of Contest_Week n equal to the `startsAt` of Contest_Week n+1.
8. WHEN two accounts are in the same League in the same Contest_Week, THE Game SHALL give both accounts the same Assignment targets.
9. WHEN a League is higher, THE Game SHALL give Assignment targets higher than those of a lower League.
10. WHEN an Assignment is completed and claimed, THE Game SHALL award contest points and Mayor's Pass points.
11. WHEN the same Assignment is claimed twice, THE Game SHALL grant the reward once.
12. THE Game SHALL keep the Mayor's Pass points granted from Assignments in one Contest_Week at or below the Weekly_Pass_Cap for every claim order.
13. THE Game SHALL provide six Leagues, indexed 0 to 5.
14. WHEN a Contest_Week ends, THE Game SHALL promote the top `ceil(count * 0.2)` ranks of each League by one League, with League 5 as the maximum.
15. WHEN a Contest_Week ends, THE Game SHALL demote the bottom ranks of each League by one League, with League 0 as the minimum, and keep the remaining players in place.
16. WHEN a Contest_Week ends, THE Game SHALL grant the League reward and reset Assignment progress.
17. WHEN `settleContestWeek` runs twice for the same Contest_Week, THE Game SHALL leave the League table unchanged by the second run.
18. THE Game SHALL provide the migration `0123_contest.sql`, `lib/server/contest.ts`, API routes for reading and claiming, and a contest panel.
19. THE Game SHALL provide an Action_Contract for each new Action, and a property test for the Weekly_Pass_Cap.
20. THE Game SHALL keep the events `Weekend Builders` and `Trade Festival` working, and SHALL record any change to them in the Change_Log.

### Requirement 10: M6 Hot Spots

**User Story:** As a player, I want Hot Spots that unlock early, belong to a region and upgrade with regional currency, so that Hot Spots tie into regional play.

#### Acceptance Criteria

1. THE Game SHALL unlock the Hot Spots specialization at a population of 1,000, defined by `HOT_SPOTS.unlockPopulation`.
2. WHEN the population is 999, THE Game SHALL keep the Hot Spots specialization locked.
3. WHEN the population is 1,000, THE Game SHALL unlock the Hot Spots specialization.
4. THE Game SHALL provide one Hot_Spot for each Region_Ladder region, each with a `nativeRegion`.
5. THE Game SHALL set every `nativeRegion` to an id that exists in `THEMED_REGIONS`.
6. THE Game SHALL provide Hot_Spot levels, and a `hotSpotBonusFactor(level)` that is greater at level 5 than at level 1.
7. THE Game SHALL cap the summed Hot_Spot bonus by `SPECIALIZATION_CAPS`.
8. THE Game SHALL provide `upgradeHotSpot`, with an Action_Contract, and `debitRegionalCurrency`.
9. WHEN `upgradeHotSpot` succeeds, THE Game SHALL debit the upgrade cost in the Regional_Currency of the `nativeRegion` and increase the Hot_Spot level by 1.
10. IF the target building is not a Hot_Spot, THEN THE Game SHALL reject `upgradeHotSpot`.
11. IF the Regional_Currency balance is below the upgrade cost, THEN THE Game SHALL reject `upgradeHotSpot` and leave the balance unchanged.
12. IF the Hot_Spot is at maximum level, THEN THE Game SHALL reject `upgradeHotSpot`.
13. WHEN the Regional_Currency balance equals the upgrade cost, THE Game SHALL accept `upgradeHotSpot` and leave the balance at zero.
14. WHEN a saved city contains a Hot_Spot from the six replaced definitions, THE Game SHALL load the city and keep the building functional, and SHALL record the replacement in the Change_Log.

### Requirement 11: M6 Service taxonomy

**User Story:** As a player, I want services grouped as basic, emergency and specialization, so that the service categories match the structure of the real game.

#### Acceptance Criteria

1. THE Game SHALL give every `ESSENTIAL_SERVICES` entry a `group` field with the value basic, emergency or specialization.
2. THE Game SHALL assign `power`, `water`, `sewage` and `garbage` to the basic group.
3. THE Game SHALL assign `fire`, `police` and `health` to the emergency group.
4. THE Game SHALL assign `education` to the specialization group.
5. THE Game SHALL render services in the UI under the headings Basic and Emergency, and SHALL render Education under Specialization.
6. WHEN coverage is computed, THE Game SHALL produce the same coverage result for each service as before the `group` field was added.
7. THE Game SHALL update the consumers of `ESSENTIAL_SERVICES` in `lib/game/coverage.ts` and `components/game-app.tsx` without changing the coverage distance behavior.

### Requirement 12: M7 Currency and economy

**User Story:** As a player, I want consistent currency names, a Premium Plus storage boost and explicit pass thresholds, so that the economy is internally consistent.

#### Acceptance Criteria

1. THE Game SHALL define `CURRENCY_LABELS` with the labels Simoleons and SimCash.
2. THE Game SHALL display the label SimCash for City Cash in every visible string of `components` and `app`.
3. THE Game SHALL keep the `cityCash` field, ledger kinds and database columns unchanged.
4. THE Game SHALL provide a `premiumPlusStorageBoost` entry in `MAYORS_PASS` with an `amount` and a `durationMs`.
5. WHEN a player buys the `premium_plus` track, THE Game SHALL set `CityState.tempStorage` to the boost amount with an `until` value equal to the purchase time plus `durationMs`.
6. WHILE `now` is before `tempStorage.until`, THE Game SHALL add `tempStorage.amount` to the result of `storageCapacity`.
7. WHEN `now` is at or after `tempStorage.until`, THE Game SHALL remove `tempStorage` during settle and return `storageCapacity` to its value without the boost.
8. THE Game SHALL replace the `MAYORS_PASS_THRESHOLDS` formula with an explicit array of 30 numbers, and SHALL keep `tierForPoints` and `pointsToCompleteTrack` consistent with the array.
9. THE Game SHALL replace the multiplier-based `MAYORS_PASS_REWARDS` with explicit per-tier rewards for each track.
10. THE Game SHALL keep Premium and Premium Plus purchases simulated in City Cash.
11. THE Game SHALL record the changes to pass thresholds and rewards in the Change_Log, and SHALL update the tests that depended on the old formula.

### Requirement 13: M8 Meteorology Center and lighting

**User Story:** As a player, I want to set the time of day of each region through a Meteorology Center, so that I control the lighting of my cities.

#### Acceptance Criteria

1. THE Game SHALL provide `lib/game/lighting.ts` with `LIGHTING_PRESETS` for sunrise, noon, sunset and midnight, and the function `lightingAt`.
2. WHEN `lightingAt` is called with mode `cycle` and `paused` true, THE Game SHALL return the same Lighting_Preset for any `now`.
3. WHEN `lightingAt` is called with a mode other than `cycle`, THE Game SHALL return the Lighting_Preset of that mode.
4. THE Game SHALL provide the optional field `CityState.timeOfDay` holding mode, paused flag and `pausedAt`.
5. THE Game SHALL provide the `meteorology_center` building and the Action `setTimeOfDay`, with an Action_Contract.
6. IF `setTimeOfDay` is requested in a city with no active `meteorology_center`, THEN THE Game SHALL reject the request.
7. THE Game SHALL store `timeOfDay` separately for each Satellite_City, so that each region keeps its own time of day.
8. THE Game SHALL derive the ambient light, sun light and sky of the 3D scene from the Lighting_Preset of the city.

### Requirement 14: M8 Architect's Shop, VIP Club and seasonal content

**User Story:** As a player, I want a rotating Architect's Shop, a VIP Club and Festival of Lights content, so that the current seasonal systems exist.

#### Acceptance Criteria

1. THE Game SHALL add `architect` to the store section values, and provide an `ARCHITECT_SHOP` tuning block with `slots` and `rotationMs`.
2. THE Game SHALL provide `lib/game/architect.ts` with `architectWindow` and `architectOffers`.
3. WHEN `architectOffers` is called twice for the same rotation window, THE Game SHALL return the same offers.
4. THE Game SHALL return exactly `ARCHITECT_SHOP.slots` distinct items from `architectOffers`.
5. THE Game SHALL provide the migration `0124_vip_club.sql` and a VIP_Club system that records VIP points.
6. WHEN a player spends City Cash, THE Game SHALL add VIP points equal to the City Cash spent multiplied by the VIP rate.
7. WHEN a player claims a VIP milestone, THE Game SHALL grant the reward once, and a repeated claim SHALL grant nothing.
8. THE Game SHALL define the Festival of Lights content as data: an upgradeable shore building, a small canal landscape item, light-themed buildings and expanded weekly Assignment templates, all with original names.
9. THE Game SHALL provide an Action_Contract for every new Action in this milestone.

### Requirement 15: M9 Visual catalogue

**User Story:** As a player, I want distinct building models, night lighting, water features, regional scenery and mobile controls, so that the city looks varied and works on touch devices.

#### Acceptance Criteria

1. THE Game SHALL split the building model chain of `components/city-scene-3d.tsx` into components under `components/buildings/`, with a registry that maps building id to model.
2. THE Game SHALL provide `components/building-models.test.ts`, which asserts that the building ids rendering with `GenericBox` are a subset of KNOWN_FALLBACKS.
3. WHEN a building definition is added, THE Game SHALL either add a model for the building or add the id to KNOWN_FALLBACKS.
4. WHEN M9 completes, THE Game SHALL have no shipped building id in KNOWN_FALLBACKS.
5. WHERE the Lighting_Preset has `nightLights` true, THE Game SHALL apply bloom so that windows and lamps glow and other surfaces do not glow.
6. THE Game SHALL provide `water`, `canal` and `bridge` building definitions, with an animated water material.
7. THE Game SHALL render the props named in `ThemedRegionDef.mapLayout.props` for each region.
8. THE Game SHALL apply each region's `mapLayout.palette` to the ground plane and water of that region.
9. WHILE the viewport width is below 768 px, THE Game SHALL show the build menu as a bottom sheet.
10. THE Game SHALL support pinch to zoom and one-finger pan in the scene controls.
11. THE Game SHALL give touch targets a minimum size of 44 px.

### Requirement 16: M9 Visual regression

**User Story:** As a maintainer, I want automated screenshot baselines, so that visual regressions are detected.

#### Acceptance Criteria

1. THE Game SHALL have Playwright installed as a dependency, with a working `playwright.config.ts`.
2. THE Game SHALL provide `e2e/visual.spec.ts`, which loads fixed city fixtures, one per region and one night scene, and asserts each with `toHaveScreenshot()`.
3. THE Game SHALL commit the generated Visual_Baseline files.
4. WHEN the specs run against unchanged rendering, THE Game SHALL pass the screenshot assertions.
5. THE Game SHALL keep screenshots of the EA game out of the repository.

### Requirement 17: M10 Traffic model

**User Story:** As a player, I want congestion driven by real trips, so that road layout affects traffic.

#### Acceptance Criteria

1. THE Traffic_Model SHALL keep the function name, signature and return type that `lib/game/engine.ts` uses.
2. THE Traffic_Model SHALL compute Trip_Load by routing trips from each residential zone to its nearest destination, a job or shop, through `findRoute` in `lib/game/vehicles.ts`.
3. WHEN one home and one shop are connected by a straight road, THE Traffic_Model SHALL assign Trip_Load to every segment on the path and to no segment off the path.
4. WHEN a parallel road is added beside a loaded path, THE Traffic_Model SHALL lower the maximum Trip_Load of the original path.
5. WHEN the Traffic_Model runs twice on the same city, THE Traffic_Model SHALL return the same Trip_Load.
6. IF a residential zone has no reachable destination, THEN THE Traffic_Model SHALL assign no Trip_Load for that zone.
7. THE Game SHALL pass the Trip_Load into `segmentCost` and `vehicleSpeed`, so that rendered vehicles slow on loaded segments.
8. THE existing `vehicles.property.test.ts` SHALL pass without change.
