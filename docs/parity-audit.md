---
last updated: 2026-11-27
---
# Source audit report

This is the Source_Audit_Report for `buildit-mechanics-parity-rebuild`. It has 13 sections, one for each audit area A to M. Each section gives the before state, the after state and open items. The after state describes the code at the end of the feature. Open items are gaps that remain and are not hidden.

Values are recorded in `docs/parity-sources.md`. Superseded behavior is recorded in `docs/parity-changes.md`. Retrieval date for every lookup below: 2026-11-27.

Area letters are assigned by this report, in the order of the mechanics requirements:

| Area | System | Requirements |
| --- | --- | --- |
| A | Regions | 2 |
| B | Train Shop and Train_Cars | 3 |
| C | Dispatch, Delivery_Tasks, Mass Transit rank, Rail_Tokens, Train_Pass | 4, 5 |
| D | OMEGA residential line, OMEGA_Lab, OMEGA_Research_Center | 6 |
| E | NeoMall, NeoBank, ControlNet, NeoStorage | 7 |
| F | Emergency drones and Sky Bridges | 8 |
| G | Dr. Vu Tower and disasters | 9 |
| H | Contest of Mayors | 10, 11 |
| I | Mayor's Pass | 12 |
| J | Festival of Lights | 13 |
| K | VIP Club | 14 |
| L | Meteorology Center and time of day | 15 |
| M | Hot Spots, Architect_Shop, City Wars, Port | 16 |

## A. Regions

