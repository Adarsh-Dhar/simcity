---
last updated: 2026-11-28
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
- **Open items:** (1) Closed in `buildit-parity-audit-remediation` task 10.1: the ladder reads the Official_Regions catalogue and `THEMED_REGIONS` is removed. (2) The regional good price and region buildings, resources and goods are unsourced.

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
- **Open items:** (1) Closed in `buildit-parity-audit-remediation` tasks 2.1 and 2.2: `settle()` raises Service_Events and calls `dispatchDroneIfAvailable` through `lib/game/serviceEvents.ts` (one production call site). (2) Sky_Bridge level, span, cost, refund and drone response values are `unsourced`.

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
- **Open items:** (1) Closed in `buildit-parity-audit-remediation` tasks 4.1 to 4.4: pick and reroll are stored on the server (`contest_slots`, `app/api/contest/pick`, `app/api/contest/reroll`). (2) Every assignment, count, cap and league value is `unsourced`.

## I. Mayor's Pass

- **Before:** `MAYORS_PASS` has a fixed 30 day season (`seasonMs`), 30 tiers, premium and premium+ prices of 100 and 250 City Cash and a Premium+ storage boost of 100 for 7 days. `MAYORS_PASS_THRESHOLDS` (100 to 11,700) and `MAYORS_PASS_REWARDS` are literal tables of invented values.
- **Findings:**
  - Real season lengths vary: seasons 3 to 29 lasted 6 weeks, seasons 34 to 62 lasted 4 weeks, and seasons since 67 last 4 weeks (https://simcity-buildit.fandom.com/wiki/Mayor's_Pass). A fixed 30 day epoch matches none of these.
  - Season 27 had 52 tiers (https://simcity-buildit.fandom.com/wiki/Mayors_Pass_Season_27:_European_Classics). The Game had 30 and now has 48 (task 15.1).
  - Season dates are published per season, for example Season 64 from 2026-01-28 to 2026-02-18 (https://simcity-buildit.fandom.com/wiki/Mayor%E2%80%99s_Pass_Season_64:_Cyberpunk). The Mayor's Pass rewrite builds `SEASON_CALENDAR` from these.
  - The 48 per-tier thresholds are published for Season 56 (https://simcity-buildit.fandom.com/wiki/Mayor%E2%80%99s_Pass_Season_56:_Vibrant_Chicago). Per-tier rewards have no Game-compatible source (they are season-themed).
- **After:** `lib/game/mayorsPass.catalogue.ts` defines `SEASON_CALENDAR` from published season dates in place of the fixed 30 day epoch, with Premium+ purchase and the storage boost (`pass-*.property.test.ts`). Claims after a season ends and an undefined season are handled.
- **Open items:** Per-tier rewards (tiers 31 to 48 are placeholders added by task 15.1), the weekly point caps (scaled 2,000 times to 1,000,000 by task 15.1), assignment Pass points (30,000 to 50,000 after the same scaling), prices and the Premium+ boost duration are `unsourced`. The tier count (48) and the 48 thresholds are `sourced` since task 15.1; the Premium+ boost amount is `sourced` (40, task 11.3). Saved progress is migrated by `migrations/0127_pass_point_scale.sql` (task 15.2): points are scaled 2,000 times and never below the threshold of the tier already reached; claims are untouched.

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
  - Published Club Wars facts are a 12 hour preparation phase, a 36 hour attack phase and a 46 hour cool-down (EA Help and the EA Forums FAQ; the Club Wars wiki states a 12 hour cool-down, so the sources conflict and the longer value is used). The Game's City Wars `roundDurationMs` was 24 h with a single scoring window and no cool-down. Task 16.1 (2026-11-29) implements the phases and the cool-down.
  - Port shipment values, Architect_Shop slots and rotation have no source yet.
  - Task 11.3: published Club Wars facts are a 12 h preparation phase, a 36 h attack phase and a 46 h cool-down. Each City Wars difference is recorded in `docs/parity-sources.md` ("City Wars and Port audit") as a sourced rule or an intentional deviation with a reason. No Port value has a matching source, so each stays an Unsourced_Value. No code value changed.
- **After:** `lib/game/hotspots.catalogue.ts` holds sourced native regions and per-level cost and bonus tables, with an atomic `upgradeHotSpot` and the `hotSpotPlacementAllowed` rule. `lib/game/architect.catalogue.ts` derives offers from the rotation index with one purchase per rotation. `HOT_SPOT_UPGRADE_COSTS`, the 15% growth and `ARCHITECT_SHOP` are removed. City Wars differences and Port values are recorded in `docs/parity-sources.md` (`hotspots.property.test.ts`, `architect-generator.property.test.ts`, `architect-purchase.property.test.ts`). Task 16.1 (2026-11-29): `CITY_WARS_CONFIG` gains `preparationMs` (12 h), `attackMs` (36 h) and `cooldownMs` (46 h); `roundDurationMs` is 48 h. `city_war_rounds.attack_starts_at` (migration 0130) marks the attack window; scoring, combat and monster strikes run only in [attack start, round end); matchmaking excludes Clubs inside the cool-down. The panel shows the phase and the attack-start countdown.
- **Open items:** Hot_Spot bonus table, population goals, Architect slots, rotation and pool, all Port values, the remaining `CITY_WARS_CONFIG.*` fields (`minMembers`, `matchmakingPeriodMs`, `maxMemberDifference`, rewards, monster tuning), `ATTACK_ACTIONS.*` and `DISASTER_CARDS.*` are `unsourced`.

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
- `OMEGA_UPGRADE_LEVELS` (per-level Simoleon, component and per-tier research quantities)
- `OMEGA_RESEARCH_TIER_ITEM_IDS`, `OMEGA_RESEARCH_WEIGHTS`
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
- `VU_UPGRADE_SIMOLEON_COSTS`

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
- `STANDARD_ASSIGNMENTS`
- `FESTIVAL_ASSIGNMENTS`
- `FESTIVAL_ASSIGNMENT_TOKENS`
- `ASSIGNMENT_CATALOGUE`
- `FESTIVAL_ASSIGNMENT_IDS`
- `ASSIGNMENT_SLOTS`
- `STANDARD_CHOICES_PER_SLOT`
- `FESTIVAL_CHOICES_PER_SLOT`
- `STANDARD_REROLLS_PER_WEEK`
- `REROLL_COST_SIMOLEONS`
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
- `MAYORS_PASS.price`
- `MAYORS_PASS.premiumPlusStorageBoost` (`durationMs` only; `amount` became sourced in task 11.3)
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
- `TIME_SETTING_MAX`
- `CAPITAL_REGION_ID`
- `PRESET_HOURS`
- `HOUR_ANCHORS`
- `lightingAtHour` night lights

### M. Hot Spots, Architect_Shop, City Wars and Port
- `HOT_SPOT_NATIVE_REGIONS`
- `Hot_Spot per-level population goal enforcement`
- `PORT.rewardMultiplier, bonusFraction`
- `PORT.goldenKeyBonus`
- `Crate item and quantity choice (itemPool, generateCargoShip)`

- `HOT_SPOT_UPGRADE_COSTS#perLevel`
- `hotSpotBonusFactor#growth`
- `HOT_SPOTS.unlockPopulation`
- `ARCHITECT_SHOP.slots`
- `ARCHITECT_SHOP.rotationMs`
- `ARCHITECT_SLOT_COUNT`
- `ARCHITECT_ROTATION_MS`
- `ARCHITECT_POOL`
- `PORT.rewardMultiplier and bonusFraction`
- `PORT.goldenKeyBonus`
- `CITY_WARS_CONFIG.*` (the remaining fields: `minMembers`, `matchmakingPeriodMs`, `maxMemberDifference`, rewards and monster tuning)
- `ATTACK_ACTIONS.*`
- `DISASTER_CARDS.*`
- `hotSpotBonusFactor growth`

### Not tied to an area A to M

These rows have no area letter in `docs/parity-sources.md` or use area N (visual recreation).

- `STREETCARS`
- `TRAFFIC.assignmentChunks`
- `BUILD_MARGIN`, `PEOPLE_PER_HOUSEHOLD`, `DAY_MS`, `HOUR_MS`, `OFFLINE_LIMIT_SECONDS`, `PLOT_SIZE`, `UTILITY_ABANDONMENT_DELAY_SECONDS`, `BULLDOZE_REFUND_FRACTION`, `EVENT_EPOCH_MS`, `CITY_SCHEMA_VERSION`, `MAX_RECIPE_CHAIN` (engine and unit constants of `config.ts`)
- Base building catalogue: 798 unsourced per-building attribute rows (193 buildings; cost, build time, footprint, unlock level, capacity), listed one per building and attribute in `docs/parity-sources.md` "Base building catalogue"
- Residential upgrade requirement, service coverage rule, specialization bonus and XP award amounts (Requirements 17.4, 17.5)
- Area N: `REFERENCE_ANGLES[top-down].thresholdPercent`, `REFERENCE_ANGLES[isometric].thresholdPercent`, `REFERENCE_ANGLES[street-level].thresholdPercent`, `REFERENCE_ANGLES[skyline].thresholdPercent`, `PERFORMANCE_BUDGET`

## Omitted systems (Requirement 18)

Each subsection covers one Omitted_System. This section is the audit as of 2026-11-27, kept for the record. `buildit-parity-audit-remediation` later implemented the Airport and cargo planes, Epic Projects and Maxis Manor (see the status table above); each "Decision: defer" below is superseded. City destinations stay excluded. At 2026-11-27 a search of `app/`, `components/`, `hooks/` and `lib/` found no Airport, cargo plane, city destination, Epic Project or Maxis Manor code. The only matches are the word "destination" as a parameter name in `lib/game/satellite.ts` and `lib/game/traffic.ts`, and `app/api/visits/[cityId]`, which visits a friend's city and is not a city destination.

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

## Base catalogue diff (Requirement 17, Requirement 14.5)

One row per `BUILDINGS` key with exactly one status. `matched`: every sourced value equals the catalogue value. `changed`: a sourced value differs from the previous catalogue value and now equals the sourced value. `not_sourced`: no attribute has a source. "Sourced attributes" counts attributes with a source out of the attributes recorded for that building (see `docs/parity-sources.md`, "Base building catalogue"). Totals: 272 buildings, 27 `changed`, 33 `matched`, 212 `not_sourced`. Each unsourced attribute is a Residual_Gap_List entry (957 in total); the existing catalogue value is kept for each.

| Building | Category | Status | Sourced attributes | Changed fields |
| --- | --- | --- | --- | --- |
| `dirt_road` | road | not_sourced | 0/4 | none |
| `street` | road | not_sourced | 0/4 | none |
| `roundabout` | road | not_sourced | 0/4 | none |
| `avenue` | road | not_sourced | 0/4 | none |
| `highway` | road | not_sourced | 0/4 | none |
| `residential_zone` | housing | matched | 2/4 | footprint (2x2) and unlockLevel (level 1) sourced; cost and buildTime unsourced |
| `cozy_homes` | housing | changed | 4/4 | new building (EA Services 2.0 roster); values from community_reference tables |
| `old_town_house` | housing | matched | 1/4 | footprint (2x2) sourced; cost, buildTime and unlockLevel unsourced |
| `latin_america_zone` | housing | matched | 1/4 | footprint (2x2) sourced; cost, buildTime and unlockLevel unsourced |
| `kyoto_house` | housing | matched | 1/4 | footprint (2x2) sourced; cost, buildTime and unlockLevel unsourced |
| `florentine_zone` | housing | matched | 1/4 | footprint (2x2) sourced; cost, buildTime and unlockLevel unsourced |
| `art_nouveau_zone` | housing | matched | 1/4 | footprint (2x2) sourced; cost, buildTime and unlockLevel unsourced |
| `parisian_zone` | housing | matched | 1/4 | footprint (2x2) sourced; cost, buildTime and unlockLevel unsourced; placement gated by `unlockCondition` (Airport built) |
| `london_town_zone` | housing | matched | 1/4 | footprint (2x2) sourced; cost, buildTime and unlockLevel unsourced; placement gated by `unlockCondition` (3 London deliveries) |
| `tokyo_town_zone` | housing | matched | 1/4 | footprint (2x2) sourced; cost, buildTime and unlockLevel unsourced; placement gated by `unlockCondition` (3 Tokyo deliveries) |
| `omega_zone` | housing | matched | 1/4 | footprint (2x2) sourced; cost, buildTime and unlockLevel unsourced; placement gated by `unlockCondition` (completed NeoMall) |
| `green_valley_zone` | housing | matched | 1/4 | footprint (2x2) sourced; cost, buildTime and unlockLevel unsourced; placeable only in the Green Valley Satellite_City |
| `cactus_canyon_zone` | housing | matched | 1/4 | footprint (2x2) sourced; cost, buildTime and unlockLevel unsourced; placeable only in the Cactus Canyon Satellite_City |
| `sunny_isles_zone` | housing | matched | 1/4 | footprint (2x2) sourced; cost, buildTime and unlockLevel unsourced; placeable only in the Sunny Isles Satellite_City |
| `frosty_fjords_zone` | housing | matched | 1/4 | footprint (2x2) sourced; cost, buildTime and unlockLevel unsourced; placeable only in the Frosty Fjords Satellite_City |
| `limestone_cliffs_zone` | housing | matched | 1/4 | footprint (2x2) sourced; cost, buildTime and unlockLevel unsourced; placeable only in the Limestone Cliffs Satellite_City |
| `cottage` | housing | not_sourced | 0/5 | none |
| `small_house` | housing | not_sourced | 0/5 | none |
| `townhouse` | housing | not_sourced | 0/5 | none |
| `apartment_block` | housing | not_sourced | 0/5 | none |
| `highrise` | housing | not_sourced | 0/5 | none |
| `farm` | resource | not_sourced | 0/4 | none |
| `forestry_camp` | resource | not_sourced | 0/4 | none |
| `quarry` | resource | not_sourced | 0/4 | none |
| `iron_mine` | resource | not_sourced | 0/4 | none |
| `metal_factory` | industry | not_sourced | 0/4 | none |
| `wood_factory` | industry | not_sourced | 0/4 | none |
| `plastic_factory` | industry | not_sourced | 0/4 | none |
| `seed_factory` | industry | not_sourced | 0/4 | none |
| `mineral_factory` | industry | not_sourced | 0/4 | none |
| `chemical_factory` | industry | not_sourced | 0/4 | none |
| `small_factory` | industry | matched | 2/4 | cost (free) and unlockLevel (1) sourced; buildTime and footprint unsourced |
| `basic_factory` | industry | matched | 1/4 | cost (500 coins) sourced; buildTime, footprint and unlockLevel (population 4,000 gate) unsourced |
| `mass_production_factory` | industry | matched | 1/4 | cost (7000 coins) sourced; buildTime, footprint and unlockLevel (population 27,000 gate) unsourced |
| `high_tech_factory` | industry | matched | 1/4 | cost (20000 coins) sourced; buildTime, footprint and unlockLevel (population 80,000 gate) unsourced |
| `nano_tech_factory` | industry | matched | 1/4 | cost (50000 coins) sourced; buildTime, footprint and unlockLevel (population 150,000 gate) unsourced |
| `green_factory` | industry | matched | 1/4 | unlockLevel (25 + region) sourced; cost, buildTime and footprint unsourced; placeable only in Green Valley |
| `oil_plant` | industry | matched | 1/4 | unlockLevel (25 + region) sourced; cost, buildTime and footprint unsourced; placeable only in Cactus Canyon |
| `mulberry_grove` | industry | matched | 1/4 | unlockLevel (25 + region) sourced; cost, buildTime and footprint unsourced; placeable only in Limestone Cliffs |
| `coconut_farm` | industry | matched | 1/4 | unlockLevel (25 + region) sourced; cost, buildTime and footprint unsourced; placeable only in Sunny Isles |
| `fishery` | industry | matched | 1/4 | unlockLevel (25 + region) sourced; cost, buildTime and footprint unsourced; placeable only in Frosty Fjords |
| `lumber_mill` | industry | not_sourced | 0/4 | none |
| `brickworks` | industry | not_sourced | 0/4 | none |
| `factory` | industry | not_sourced | 0/4 | none |
| `general_store` | commercial | not_sourced | 0/4 | none |
| `grocery` | commercial | not_sourced | 0/4 | none |
| `cafe` | commercial | not_sourced | 0/4 | none |
| `market_square` | commercial | not_sourced | 0/4 | none |
| `bank` | commercial | not_sourced | 0/4 | none |
| `mall` | commercial | not_sourced | 0/4 | none |
| `building_supplies_store` | commercial | not_sourced | 0/4 | none; community_reference_unverified price/unlock kept as approximations |
| `hardware_store` | commercial | not_sourced | 0/4 | none |
| `farmers_market` | commercial | not_sourced | 0/4 | none |
| `furniture_store` | commercial | not_sourced | 0/4 | none |
| `gardening_supplies_store` | commercial | not_sourced | 0/4 | none; community_reference_unverified price/unlock kept as approximations |
| `donut_shop` | commercial | not_sourced | 0/4 | none; community_reference_unverified price/unlock kept as approximations |
| `fashion_store` | commercial | not_sourced | 0/4 | none |
| `fast_food_restaurant` | commercial | not_sourced | 0/4 | none; community_reference_unverified price/unlock kept as approximations |
| `home_appliances_store` | commercial | not_sourced | 0/4 | none; community_reference_unverified price/unlock kept as approximations |
| `sports_shop` | commercial | not_sourced | 0/4 | none; community_reference_unverified price/unlock kept as approximations |
| `toy_shop` | commercial | not_sourced | 0/4 | none; community_reference_unverified price/unlock kept as approximations |
| `bureau_of_restoration` | commercial | not_sourced | 0/4 | none; community_reference_unverified price/unlock kept as approximations |
| `country_store` | commercial | not_sourced | 0/4 | none; community_reference_unverified price/unlock kept as approximations |
| `dessert_shop` | commercial | not_sourced | 0/4 | none; community_reference_unverified price/unlock kept as approximations |
| `eco_shop` | commercial | matched | 1/4 | unlockLevel (25 + region) sourced; cost, buildTime and footprint unsourced; placeable only in Green Valley |
| `car_parts_store` | commercial | matched | 1/4 | unlockLevel (25 + region) sourced; cost, buildTime and footprint unsourced; placeable only in Cactus Canyon |
| `silk_store` | commercial | matched | 1/4 | unlockLevel (25 + region) sourced; cost, buildTime and footprint unsourced; placeable only in Limestone Cliffs |
| `tropical_products_store` | commercial | matched | 1/4 | unlockLevel (25 + region) sourced; cost, buildTime and footprint unsourced; placeable only in Sunny Isles |
| `fish_market` | commercial | matched | 1/4 | unlockLevel (25 + region) sourced; cost, buildTime and footprint unsourced; placeable only in Frosty Fjords |
| `green_valley_export_hq` | commercial | not_sourced | 0/4 | none |
| `cactus_canyon_export_hq` | commercial | not_sourced | 0/4 | none |
| `limestone_cliffs_export_hq` | commercial | not_sourced | 0/4 | none |
| `frosty_fjords_export_hq` | commercial | not_sourced | 0/4 | none |
| `sunny_isles_export_hq` | commercial | not_sourced | 0/4 | none |
| `bakery` | commercial | not_sourced | 0/4 | none |
| `electronics_store` | commercial | not_sourced | 0/4 | none |
| `clay_factory` | industry | not_sourced | 0/4 | none |
| `sand_factory` | industry | not_sourced | 0/4 | none |
| `cotton_factory` | industry | not_sourced | 0/4 | none |
| `copper_factory` | industry | not_sourced | 0/4 | none |
| `rubber_factory` | industry | not_sourced | 0/4 | none |
| `grain_factory` | industry | not_sourced | 0/4 | none |
| `sugar_factory` | industry | not_sourced | 0/4 | none |
| `salt_factory` | industry | not_sourced | 0/4 | none |
| `resin_factory` | industry | not_sourced | 0/4 | none |
| `silica_factory` | industry | not_sourced | 0/4 | none |
| `fiber_factory` | industry | not_sourced | 0/4 | none |
| `dye_factory` | industry | not_sourced | 0/4 | none |
| `pottery_studio` | commercial | not_sourced | 0/4 | none |
| `glassworks` | commercial | not_sourced | 0/4 | none |
| `textile_shop` | commercial | not_sourced | 0/4 | none |
| `wire_shop` | commercial | not_sourced | 0/4 | none |
| `tire_shop` | commercial | not_sourced | 0/4 | none |
| `tailor` | commercial | not_sourced | 0/4 | none |
| `pasta_house` | commercial | not_sourced | 0/4 | none |
| `garden_center` | commercial | not_sourced | 0/4 | none |
| `candy_shop` | commercial | not_sourced | 0/4 | none |
| `soap_shop` | commercial | not_sourced | 0/4 | none |
| `deli` | commercial | not_sourced | 0/4 | none |
| `sports_store` | commercial | not_sourced | 0/4 | none |
| `appliance_store` | commercial | not_sourced | 0/4 | none |
| `lighting_store` | commercial | not_sourced | 0/4 | none |
| `pharmacy` | commercial | not_sourced | 0/4 | none |
| `bookshop` | commercial | not_sourced | 0/4 | none |
| `paint_shop` | commercial | not_sourced | 0/4 | none |
| `toy_store` | commercial | not_sourced | 0/4 | none |
| `jewelry_store` | commercial | not_sourced | 0/4 | none |
| `tool_depot` | commercial | not_sourced | 0/4 | none |
| `trade_depot` | commercial | not_sourced | 0/4 | none |
| `global_trade_hq` | commercial | not_sourced | 0/4 | none |
| `cargo_dock` | commercial | not_sourced | 0/4 | none |
| `wind_turbine` | utility | changed | 4/4 | values updated to EA Services 2.0 community tables (wikiwiki.jp/simcitybuild) |
| `power_plant` | utility | changed | 4/4 | values updated to EA Services 2.0 community tables (wikiwiki.jp/simcitybuild) |
| `deluxe_wind_power` | utility | changed | 4/4 | new building (EA Services 2.0 roster); values from community_reference tables |
| `solar_farm` | utility | changed | 4/4 | values updated to EA Services 2.0 community tables (wikiwiki.jp/simcitybuild) |
| `earthday_solar` | utility | changed | 4/4 | new building (EA Services 2.0 roster); values from community_reference tables |
| `oil_power_plant` | utility | changed | 4/4 | new building (EA Services 2.0 roster); values from community_reference tables |
| `nuclear_power_plant` | utility | changed | 4/4 | new building (EA Services 2.0 roster); values from community_reference tables |
| `fusion_power_plant` | utility | changed | 4/4 | new building (EA Services 2.0 roster); values from community_reference tables |
| `water_tower` | utility | changed | 4/4 | values updated to EA Services 2.0 community tables (wikiwiki.jp/simcitybuild) |
| `water_pump` | utility | changed | 4/4 | values updated to EA Services 2.0 community tables (wikiwiki.jp/simcitybuild) |
| `sewage_outlet` | utility | changed | 5/5 | values updated to EA Services 2.0 community tables (wikiwiki.jp/simcitybuild) |
| `sewage_plant` | utility | changed | 5/5 | values updated to EA Services 2.0 community tables (wikiwiki.jp/simcitybuild) |
| `garbage_dump` | utility | changed | 5/5 | values updated to EA Services 2.0 community tables (wikiwiki.jp/simcitybuild) |
| `garbage_incinerator` | utility | changed | 5/5 | new building (EA Services 2.0 roster); values from community_reference tables |
| `recycling_center` | utility | changed | 5/5 | values updated to EA Services 2.0 community tables (wikiwiki.jp/simcitybuild) |
| `septic_tank` | utility | changed | 5/5 | values updated to EA Services 2.0 community tables (wikiwiki.jp/simcitybuild) |
| `compost_site` | utility | changed | 5/5 | values updated to EA Services 2.0 community tables (wikiwiki.jp/simcitybuild) |
| `water_works` | utility | not_sourced | 0/4 | none |
| `bus_stop` | service | not_sourced | 0/5 | none |
| `streetcar_stop` | service | not_sourced | 0/4 | none |
| `streetcar_track` | service | not_sourced | 0/4 | none |
| `train_track` | service | not_sourced | 0/4 | none |
| `train_station` | service | not_sourced | 0/5 | none |
| `fire_post` | service | changed | 5/5 | values updated to EA Services 2.0 community tables (wikiwiki.jp/simcitybuild) |
| `fire_station` | service | changed | 5/5 | values updated to EA Services 2.0 community tables (wikiwiki.jp/simcitybuild) |
| `fire_hq` | service | changed | 4/4 | values updated to EA Services 2.0 community tables (wikiwiki.jp/simcitybuild) |
| `police_kiosk` | service | changed | 4/4 | values updated to EA Services 2.0 community tables (wikiwiki.jp/simcitybuild) |
| `police_station` | service | changed | 4/4 | values updated to EA Services 2.0 community tables (wikiwiki.jp/simcitybuild) |
| `police_hq` | service | changed | 4/4 | values updated to EA Services 2.0 community tables (wikiwiki.jp/simcitybuild) |
| `first_aid_post` | service | changed | 4/4 | values updated to EA Services 2.0 community tables (wikiwiki.jp/simcitybuild) |
| `clinic` | service | changed | 4/4 | values updated to EA Services 2.0 community tables (wikiwiki.jp/simcitybuild) |
| `hospital` | service | changed | 4/4 | values updated to EA Services 2.0 community tables (wikiwiki.jp/simcitybuild) |
| `compact_fire_station` | service | not_sourced | 0/4 | none |
| `compact_police_station` | service | not_sourced | 0/4 | none |
| `compact_health_clinic` | service | not_sourced | 0/4 | none |
| `central_fire_station` | service | not_sourced | 0/4 | none |
| `central_police_station` | service | not_sourced | 0/4 | none |
| `central_health_clinic` | service | not_sourced | 0/4 | none |
| `school` | service | not_sourced | 0/5 | none |
| `kindergarten` | service | not_sourced | 0/5 | none |
| `college` | service | not_sourced | 0/5 | none |
| `city_hall` | service | not_sourced | 0/4 | none |
| `vu_tower` | service | matched | 3/4 | buildTime (was 7,200 s, now 43,200 s) |
| `epic_department` | service | matched | 2/4 | new building; cost (free) and unlockLevel (level 16) sourced; footprint and buildTime unsourced |
| `meteorology_center` | service | matched | 2/4 | cost (free) and unlockLevel (level 7, one per Region) sourced from the EA announcement |
| `maxis_manor` | service | not_sourced | 0/4 | none |
| `control_hub` | service | not_sourced | 0/5 | none |
| `omega_pod` | housing | not_sourced | 0/5 | none |
| `omega_loft` | housing | not_sourced | 0/5 | none |
| `omega_spire` | housing | not_sourced | 0/5 | none |
| `omega_lab` | service | not_sourced | 0/4 | none |
| `omega_research_center` | service | not_sourced | 0/4 | none |
| `neomall` | service | not_sourced | 0/4 | none |
| `neobank` | service | not_sourced | 0/4 | none |
| `neostorage` | storage | not_sourced | 0/5 | none |
| `park` | park | not_sourced | 0/4 | none |
| `playground` | park | not_sourced | 0/4 | none |
| `plaza` | park | not_sourced | 0/4 | none |
| `water` | park | not_sourced | 0/4 | none |
| `canal` | park | not_sourced | 0/4 | none |
| `bridge` | park | not_sourced | 0/4 | none |
| `sports_field` | park | not_sourced | 0/4 | none |
| `lake_park` | park | not_sourced | 0/4 | none |
| `warehouse` | storage | not_sourced | 0/5 | none |
| `spec_flower_garden` | park | not_sourced | 0/4 | none |
| `spec_fountain_park` | park | not_sourced | 0/4 | none |
| `spec_library` | park | not_sourced | 0/4 | none |
| `spec_university` | park | not_sourced | 0/4 | none |
| `spec_cinema` | park | not_sourced | 0/4 | none |
| `spec_stadium` | park | not_sourced | 0/4 | none |
| `spec_casino` | park | not_sourced | 0/4 | none |
| `spec_statue` | park | not_sourced | 0/4 | none |
| `spec_monument` | park | not_sourced | 0/4 | none |
| `spec_bus_depot` | park | not_sourced | 0/4 | none |
| `spec_subway` | park | not_sourced | 0/4 | none |
| `spec_playground` | park | not_sourced | 0/4 | none |
| `spec_city_square` | park | not_sourced | 0/4 | none |
| `spec_botanic_garden` | park | not_sourced | 0/4 | none |
| `spec_zen_park` | park | not_sourced | 0/4 | none |
| `spec_primary_academy` | park | not_sourced | 0/4 | none |
| `spec_art_school` | park | not_sourced | 0/4 | none |
| `spec_science_museum` | park | not_sourced | 0/4 | none |
| `spec_research_lab` | park | not_sourced | 0/4 | none |
| `spec_arcade` | park | not_sourced | 0/4 | none |
| `spec_theater` | park | not_sourced | 0/4 | none |
| `spec_amusement_park` | park | not_sourced | 0/4 | none |
| `spec_concert_hall` | park | not_sourced | 0/4 | none |
| `spec_lottery_kiosk` | park | not_sourced | 0/4 | none |
| `spec_card_club` | park | not_sourced | 0/4 | none |
| `spec_racetrack` | park | not_sourced | 0/4 | none |
| `spec_slot_hall` | park | not_sourced | 0/4 | none |
| `spec_grand_casino` | park | not_sourced | 0/4 | none |
| `spec_clock_tower` | park | not_sourced | 0/4 | none |
| `spec_obelisk` | park | not_sourced | 0/4 | none |
| `spec_grand_arch` | park | not_sourced | 0/4 | none |
| `spec_sky_tower` | park | not_sourced | 0/4 | none |
| `spec_taxi_stand` | park | not_sourced | 0/4 | none |
| `spec_tram_stop` | park | not_sourced | 0/4 | none |
| `spec_rail_station` | park | not_sourced | 0/4 | none |
| `spec_air_terminal` | park | not_sourced | 0/4 | none |
| `spec_dawn_shrine` | park | not_sourced | 0/4 | none |
| `spec_dawn_temple` | park | not_sourced | 0/4 | none |
| `spec_lotus_shrine` | park | not_sourced | 0/4 | none |
| `spec_lotus_temple` | park | not_sourced | 0/4 | none |
| `spec_star_shrine` | park | not_sourced | 0/4 | none |
| `spec_star_temple` | park | not_sourced | 0/4 | none |
| `spec_stone_shrine` | park | not_sourced | 0/4 | none |
| `spec_stone_temple` | park | not_sourced | 0/4 | none |
| `spec_tide_shrine` | park | not_sourced | 0/4 | none |
| `spec_tide_temple` | park | not_sourced | 0/4 | none |
| `spec_grove_shrine` | park | not_sourced | 0/4 | none |
| `spec_grove_temple` | park | not_sourced | 0/4 | none |
| `spec_ember_shrine` | park | not_sourced | 0/4 | none |
| `spec_ember_temple` | park | not_sourced | 0/4 | none |
| `contemporary_art_museum` | park | not_sourced | 0/4 | none |
| `bicycle_rental` | park | not_sourced | 0/4 | none |
| `pet_park` | park | not_sourced | 0/4 | none |
| `hoverboard_terminal` | park | not_sourced | 0/4 | none |
| `martial_arts_school` | park | not_sourced | 0/4 | none |
| `tuk_tuk_station` | park | not_sourced | 0/4 | none |
| `tea_house` | park | not_sourced | 0/4 | none |
| `mahjong_hall` | park | not_sourced | 0/4 | none |
| `northern_lights_research_institute` | park | not_sourced | 0/4 | none |
| `quad_bike_station` | park | not_sourced | 0/4 | none |
| `longship_museum` | park | not_sourced | 0/4 | none |
| `ice_casino` | park | not_sourced | 0/4 | none |
| `oceanographic_institute` | park | not_sourced | 0/4 | none |
| `taxi_stop` | park | not_sourced | 0/4 | none |
| `luau_party` | park | not_sourced | 0/4 | none |
| `volcano_casino` | park | not_sourced | 0/4 | none |
| `secret_research_lab` | park | not_sourced | 0/4 | none |
| `big_rig_route` | park | not_sourced | 0/4 | none |
| `ufo_landing_site` | park | not_sourced | 0/4 | none |
| `oasis_casino` | park | not_sourced | 0/4 | none |
| `spec_hot_forest_cafe` | park | not_sourced | 0/4 | none |
| `spec_hot_desert_bazaar` | park | not_sourced | 0/4 | none |
| `spec_hot_industrial_pier` | park | not_sourced | 0/4 | none |
| `spec_hot_tundra_lodge` | park | not_sourced | 0/4 | none |
| `spec_hot_island_resort` | park | not_sourced | 0/4 | none |
| `spec_food_court` | park | not_sourced | 0/4 | none |
| `spec_night_market` | park | not_sourced | 0/4 | none |
| `spec_beach_club` | park | not_sourced | 0/4 | none |
| `spec_rooftop_lounge` | park | not_sourced | 0/4 | none |
| `spec_tech_hub` | park | not_sourced | 0/4 | none |
| `spec_skyline_lofts` | park | not_sourced | 0/4 | none |
| `bp_lantern_arch` | park | not_sourced | 0/4 | none |
| `deco_mosaic_bench` | park | not_sourced | 0/4 | none |
| `bp_terrace_garden` | park | not_sourced | 0/4 | none |
| `deco_wind_chimes` | park | not_sourced | 0/4 | none |
| `bp_glass_pavilion` | park | not_sourced | 0/4 | none |
| `deco_koi_pond` | park | not_sourced | 0/4 | none |
| `serenity_shore` | park | not_sourced | 0/4 | none |
| `small_canal` | park | not_sourced | 0/4 | none |
| `lantern_garden` | park | not_sourced | 0/4 | none |
| `aurora_pavilion` | park | not_sourced | 0/4 | none |
| `beacon_arch` | park | not_sourced | 0/4 | none |

Totals: 272 buildings, 27 `changed`, 33 `matched`, 212 `not_sourced`.
## Parity status table

This table replaces the 12-item acceptance checklist. It is the status of the 21 audited systems at the end of `buildit-parity-audit-remediation`, updated 2026-11-29. `complete` means every listed behavior has a passing automated test **and** no open item is an unsourced gameplay value; a system whose mechanics run on `approximation` (unsourced placeholder) values is `partial` even when its code and tests are complete. `partial` means a listed behavior has a known gap, including unsourced gameplay values. Previous status is the status in the 2026-11-27 checklist (the 12 checklist items were split into these rows); `not audited` means the system had no row. `lib/game/parity-audit.test.ts` checks this table.

- Last updated: 2026-11-30
- Retrieval date: 2026-11-28
- Sourced before: 37
- Unsourced before: 222
- Sourced after: 317
- Unsourced after: 1226
- Drone_Dispatcher call sites: 1 (outside tests: `lib/game/serviceEvents.ts:109`, called from `settleServiceEvents`, which `lib/game/engine.ts:1772` calls from `settle()`)

Counting method for the sourced and unsourced counts (recounted 2026-11-29 under the canonical rule; `lib/game/parity-counts.test.ts` regenerates them): rows of `docs/parity-sources.md` whose cell under the table's `Status` column is `sourced` or `unsourced`, counted over all tables. "Before" is the ledger at commit `0186f9b` (HEAD when this spec began) recounted under the same rule: 37 sourced and 222 unsourced (the earlier figure of 199 used a literal third-column count that missed rows in tables whose `Status` column is not third). "After" is the ledger now: 192 sourced and 1,271 unsourced (recounted 2026-11-30). Of the "after" rows, 1,072 are the per-building base catalogue rows (40 sourced, 1,032 unsourced); without them the count is 152 sourced and 239 unsourced.

Test names below are test files under `lib/game/` unless a path is given. Run with `pnpm vitest run <file>`. Tests named `*.db.test.ts` and Playwright specs need the test database (`DATABASE_URL` / the e2e database) and are skipped without it.

| System | Status | Previous status | Justification | Evidence | Tests | Open items |
| --- | --- | --- | --- | --- | --- | --- |
| Regions | partial | partial | The ladder reads `OFFICIAL_REGIONS` and `RETIRED_REGION_MAP`; `THEMED_REGIONS` has no remaining reference in `lib`, `app` or `components` (task 10.1). | `lib/game/regions.catalogue.ts`, `lib/game/regions.ts`, `lib/game/satellite.ts`, `lib/server/satellite.ts`, `lib/server/regions.ts`, `app/api/city/satellite/route.ts` | `regions.catalogue.test.ts`, `regions.official.test.ts`, `regions-legacy-roundtrip.property.test.ts`, `regions-migration.property.test.ts`, `regions-purchase.property.test.ts`, `__tests__/gap-region-ladder.test.ts`, `__tests__/bpc-property-27-31-region-ladder.test.ts` | Region buildings, resources, goods and `REGIONAL_GOOD_PRICE` are unsourced. |
| Train Shop and Train_Cars | partial | complete | Demoted from `complete` on 2026-11-29: open items are unsourced gameplay values, and `complete` now requires sourced values. | `lib/game/trains.catalogue.ts`, `lib/game/trains.ts`, `components/train-shop-panel.tsx` | `trains-shop.property.test.ts`, `trains-rejection.property.test.ts`, `trains-satisfiability.property.test.ts`, `trains-replacement.property.test.ts`, `trains.test.ts` | Every Train_Car id, capacity, price, currency and rank, and `MAX_CARS_PER_TRAIN`, are unsourced. No pages could be read (task 11.1). |
| Dispatch, Delivery_Tasks and Mass Transit | partial | complete | Demoted from `complete` on 2026-11-29: open items are unsourced gameplay values, and `complete` now requires sourced values. | `lib/game/railDispatch.ts`, `lib/game/massTransit.ts`, `lib/game/massTransit.catalogue.ts` | `trains-dispatch.property.test.ts`, `trains-generator.property.test.ts`, `trains-idempotency.property.test.ts`, `trains-rewards.property.test.ts`, `trains-migration.property.test.ts`, `massTransit.test.ts`, `massTransit-rank.property.test.ts`, `railDispatch.test.ts` | `DELIVERY.*`, `DELIVERY_AWARDS.*`, `RANK_THRESHOLDS` and `TRAIN_PASS_TIERS` are unsourced. |
| OMEGA residential, OMEGA_Lab and OMEGA_Research_Center | partial | partial | The only open item in the checklist was the drone hook, which is now a separate row. | `lib/game/omega.ts`, `lib/game/omega.catalogue.ts`, `lib/game/omegaMigration.ts`, `components/omega-panel.tsx` | `omega.test.ts`, `omega-actions.property.test.ts`, `omega-idempotency.property.test.ts`, `omega-migration.property.test.ts`, `omegaMigration.test.ts` | Costs, capacities, component and research quantities, durations and upgrade levels are unsourced. `OMEGA_RESEARCH_RECIPES` durations were corrected to the sourced 1 h, 3 h and 8 h (task 11.2). |
| NeoMall, NeoBank, NeoStorage and ControlNet | partial | partial | Same as the OMEGA row. | `lib/game/omega.ts`, `lib/game/omega.catalogue.ts` | `omega-neo.test.ts`, `omega-neobank.property.test.ts`, `omega-controlnet.property.test.ts` | NeoMall, NeoBank, NeoStorage and ControlNet values are unsourced. |
| Emergency Drones and Sky Bridges | partial | partial | `settle()` raises Service_Events and calls the Drone_Dispatcher; the dispatcher has one production call site (tasks 2.1, 2.2). | `lib/game/serviceEvents.ts`, `lib/game/omegaServices.ts`, `lib/game/engine.ts`, `lib/game/omega.catalogue.ts` | `serviceEvents.test.ts`, `serviceEvents.dispatch-exclusive.property.test.ts`, `serviceEvents.drone-roundtrip.property.test.ts`, `serviceEvents.no-dispatch.property.test.ts`, `serviceEvents.idempotent.property.test.ts`, `omega-drones.property.test.ts`, `omega-skybridge-demolish.property.test.ts`, `e2e/emergency-drones.spec.ts` | `SKY_BRIDGE_*` and `DRONE_RESPONSE_SECONDS` are unsourced placeholders. The e2e spec needs the e2e database. |
| Dr. Vu Tower and disasters | partial | complete | Demoted from `complete` on 2026-11-29: open items are unsourced gameplay values, and `complete` now requires sourced values. | `lib/game/vu.ts`, `lib/game/vu.catalogue.ts`, `components/vu-tower-panel.tsx` | `vu.test.ts`, `vu-launch.property.test.ts`, `vu-recovery.property.test.ts`, `vu-radius.property.test.ts`, `vu-rewards.property.test.ts`, `vu-idempotency.property.test.ts` | Radius, required item, cooldown, recovery loop, `VU_UPGRADE_POINTS` and Special_Item caps and weights are unsourced. |
| Contest of Mayors catalogue | partial | partial | The catalogue behavior was complete; the open item in the checklist was persistence, now its own row. | `lib/game/contest.catalogue.ts`, `lib/game/contest.ts` | `contest.test.ts`, `contest-generator.property.test.ts`, `contest-cap.property.test.ts`, `contest-ranking.property.test.ts`, `contest-rewards.property.test.ts`, `contest-festival.property.test.ts` | Assignments, counts, caps and the reward table are unsourced. League count and promotion and demotion positions are sourced (task 11.2). |
| Contest of Mayors server persistence | complete | partial | Pick and reroll are server routes backed by `contest_slots`; `contest-panel.tsx` has no `localStorage` pick state (tasks 4.1 to 4.4). | `lib/server/contest.ts`, `migrations/0126_contest_slots.sql`, `app/api/contest/pick/route.ts`, `app/api/contest/reroll/route.ts`, `components/contest-panel.tsx` | `lib/server/__tests__/contestPick.property.db.test.ts`, `lib/server/__tests__/contest-reroll.property.db.test.ts`, `lib/server/__tests__/contest-reroll-concurrency.property.db.test.ts`, `app/api/contest/contest.db.test.ts` | The DB tests need the test database. The client keeps a one-time upload of legacy `localStorage` data until it is confirmed. |
| Mayor's Pass | partial | complete | The wiki states 48 tiers and the Game had 30; the Game now has 48 tiers with the 48 published thresholds, and its unsourced point inputs are scaled to match (task 15.1). | `lib/game/mayorsPass.catalogue.ts`, `lib/game/mayorsPass.ts`, `lib/server/mayorsPass.ts`, `components/mayors-pass-panel.tsx` | `mayorsPass.property.test.ts`, `pass-season.property.test.ts`, `pass-claims.property.test.ts`, `pass-premium.property.test.ts`, `pass-boost.property.test.ts`, `pass-cap.property.test.ts`, `pass-ended.property.test.ts` | Tier count (48) and thresholds are sourced (task 15.1). Saved points are rescaled by `0127_pass_point_scale.sql` (task 15.2, `lib/server/__tests__/passPointScale.db.test.ts`). Per-tier rewards (tiers 31 to 48 are placeholders), price, weekly cap and assignment Pass points are unsourced. The Premium+ storage boost amount 40 is sourced. |
| Festival of Lights | partial | complete | Demoted from `complete` on 2026-11-29: open items are unsourced gameplay values, and `complete` now requires sourced values. | `lib/game/festival.catalogue.ts`, `lib/game/festival.ts` | `festival.test.ts`, `festival-expiry.property.test.ts`, `festival-upgrade.property.test.ts`, `festival-rewards.property.test.ts` | Season dates, token amounts, upgrade costs and reward tiers are unsourced. |
| VIP Club | partial | complete | Demoted from `complete` on 2026-11-29: open items are unsourced gameplay values, and `complete` now requires sourced values. | `lib/game/vip.catalogue.ts`, `lib/game/vip.ts`, `lib/server/vipClub.ts`, `components/vip-club-panel.tsx` | `vip.test.ts`, `vip-rollover.property.test.ts`, `vip-rewards.property.test.ts`, `vip-migration.property.test.ts` | Tiers, per-purchase points and the conversion divisor are unsourced. |
| Meteorology Center and time of day | partial | complete | Demoted from `complete` on 2026-11-29: open items are unsourced gameplay values, and `complete` now requires sourced values. Unlock corrected 2026-11-29: level 7, free, one per Region, storable after unlock, per-Region settings, visitor-visible lighting, controls on the Design Challenge screen. | `lib/game/lighting.ts`, `lib/game/engine.ts`, `components/meteorology-panel.tsx`, `components/design-challenge-panel.tsx`, `lib/server/visits.ts`, `components/game-app.tsx` | `lighting.region.test.ts`, `lighting-validation.property.test.ts`, `lighting-roundtrip.property.test.ts`, `lighting-removal.property.test.ts`, `lighting-rejection.property.test.ts` | Time step, preset hours, hour anchors, the night-light window, and the Meteorology Center build time and footprint are unsourced. |
| Hot Spots | partial | complete | Demoted from `complete` on 2026-11-29: open items are unsourced gameplay values, and `complete` now requires sourced values. | `lib/game/hotspots.catalogue.ts`, `lib/game/hotspots.ts` | `hotspots.property.test.ts`, `__tests__/hotspots.test.ts`, `__tests__/gap-property-27-hotspot-unlock.test.ts`, `__tests__/gap-property-30-hotspot-upgrade.test.ts` | `HOT_SPOT_UPGRADE_COST_BY_LEVEL`, `HOT_SPOT_BOOST_BY_LEVEL`, `HOT_SPOT_AREA_BY_LEVEL`, `HOT_SPOT_EPIC_POINTS_BY_LEVEL` and `HOT_SPOT_UPGRADE_POPULATION` are sourced; the Hot_Spot effect model was corrected to an area boost (task of 2026-11-29). `HOT_SPOT_NATIVE_REGIONS`, the population-goal enforcement and the building roster remain unsourced. |
| Architect's Shop | partial | complete | Demoted from `complete` on 2026-11-29: open items are unsourced gameplay values, and `complete` now requires sourced values. | `lib/game/architect.catalogue.ts`, `lib/game/architect.ts`, `components/architect-shop-panel.tsx` | `architect.test.ts`, `architect-generator.property.test.ts`, `architect-purchase.property.test.ts` | Slot count, rotation and the item pool are unsourced. |
| City Wars and Port | partial | not audited | Phases and cool-down implemented 2026-11-29 (12 h preparation, 36 h attack, 46 h cool-down; task 16.1). Port ship times and skip cost were updated to sourced values (task 11.4). | `lib/game/cityWars.ts`, `lib/game/tuning.ts`, `lib/server/cityWars.ts`, `migrations/0130_city_war_phases.sql`, `lib/game/port.ts`, `lib/server/port.ts`, `components/city-wars-panel.tsx`, `components/port-panel.tsx` | `cityWars.test.ts`, `lib/server/__tests__/cityWars.db.test.ts`, `__tests__/bpc-property-38-41-port.test.ts`, `__tests__/bpc-property-16-23-combat.test.ts`, `lib/game/tuning.test.ts` | The remaining `CITY_WARS_CONFIG.*` fields, `ATTACK_ACTIONS.*`, `DISASTER_CARDS.*` and the Port crate counts and rewards are unsourced. |
| Base building catalogue | partial | partial | none | `lib/game/config.ts`, `docs/parity-sources.md` "Base building catalogue" | `building-sources.test.ts`, `config.test.ts`, `parity-sources.test.ts` | 798 of 803 per-building attributes are unsourced; `vu_tower` and `meteorology_center` (cost, unlockLevel) are sourced. |
| Airport and cargo planes | partial | missing | Implemented in this feature (tasks 6.1 to 6.4) with server persistence and tests; demoted from `complete` on 2026-11-29 because open items are unsourced gameplay values. | `lib/game/airport.catalogue.ts`, `lib/game/airport.ts`, `lib/server/airport.ts`, `app/api/airport/route.ts`, `components/airport-panel.tsx` | `airport.test.ts`, `airport.property.test.ts`, `airport-dispatch.property.test.ts`, `airport.claim.property.test.ts`, `airport-roundtrip.property.test.ts`, `app/api/airport/airport.db.test.ts` | Cost, build time and the unlock population (120,000) are sourced. Skip price, footprint, jobs and the airline requirements, durations and rewards are unsourced placeholders. |
| Epic Projects | partial | missing | Rebuilt 2026-11-29 to the residential-zone conversion model: Department building (`epic_department`), helmet selection, 24 h project, Epic Tasks on covering Specialization buildings, Turtle/Llama/Cheetah tiers (40/100/200), +31% population Epic Buildings and daily Speed-Up Token Parts. The fake material-project catalogue is removed; legacy `epicProjects` save data is ignored. | `lib/game/epicProjects.catalogue.ts`, `lib/game/epicProjects.ts`, `lib/server/epicProjects.ts`, `app/api/epic-projects/`, `components/epic-projects-panel.tsx` | `epicProjects.test.ts`, `app/api/epic-projects/epic-projects.db.test.ts` | Department/project unlock levels, 24 h duration, +31% population, 1,000 first-start cost and the 40/100/200 tier thresholds are sourced (EA Help + wiki). Hat move fee curve, cooldown length, repeat-start growth, task counts/quantities/points and token assembly are unsourced approximations. |
| Maxis Manor | partial | missing | Implemented in this feature (tasks 8.1 to 8.4); demoted from `complete` on 2026-11-29 because open items are unsourced gameplay values. Route tests added 2026-11-29. | `lib/game/maxisManor.catalogue.ts`, `lib/game/maxisManor.ts`, `lib/server/maxisManor.ts`, `app/api/maxis-manor/route.ts`, `components/manor-panel.tsx` | `maxisManor.locked.property.test.ts`, `maxisManor.validation.property.test.ts`, `maxisManor.idempotency.property.test.ts`, `manor-roundtrip.property.test.ts`, `app/api/maxis-manor/maxis-manor.db.test.ts` | Every value comes from one community page and is unsourced. The satellite-city count rule for units 5 to 7 is not modelled (no confirming source). |
| Full visual recreation evidence | partial | partial | none | `e2e/visual-fullcity.spec.ts`, `e2e/visual-fullcity.spec.ts-snapshots/`, `lib/game/city-fixture.ts`, `docs/asset-ledger.md`, `docs/camera-reference-sheet.md` | `city-fixture.test.ts`, `visuals.test.ts`, `e2e/visual-fullcity.spec.ts`, `e2e/camera-gestures.spec.ts` | Baselines exist for the Airport, the Epic Projects panel, Maxis Manor and all four city-fixture angles in day and night (self-consistency only; no comparison against reference captures of the original game exists, so visual similarity to BuildIt is not demonstrated). See "Visual areas" below. |

## Visual areas (Requirement 18.5)

Baselines are in `e2e/visual-fullcity.spec.ts-snapshots/`, with a `-desktop-darwin.png` and a `-mobile-darwin.png` file for each stem. The panel threshold is 2% (`PANEL_THRESHOLD_PERCENT`, recorded in `docs/parity-sources.md`, "Visual_Baseline thresholds").

| Area | State | Baseline path stem |
| --- | --- | --- |
| Airport panel | demonstrated | `fullcity-airport` |
| Epic Projects panel | demonstrated | `fullcity-epic` |
| Maxis Manor panel | demonstrated | `fullcity-manor` |
| City fixture, top-down, day and night | demonstrated | `fullcity-top-down-day`, `fullcity-top-down-night` |
| City fixture, isometric, day and night | demonstrated | `fullcity-isometric-day`, `fullcity-isometric-night` |
| City fixture, street-level, day and night | demonstrated | `fullcity-street-level-day`, `fullcity-street-level-night` |
| City fixture, skyline, day and night | demonstrated | `fullcity-skyline-day`, `fullcity-skyline-night` |

Linux baselines (`-linux.png`, used by CI) are regenerated with `pnpm e2e:visual:linux` (`scripts/e2e-visual-linux.sh`). The script runs the spec in `mcr.microsoft.com/playwright:v<@playwright/test version>-jammy` with the repo mounted. Dependencies and `.next` live in container-only Docker volumes, so the host's darwin `node_modules` are untouched. The spec needs PostgreSQL, so the script starts a `postgres:16-alpine` container on a private Docker network and passes it to `scripts/e2e-server.mjs` as `E2E_DATABASE_URL`. This needs a running Docker daemon and network access for the image pull and `pnpm install`. With no arguments it runs `--grep "new screen"` (the Airport, Epic Projects and Maxis Manor, desktop and mobile). Extra arguments replace that filter, for example `pnpm e2e:visual:linux --grep "city fixture"` for the city-fixture baselines.

## Residual_Gap_List

The full list of `unsourced` rows is "Unsourced values, grouped by area" above, plus the base building rows in `docs/parity-sources.md`. Gaps that remain after this feature, each with the missing source:

- Rewards, price, weekly cap and assignment Pass points of the Mayor's Pass: no Game-compatible source (task 15.1 applied the sourced 48 tiers and thresholds and scaled the point inputs by 2,000).
- Train_Car catalogue, delivery tasks, rank thresholds, Rail_Token amounts and Train_Pass tiers: no readable page states them (task 11.1).
- OMEGA upgrade levels, lab durations, NeoStorage capacity, NeoMall, NeoBank and ControlNet values, Sky_Bridge and drone response values: sources give ranges only or nothing (task 11.2).
- Dr. Vu cooldowns, radii, item kinds, recovery loop and `VU_UPGRADE_POINTS`: sources agree on the 18 disasters but not on these values.
- Contest assignments, counts, caps, reroll costs and the reward table: no published values.
- Festival of Lights season dates, tokens, upgrade costs and reward tiers; VIP tiers, points and the conversion divisor: EA pages could not be read (task 11.3).
- Meteorology, time-of-day and Architect's Shop values: no wiki page exists for either building (task 11.4).
- Hot_Spot bonus table, native regions and population goals; `CITY_WARS_CONFIG`, `ATTACK_ACTIONS`, `DISASTER_CARDS` and the Port crate and reward values (task 11.4).
- Airport skip price, footprint, jobs and airline requirements, durations and rewards. Searched: the Airport wiki page and a general SimCity wiki. Missing: BuildIt values for each. (The unlock population 120,000 is sourced via `AIRPORT_UNLOCK_POPULATION`.)
- Epic Projects hat move fee curve, cooldown length, repeat-start cost growth, Epic Task counts/quantities/per-building points, regional Epic Building selection (1 in 13) and Speed-Up Token assembly/use. Searched: the Epic Projects wiki page, its talk page, EA Help and secondary guides.
- Maxis Manor values: a single community page, https://simcitybuildit.wiki.fc2.com/wiki/Maxis%E9%82%B8. Missing: a second source and the satellite-city rule for units 5 to 7.
- Base building catalogue: 800 attributes with no source (`docs/parity-sources.md`).
- Region buildings, resources, goods and `REGIONAL_GOOD_PRICE`; comparison of the committed visual baselines against legitimate reference captures of the original game (the baselines are self-consistency checks only).