- **Before:** `THEMED_REGIONS` holds five custom regions (`forest`, `desert`, `industrial`, `tundra`, `island`) and one retired region (`tech`). Gate values `FIRST_REGION_CAPITAL_LEVEL` (25) and `REGION_POPULATION_MILESTONES` (15,000 / 250,000 / 1,000,000 / 10,000,000) are marked `unsourced` in `docs/parity-sources.md`. Region names, buildings, resources and goods are custom.
- **Findings:**
  - The gate numbers match published sources: Capital level 25 for the first region, then total regional population 15,000, 250,000, 1,000,000 and 10,000,000 (https://wikiwiki.jp/simcitybuild/%E5%9C%B0%E5%9F%9F, https://forums.ea.com/discussions/simcity-buildit-en/re-simcity-buildit---all-about-regions/10467984). Their rows can move to `sourced` in task 2.1.
  - The source states that the first region can be any of the five. The current ladder fixes `forest` first. Task 2.1 decides how to model this.
  - The official region names are Green Valley, Cactus Canyon, Limestone Cliffs, Frosty Fjords and Sunny Isles (https://simcity-buildit.fandom.com/wiki/Regions). The custom names are not official.
  - Each region's buildings, resources and goods are not yet sourced (see the unsourced list).
- **After:** `lib/game/regions.catalogue.ts` defines the five Official_Regions (Green Valley, Cactus Canyon, Limestone Cliffs, Frosty Fjords, Sunny Isles) with Capital level 25 and population 15,000 / 250,000 / 1,000,000 / 10,000,000 as `sourced` rows, plus Regional_Good purchase and a region migration (`lib/game/regions-migration.property.test.ts`, `regions-purchase.property.test.ts`).
- **Open items:** (1) The region ladder still reads legacy `THEMED_REGIONS` in `lib/game/config.ts` (used by `lib/game/satellite.ts`, `lib/server/satellite.ts` and the Hot_Spot comments); the Official_Regions catalogue and the ladder are not yet one source. (2) The regional good price and region buildings, resources and goods are unsourced.

## B. Train Shop and Train_Cars

- **Before:** `TRAINS` in `lib/game/tuning.ts` has `buyCost`, `upgradeCostByLevel`, `capacityByLevel`, `maxLevel` and `maxTrains`, all invented. There is no Train_Shop and no car model.
- **Findings:** No source was found for the 11 Train_Car definitions, their capacities and prices, or the maximum number of cars per Train. The audit has not yet found a wiki page that lists them in a form that can be cited. Every value is recorded as `unsourced` until task 3.1.
- **After:** `lib/game/trains.catalogue.ts` defines the 11 Train_Cars and the Train_Shop, and purchases are all-or-nothing (`lib/game/trains-shop.property.test.ts`, `trains-satisfiability.property.test.ts`). The level fields of `TRAINS` were removed.
- **Open items:** Every Train_Car id, capacity, price, currency and unlock rank, and `MAX_CARS_PER_TRAIN`, is still `unsourced`. No citable page lists them.

## C. Dispatch, Delivery_Tasks, Mass Transit rank, Rail_Tokens and Train_Pass

- **Before:** `lib/game/trains.ts` generates passengers from population (`passengersPerThousandResidentsPerHour`) and accrues Rail Currency (`railCurrencyPerPassenger`) with no player action. `tripsPerSettle` caps settlement. There is no Delivery_Task, rank, Rail_Token or Train_Pass.
- **Findings:**
  - Passenger generation from population is an invented mechanic. It is superseded (see Change_Log, "Trains").
  - Rank thresholds, task experience, Rail_Token amounts and Train_Pass tiers have no row. They are listed as `unsourced` until they are sourced.
- **After:** Passive passenger income is removed. `lib/game/railDispatch.ts` generates and validates Delivery_Tasks, and `lib/game/massTransit.ts` and `massTransit.catalogue.ts` hold rank, Rail_Tokens and Train_Pass; rewards are granted once (`trains-rewards.property.test.ts`, `trains-idempotency.property.test.ts`). Saved trains are converted by a migration step (`lib/game/trains-migration.property.test.ts`).
- **Open items:** All `DELIVERY.*`, rank thresholds, award amounts and Train_Pass tiers are `unsourced`.

## D. OMEGA residential line, OMEGA_Lab and OMEGA_Research_Center

- **Before:** `lib/game/future.ts` implements a Future District with Neo Credits, Neo Exchange, `neo_vault`, `neo_bank`, `courier_drone`, `omega_pod`, `omega_loft`, `omega_spire`, two generic OMEGA materials (`omega_alloy`, `omega_crystal`) and two generic OMEGA items (`omega_cell`, `omega_core`). All costs, capacities and recipes are invented.
- **Findings:** The separate district, Neo Credits and the two generic products are not part of the original game's main-city OMEGA line. They are superseded (see Change_Log, "OMEGA"). Per-level upgrade costs, component and research quantities and production durations have no source yet.
- **After:** The Future District, Neo Credits and Neo Exchange are removed. `lib/game/omega.catalogue.ts` and `omega.ts` place OMEGA residences, the OMEGA_Lab and the OMEGA_Research_Center in the main city with per-level upgrades, and `lib/game/omegaMigration.ts` converts old Future District saves (`omega-migration.property.test.ts`).
- **Open items:** Costs, capacities, component and research quantities, durations and upgrade levels are `unsourced`. The camera values used by the visual work are also `unsourced` (listed under D by the audit rows).

## E. NeoMall, NeoBank, ControlNet and NeoStorage

- **Before:** `neo_bank` is a tax-bonus building and `control_hub` is a generic service provider. There is no NeoMall, NeoSimoleons balance or NeoStorage.
- **Findings:** NeoBank capacity, ControlNet range and NeoStorage capacity have no source yet.
- **After:** `neomall`, `neobank` and `neostorage` replace `neo_bank` and `neo_vault`, and every OMEGA building is a ControlNet consumer (`omega-neobank.property.test.ts`, `omega-controlnet.property.test.ts`).
- **Open items:** All NeoMall, NeoBank, NeoStorage and ControlNet values are `unsourced`.

## F. Emergency drones and Sky Bridges

- **Before:** `courier_drone` is a generic drone building. There are no Emergency_Drones and no Sky_Bridge.
- **Findings:** Qualifying level, maximum span, cost and refund for Sky Bridges, and drone response durations, have no source yet.
- **After:** `lib/game/omegaServices.ts` implements Sky_Bridges (build, refund, demolition) and Emergency_Drone dispatch (`omega-skybridge-demolish.property.test.ts`, `omega-drones.property.test.ts`).
- **Open items:** (1) `dispatchDroneIfAvailable` has no caller outside tests. No fire, crime or health event hook calls it, so drones are never dispatched in play. (2) Sky_Bridge level, span, cost, refund and drone response values are `unsourced`.

## G. Dr. Vu Tower and disasters

- **Before:** `VU_TOWER` defines three invented disasters (`vu_blackout`, `vu_tremor`, `vu_meltdown`) with invented radii (4, 5, 6), item requirements, points (`basePoints` 20 / 40 / 70, `pointsPerBuilding` 2 / 3 / 4), a 1 hour cooldown, tower upgrade costs and max level 5. The `vu_tower` building has an invented 7,200 s build time.
- **Findings:**
  - The Vu Tower unlock population (90,000) and build cost (40,000 Simoleons) match the wiki (https://simcity-buildit.fandom.com/wiki/Vu_Tower). Both are recorded as `sourced`.
  - The wiki states a 12 hour build time. The Game uses 7,200 s (2 h). The Game value is recorded as `unsourced` and contradicted by the source. The Vu rewrite should use 43,200 s.
  - The wiki describes disaster cards in six classes (S, M, L, XL, XXL, A+) with four disasters each (https://simcity-buildit.fandom.com/wiki/Disaster_Cards). The Game's three disasters do not match any of them. They are superseded (see Change_Log, "Dr. Vu").
  - The per-disaster radii, item requirements, cooldowns, points and tower upgrade values are not yet sourced.
- **After:** `lib/game/vu.catalogue.ts` replaces the three invented disasters with a Disaster_Catalogue and adds a Recovery_Loop and tower upgrades. The tower build time is 43,200 s as the wiki states (`vu-launch.property.test.ts`, `vu-recovery.property.test.ts`, `vu-radius.property.test.ts`, `vu-rewards.property.test.ts`).
- **Open items:** Disaster radii, required items, cooldowns, recovery loop and `VU_UPGRADE_POINTS` are `unsourced`. Special_Item names, caps and drop weights are invented.

## H. Contest of Mayors

- **Before:** `CONTEST` has `assignmentsPerWeek` 5, `weeklyPassPointCap` 500, `leagueCount` 6, `promotionFraction` 0.2. `lib/game/contest.ts` has five fixed `ASSIGNMENT_TEMPLATES`.
- **Findings:** All four values are invented. The five fixed assignments, with no choice and no reroll, are superseded (see Change_Log, "Contest").
- **After:** `lib/game/contest.catalogue.ts` and `contest.ts` provide the assignment catalogue with choice and reroll counts, the weekly cap, League ranking and Festival slots (`contest-*.property.test.ts`). `lib/server/contest.ts` handles week rollover and reward claims.
- **Open items:** (1) Pick and reroll are not server-persisted. `components/contest-panel.tsx` keeps the picked choice, its timer and the reroll count in `localStorage` per week and League, because no pick or reroll endpoint exists. They are lost on another device and cannot be validated by the server. (2) Every assignment, count, cap and league value is `unsourced`.

## I. Mayor's Pass

- **Before:** `MAYORS_PASS` has a fixed 30 day season (`seasonMs`), 30 tiers, premium and premium+ prices of 100 and 250 City Cash and a Premium+ storage boost of 100 for 7 days. `MAYORS_PASS_THRESHOLDS` (100 to 11,700) and `MAYORS_PASS_REWARDS` are literal tables of invented values.
- **Findings:**
  - Real season lengths vary: seasons 3 to 29 lasted 6 weeks, seasons 34 to 62 lasted 4 weeks, and seasons since 67 last 4 weeks (https://simcity-buildit.fandom.com/wiki/Mayor's_Pass). A fixed 30 day epoch matches none of these.
  - Season 27 had 52 tiers (https://simcity-buildit.fandom.com/wiki/Mayors_Pass_Season_27:_European_Classics). The Game has 30.
  - Season dates are published per season, for example Season 64 from 2026-01-28 to 2026-02-18 (https://simcity-buildit.fandom.com/wiki/Mayor%E2%80%99s_Pass_Season_64:_Cyberpunk). The Mayor's Pass rewrite builds `SEASON_CALENDAR` from these.
  - Pass thresholds and rewards have no published per-tier source found.
- **After:** `lib/game/mayorsPass.catalogue.ts` defines `SEASON_CALENDAR` from published season dates in place of the fixed 30 day epoch, with Premium+ purchase and the storage boost (`pass-*.property.test.ts`). Claims after a season ends and an undefined season are handled.
- **Open items:** Thresholds, per-tier rewards, the weekly point cap, prices and the Premium+ boost are `unsourced`. The 30-tier table is not the published tier count.

## J. Festival of Lights

- **Before:** `lib/game/festival.ts` has `FESTIVAL_SHORE_BUILDING`, `FESTIVAL_CANAL_ITEM`, `FESTIVAL_LIGHT_BUILDINGS` and `FESTIVAL_OF_LIGHTS_ASSIGNMENTS`. Upgrade costs and token amounts are not sourced.
- **Findings:** The reference season is the Festival of Lights update of 2026-11-24. Season dates, Festival_Token amounts and per-level upgrade costs have no row yet.
- **After:** `lib/game/festival.catalogue.ts` registers the seasonal buildings, upgrades, Festival_Token rewards and reward tiers (`festival-expiry.property.test.ts`, `festival-upgrade.property.test.ts`, `festival-rewards.property.test.ts`).
- **Open items:** Season dates, token amounts, upgrade costs and reward tiers are `unsourced`.

## K. VIP Club

- **Before:** `VIP_RATE` is 10 points per City Cash spent. `VIP_MILESTONES` in `lib/game/vip.ts` are permanent point thresholds.
- **Findings:** The rate and thresholds are invented. Permanent accumulation is superseded by monthly accumulation (see Change_Log, "VIP").
- **After:** `lib/game/vip.catalogue.ts` and `vip.ts` replace permanent milestones with monthly tiers, per-purchase points and a rollover; `lib/server/vipClub.ts` runs the rollover. Permanent VIP saves are converted (`vip-rollover.property.test.ts`, `vip-rewards.property.test.ts`, `vip-migration.property.test.ts`).
- **Open items:** Tiers, per-purchase points and the permanent conversion divisor are `unsourced`.

## L. Meteorology Center and time of day

- **Before:** The Meteorology Center building values and the forecast tuning are invented. Time of day is one value for the whole city and uses five presets.
- **Findings:** Unlock condition, cost and time-step size have no source yet. Time of day becomes per-region (see Change_Log, "Meteorology").
- **After:** `lib/game/lighting.ts` gives each Region its own Time_Setting, validated and removed with the Meteorology Center (`lighting-validation.property.test.ts`, `lighting-roundtrip.property.test.ts`, `lighting-removal.property.test.ts`, `lighting-rejection.property.test.ts`).
- **Open items:** The time step, preset hours, hour anchors and the night-light window are `unsourced`. The Meteorology Center building values and forecast tuning are invented.

## M. Hot Spots, Architect_Shop, City Wars and Port

- **Before:** `HOT_SPOT_UPGRADE_COSTS` is `[100, 250, 600, 1500]`. `hotSpotBonusFactor` grows 15% per level. `ARCHITECT_SHOP` has 4 slots and a 24 hour rotation. `PORT` has invented crate counts, a 4 hour ship duration and a 1.5 reward multiplier. `CITY_WARS_CONFIG` and `ATTACK_ACTIONS` are invented.
- **Findings:**
  - The wiki states that each region has 4 hot spots, unlocked by regional population, and that 2 more came from event tracks (https://simcity-buildit.fandom.com/wiki/Hot_Spots). The Game has 5 Hot_Spots, one per ladder region, and `HOT_SPOTS.unlockPopulation` is a single value. Task 11.1 replaces this.
  - `HOT_SPOTS.unlockPopulation` (1,000) has no published source found.
  - The Club Wars wiki lists a 12 hour cooldown (https://simcity-buildit.fandom.com/wiki/Club_Wars). The Game's City Wars `roundDurationMs` is 24 h and the attack cooldowns are 60 s to 900 s. These are recorded as `unsourced` and flagged as differing from the source.
  - Port shipment values, Architect_Shop slots and rotation have no source yet.
  - Task 11.3: published Club Wars facts are a 12 h preparation phase, a 36 h attack phase and a 46 h cool-down. Each City Wars difference is recorded in `docs/parity-sources.md` ("City Wars and Port audit") as a sourced rule or an intentional deviation with a reason. No Port value has a matching source, so each stays an Unsourced_Value. No code value changed.
- **After:** `lib/game/hotspots.catalogue.ts` holds sourced native regions and per-level cost and bonus tables, with an atomic `upgradeHotSpot` and the `hotSpotPlacementAllowed` rule. `lib/game/architect.catalogue.ts` derives offers from the rotation index with one purchase per rotation. `HOT_SPOT_UPGRADE_COSTS`, the 15% growth and `ARCHITECT_SHOP` are removed. City Wars differences and Port values are recorded in `docs/parity-sources.md` (`hotspots.property.test.ts`, `architect-generator.property.test.ts`, `architect-purchase.property.test.ts`).
- **Open items:** Hot_Spot costs and bonus tables, the population goals, Architect slots, rotation and pool, all Port values, `CITY_WARS_CONFIG.*`, `ATTACK_ACTIONS.*` and `DISASTER_CARDS.*` are `unsourced`. No code value changed in task 11.3.

## Unsourced values, grouped by area

This list covers every `unsourced` row of `docs/parity-sources.md` at the end of the feature (task 16.2). `lib/game/parity-audit.test.ts` checks that each row of the audit tables appears under its area, and that an area with no rows says "none". Dotted names (for example `TRAINS.buyCost`) have their own row in the "Audit rows" table in `docs/parity-sources.md`.

### A. Regions

- `THEMED_REGIONS`, `RETIRED_REGIONS`, `ALL_REGION_DEFS`, `REGIONAL_STORE_ITEMS` (custom names, goods and prices)
- `REGIONAL_GOOD_PRICE`, `RETIRED_REGION_MAP`
- `ThemedRegionDef.retired`

### B. Train Shop and Train_Cars

- `TRAINS.buyCost`
- `TRAINS.upgradeCostByLevel`
- `TRAINS.capacityByLevel`
- `TRAINS.stationCapacity`
- `TRAINS.maxLevel`
- `TRAINS.maxTrains`
- `TRAIN_CARS` (11 invented cars; ids, kinds, capacities, prices, currencies and unlock ranks are placeholders)
- `TRAIN_CARS.passenger_basic`, `TRAIN_CARS.passenger_standard`, `TRAIN_CARS.passenger_double`, `TRAIN_CARS.passenger_express`, `TRAIN_CARS.passenger_luxury`
- `TRAIN_CARS.cargo_boxcar`, `TRAIN_CARS.cargo_hopper`, `TRAIN_CARS.cargo_tanker`, `TRAIN_CARS.cargo_refrigerated`, `TRAIN_CARS.cargo_flatbed`, `TRAIN_CARS.cargo_armoured`
- `MAX_CARS_PER_TRAIN`
- `TRAIN_SHOP_TRAIN`
- `TRAINS.buyCost, TRAINS.capacityByLevel, TRAINS.upgradeCostByLevel, TRAINS.maxLevel, TRAINS.stationCapacity` (removed with the level model)

### C. Dispatch, Delivery_Tasks, rank, Rail_Tokens and Train_Pass

- `TRAINS.passengersPerThousandResidentsPerHour`
- `TRAINS.railCurrencyPerPassenger`
- `TRAINS.tripsPerSettle`
- `TRAINS.speedTilesPerSecond`
- `TRAINS.dwellSeconds`
- `DELIVERY.minSlots`
- `DELIVERY.maxSlots`
- `DELIVERY.ranksPerExtraSlot`
- `DELIVERY.secondRequirementRank`
- `DELIVERY.baseCapacity`
- `DELIVERY.capacityPerRank`
- `DELIVERY.spreadBase`
- `DELIVERY.spreadPerRank`
- `DELIVERY.maxCapacity`
- `DELIVERY.minTimeLimitSeconds`
- `DELIVERY.maxTimeLimitSeconds`
- `DELIVERY.rewardPerCapacity`
- `DELIVERY.rewardPerRank`
- `DELIVERY.minTripSeconds`
- `DELIVERY.maxTripSeconds`
- `RANK_THRESHOLDS`
- `MAX_RANK`
- `DELIVERY_AWARDS.xp`
- `DELIVERY_AWARDS.railTokens`
- `DELIVERY_AWARDS.passProgress`
- `TRAIN_PASS_TIERS`
- `TRAINS.passengersPerThousandResidentsPerHour, TRAINS.railCurrencyPerPassenger` (removed with the passive loop)

### D. OMEGA residential line, OMEGA_Lab and OMEGA_Research_Center

- `omega_pod`, `omega_loft`, `omega_spire` costs and capacities
- `OMEGA_RESIDENTIAL_TYPES`, `OMEGA_LAB_TYPE`, `OMEGA_RESEARCH_CENTER_TYPE`, `OMEGA_BUILDING_TYPES` (ids)
- `OMEGA_COMPONENTS`, `OMEGA_RESEARCH_ITEMS` (names), `OMEGA_LAB_SLOTS`, `OMEGA_LAB_DURATION_SECONDS`, `OMEGA_RESEARCH_RECIPES`
- `OMEGA_UPGRADE_LEVELS` (per-level Simoleon, component and research quantities)
- `omega_lab and omega_research_center` costs, footprint and build time; `omega_residences` and `control_hub` (values kept from M4)
- `CAMERA_CONFIG.zoomMin / zoomMax`
- `CAMERA_CONFIG.tiltMinDeg / tiltMaxDeg`
- `CAMERA_CONFIG.rotationStepDeg`
- `CAMERA_CONFIG.panThresholdPx`
- `CAMERA_CONFIG.doubleTapMaxGapMs / doubleTapMaxDistancePx`
- `CAMERA_CONFIG.centreDurationMs`
- `CAMERA_CONFIG.pinchUpdateBudgetMs`
- `CAMERA_CONFIG.basePixelsPerUnit`
- `CityState.neoCredits`, `BuildingDef.futureOnly`
- `neo_exchange`, `neo_vault`, `neo_bank`, `courier_drone` (buildings)
- `omega_pod`, `omega_loft`, `omega_spire` and their `HOUSING_CAPACITY` rows
- `OMEGA_MATERIAL_IDS`, `omega_alloy_factory`, `omega_crystal_factory`
- `OMEGA_ITEM_IDS`, `omega_workshop` and its `ITEM_RECIPES` row

### E. NeoMall, NeoBank, ControlNet and NeoStorage

- `NEO_MALL_TYPE`, `NEO_BANK_TYPE`, `NEO_STORAGE_TYPE` (ids)
- `NEO_MALL_PRICE_FACTOR`, `NEO_BANK_CAPACITY`, `NEO_STORAGE_CAPACITY`, `NEO_BANK_KEY_LIMIT`
- `neomall`, `neobank`, `neostorage` costs, footprints and build time
- `SERVICE_NETWORKS.control` and `control_hub`
- `ControlNet range` (OMEGA consumer list)

### F. Emergency drones and Sky Bridges
- `SKY_BRIDGE_QUALIFYING_LEVEL`
- `SKY_BRIDGE_MAX_SPAN`
- `SKY_BRIDGE_COST`
- `SKY_BRIDGE_REFUND`
- `DRONES_PER_OMEGA_BUILDING, DRONE_FLEET_MAX`
- `DRONE_RESPONSE_SECONDS`

- `courier_drone` cost

### G. Dr. Vu Tower and disasters
- `DISASTER_CATALOGUE.requiredItems (item kind)`
- `DISASTER_CATALOGUE.radius`
- `DISASTER_CATALOGUE.cooldownMs`
- `DISASTER_CATALOGUE.recoveryLoop`
- `VU_UPGRADE_POINTS`

- `VU_TOWER.disasters.vu_blackout.radius`
- `VU_TOWER.disasters.vu_tremor.radius`
- `VU_TOWER.disasters.vu_meltdown.radius`
- `VU_TOWER.disasters.*.basePoints`
- `VU_TOWER.disasters.*.pointsPerBuilding`
- `VU_TOWER.disasters.*.items` and `requiredLevel`
- `VU_TOWER.cooldownMs`
- `VU_TOWER.upgradeCostByLevel`
- `VU_TOWER.maxLevel`
- `vu_tower.buildSeconds` (contradicted by source)
- `vu_circuit`, `vu_coil`, `vu_lens` caps and weights
- `vu_circuit`, `vu_coil`, `vu_lens` (Special_Items) and their keyed reward rows
- `vu_tower` (building): 3x3 footprint and `jobs: 20`

### H. Contest of Mayors

- `CONTEST.assignmentsPerWeek`
- `CONTEST.weeklyPassPointCap`
- `CONTEST.leagueCount`
- `CONTEST.promotionFraction`
- `STANDARD_ASSIGNMENTS`
- `FESTIVAL_ASSIGNMENTS`
- `FESTIVAL_ASSIGNMENT_TOKENS`
- `ASSIGNMENT_CATALOGUE`
- `FESTIVAL_ASSIGNMENT_IDS`
- `ASSIGNMENT_SLOTS`
- `STANDARD_CHOICES_PER_SLOT`
- `FESTIVAL_CHOICES_PER_SLOT`
- `STANDARD_REROLLS_PER_WEEK`
- `FESTIVAL_REROLL_MULTIPLIER`
- `WEEKLY_CONTEST_POINT_CAP`
- `LEAGUE_REWARD_TABLE`
- `contest#failedSlotRule`
- `contest#promotionDemotion`

### I. Mayor's Pass
- `SEASON_CALENDAR`
- `PASS_WEEKLY_POINT_CAP`
- `PASS_WEEK_MS`

- `MAYORS_PASS.seasonMs` (contradicted by source)
- `MAYORS_PASS.tiers` (contradicted by source for season 27)
- `MAYORS_PASS.price`
- `MAYORS_PASS.premiumPlusStorageBoost`
- `MAYORS_PASS_THRESHOLDS`
- `MAYORS_PASS_REWARDS`

### J. Festival of Lights
- `FESTIVAL_SEASON`
- `SMALL_CANAL_ID`
- `FESTIVAL_RENAMED_BUILDINGS`
- `FESTIVAL_MAX_LEVEL`
- `FESTIVAL_UPGRADES`
- `FESTIVAL_BASE_APPEARANCE`
- `FESTIVAL_REWARD_TIERS`
- `FESTIVAL_SEASONAL_BUILDINGS`

- `FESTIVAL_COUNTDOWN_REFRESH_MS`

### K. VIP Club

- `VIP_RATE#perValue`
- `VIP_MILESTONES`
- `VIP_MONTHLY_TIERS`
- `VIP_PURCHASE_POINTS`
- `VIP_PERMANENT_CONVERSION_DIVISOR`

### L. Meteorology Center and time of day

- Meteorology Center building values and forecast tuning
- `TIME_SETTING_STEP`
- `CAPITAL_REGION_ID`
- `PRESET_HOURS`
- `HOUR_ANCHORS`
- `lightingAtHour` night lights

### M. Hot Spots, Architect_Shop, City Wars and Port
- `HOT_SPOT_NATIVE_REGIONS`
- `HOT_SPOT_UPGRADE_COST_BY_LEVEL`
- `HOT_SPOT_BONUS_BY_LEVEL`
- `Hot_Spot per-level population goal`
- `PORT.minCrates, PORT.maxCrates`
- `PORT.shipDurationMs, PORT.arrivalWaitMs`
- `PORT.rewardMultiplier, bonusFraction`
- `PORT.skipBaseCost, skipCostPerHour`
- `Crate item and quantity choice (itemPool, generateCargoShip)`

- `HOT_SPOT_UPGRADE_COSTS#perLevel`
- `hotSpotBonusFactor#growth`
- `HOT_SPOTS.unlockPopulation`
- `ARCHITECT_SHOP.slots`
- `ARCHITECT_SHOP.rotationMs`
- `ARCHITECT_SLOT_COUNT`
- `ARCHITECT_ROTATION_MS`
- `ARCHITECT_POOL`
- `PORT.minCrates and PORT.maxCrates`
- `PORT.shipDurationMs`
- `PORT.arrivalWaitMs`
- `PORT.baseMaxQty, levelsPerQty, maxQtyCap`
- `PORT.rewardMultiplier and bonusFraction`
- `PORT.skipBaseCost and skipCostPerHour`
- `CITY_WARS_CONFIG.roundDurationMs`
- `CITY_WARS_CONFIG.*`
- `ATTACK_ACTIONS.*`
- `DISASTER_CARDS.*`
- `hotSpotBonusFactor growth`

### Not tied to an area A to M

These rows have no area letter in `docs/parity-sources.md` or use area N (visual recreation).

- `STREETCARS`
- `TRAFFIC.assignmentChunks`
- `BUILD_MARGIN`, `PEOPLE_PER_HOUSEHOLD`, `DAY_MS`, `HOUR_MS`, `OFFLINE_LIMIT_SECONDS`, `PLOT_SIZE`, `UTILITY_ABANDONMENT_DELAY_SECONDS`, `BULLDOZE_REFUND_FRACTION`, `EVENT_EPOCH_MS`, `CITY_SCHEMA_VERSION`, `MAX_RECIPE_CHAIN` (engine and unit constants of `config.ts`)
- Base building catalogue groups: `road (5)`, `housing (8)`, `resource (4)`, `industry (21)`, `commercial (35)`, `utility (12)`, `service (25)`, `storage (2)`, `park (80)`
- Residential upgrade requirement, service coverage rule, specialization bonus and the level progression table (Requirements 17.4, 17.5)
- Area N: `REFERENCE_ANGLES[top-down].thresholdPercent`, `REFERENCE_ANGLES[isometric].thresholdPercent`, `REFERENCE_ANGLES[street-level].thresholdPercent`, `REFERENCE_ANGLES[skyline].thresholdPercent`, `PERFORMANCE_BUDGET`

## Omitted systems (Requirement 18)

Each subsection covers one Omitted_System. All five are absent from the Game today. A search of `app/`, `components/`, `hooks/` and `lib/` (task 12.2, 2026-11-27) finds no Airport, cargo plane, city destination, Epic Project or Maxis Manor code. The only matches are the word "destination" as a parameter name in `lib/game/satellite.ts` and `lib/game/traffic.ts`, and `app/api/visits/[cityId]`, which visits a friend's city and is not a city destination.

### Airport

- **Description:** The Airport is a transport building. A player can build it once the population requirement is met, for 80,000 Simoleons and a 31 hour (1 day 7 hours) build time that can be skipped with SimCash (https://simcity-buildit.fandom.com/wiki/Airport). The wiki page does not give the population requirement, the footprint or the shipment loop in a form that can be copied into a catalogue.
- **Decision:** defer
- **Reason:** Only the cost and build time have a source. The population requirement, footprint and the loop it enables (see cargo planes) have none, and the loop depends on the cargo plane source below.
- **Open item:** Missing sources: unlock population, footprint, jobs and the services or shipments the building provides. Missing dependency: the cargo plane source below.

### Cargo planes

- **Description:** Cargo planes are the Airport's shipment loop. The player dispatches a plane to a named airline and later collects the reward. A secondary wiki lists up to three cargo airlines (Paris, London and Tokyo) (https://simcity.fandom.com/wiki/Airport_shipments). That page is a general SimCity wiki and does not state BuildIt durations or rewards.
- **Decision:** defer
- **Reason:** Requirement 18.6 needs a sourced timer duration and a sourced reward. No BuildIt page reviewed gives either, and cargo planes cannot exist without the Airport.
- **Open item:** Missing sources: per-airline dispatch requirements, duration, reward and unlock condition for BuildIt. Missing dependency: the Airport.

### City destinations

- **Description:** City destinations are places a player visits for a reward. No BuildIt page found in this audit describes such a feature, so there is no cited description of the real mechanic. The closest sourced item is the SimCity (2013) Airport page, which describes regional travel between cities (https://simcity.fandom.com/wiki/Airport). That is a different game.
- **Decision:** exclude
- **Reason:** No BuildIt source confirms the system exists, so there is no destination list, visit requirement or reward to model. Inventing them would break the Game's rule that mechanics values cite a source.
- **Confirmation (Req 18.5):** No user-facing operation exists. There is no route, action, UI panel or catalogue entry for city destinations. `app/api/visits/[cityId]` only reads a friend's city and does not give a reward.

### Epic Projects

- **Description:** To start an Epic Project, the player builds the Department of Epic Projects (unlocked at level 16, free to build from the government service tab) and reaches level 24. The player then contributes buildings that carry Epic points, and the Department unlocks Turtle Speed-Up Tokens (https://simcity-buildit.fandom.com/wiki/Epic_Projects). Players report that buildings of 3 or more Epic points are worth using, which implies a per-building point value (https://simcity-buildit.fandom.com/wiki/Talk:Epic_Projects).
- **Decision:** defer
- **Reason:** The loop needs a building specialization system, per-building Epic points and staged requirements. The Game has none of these, and no reviewed page lists the stages, requirements or rewards.
- **Open item:** Missing sources: project stages, contribution requirements per stage, reward per stage, Epic points per building. Missing dependency: the building specialization model and the Department of Epic Projects building.

### Maxis Manor

- **Description:** Maxis Manor is a utility building that gives fire, police and health coverage. It appears as one of the four year-round buildings in each of the Police, Fire and Health tabs (https://simcity-buildit.fandom.com/wiki/Police, https://simcity-buildit.fandom.com/wiki/Fire, https://simcity-buildit.fandom.com/wiki/Health). A Japanese wiki lists a 22x22 effect range, a 2x2 size, SimCash costs of 1,000, 2,000, 4,000 and 8,000 for the first four, a maximum of 7, and an unlock of level 22 with the Vu Tower built (https://simcitybuildit.wiki.fc2.com/wiki/Maxis%E9%82%B8).
- **Decision:** defer
- **Reason:** The values come from a single community wiki and are not cross-checked. The count limit tied to satellite cities and the occasional Boo item sales are not modelled.
- **Open item:** Missing sources: a second source for the costs, range and unlock condition, and the satellite city rule for units 5 to 7. Missing dependency: the Vu Tower unlock (done in task 5.1) and the satellite unlock count.

## Base catalogue diff (Requirement 17)

Each entry has exactly one status. This diff is at the grouped level, because no per-building original table was retrieved (see `docs/parity-sources.md`, "Base building catalogue"). `changed` entries name the differing fields as the fields recorded as Unsourced_Value, because the Game values could not be checked against a source.

| Entry group | Status | Differing fields or reason |
| --- | --- | --- |
| Roads (`dirt_road`, `street`, `avenue`, `highway`, `roundabout`) | changed | footprint, unlock level, cost, production time (unsourced) |
| Residential (`cottage` to `highrise`) | changed | footprint, unlock level, cost, capacity, upgrade requirement (unsourced) |
| Raw resource, factory and shop buildings | changed | footprint, unlock level, cost, production time, output (unsourced) |
| Utilities (power, water, sewage, garbage) | changed | footprint, unlock level, cost, output, service range (unsourced) |
| Services (fire, police, health, education, city hall) | changed | footprint, unlock level, cost, service range, coverage rule (unsourced) |
| Specializations (parks, education, entertainment, gambling, landmarks, transportation) | changed | unlock population, bonus type, bonus value, radius (unsourced) |
| Level progression table | changed | XP requirement per level (formula stand-in, unsourced) |
| Storage (`warehouse`) | present | none beyond unsourced values |
| Airport and cargo planes, city destinations, Epic Projects, Maxis Manor | missing | Excluded or deferred from the base catalogue; see the Omitted systems section (Requirement 17.2, 18). |

## Acceptance checklist (Requirement 25.13)

Status is `done` when the mechanic is implemented and tested with the open items listed in its area section, `partial` when part of the requirement is missing, and `open` when it is not started. A `done` row can still hold unsourced values; those are listed above.

| # | Checklist item | Status | Evidence | Open items |
| --- | --- | --- | --- | --- |
| 1 | Train system | done | Areas B and C; `lib/game/trains.catalogue.ts`, `lib/game/railDispatch.ts`, `lib/game/massTransit.ts`, `lib/game/trains-*.property.test.ts`; `docs/parity-sources.md` "Train_Shop catalogue", "Delivery dispatch", "Mass Transit catalogue" | Car, task and rank values unsourced |
| 2 | OMEGA | partial | Areas D, E and F; `lib/game/omega.ts`, `lib/game/omegaServices.ts`, `lib/game/omega-*.property.test.ts` | Drone dispatch has no event hook (`dispatchDroneIfAvailable` is called only by tests); all values unsourced |
| 3 | Dr. Vu | done | Area G; `lib/game/vu.catalogue.ts`, `lib/game/vu-*.property.test.ts` | Disaster values unsourced |
| 4 | Contest of Mayors | partial | Area H; `lib/game/contest.catalogue.ts`, `lib/server/contest.ts`, `lib/game/contest-*.property.test.ts` | Pick and reroll are held in `localStorage` in `components/contest-panel.tsx`, not on the server |
| 5 | Mayor's Pass | done | Area I; `lib/game/mayorsPass.catalogue.ts`, `lib/game/pass-*.property.test.ts` | Thresholds, rewards and tier count unsourced |
| 6 | Hot Spots | done | Area M; `lib/game/hotspots.catalogue.ts`, `lib/game/hotspots.property.test.ts` | Cost and bonus tables unsourced |
| 7 | Meteorology Center | done | Area L; `lib/game/lighting.ts`, `lib/game/lighting-*.property.test.ts` | Time step and building values unsourced |
| 8 | Architect's Shop and VIP | done | Areas M and K; `lib/game/architect.catalogue.ts`, `lib/game/vip.catalogue.ts`, `lib/game/architect-*.property.test.ts`, `lib/game/vip-*.property.test.ts` | Slots, pool, tiers and points unsourced |
| 9 | Seasonal events | done | Area J; `lib/game/festival.catalogue.ts`, `lib/game/festival-*.property.test.ts` | Season dates, tokens and costs unsourced |
| 10 | Base game catalogue | partial | "Base catalogue diff (Requirement 17)" above; `docs/parity-sources.md` "Base building catalogue" | No per-building original table was retrieved; every group is `changed` at group level |
| 11 | Other major systems audit | partial | "Omitted systems (Requirement 18)" above | Airport, cargo planes, Epic Projects and Maxis Manor are deferred, city destinations excluded; the region ladder still uses legacy `THEMED_REGIONS` (area A) |
| 12 | Visual recreation | partial | `docs/asset-ledger.md`, `docs/camera-reference-sheet.md`, `lib/game/city-fixture.ts`, `e2e/visual-fullcity.spec.ts`, `e2e/camera-gestures.spec.ts`; `docs/parity-sources.md` "Camera controller", "Full-city visual thresholds" | Full-city Playwright baselines are not captured, so `e2e/visual-fullcity.spec.ts` fails on a missing baseline by design (Req 25.7). The camera is tested through the test-only `window.__SIMCITY_E2E__` hook in `components/city-scene-3d.tsx`, which sets the camera and counts frames and is inactive in normal play |
