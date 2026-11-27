# Parity sources

Every numeric design value that is not derived from a published rule is recorded here with its value, status and source note.

- **sourced**: the value comes from a published SimCity BuildIt rule or document, named in the note.
- **unsourced**: the value is an invented design choice or a placeholder (marked TUNE or SRC? in the plan). EA does not publish most costs, so it can change freely.

Meaning and defaults for tuning constants are also in `docs/tuning.md`.

## Exports of `lib/game/tuning.ts`

One row per exported constant. Type-only exports (`CombatCost`, `AttackActionDef`, `DisasterCardDef`) hold no values and are not listed.

| Constant | Value | Status | Source note |
| --- | --- | --- | --- |
| `FIRST_REGION_CAPITAL_LEVEL` | `25` | sourced | Capital_City level that gates the first Official_Region (Green Valley). Source: https://forums.ea.com/discussions/simcity-buildit-en/re-simcity-buildit---all-about-regions/10467984 (retrieved 2026-11-27). |
| `REGION_POPULATION_MILESTONES` | `forest: 0, desert: 15_000, industrial: 250_000, tundra: 1_000_000, island: 10_000_000` | sourced | Total-population gates for the 2nd to 5th Official_Region (keys keep the previous ids: desert = Cactus Canyon, industrial = Limestone Cliffs, tundra = Frosty Fjords, island = Sunny Isles); `forest: 0` means Green Valley has no population gate. Source: https://wikiwiki.jp/simcitybuild/%E5%9C%B0%E5%9F%9F (retrieved 2026-11-27). |
| `PORT` | `minCrates: 6, maxCrates: 12, shipDurationMs: 14_400_000 (4 h), baseMaxQty: 3, levelsPerQty: 10, maxQtyCap: 12, rewardMultiplier: 1.5, bonusFraction: 0.25, arrivalWaitMs: 3_600_000 (1 h), skipBaseCost: 1, skipCostPerHour: 1` | unsourced | Invented design choices for the Port. |
| `STREETCARS` | `stopBuildingId: "streetcar_stop", trackBuildingId: "streetcar_track", demandReductionFactor: 0.7, serviceRadius: 12, speedTilesPerSecond: 1.5` | unsourced | Invented design choices; ids are internal names, the numbers are not published. |
| `HOT_SPOT_UPGRADE_COSTS` | removed | unsourced | Removed by buildit-mechanics-parity-rebuild task 11.1; replaced by `HOT_SPOT_UPGRADE_COST_BY_LEVEL` in `lib/game/hotspots.catalogue.ts` (see the Hot_Spot catalogue section). |
| `hotSpotBonusFactor` growth | removed (was `1 + (level - 1) * 0.15`) | unsourced | Removed by task 11.1; `hotSpotBonusFactor` now reads `HOT_SPOT_BONUS_BY_LEVEL` (see the Hot_Spot catalogue section). |
| `TRAINS` | `trackBuildingId: "train_track", stationBuildingId: "train_station", speedTilesPerSecond: 3, dwellSeconds: 20, maxTrains: 6` | unsourced | Invented design choices; EA does not publish these. The passive-loop and level fields (`passengersPerThousandResidentsPerHour`, `stationCapacity`, `capacityByLevel`, `railCurrencyPerPassenger`, `buyCost`, `upgradeCostByLevel`, `maxLevel`, `tripsPerSettle`) were removed by the Train rewrite (task 3.1). `maxTrains` applies per Rail_Line. |
| `VU_TOWER` | `buildingId: "vu_tower", unlockPopulation: 90_000, cost: 40_000, maxLevel: 18` | sourced | https://simcity-buildit.fandom.com/wiki/Vu_Tower and https://tradenotwarclub.wordpress.com/2020/12/08/vu-tower/ | `cooldownMs`, `upgradeCostByLevel` and `disasters` were removed by the Vu rewrite; they now live in `lib/game/vu.catalogue.ts` (see the Dr. Vu catalogue section). |
| `vu_circuit`, `vu_coil`, `vu_lens` (Special_Items) and their keyed reward rows (`golden_vu_circuit`, `platinum_vu_coil`, `platinum_vu_lens`) | `maxHeld: 99`; weights 2, 2, 1 | unsourced | Invented names, caps and drop weights. |
| `vu_tower` (building) | `3x3, cost 40_000 Simoleons, buildSeconds: 43_200, jobs: 20, unlockPopulation: 90_000` | unsourced | Cost, unlock population and build time (12 h) are sourced (https://simcity-buildit.fandom.com/wiki/Vu_Tower). The 3x3 footprint and `jobs: 20` are invented. |
| `MAYORS_PASS` | `tiers: 30, price: { premium: 100, premium_plus: 250 } City_Cash, premiumPlusStorageBoost: { amount: 100, durationMs: 604_800_000 (7 days) }` | unsourced | Invented design choices; `premiumPlusStorageBoost` is an unsourced placeholder. Purchases are simulated, so the prices are not real prices. |
| `CONTEST` | `assignmentsPerWeek: 5, weeklyPassPointCap: 500, leagueCount: 6, promotionFraction: 0.2` | unsourced | Placeholder tuning for weekly Assignments and Contest of Mayors leagues; EA does not publish these numbers. |
| `CITY_WARS_CONFIG` | `maxMemberDifference: 5, roundDurationMs: 86_400_000 (24 h), matchmakingPeriodMs: 900_000 (15 min), minMembers: 2, participationReward: 200, winnerReward: 500, maxRetries: 3, retryIntervalMs: 10_000, defenceReductionPercent: 50, repairCostPerDamagePoint: 10, maxBuildingDamage: 100, monsterHealth: 1_000, monsterAttackIntervalMs: 600_000, monsterMaxStrikesPerSweep: 3, monsterStrikeDamage: 15, monsterVictoryPool: 1_000` | unsourced | Invented design choices for City Wars and Monster_Trouble. |
| `ATTACK_ACTIONS` | `graffiti` (200 Simoleons, 10 pts, 60 s cooldown, 1 hit, 10 dmg); `wrecking_crew` (1_000 Simoleons, 40 pts, 300 s, 2 hits, 25 dmg); `air_strike` (3 City_Cash, 120 pts, 900 s, 3 hits, 40 dmg); `shield_wall` (500 Simoleons, 15 pts, 600 s, defence for 3_600_000 ms, 100 monster dmg) | unsourced | Invented costs, points, cooldowns and damage. |
| `ARCHITECT_SHOP` | removed | unsourced | Removed by buildit-mechanics-parity-rebuild task 11.2; replaced by `ARCHITECT_SLOT_COUNT` and `ARCHITECT_ROTATION_MS` in `lib/game/architect.catalogue.ts` (see the Architect_Shop catalogue section). |
| `DISASTER_CARDS` | `blackout` (50 pts, 1 h, production x0.5, income x1); `recession` (50 pts, 1 h, production x1, income x0.5); `earthquake` (100 pts, 2 h, production x0.5, income x0.5) | unsourced | Invented points, durations and multipliers. |

## Constants changed in `lib/game/config.ts` by M1

| Constant | Change | Value | Status | Source note |
| --- | --- | --- | --- | --- |
| `THEMED_REGIONS` | Reordered to the M1 ladder and `tech` removed from it | Order: `forest`, `desert`, `industrial`, `tundra`, `island` | unsourced | Order comes from the M1 plan; each region's population milestone is read from `REGION_POPULATION_MILESTONES` and is unsourced. |
| `RETIRED_REGIONS` | New | `tech` (Tech Highlands), `retired: true`, `populationMilestone: 40_000` | unsourced | `tech` is no longer foundable but still resolves for existing cities. The 40_000 milestone is a placeholder kept from the old ladder. |
| `ALL_REGION_DEFS` | New | `[...THEMED_REGIONS, ...RETIRED_REGIONS]` | unsourced | Derived list for lookups of existing cities and currencies; holds no new number. |
| `ThemedRegionDef.retired` | New optional field | `true` only for retired regions | unsourced | Marks regions removed from the founding ladder. |
| `REGIONAL_STORE_ITEMS` | Now built from `ALL_REGION_DEFS` instead of `THEMED_REGIONS` | Regional goods for all six regions, including `tech` | unsourced | Keeps regional goods of retired regions purchasable and resolvable. Prices are the existing invented values. |

## Constants added in `lib/game/config.ts` and `lib/game/types.ts` by M4 (task 7.1)

| Constant | Change | Value | Status | Source note |
| --- | --- | --- | --- | --- |
| `CityState.neoCredits` | New optional field | Absent means 0 | unsourced | Original name (Neo Credits); changed only by Future_District delivery or Neo Exchange transactions. |
| `BuildingDef.futureOnly` | New optional field | `true` on every Future District building | unsourced | Placement outside a Future_District is rejected (rule added in a later M4 task). |
| `neo_exchange`, `neo_vault`, `neo_bank`, `courier_drone` (buildings) | New | Costs 25_000, 18_000, 30_000, 8_000 Simoleons; unlock level 30; `neo_vault` storageCapacity 200; `neo_bank` taxBonus 0.05 | unsourced | Invented footprints, costs, build times, jobs and bonuses; EA does not publish these. |
| `omega_pod`, `omega_loft`, `omega_spire` (Omega residences) and their `HOUSING_CAPACITY` rows | New | Costs 12_000, 30_000, 80_000; capacity 60, 140, 320; power and water needs 6, 14, 30 | unsourced | Invented values. |
| `OMEGA_MATERIAL_IDS` (`omega_alloy`, `omega_crystal`) and `omega_alloy_factory`, `omega_crystal_factory` | New | Factory costs 12_000, 15_000; unlock levels 30, 31; trade reference prices 20, 24 | unsourced | Invented values; recipes come from `rawFactory` in `FACTORY_RECIPES`. |
| `OMEGA_ITEM_IDS` (`omega_cell`, `omega_core`), `omega_workshop` and its `ITEM_RECIPES` row | New | Workshop cost 14_000; `craft_omega_cell` (2 alloy + 1 circuit, 600 s), `craft_omega_core` (2 crystal + 1 cell, 1200 s); sale prices 160, 320 | unsourced | Invented values. |
| `SERVICE_NETWORKS.control` and `control_hub` | New network and provider | `control_hub`: cost 20_000, maintenance 40/h, capacity 60, range 20, `service.kind: "control"` | unsourced | Invented values. Coverage wiring (`NET_KINDS`) is added in a later M4 task. |

## Constants added in `lib/game/tuning.ts` by M5 (task 9.2)
| Constant | Change | Value | Status | Source note |
| --- | --- | --- | --- | --- |
| `CONTEST` | New block | `assignmentsPerWeek` 5, `weeklyPassPointCap` 500, `leagueCount` 6, `promotionFraction` 0.2 | unsourced | Placeholder tuning for weekly Assignments and Contest of Mayors leagues; EA does not publish these numbers. |

## M8 placeholders (unsourced)

`ARCHITECT_SHOP` (added to `lib/game/tuning.ts` by M8 task 15.2) is in the main table above. `VIP_RATE` was removed by buildit-mechanics-parity-rebuild task 9.1. These other M8 items are also unsourced placeholders, because EA does not publish the numbers:

- **Meteorology Center**: its building values (cost, footprint, build time, jobs, unlock) and the forecast and disaster-warning tuning are invented.
- **VIP milestones**: `VIP_MILESTONES` was removed by task 9.1; see `VIP_MONTHLY_TIERS` in the VIP section at the end of this file.
- **Architect pool**: the offer pool in `lib/game/architect.ts`, its items, prices and weights, is original and unsourced.

## Constants added in `lib/game/config.ts` by M10 (task 19.1)

| Constant | Change | Value | Status | Source note |
| --- | --- | --- | --- | --- |
| `TRAFFIC.assignmentChunks` | New | `2` | unsourced | Invented tuning (TUNE). Number of parts each zone's trip is split into when routed, so parallel roads of equal cost share load. `loadPerResident` and `loadPerCommercialActivity` are unchanged. |

## Audit rows (buildit-mechanics-parity-rebuild, task 1.1)

One row per invented or checked value, split out of the grouped rows above so each value has its own status. The grouped rows above stay in place and are not repeated here. Columns: constant, value, status, source (URL or `none found`), retrieval date (YYYY-MM-DD), reason (unsourced rows), placeholder rationale (unsourced rows), audit area (see `docs/parity-audit.md`). A dash means the field does not apply.

| Constant | Value | Status | Source | Retrieved | Reason | Placeholder rationale | Area |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `VU_TOWER.unlockPopulation` | `90_000` | sourced | https://simcity-buildit.fandom.com/wiki/Vu_Tower | 2026-11-27 | — | — | G |
| `VU_TOWER.cost` | `40_000` Simoleons | sourced | https://simcity-buildit.fandom.com/wiki/Vu_Tower | 2026-11-27 | — | — | G |
| `vu_tower.buildSeconds` | `43_200` | sourced | https://simcity-buildit.fandom.com/wiki/Vu_Tower (12 hours) | 2026-11-27 | — | Replaces the invented 7,200 s. | G |
| `TRAINS.passengersPerThousandResidentsPerHour` | `40` | unsourced | none found | 2026-11-27 | No source found. Passenger generation from population is not a published mechanic. | Invented stand-in. Removed by the Train rewrite. | C |
| `TRAINS.railCurrencyPerPassenger` | `1` | unsourced | none found | 2026-11-27 | No source found. | Invented stand-in. Removed by the Train rewrite. | C |
| `TRAINS.tripsPerSettle` | `500` | unsourced | none found | 2026-11-27 | No source found. | Settlement cap for the removed passive loop. | C |
| `TRAINS.speedTilesPerSecond` | `3` | unsourced | none found | 2026-11-27 | No source found. | Invented animation speed. | C |
| `TRAINS.dwellSeconds` | `20` | unsourced | none found | 2026-11-27 | No source found. | Invented station dwell time. | C |
| `TRAINS.stationCapacity` | `200` | unsourced | none found | 2026-11-27 | No source found. | Invented passenger cap for the removed passive loop. | B |
| `TRAINS.capacityByLevel` | `[20, 30, 45, 65, 90]` | unsourced | none found | 2026-11-27 | No source found for train capacity. | Invented. Replaced by per-car capacities. | B |
| `TRAINS.buyCost` | `5000` | unsourced | none found | 2026-11-27 | No source found for train cost. | Invented. Replaced by per-item Train_Shop prices. | B |
| `TRAINS.upgradeCostByLevel` | `[200, 600, 1500, 4000]` | unsourced | none found | 2026-11-27 | No source found. | Invented level upgrades. Removed by the Train rewrite. | B |
| `TRAINS.maxLevel` | `6` | unsourced | none found | 2026-11-27 | No source found. | Invented. | B |
| `TRAINS.maxTrains` | `6` | unsourced | none found | 2026-11-27 | No source found. | Invented. | B |
| `VU_TOWER.disasters` | removed (`vu_blackout`, `vu_tremor`, `vu_meltdown` and their radii, base points, per-building points, items) | unsourced | none found | 2026-11-27 | The three disasters are not in the published catalogue. | Invented. Removed by the Vu rewrite (task 5.1). | G |
| `VU_TOWER.maxLevel` | `18` | sourced | https://tradenotwarclub.wordpress.com/2020/12/08/vu-tower/ | 2026-11-27 | — | — | G |
| `MAYORS_PASS.seasonMs` | removed | unsourced | none found (https://simcity-buildit.fandom.com/wiki/Mayor's_Pass lists season lengths of 3 to 6 weeks, which contradicts a fixed 30 days) | 2026-11-27 | The published lengths vary per season. | Deleted from `lib/game/tuning.ts` by task 7.1; `SEASON_CALENDAR` replaces it. | I |
| `MAYORS_PASS.tiers` | `30` | unsourced | none found (season 27 had 52 tiers, https://simcity-buildit.fandom.com/wiki/Mayors_Pass_Season_27:_European_Classics) | 2026-11-27 | The published tier count differs. | Kept until the Pass rewrite. | I |
| `MAYORS_PASS.price` | `premium: 100, premium_plus: 250` City_Cash | unsourced | none found | 2026-11-27 | Purchases are simulated, so real prices do not apply. | Intentional simulated price. | I |
| `MAYORS_PASS.premiumPlusStorageBoost` | `amount: 100, durationMs: 604_800_000` | unsourced | none found | 2026-11-27 | No source found. | Invented placeholder. | I |
| `MAYORS_PASS_THRESHOLDS` | 30 values, 100 to 11,700 | unsourced | none found | 2026-11-27 | No per-tier threshold source found. | Invented curve. | I |
| `MAYORS_PASS_REWARDS` | per-tier table for three tracks | unsourced | none found | 2026-11-27 | No per-tier reward source found in this audit. | Invented. | I |
| `CONTEST.assignmentsPerWeek` | `5` | unsourced | none found | 2026-11-27 | No source found. | Invented. | H |
| `CONTEST.weeklyPassPointCap` | `500` | unsourced | none found | 2026-11-27 | No source found. | Invented. | H |
| `CONTEST.leagueCount` | `6` | unsourced | none found | 2026-11-27 | No source found. | Invented. | H |
| `CONTEST.promotionFraction` | `0.2` | unsourced | none found | 2026-11-27 | No source found. | Invented. | H |
| `ASSIGNMENT_CATALOGUE#categories` | 10 task categories (produce and collect, upgrade, war, Vu Tower, delivery, expand, earn, export and trade, design challenge, train) | sourced | https://simcity-buildit.fandom.com/wiki/Contest_of_Mayors_Task_list | 2026-11-27 | The wiki lists these task categories for Contest of Mayors. | Used as `ContestTaskCategory` in `lib/game/contest.catalogue.ts`. | H |
| `ASSIGNMENT_CATALOGUE#groupAndLength` | 5 day contest, 100 mayors per group | sourced | https://help.ea.com/en-gb/help/simcity/simcity-buildit/simcity-buildit-contest-of-mayors/ | 2026-11-27 | EA Help states both. | Not used by the Game: it keeps a 7 day Contest_Week. | H |
| `STANDARD_ASSIGNMENTS` | 15 definitions: duration 24 to 72 h, targets, Contest points 10 to 15, Pass points 15 to 25 | unsourced | none found (per-assignment values are not published in the pages reached) | 2026-11-27 | Only the category list is sourced. Names, durations, targets and points are not. | Invented. Replaces the eight `ASSIGNMENT_TEMPLATES`. | H |
| `FESTIVAL_ASSIGNMENTS` | 4 definitions (`light_lanterns`, `host_glow_parade`, `decorate_canals`, `visit_harbor_lights`) | unsourced | none found | 2026-11-27 | The Festival of Lights assignments are original content. | Invented. Carried over from the gap-closure Festival data. | H |
| `FESTIVAL_ASSIGNMENT_TOKENS` | `5` Festival_Tokens per festival assignment | unsourced | none found | 2026-11-27 | No source found. | Invented. | H |
| `ASSIGNMENT_CATALOGUE` | `STANDARD_ASSIGNMENTS` plus `FESTIVAL_ASSIGNMENTS` | unsourced | none found | 2026-11-27 | Composed from the two rows above. | Invented. | H |
| `FESTIVAL_ASSIGNMENT_IDS` | the 4 festival ids | unsourced | none found | 2026-11-27 | Derived from `FESTIVAL_ASSIGNMENTS`. | Invented. | H |
| `ASSIGNMENT_SLOTS` | `5` | unsourced | none found (a wiki note for Mayor's Pass Season 56 gives 15 weekly milestone assignments of which 10 can be completed, https://simcity-buildit.fandom.com/wiki/Mayor%E2%80%99s_Pass_Season_56:_Vibrant_Chicago, which describes a different list) | 2026-11-27 | The slot count of the choose-one loop is not published. | Invented. Equals `CONTEST.assignmentsPerWeek`. | H |
| `STANDARD_CHOICES_PER_SLOT` | `3` | unsourced | none found | 2026-11-27 | No source found. | Invented. | H |
| `FESTIVAL_CHOICES_PER_SLOT` | `4` | unsourced | none found | 2026-11-27 | The 24 November 2026 update count is not found. | Invented. Must exceed the standard count. | H |
| `STANDARD_REROLLS_PER_WEEK` | `2` | unsourced | none found | 2026-11-27 | No source found. | Invented. | H |
| `FESTIVAL_REROLL_MULTIPLIER` | `2` | unsourced | none found | 2026-11-27 | No web source found. | Fixed by Requirement 11.4 of this spec, not by a published source. | H |
| `WEEKLY_CONTEST_POINT_CAP` | `1000` Contest points per week from assignments | unsourced | none found | 2026-11-27 | No source found. | Invented. | H |
| `LEAGUE_REWARD_TABLE` | `[100, 200, 300, 400, 500, 600]` | unsourced | none found | 2026-11-27 | No source found. | Invented. Same values as the previous `100 * (league + 1)`. | H |
| `contest#failedSlotRule` | a failed slot accepts a new pick from its offered set | unsourced | none found | 2026-11-27 | No source found for what happens to a slot after its timer ends. | Invented rule. | H |
| `contest#promotionDemotion` | top `ceil(n * CONTEST.promotionFraction)` promoted, the same count of lowest ranks demoted | unsourced | none found (the wiki says promotion and demotion zones exist, https://simcity-buildit.fandom.com/wiki/Contest_of_Mayors, without sizes) | 2026-11-27 | Zone sizes are not found. | Invented. | H |
| `HOT_SPOT_UPGRADE_COSTS#perLevel` | `[100, 250, 600, 1500]` | unsourced | none found | 2026-11-27 | No source found. | Invented. Removed by task 11.1. | M |
| `hotSpotBonusFactor#growth` | `0.15` per level | unsourced | none found | 2026-11-27 | No source found. | Invented. Removed by task 11.1. | M |
| `HOT_SPOTS.unlockPopulation` | `1_000` | unsourced | none found (https://simcity-buildit.fandom.com/wiki/Hot_Spots says hot spots unlock at regional population thresholds but this audit found no numbers) | 2026-11-27 | No threshold source found. | Invented. | M |
| `ARCHITECT_SHOP.slots` | `4` | unsourced | none found | 2026-11-27 | No source found. | Invented. Removed by task 11.2; now `ARCHITECT_SLOT_COUNT`. | M |
| `ARCHITECT_SHOP.rotationMs` | `86_400_000` (24 h) | unsourced | none found | 2026-11-27 | No source found. | Invented. Removed by task 11.2; now `ARCHITECT_ROTATION_MS`. | M |
| `VIP_RATE#perValue` | `10` points per City_Cash | unsourced | none found | 2026-11-27 | No source found. | Invented. Replaced by per-purchase points. | K |
| `VIP_MILESTONES` | thresholds in `lib/game/vip.ts` | unsourced | none found | 2026-11-27 | No source found. | Invented. | K |
| `VIP_MONTHLY_TIERS` | 5 tiers, thresholds 100 to 5_000 | unsourced | none found (https://www.ea.com/games/simcity/simcity-buildit/news/mayors-vip-club says points are earned per eligible offer but lists no tiers) | 2026-11-27 | No tier thresholds or rewards published. | Invented. Replaces `VIP_MILESTONES`. | K |
| `VIP_PURCHASE_POINTS` | 4 store items, 30 to 250 points | unsourced | none found (same page; offers show their points in the Webstore only) | 2026-11-27 | No per-offer values published. | Invented. | K |
| `VIP_PERMANENT_CONVERSION_DIVISOR` | `10` | unsourced | none found | 2026-11-27 | No conversion rule exists in any source. | Invented. | K |
| `PORT.minCrates` and `PORT.maxCrates` | `6`, `12` | unsourced | none found | 2026-11-27 | No source found. | Invented. | M |
| `PORT.shipDurationMs` | `14_400_000` (4 h) | unsourced | none found | 2026-11-27 | No source found. | Invented. | M |
| `PORT.arrivalWaitMs` | `3_600_000` (1 h) | unsourced | none found | 2026-11-27 | No source found. | Invented. | M |
| `PORT.baseMaxQty`, `levelsPerQty`, `maxQtyCap` | `3`, `10`, `12` | unsourced | none found | 2026-11-27 | No source found. | Invented. | M |
| `PORT.rewardMultiplier` and `bonusFraction` | `1.5`, `0.25` | unsourced | none found | 2026-11-27 | No source found. | Invented. | M |
| `PORT.skipBaseCost` and `skipCostPerHour` | `1`, `1` | unsourced | none found | 2026-11-27 | No source found. | Invented. | M |
| `CITY_WARS_CONFIG.roundDurationMs` | `86_400_000` (24 h) | unsourced | none found (the Club Wars wiki page, https://simcity-buildit.fandom.com/wiki/Club_Wars, lists a 12 hour cooldown, which is a different quantity) | 2026-11-27 | No source for round length found. | Invented. | M |
| `FIRST_REGION_CAPITAL_LEVEL#published` | `25` | sourced | https://forums.ea.com/discussions/simcity-buildit-en/re-simcity-buildit---all-about-regions/10467984 | 2026-11-27 | — | — | A |
| `REGION_POPULATION_MILESTONES#published` | `15_000, 250_000, 1_000_000, 10_000_000` | sourced | https://wikiwiki.jp/simcitybuild/%E5%9C%B0%E5%9F%9F | 2026-11-27 | — | — | A |

Notes on the last two rows. They record the published values. The grouped rows for the same constants stay `unsourced` until task 2.1 changes the ladder to the official regions and moves those rows to `sourced`, as Requirement 2.7 requires. The published source says the first region is a free choice among five, and the ladder with `forest` first does not follow that.

## Numeric exports of `lib/game/config.ts` (buildit-mechanics-parity-rebuild, task 1.2)

One row per exported numeric constant that had no row. These are engine and unit constants, not published game values. `lib/game/parity-sources.test.ts` fails when a numeric export of `config.ts` has no row.

| Constant | Value | Status | Source note |
| --- | --- | --- | --- |
| `BUILD_MARGIN` | `2` | unsourced | Invented layout margin in tiles around the buildable area. Not a published value. |
| `PEOPLE_PER_HOUSEHOLD` | `4` | unsourced | Invented population conversion. Not a published value. |
| `DAY_MS` | `24 * 60 * 60 * 1000` | unsourced | Unit conversion, not a game value; no source needed. |
| `HOUR_MS` | `60 * 60 * 1000` | unsourced | Unit conversion, not a game value; no source needed. |
| `MAX_LEVEL` | `60` | unsourced | Invented level cap. Not checked against a published value in this audit. |
| `OFFLINE_LIMIT_SECONDS` | `SIMULATION.settleCapHours * 3600` | unsourced | Derived from the invented `SIMULATION.settleCapHours` offline settlement cap. |
| `PLOT_SIZE` | `8` | unsourced | Internal grid chunk size, not a published value. |
| `UTILITY_ABANDONMENT_DELAY_SECONDS` | `ABANDONMENT.gracePeriodSeconds` | unsourced | Derived from the invented abandonment grace period. |
| `BULLDOZE_REFUND_FRACTION` | `0.5` | unsourced | Invented refund fraction. Not a published value. |
| `EVENT_EPOCH_MS` | `Date.UTC(2024, 0, 1)` | unsourced | Internal anchor date for event windows, not a published value. |
| `CITY_SCHEMA_VERSION` | `5` | unsourced | Internal save format version, not a game value. |
| `MAX_RECIPE_CHAIN` | `10` | unsourced | Internal guard against recursive recipe chains, not a published value. |

## Train_Shop catalogue (buildit-mechanics-parity-rebuild, task 3.1)

Constants of `lib/game/trains.catalogue.ts`. Retrieval attempt 2026-11-27: a web search found only the Mass Transit page (https://simcity-buildit.fandom.com/wiki/Mass_Transit) and per-train pages, with no Train_Car price, capacity or car-count table; the fetch of https://simcity-buildit.fandom.com/wiki/Trains failed (network error). All rows are therefore unsourced placeholders.

| Constant | Value | Status | Source | Retrieved | Reason | Placeholder rationale | Area |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `TRAIN_CARS` | 11 cars: ids `passenger_basic`, `passenger_standard`, `passenger_double`, `passenger_express`, `passenger_luxury`, `cargo_boxcar`, `cargo_hopper`, `cargo_tanker`, `cargo_refrigerated`, `cargo_flatbed`, `cargo_armoured`; 5 passenger and 6 cargo | unsourced | none found | 2026-11-27 | No published list of the 11 Train_Cars was found, so the ids and the passenger/cargo split are invented. | Count of 11 comes from Requirement 3.2; names and kinds are placeholders (TUNE). | B |
| `TRAIN_CARS.passenger_basic` | kind `passenger`, capacity `40`, price `2,000` simoleons, unlock rank `1` | unsourced | none found | 2026-11-27 | No published capacity, price, currency or unlock rank for this car. | Invented, ordered so later ranks hold larger cars (TUNE). | B |
| `TRAIN_CARS.passenger_standard` | kind `passenger`, capacity `60`, price `6,000` simoleons, unlock rank `1` | unsourced | none found | 2026-11-27 | No published capacity, price, currency or unlock rank for this car. | Invented, ordered so later ranks hold larger cars (TUNE). | B |
| `TRAIN_CARS.passenger_double` | kind `passenger`, capacity `90`, price `15,000` simoleons, unlock rank `2` | unsourced | none found | 2026-11-27 | No published capacity, price, currency or unlock rank for this car. | Invented, ordered so later ranks hold larger cars (TUNE). | B |
| `TRAIN_CARS.passenger_express` | kind `passenger`, capacity `120`, price `30` cityCash, unlock rank `3` | unsourced | none found | 2026-11-27 | No published capacity, price, currency or unlock rank for this car. | Invented, ordered so later ranks hold larger cars (TUNE). | B |
| `TRAIN_CARS.passenger_luxury` | kind `passenger`, capacity `160`, price `40` railTokens, unlock rank `4` | unsourced | none found | 2026-11-27 | No published capacity, price, currency or unlock rank for this car. | Invented, ordered so later ranks hold larger cars (TUNE). | B |
| `TRAIN_CARS.cargo_boxcar` | kind `cargo`, capacity `30`, price `2,500` simoleons, unlock rank `1` | unsourced | none found | 2026-11-27 | No published capacity, price, currency or unlock rank for this car. | Invented, ordered so later ranks hold larger cars (TUNE). | B |
| `TRAIN_CARS.cargo_hopper` | kind `cargo`, capacity `50`, price `7,000` simoleons, unlock rank `2` | unsourced | none found | 2026-11-27 | No published capacity, price, currency or unlock rank for this car. | Invented, ordered so later ranks hold larger cars (TUNE). | B |
| `TRAIN_CARS.cargo_tanker` | kind `cargo`, capacity `70`, price `18,000` simoleons, unlock rank `2` | unsourced | none found | 2026-11-27 | No published capacity, price, currency or unlock rank for this car. | Invented, ordered so later ranks hold larger cars (TUNE). | B |
| `TRAIN_CARS.cargo_refrigerated` | kind `cargo`, capacity `100`, price `25` railTokens, unlock rank `3` | unsourced | none found | 2026-11-27 | No published capacity, price, currency or unlock rank for this car. | Invented, ordered so later ranks hold larger cars (TUNE). | B |
| `TRAIN_CARS.cargo_flatbed` | kind `cargo`, capacity `140`, price `40` cityCash, unlock rank `4` | unsourced | none found | 2026-11-27 | No published capacity, price, currency or unlock rank for this car. | Invented, ordered so later ranks hold larger cars (TUNE). | B |
| `TRAIN_CARS.cargo_armoured` | kind `cargo`, capacity `200`, price `80` railTokens, unlock rank `5` | unsourced | none found | 2026-11-27 | No published capacity, price, currency or unlock rank for this car. | Invented, ordered so later ranks hold larger cars (TUNE). | B |
| `MAX_CARS_PER_TRAIN` | `6` | unsourced | none found | 2026-11-27 | No published maximum number of cars per Train. | Invented; validated by `validateTrainConfig` (rule `max_cars`). | B |
| `TRAIN_SHOP_TRAIN` | id `train`, price `5,000` simoleons, unlock rank `1` | unsourced | none found | 2026-11-27 | No published Train price. | Reuses the former `TRAINS.buyCost` value (TUNE). | B |
| `TRAINS.buyCost`, `TRAINS.capacityByLevel`, `TRAINS.upgradeCostByLevel`, `TRAINS.maxLevel`, `TRAINS.stationCapacity`, `TRAINS.passengersPerThousandResidentsPerHour`, `TRAINS.railCurrencyPerPassenger`, `TRAINS.tripsPerSettle` | removed | unsourced | none found | 2026-11-27 | See the audit rows above. | Deleted from `lib/game/tuning.ts` by task 3.1; no longer constants of the game. | B, C |
## VIP Club catalogue (`lib/game/vip.catalogue.ts`, buildit-mechanics-parity-rebuild task 9.1)
EA's announcement (https://www.ea.com/games/simcity/simcity-buildit/news/mayors-vip-club, retrieved 2026-11-27 from search snippets only; the page itself could not be fetched) says eligible Webstore offers show their VIP point value and that points are added automatically. It publishes no per-offer values, tier thresholds or tier rewards, so the values below are unsourced. `VIP_RATE` and `VIP_MILESTONES` were removed.
| Constant | Value | Status | Source note |
| --- | --- | --- | --- |
| `VIP_MONTHLY_TIERS` | thresholds `100, 300, 800, 2_000, 5_000`; rewards: tier 1 5_000 Simoleons; tier 2 15_000 Simoleons + 5 City_Cash; tier 3 40_000 + 10; tier 4 100_000 + 25; tier 5 250_000 + 60 | unsourced | No published tier thresholds or rewards found. Invented placeholders (TUNE). Replaces the permanent `VIP_MILESTONES`. |
| `VIP_PURCHASE_POINTS` | `pass_premium: 100, pass_premium_plus: 250, bundle_starter: 30, bundle_explorer: 60` | unsourced | EA says each eligible offer displays its points but publishes no values. Invented placeholders (TUNE). Store items not listed earn no points (Req 14.2). |
| `VIP_PERMANENT_CONVERSION_DIVISOR` | `10` | unsourced | Conversion rule: current-month points = floor(permanent points / 10). The old rate was 10 points per City_Cash, so this maps permanent points back to City_Cash spent. Invented. |
## Official_Regions catalogue (buildit-mechanics-parity-rebuild, task 2.1)
Rows for `lib/game/regions.catalogue.ts`. Columns as in the audit table above.
| Constant | Value | Status | Source | Retrieved | Reason | Placeholder rationale | Area |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `OFFICIAL_REGIONS.gates` | Green Valley: Capital level 25; Cactus Canyon 15_000; Limestone Cliffs 250_000; Frosty Fjords 1_000_000; Sunny Isles 10_000_000 population; `>=` | sourced | https://wikiwiki.jp/simcitybuild/%E5%9C%B0%E5%9F%9F | 2026-11-27 | — | — | A |
| `OFFICIAL_REGIONS.names` | Green Valley, Cactus Canyon, Limestone Cliffs, Frosty Fjords, Sunny Isles | sourced | https://simcity-buildit.fandom.com/wiki/Regions | 2026-11-27 | — | — | A |
| `OFFICIAL_REGIONS.green_valley` | buildings `green_factory`, `eco_shop`; resource and good `recycled_fabric`; currency Leaf Simoleons | sourced | https://simcity-buildit.fandom.com/wiki/Recycled_Fabric | 2026-11-27 | — | — | A |
| `OFFICIAL_REGIONS.cactus_canyon` | buildings `oil_plant`, `car_parts`; resource and good `crude_oil`; currency Cactus Simoleons | sourced | https://simcity-buildit.fandom.com/wiki/Oil_Plant | 2026-11-27 | — | — | A |
| `OFFICIAL_REGIONS.limestone_cliffs` | buildings `mulberry_grove`, `silk_store`; resource and good `silk`; currency Lime Simoleons | sourced | https://simcity-buildit.fandom.com/wiki/Silk | 2026-11-27 | — | — | A |
| `OFFICIAL_REGIONS.frosty_fjords` | buildings `fishery`, `fish_marketplace`; resource and good `fish`; currency Fish Simoleons | sourced | https://simcity-buildit.fandom.com/wiki/Fish | 2026-11-27 | — | — | A |
| `OFFICIAL_REGIONS.sunny_isles` | buildings `coconut_farm`, `tropical_products_store`; resource and good `coconut`; currency Wave Simoleons | sourced | https://simcity-buildit.fandom.com/wiki/Coconut | 2026-11-27 | — | — | A |
| `OFFICIAL_REGIONS.currencies` | Leaf, Cactus, Lime, Fish and Wave Simoleons | sourced | https://simcity-buildit.fandom.com/wiki/Regional_Simoleons | 2026-11-27 | — | — | A |
| `REGIONAL_GOOD_PRICE` | `10` regional currency per unit | unsourced | none found | 2026-11-27 | No source found for a regional-currency price of a regional raw item. | Invented price so `purchaseRegionalGood` has a cost. | A |
| `RETIRED_REGION_MAP` | `forest` -> `green_valley`, `desert` -> `cactus_canyon`, `industrial` -> `limestone_cliffs`, `tundra` -> `frosty_fjords`, `island` -> `sunny_isles`, `tech` -> none | unsourced | none found | 2026-11-27 | The mapping is the Game's own migration rule, matched by ladder position; no published source applies. | Internal mapping so saves load; holds no game number. | A |


## Dr. Vu catalogue (`lib/game/vu.catalogue.ts`, buildit-mechanics-parity-rebuild task 5.1)

| Constant | Value | Status | Source | Retrieved | Reason | Placeholder rationale | Area |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `DISASTER_CATALOGUE#entries` | 6 families x 3 tiers: meteor_strike, earthquake, alien_invasion, tornado, lightning_storm, robot; ids `<family>_<tier>` | sourced | https://tradenotwarclub.wordpress.com/2020/12/08/vu-tower/ | 2026-11-27 | — | — | G |
| `DISASTER_CATALOGUE.requiredItems (quantity)` | items consumed per tier: meteor 2/3/4, earthquake 3/4/5, alien 4/5/6, tornado 5/6/7, lightning 6/7/8, robot 7/8/9 | sourced | https://tradenotwarclub.wordpress.com/2020/12/08/vu-tower/ | 2026-11-27 | — | — | G |
| `DISASTER_CATALOGUE.requiredItems (item kind)` | meteor `vu_circuit`, earthquake `vu_coil`, alien `vu_lens`, tornado `vu_circuit`, lightning `vu_coil`, robot `vu_lens` | unsourced | none found | 2026-11-27 | The source gives the count of Vu items, not which of the three kinds (Gloves, Batteries, Remotes) each disaster uses. The Game item ids `vu_circuit`/`vu_coil`/`vu_lens` stand in for them. | Invented assignment of one kind per family. | G |
| `DISASTER_CATALOGUE.requiredTowerLevel` | meteor 1/3/6, earthquake 2/5/9, alien 4/8/11, tornado 7/12/15, lightning 10/14/17, robot 13/16/18 | sourced | https://tradenotwarclub.wordpress.com/2020/12/08/vu-tower/ | 2026-11-27 | — | — | G |
| `DISASTER_CATALOGUE.radius` | `zones destroyed + 2` tiles; zones destroyed per tier: meteor 2/3/4, earthquake 2/4/6, alien 2/3/4, tornado 4/6/8, lightning 4/5/7, robot 5/6/7 | unsourced | none found | 2026-11-27 | The source gives the number of zones destroyed, not a radius in tiles. The Game damages every building within the radius rather than a fixed count. | Invented radius formula. | G |
| `DISASTER_CATALOGUE.cooldownMs` | `3_600_000` (1 h) for every disaster | unsourced | none found | 2026-11-27 | No source found for a per-disaster cooldown. | Invented. Kept at the previous value. | G |
| `DISASTER_CATALOGUE.rewards.vuPoints` | meteor 1, earthquake 2, alien 3, tornado 4, lightning 5, robot 6 (same for every tier) | sourced | https://tradenotwarclub.wordpress.com/2020/12/08/vu-tower/ | 2026-11-27 | — | — | G |
| `DISASTER_CATALOGUE.rewards.items` | `golden_key`: meteor 1/2/3, earthquake 1/2/3, alien 2/3/4, tornado 2/3/4, lightning 3/4/5, robot 5/6/7 | sourced | https://tradenotwarclub.wordpress.com/2020/12/08/vu-tower/ | 2026-11-27 | — | — | G |
| `DISASTER_CATALOGUE.recoveryLoop` | one action per damaged building: deliver `metal` x2 (Easy: earthquake, tornado), x6 (Medium: meteor, lightning), x12 (Hard: alien, robot) | unsourced | https://tradenotwarclub.wordpress.com/2020/12/08/vu-tower/ (gives the Easy 2 and Hard 12 examples, with nails) | 2026-11-27 | Medium quantity (6) is not published, and nails are mapped to the Game material `metal`. | Interpolated Medium quantity; material mapping is invented. | G |
| `DISASTER_CATALOGUE.recoveryReward` | `simoleons: 500` per recovered building | sourced | https://tradenotwarclub.wordpress.com/2020/12/08/vu-tower/ | 2026-11-27 | — | — | G |
| `VU_UPGRADE_POINTS` | `[10, 20, ..., 170]` Vu_Points for level n -> n + 1 (17 entries) | unsourced | none found | 2026-11-27 | The source gives upgrade costs in Simoleons (20,000 rising to 280,000) and says upgrades need a points threshold, but publishes no per-level Vu_Points values. Requirement 9.8 uses Vu_Points. | Invented `10 * n` placeholder. Not yet replaceable from a source. | G |
| `VU_MAX_LEVEL` | `18` | sourced | https://tradenotwarclub.wordpress.com/2020/12/08/vu-tower/ | 2026-11-27 | — | — | G |
| `DISASTER_BY_ID` | lookup map of `DISASTER_CATALOGUE` by id; no values of its own | sourced | https://tradenotwarclub.wordpress.com/2020/12/08/vu-tower/ | 2026-11-27 | — | — | G |
| `VU_DISASTER_IDS` | the 18 ids of `DISASTER_CATALOGUE`; no values of its own | sourced | https://tradenotwarclub.wordpress.com/2020/12/08/vu-tower/ | 2026-11-27 | — | — | G |

## Festival of Lights catalogue (`lib/game/festival.catalogue.ts`, buildit-mechanics-parity-rebuild task 8.1)

Retrieval attempt 2026-11-27: the EA page https://www.ea.com/games/simcity/simcity-buildit/news/festival-of-lights could not be fetched (network error); a search snippet names Serenity Shore and says the update adds new buildings, but gives no costs, tier thresholds or dates. The wiki page https://simcity-buildit.fandom.com/wiki/Seasonal_Currency says seasonal currency expires when its season ends (snippet only), which is the only sourced rule below.

| Constant | Value | Status | Source | Retrieved | Reason | Placeholder rationale | Area |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `FESTIVAL_SEASON` | `startUtc` 2026-11-24T00:00Z, `endUtc` 2026-12-15T00:00Z | unsourced | none found (the start date is the 24 November 2026 update date from the requirements; no end date was found) | 2026-11-27 | The season end is not published in the pages reached. | Start is the update date; end is start plus 21 days (TUNE). | J |
| `FESTIVAL_COUNTDOWN_REFRESH_MS` | `1000` | unsourced | none found (a UI refresh interval set by Requirement 13.6 of this spec, not a published game value) | 2026-11-27 | The refresh rate is a client display choice with no published source. | Requirement 13.6 asks for at least one refresh per second. | J |
| `FESTIVAL_TOKEN_EXPIRY` | `keepFraction: 0` (the balance becomes 0 when the season ends) | sourced | https://simcity-buildit.fandom.com/wiki/Seasonal_Currency | 2026-11-27 | — | — | J |
| `SERENITY_SHORE_ID` | `serenity_shore` | sourced | https://www.ea.com/games/simcity/simcity-buildit/news/festival-of-lights (search snippet names Serenity Shore) | 2026-11-27 | — | — | J |
| `SMALL_CANAL_ID` | `small_canal` | unsourced | none found (named by the requirements) | 2026-11-27 | No page reached names Small Canal. | Name comes from Requirement 13. | J |
| `FESTIVAL_RENAMED_BUILDINGS` | `lantern_pier` -> `serenity_shore`, `glimmer_canal` -> `small_canal` | unsourced | none found | 2026-11-27 | Internal rename record; no values of its own. | Logged in `docs/parity-changes.md`. | J |
| `FESTIVAL_MAX_LEVEL` | `3` | unsourced | none found | 2026-11-27 | The number of levels is not published. | Invented (TUNE). Same maximum as the old `lantern_pier`. | J |
| `FESTIVAL_UPGRADES` | Serenity_Shore: L2 30 tokens + 20 planks + 20 stone, L3 60 tokens + 40 planks + 30 bricks. Small_Canal: L2 20 tokens + 15 stone, L3 40 tokens + 30 stone + 15 bricks | unsourced | none found | 2026-11-27 | Per-level token and material costs are not published. | Invented (TUNE). | J |
| `FESTIVAL_BASE_APPEARANCE` | `shore_plain`, `canal_plain` | unsourced | none found | 2026-11-27 | Appearance ids are original. | Original ids for the level-1 look. | J |
| `FESTIVAL_REWARD_TIERS` | thresholds 25, 75, 150, 300 cumulative tokens; rewards 2,000 and 5,000 Simoleons, 10 and 25 City_Cash | unsourced | none found | 2026-11-27 | Tier thresholds and rewards are not published. | Invented (TUNE). | J |
| `FESTIVAL_SEASONAL_BUILDINGS` | `serenity_shore` (4x2, 4,000 coins + 30 planks), `small_canal` (2x2, 500 coins + 10 stone), `lantern_garden`, `aurora_pavilion`, `beacon_arch` (unchanged costs) | unsourced | none found | 2026-11-27 | Sizes, costs and unlock levels are not published. | Invented (TUNE). Carried over from the gap-closure Festival data, with materials added to the two upgradeable buildings. | J |

## Mayor's Pass catalogue (`lib/game/mayorsPass.catalogue.ts`, buildit-mechanics-parity-rebuild task 7.1)
| Constant | Value | Status | Source | Retrieved | Reason | Placeholder rationale | Area |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `SEASON_CALENDAR` | 3 seasons, UTC, start inclusive and end exclusive: `season_2026_10` 2026-10-05 to 2026-11-02, `season_2026_11` 2026-11-02 to 2026-12-14, `season_2027_01` 2027-01-04 to 2027-02-01; each has 30 tiers whose thresholds and rewards are `MAYORS_PASS_THRESHOLDS` and `MAYORS_PASS_REWARDS` | unsourced | none found (the Mayor's Pass wiki pages list lengths of 3 to 6 weeks but no dates in the pages reached, https://simcity-buildit.fandom.com/wiki/Mayor's_Pass) | 2026-11-27 | No published start and end dates, tier thresholds or per-tier rewards. | Invented windows with lengths of 4 to 6 weeks and a gap before the last season (TUNE). | I |
| `PASS_WEEKLY_POINT_CAP` | `500` points per pass week | unsourced | none found | 2026-11-27 | No published weekly cap. | Invented; equals `CONTEST.weeklyPassPointCap`. Per-source point values come from the assignment definitions (`passPoints`), which are unsourced too. | I |
| `PASS_WEEK_MS` | `604_800_000` (7 days), counted from the season start | unsourced | none found | 2026-11-27 | The week boundary used by the cap is not published. | Invented. | I |

## Hot_Spot catalogue (`lib/game/hotspots.catalogue.ts`, buildit-mechanics-parity-rebuild task 11.1)

| Constant | Value | Status | Source | Retrieved | Reason | Placeholder rationale | Area |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `HOT_SPOT_MAX_LEVEL` | `10` | sourced | https://simcity-buildit.fandom.com/wiki/Hot_Spots | 2026-11-27 | — | — | M |
| `HOT_SPOT_PLACEMENT_RULE` | `any_region` (every Hot_Spot may be placed in any Region or the Capital City) | sourced | https://www.help.ea.com/en-za/help/simcity/simcity-buildit/hot-spots-in-simcity-buildit | 2026-11-27 | — | The `native_only` rejection path stays implemented in `hotSpotPlacementAllowed` but is not the active rule. | M |
| `HOT_SPOT_UPGRADE_CURRENCY` | `native_region` (the Regional_Currency of the Hot_Spot's native region, whichever Region it is placed in) | sourced | https://forums.ea.com/discussions/simcity-buildit-en/re-hotspot-upgrades/10462737 and https://simcity-buildit.fandom.com/wiki/Regional_Simoleons | 2026-11-27 | — | — | M |
| `HOT_SPOT_NATIVE_REGIONS` | 5 Hot_Spots, one per ladder region (`forest`, `desert`, `industrial`, `tundra`, `island`) | unsourced | https://simcity-buildit.fandom.com/wiki/Hot_Spots (regional tie is sourced; the wiki lists 4 specialization Hot_Spots per Region, plus event ones, and this Game has 1 per region) | 2026-11-27 | The building names and the one-per-region count are original. | Original buildings tied to the sourced region-currency rule. | M |
| `HOT_SPOT_UPGRADE_COST_BY_LEVEL` | `[50, 120, 240, 420, 700, 1100, 1700, 2500, 3600]` | unsourced | none found (the wiki says the cost rises per level, https://simcity-buildit.fandom.com/wiki/Hot_Spots, but gives no numbers in the pages reached) | 2026-11-27 | No per-level cost source found. | Invented, strictly increasing. | M |
| `HOT_SPOT_BONUS_BY_LEVEL` | `[1, 1.1, 1.22, 1.36, 1.52, 1.7, 1.9, 2.12, 2.36, 2.62]` | unsourced | none found (the wiki says each level raises area and boost, no numbers) | 2026-11-27 | No per-level bonus source found. | Invented, strictly increasing; replaces the 15% linear growth. | M |
| `Hot_Spot per-level population goal` | not implemented | unsourced | none found (the wiki says each new level needs a population goal, no numbers) | 2026-11-27 | No threshold source found. | Not modelled. | M |

## Time control (`lib/game/lighting.ts`, buildit-mechanics-parity-rebuild task 10.1)

| Constant | Value | Status | Source note |
| --- | --- | --- | --- |
| `TIME_SETTING_STEP` | `0.01` hours | unsourced | none found; EA does not publish the time-step size. Placeholder implied by the 0.00-23.99 range in Requirement 15.1. |
| `TIME_SETTING_MAX` | `23.99` hours | sourced | Requirement 15.1 (range 0.00 to 23.99). |
| `CAPITAL_REGION_ID` | `"capital"` | unsourced | Internal key for the Capital in `regionTimeSettings`; holds no game number. |
| `PRESET_HOURS` | `cycle: 9, sunrise: 6, noon: 12, sunset: 18, midnight: 0` | unsourced | Invented fixed hours for the five modes (Requirement 15.8); EA publishes none. |
| `HOUR_ANCHORS` | `midnight 0, sunrise 6, noon 12, sunset 18, midnight 24` | unsourced | Invented hours at which the existing presets apply; lighting between them is a linear blend. |
| `lightingAtHour` night lights | on when hour < 6 or >= 18 | unsourced | Invented window-light threshold. |

## OMEGA catalogue (`lib/game/omega.catalogue.ts`, buildit-mechanics-parity-rebuild task 4.1)

Removed by this task: `futureOnly` placement (`BuildingDef.futureOnly`), the `neo_exchange`, `neo_vault`, `neo_bank` and `courier_drone` buildings, `OMEGA_MATERIAL_IDS`, `OMEGA_ITEM_IDS`, `omega_alloy_factory`, `omega_crystal_factory`, `omega_workshop`, and their recipes and prices. The M4 rows above for those constants are superseded.

| Constant | Value | Status | Source | Retrieved | Reason | Placeholder rationale | Area |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `OMEGA_RESIDENTIAL_TYPES` | `omega_pod`, `omega_loft`, `omega_spire` | unsourced | none found | 2026-11-27 | No source found for the ids or the split of the OMEGA residence into three building types; the wiki lists one OMEGA Zone with 6 tiers. | Kept the three existing ids so saves and models keep resolving. | D |
| `OMEGA_LAB_TYPE` | `omega_lab` | unsourced | none found | 2026-11-27 | Original id; the wiki names the building OMEGA Lab. | Game-original identifier. | D |
| `OMEGA_RESEARCH_CENTER_TYPE` | `omega_research_center` | unsourced | none found | 2026-11-27 | Original id; the wiki names the building OMEGA Research Center. | Game-original identifier. | D |
| `OMEGA_BUILDING_TYPES` | the three residences, the Lab and the Research Center; no values of its own | unsourced | none found | 2026-11-27 | Derived list of ids. | Holds no number. | D |
| `OMEGA_COMPONENTS` | `omega_material_1`, `omega_material_2`, `omega_material_3` (small, medium, large containers) | unsourced | none found | 2026-11-27 | The wiki says OMEGA Material comes in sizes and tiers I to III, with no published item names. | Original names for the three container sizes. | D |
| `OMEGA_RESEARCH_ITEMS` | `omega_item_1`, `omega_item_2`, `omega_item_3` | unsourced | none found | 2026-11-27 | The wiki lists OMEGA items by tier with no published full table. | Original names; one per component tier. | D |
| `OMEGA_LAB_PRODUCTION_COST` | `7_000` Simoleons per production | sourced | https://simcity-buildit.fandom.com/wiki/OMEGA_Lab | 2026-11-27 | — | — | D |
| `OMEGA_LAB_SLOTS` | `1` slot per OMEGA_Lab | unsourced | none found | 2026-11-27 | The wiki describes producing one OMEGA Material in an open Lab; it gives no slot count. | One slot per Lab matches the described flow. | D |
| `OMEGA_RESEARCH_SLOTS` | `4` slots per OMEGA_Research_Center | sourced | https://simcity-buildit.fandom.com/wiki/OMEGA_Research_Center | 2026-11-27 | — | — | D |
| `OMEGA_LAB_DURATION_SECONDS` | `omega_material_1` 3_600, `omega_material_2` 14_400, `omega_material_3` 28_800 | unsourced | https://simcity-buildit.fandom.com/wiki/OMEGA_Items | 2026-11-27 | The wiki gives only a range of 30 minutes to 8 hours; the per-size durations are not published. | Invented points inside the sourced range. | D |
| `OMEGA_RESEARCH_RECIPES` | component to research item (I to I, II to II, III to III); durations 3_600, 14_400, 28_800 s | unsourced | none found | 2026-11-27 | Forum posts describe 1 to 8 hour processing but no table exists. | Invented; durations mirror the Lab. | D |
| `OMEGA_MAX_LEVEL` | `6` | sourced | https://simcity-buildit.fandom.com/wiki/OMEGA_Zone | 2026-11-27 | — | — | D |
| `OMEGA_UPGRADE_LEVELS` | levels 2 to 6: Simoleons 10_000, 20_000, 40_000, 80_000, 160_000; components and research quantities per level as in `lib/game/omega.catalogue.ts` | unsourced | https://simcity-buildit.fandom.com/wiki/OMEGA_Zone | 2026-11-27 | The wiki says each upgrade needs OMEGA items plus other items, with no per-level quantities or Simoleon costs found. | Invented escalating values; levels without sourced data are listed in the Change_Log. | D |
| `omega_lab` and `omega_research_center` | buildings: costs 50_000 and 60_000 Simoleons; 3x3; unlock level 30; build time 3_600 s; power need 4 | unsourced | none found | 2026-11-27 | No published cost, footprint or build time was found. | Invented; unlock level 30 follows the OMEGA Zone page. | D |
| `omega_residences` | `omega_pod`, `omega_loft`, `omega_spire` are now main-city buildings (no `futureOnly`); costs and needs unchanged | unsourced | none found | 2026-11-27 | Values unchanged from the earlier M4 rows; only the district gate was removed. | Kept invented values until sourced. | D |
| `control_hub` | building is now a main-city building (no `futureOnly`); values unchanged | unsourced | none found | 2026-11-27 | Values unchanged from the earlier M4 rows; ControlNet rules are rebuilt in task 4.2. | Kept until task 4.2. | D |
| `NEO_MALL_TYPE` | `neomall` | unsourced | none found | 2026-11-27 | Original id; the wiki names the building NeoMall. | Game-original identifier. | E |
| `NEO_BANK_TYPE` | `neobank` | unsourced | none found | 2026-11-27 | Original id; the wiki names the building NeoBank. Not `neo_bank`, which was the removed Future District building. | Game-original identifier. | E |
| `NEO_STORAGE_TYPE` | `neostorage` | unsourced | none found | 2026-11-27 | Original id; the wiki names the building NeoStorage. | Game-original identifier. | E |
| `NEO_MALL_PRICE_FACTOR` | `1` (NeoSimoleons per unit equals the unit's reference price, whole units, minimum 1) | unsourced | none found | 2026-11-27 | No published NeoMall sale prices were found. | Invented 1:1 conversion from `TRADE_REFERENCE_PRICES`. | E |
| `NEO_BANK_CAPACITY` | `50_000` NeoSimoleons | unsourced | none found | 2026-11-27 | No published NeoBank capacity was found. | Invented placeholder. | E |
| `NEO_STORAGE_CAPACITY` | `500` storage units per NeoStorage | unsourced | none found | 2026-11-27 | No published NeoStorage capacity was found. | Invented placeholder, larger than the 100 of a Warehouse. | E |
| `NEO_BANK_KEY_LIMIT` | `50` remembered collection keys | unsourced | none found | 2026-11-27 | Engine setting, not a published value. | Bounds saved state; matches the style of `IDEMPOTENCY_LIMIT`. | E |
| `neomall`, `neobank`, `neostorage` | buildings: costs 80_000, 70_000, 60_000 Simoleons; footprints 4x3, 3x3, 4x4; unlock level 30; build time 3_600 s; power need 6, 4, none; `neostorage` adds `NEO_STORAGE_CAPACITY` | unsourced | none found | 2026-11-27 | No published cost, footprint or build time was found. | Invented; unlock level 30 follows the OMEGA Zone page. | E |
| `ControlNet range` | `control_hub` radius 20, capacity 60, demand 1 per OMEGA building; every OMEGA building (residences, Lab, Research Center, NeoMall, NeoBank, NeoStorage) consumes it | unsourced | none found | 2026-11-27 | No published ControlNet range or capacity was found; `control_hub` values are unchanged. | Kept; only the consumer list widened to all OMEGA buildings (`coverage.ts`). | E |
| `SKY_BRIDGE_QUALIFYING_LEVEL` | `3` | unsourced | none found | 2026-11-27 | No published qualifying level for a Sky Bridge was found. | Invented placeholder (task 4.3). | F |
| `SKY_BRIDGE_MAX_SPAN` | `12` tiles between building centres | unsourced | none found | 2026-11-27 | No published maximum span was found. | Invented placeholder. | F |
| `SKY_BRIDGE_COST` | `20_000` Simoleons | unsourced | none found | 2026-11-27 | No published Sky Bridge cost was found. | Invented placeholder. | F |
| `SKY_BRIDGE_REFUND` | `0` Simoleons on removal | unsourced | none found | 2026-11-27 | No refund rule is recorded (Req 8.6 allows 0). | None recorded, so 0. | F |
| `DRONES_PER_OMEGA_BUILDING`, `DRONE_FLEET_MAX` | `1` drone per active OMEGA building, at most `8` | unsourced | none found | 2026-11-27 | No published Emergency Drone count or source of drones was found. | Invented so drones exist without a new building. | F |
| `DRONE_RESPONSE_SECONDS` | `30`; a dispatched drone always resolves the event | unsourced | none found | 2026-11-27 | No published response duration or success rule was found. | Invented placeholder. | F |
## City Wars and Port audit (`lib/game/cityWars.ts`, `lib/game/port.ts`, buildit-mechanics-parity-rebuild task 11.3)
Retrieval 2026-11-27, from search snippets only (fetches of https://simcity-buildit.fandom.com/wiki/Club_Wars and https://simcity-buildit.fandom.com/wiki/Cargo_Ship_Dock failed with a network error). Sources reached: https://www.help.ea.com/en-za/help/simcity/simcity-buildit/introducing-simcity-buildit-club-wars, https://forums.ea.com/discussions/simcity-buildit-en/faq---club-wars/10386538, https://answers.ea.com/t5/SimCity-BuildIt/FAQ-Club-Wars/m-p/6400441, https://simcity-buildit.fandom.com/wiki/Club_Wars, https://simcity-buildit.fandom.com/wiki/Club_War_Arenas, https://simcity-buildit.fandom.com/wiki/Cargo_Ship_Dock, https://simcity-buildit.fandom.com/wiki/Airport. No Game value was changed: the published figures describe a different structure (phased wars, Disaster_Cards, arenas) from the Game's single-window round, so the differences are recorded as intentional deviations. `cityWars.ts` and `port.ts` hold no literal numbers; every value is read from `tuning.ts`.

### City Wars differences (Requirement 16.11)
Sourced facts: a war has a 12 h preparation phase and a 36 h attack phase (EA Answers FAQ, wiki); after a war ends there is a 46 h cool-down before the Club can start another (EA Help, EA Forums FAQ); the Club leaders choose when to start a war; players launch Disaster_Cards at enemy cities to earn war points; a shield triggers when a city takes a set amount of damage; club members are rewarded when their Club scores more war points than the opponent; there are 6 arenas that unlock Battle Boosters.

| Rule or value | Game | Source | Classification | Reason |
| --- | --- | --- | --- | --- |
| Round length (`CITY_WARS_CONFIG.roundDurationMs`, 86_400_000) | one 24 h window | 12 h preparation plus 36 h attack (48 h) | intentional deviation | The Game is a simulation with a single scoring window; phases would need a new round state machine outside this audit. Value stays `unsourced`. |
| Post-war cool-down (not modelled) | none; a Club can re-enter matchmaking once its round settles | 46 h cool-down | intentional deviation | Matchmaking is automatic (every `matchmakingPeriodMs`), so a cool-down would idle Clubs; not implemented. |
| Starting a war (`matchmakingPeriodMs` 900_000, `minMembers` 2, `maxMemberDifference` 5) | automatic matchmaking by member count | leaders start a war; the opponent is chosen by the game | intentional deviation | Automatic pairing keeps a small multiplayer server playable without Club leaders online. All three values are `unsourced`. |
| Scoring (`ATTACK_ACTIONS`, `DISASTER_CARDS`) | three attack Actions, one defence Action and three invented Disaster_Cards paid in Simoleons or City_Cash | Disaster_Cards collected and upgraded, no currency cost per launch | intentional deviation | The card collection and upgrade system is not modelled. Costs, points, cooldowns and damage have no source and stay `unsourced`. |
| Defence (`defenceReductionPercent` 50, `shield_wall`) | a defence Action halves incoming points for 1 h | a shield triggers after a set amount of damage | intentional deviation | The trigger threshold and shield duration are not published in the pages reached. Values stay `unsourced`. |
| Winner rule (`decideOutcome`) | higher Club score wins; a tie pays no winner reward | a Club that scores more war points than the opponent is rewarded | sourced (no change) | Matches the published rule. |
| Rewards (`participationReward` 200, `winnerReward` 500) | fixed Simoleons | the published rewards are war items and War Simoleons | intentional deviation | War Simoleons and the War Shop are not modelled. Amounts stay `unsourced`. |
| Arenas | none | 6 arenas with Battle Boosters | intentional deviation | Not modelled; out of scope of this spec. |
| Monster_Trouble (`monsterHealth` 1_000, `monsterAttackIntervalMs` 600_000, `monsterMaxStrikesPerSweep` 3, `monsterStrikeDamage` 15, `monsterVictoryPool` 1_000) | one monster per round | no source found for a monster in Club Wars | intentional deviation | Original Game feature. Values stay `unsourced`. |
| Retry and damage tuning (`maxRetries` 3, `retryIntervalMs` 10_000, `repairCostPerDamagePoint` 10, `maxBuildingDamage` 100) | engine settings | none found | intentional deviation | Engine settings of the Game's grant and repair flow, not published values. Stay `unsourced`. |

### Port values (Requirement 16.12, 16.13)
No published value exists for the Game's Port. The wiki describes a Cargo Ship Dock with 3 slots of 1 to 4 commercial items and a small Simoleon reward, and an Airport with crates and a cast-off button, but gives no crate counts, ship durations, quantities or reward multipliers. The Game's Port (6 to 12 crates, a 4 h ship, a 1.5 reward multiplier) does not follow the 3-slot Dock model, so no value is replaced. Each value remains an Unsourced_Value; see the per-value audit rows above.

| Constant | Value | Status | Source | Retrieved | Reason | Placeholder rationale | Area |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `PORT.minCrates`, `PORT.maxCrates` | `6`, `12` | unsourced | https://simcity-buildit.fandom.com/wiki/Cargo_Ship_Dock (3 slots, not crates) | 2026-11-27 | No published crate count matches the Game's model. | Invented; kept. | M |
| `PORT.shipDurationMs`, `PORT.arrivalWaitMs` | `14_400_000`, `3_600_000` | unsourced | none found | 2026-11-27 | No published ship duration or wait. | Invented; kept. | M |
| `PORT.baseMaxQty`, `levelsPerQty`, `maxQtyCap` | `3`, `10`, `12` | unsourced | https://simcity-buildit.fandom.com/wiki/Cargo_Ship_Dock (1 to 4 items per slot, not per crate) | 2026-11-27 | No published quantity rule matches. | Invented; kept. | M |
| `PORT.rewardMultiplier`, `bonusFraction` | `1.5`, `0.25` | unsourced | https://simcity-buildit.fandom.com/wiki/Cargo_Ship_Dock (reward is small, below the sale price) | 2026-11-27 | The source says the reward is below the Trade Depot price; the Game pays 1.5 times the reference price, which differs. | Invented; kept as a deviation for playability. | M |
| `PORT.skipBaseCost`, `skipCostPerHour` | `1`, `1` | unsourced | none found | 2026-11-27 | No published skip cost. | Invented; kept. | M |
| Crate item and quantity choice (`itemPool`, `generateCargoShip`) | any unlocked material or item, seeded by account, level and arrival | unsourced | https://simcity-buildit.fandom.com/wiki/Cargo_Ship_Dock (commercial items by difficulty) | 2026-11-27 | The source asks for commercial items only. | Invented; kept. | M |
## Architect_Shop catalogue (`lib/game/architect.catalogue.ts`, buildit-mechanics-parity-rebuild task 11.2)
| Constant | Value | Status | Source | Retrieved | Reason | Placeholder rationale | Area |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `ARCHITECT_SLOT_COUNT` | `4` | unsourced | https://www.ea.com/games/simcity/simcity-buildit/news/update-84-patch-notes (confirms a rotating selection, gives no count) | 2026-11-27 | No source found for the slot count. | Invented; kept from the previous `ARCHITECT_SHOP.slots`. | M |
| `ARCHITECT_ROTATION_MS` | `86_400_000` (24 h) | unsourced | none found for the Architect's Shop (the Train_Shop changes every 24 h, https://forums.ea.com/discussions/simcity-buildit-en/re-new-update-trains-are-here/10475845) | 2026-11-27 | No source found for the Architect's Shop interval. | Invented; kept from the previous `ARCHITECT_SHOP.rotationMs`. | M |
| `ARCHITECT_POOL` | 8 original items, each `quantity: 1`, currency `cityCash`, prices 10 to 30 | unsourced | none found | 2026-11-27 | No per-item, quantity or price source found. | Invented names and prices; offers are the first slots of a shuffle seeded by the rotation index only. | M |

## Delivery dispatch (`lib/game/railDispatch.ts`, buildit-mechanics-parity-rebuild task 3.2)

Constants of `DELIVERY`. No published Delivery_Task, slot or trip-time data was found (the Mass Transit page https://simcity-buildit.fandom.com/wiki/Mass_Transit has no such table), so every row is an unsourced placeholder. A Delivery_Requirement is `{ itemId: "passenger" | "cargo", quantity: minimum capacity of that car kind }`, so a task has 1 or 2 requirements. Trip duration is derived from the existing `TRAINS.speedTilesPerSecond` and `TRAINS.dwellSeconds` (out and back along the line plus a dwell at each station), clamped to `DELIVERY.minTripSeconds`..`maxTripSeconds`.

| Constant | Value | Status | Source | Retrieved | Reason | Placeholder rationale | Area |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `DELIVERY.minSlots` | `1` | unsourced | none found | 2026-11-27 | No published slot count per rank. | Lower bound from Requirement 4.1 (TUNE). | C |
| `DELIVERY.maxSlots` | `6` | unsourced | none found | 2026-11-27 | No published slot count per rank. | Upper bound from Requirement 4.1 (TUNE). | C |
| `DELIVERY.ranksPerExtraSlot` | `2` | unsourced | none found | 2026-11-27 | No published unlock schedule for slots. | Invented: one extra slot per 2 ranks (TUNE). | C |
| `DELIVERY.secondRequirementRank` | `2` | unsourced | none found | 2026-11-27 | No published task shape. | Invented: tasks may carry a second requirement from rank 2 (TUNE). | C |
| `DELIVERY.baseCapacity` | `20` | unsourced | none found | 2026-11-27 | No published task capacities. | Invented lower bound of required capacity at rank 0 (TUNE). | C |
| `DELIVERY.capacityPerRank` | `15` | unsourced | none found | 2026-11-27 | No published task capacities. | Invented growth of the lower bound per rank (TUNE). | C |
| `DELIVERY.spreadBase` | `20` | unsourced | none found | 2026-11-27 | No published task capacities. | Invented base width of the capacity range (TUNE). | C |
| `DELIVERY.spreadPerRank` | `15` | unsourced | none found | 2026-11-27 | No published task capacities. | Invented growth of the range width per rank (TUNE). | C |
| `DELIVERY.maxCapacity` | `400` | unsourced | none found | 2026-11-27 | No published task capacities. | Cap so each requirement is reachable with 3 cars of its kind, within `MAX_CARS_PER_TRAIN` for two requirements (Requirement 4.12). | C |
| `DELIVERY.minTimeLimitSeconds` | `1_800` | unsourced | none found | 2026-11-27 | No published task time limits. | Invented; inside the 60..86,400 s range of Requirement 4.1 (TUNE). | C |
| `DELIVERY.maxTimeLimitSeconds` | `14_400` | unsourced | none found | 2026-11-27 | No published task time limits. | Invented; inside the 60..86,400 s range of Requirement 4.1 (TUNE). | C |
| `DELIVERY.rewardPerCapacity` | `5` | unsourced | none found | 2026-11-27 | No published task rewards. | Invented Simoleons per unit of required capacity (TUNE). | C |
| `DELIVERY.rewardPerRank` | `50` | unsourced | none found | 2026-11-27 | No published task rewards. | Invented flat Simoleon bonus per rank (TUNE). | C |
| `DELIVERY.minTripSeconds` | `1` | unsourced | none found | 2026-11-27 | No published trip times. | Lower bound from Requirement 4.2. | C |
| `DELIVERY.maxTripSeconds` | `86_400` | unsourced | none found | 2026-11-27 | No published trip times. | Upper bound from Requirement 4.2. | C |

## Base building catalogue (buildit-mechanics-parity-rebuild, task 12.1)

One row per `BUILDINGS` category, listing every `BUILDINGS` key of that category in backticks. `lib/game/building-sources.test.ts` fails and names each key that is not listed in this section. No published per-building table (footprint, unlock level, cost, production time, output, service range) was retrieved in this audit, so every field of every building below is an Unsourced_Value (Requirement 17.3). The Game values stay as in `lib/game/config.ts` `BUILDINGS`; EA does not publish most costs, so they can change freely. Columns: category, building keys, fields, status, reason, placeholder rationale.

| Category | Building keys | Fields | Status | Reason | Placeholder rationale |
| --- | --- | --- | --- | --- | --- |
| `road` (5) | `dirt_road`, `street`, `roundabout`, `avenue`, `highway` | footprint, unlock level, cost, production time | unsourced | No per-building source found in this audit. | Invented or unchecked value kept from the original design (TUNE). |
| `housing` (8) | `cottage`, `small_house`, `townhouse`, `apartment_block`, `highrise`, `omega_pod`, `omega_loft`, `omega_spire` | footprint, unlock level, cost, production time, output (population capacity) | unsourced | No per-building source found in this audit. | Invented or unchecked value kept from the original design (TUNE). |
| `resource` (4) | `farm`, `forestry_camp`, `quarry`, `iron_mine` | footprint, unlock level, cost, production time, output | unsourced | No per-building source found in this audit. | Invented or unchecked value kept from the original design (TUNE). |
| `industry` (21) | `metal_factory`, `wood_factory`, `plastic_factory`, `seed_factory`, `mineral_factory`, `chemical_factory`, `lumber_mill`, `brickworks`, `factory`, `clay_factory`, `sand_factory`, `cotton_factory`, `copper_factory`, `rubber_factory`, `grain_factory`, `sugar_factory`, `salt_factory`, `resin_factory`, `silica_factory`, `fiber_factory`, `dye_factory` | footprint, unlock level, cost, production time, output | unsourced | No per-building source found in this audit. | Invented or unchecked value kept from the original design (TUNE). |
| `commercial` (35) | `general_store`, `grocery`, `cafe`, `market_square`, `bank`, `mall`, `hardware_store`, `farmers_market`, `fashion_store`, `bakery`, `electronics_store`, `furniture_store`, `pottery_studio`, `glassworks`, `textile_shop`, `wire_shop`, `tire_shop`, `tailor`, `pasta_house`, `garden_center`, `candy_shop`, `soap_shop`, `deli`, `sports_store`, `appliance_store`, `lighting_store`, `pharmacy`, `bookshop`, `paint_shop`, `toy_store`, `jewelry_store`, `tool_depot`, `trade_depot`, `global_trade_hq`, `cargo_dock` | footprint, unlock level, cost, production time, output, service range | unsourced | No per-building source found in this audit. | Invented or unchecked value kept from the original design (TUNE). |
| `utility` (12) | `wind_turbine`, `power_plant`, `solar_farm`, `water_tower`, `water_pump`, `sewage_outlet`, `sewage_plant`, `garbage_dump`, `recycling_center`, `septic_tank`, `compost_site`, `water_works` | footprint, unlock level, cost, production time, output, service range | unsourced | No per-building source found in this audit. | Invented or unchecked value kept from the original design (TUNE). |
| `service` (25) | `bus_stop`, `streetcar_stop`, `streetcar_track`, `train_track`, `train_station`, `fire_station`, `police_station`, `clinic`, `school`, `fire_post`, `fire_hq`, `police_kiosk`, `police_hq`, `first_aid_post`, `hospital`, `kindergarten`, `college`, `city_hall`, `vu_tower`, `meteorology_center`, `control_hub`, `omega_lab`, `omega_research_center`, `neomall`, `neobank` | footprint, unlock level, cost, production time, service range | unsourced | No per-building source found in this audit. | Invented or unchecked value kept from the original design (TUNE). |
| `storage` (2) | `neostorage`, `warehouse` | footprint, unlock level, cost, production time, output (capacity) | unsourced | No per-building source found in this audit. | Invented or unchecked value kept from the original design (TUNE). |
| `park` (80) | `park`, `playground`, `plaza`, `water`, `canal`, `bridge`, `sports_field`, `lake_park`, `spec_flower_garden`, `spec_fountain_park`, `spec_library`, `spec_university`, `spec_cinema`, `spec_stadium`, `spec_casino`, `spec_statue`, `spec_monument`, `spec_bus_depot`, `spec_subway`, `spec_playground`, `spec_city_square`, `spec_botanic_garden`, `spec_zen_park`, `spec_primary_academy`, `spec_art_school`, `spec_science_museum`, `spec_research_lab`, `spec_arcade`, `spec_theater`, `spec_amusement_park`, `spec_concert_hall`, `spec_lottery_kiosk`, `spec_card_club`, `spec_racetrack`, `spec_slot_hall`, `spec_grand_casino`, `spec_clock_tower`, `spec_obelisk`, `spec_grand_arch`, `spec_sky_tower`, `spec_taxi_stand`, `spec_tram_stop`, `spec_rail_station`, `spec_air_terminal`, `spec_dawn_shrine`, `spec_dawn_temple`, `spec_lotus_shrine`, `spec_lotus_temple`, `spec_star_shrine`, `spec_star_temple`, `spec_stone_shrine`, `spec_stone_temple`, `spec_tide_shrine`, `spec_tide_temple`, `spec_grove_shrine`, `spec_grove_temple`, `spec_ember_shrine`, `spec_ember_temple`, `spec_hot_forest_cafe`, `spec_hot_desert_bazaar`, `spec_hot_industrial_pier`, `spec_hot_tundra_lodge`, `spec_hot_island_resort`, `spec_food_court`, `spec_night_market`, `spec_beach_club`, `spec_rooftop_lounge`, `spec_tech_hub`, `spec_skyline_lofts`, `bp_lantern_arch`, `deco_mosaic_bench`, `bp_terrace_garden`, `deco_wind_chimes`, `bp_glass_pavilion`, `deco_koi_pond`, `serenity_shore`, `small_canal`, `lantern_garden`, `aurora_pavilion`, `beacon_arch` | footprint, unlock level, cost, production time, service range | unsourced | No per-building source found in this audit. | Invented or unchecked value kept from the original design (TUNE). |

### Residential upgrades, service coverage, specialization bonuses and level progression (Requirements 17.4, 17.5)

| Rule | Where | Status | Reason | Placeholder rationale |
| --- | --- | --- | --- | --- |
| Residential upgrade requirement for `cottage`, `small_house`, `townhouse`, `apartment_block`, `highrise` (level and cost of each step) | `BUILDINGS`, `HOUSING_CAPACITY` | unsourced | No published upgrade requirement table retrieved. | Invented capacities and unlock levels (TUNE). |
| Service coverage rule per service (`fire_station`, `police_station`, `clinic`, `school`, `fire_post`, `fire_hq`, `police_kiosk`, `police_hq`, `first_aid_post`, `hospital`, `kindergarten`, `college`, `city_hall`): radius and capacity | `SERVICE_NETWORKS`, `service.radius` | unsourced | No published coverage radius or capacity found. | Invented radii in tiles (TUNE). |
| Specialization bonus per specialization (`parks`, `education`, `entertainment`, `gambling`, `landmarks`, `transportation`, `worship`, `hot_spots`): bonus type, value, radius and unlock population | `SPECIALIZATIONS` | unsourced | No published bonus values found. | Invented (TUNE). |
| Level progression table: level 1 to `MAX_LEVEL` (60), requirement for level n is `floor(100 * n^1.5)` XP | `PROGRESSION`, `xpNeededForLevel` | unsourced | The original per-level XP table was not retrieved; every level 1 to 60 is recorded as one Unsourced_Value row range. | A formula stand-in for the per-level table (TUNE). |

## Mass Transit catalogue (buildit-mechanics-parity-rebuild, task 3.3)

Constants of `lib/game/massTransit.catalogue.ts`. No source with these values was retrieved (see the Train_Shop catalogue note above); all are unsourced placeholders.

| Constant | Value | Status | Source | Retrieved | Reason | Placeholder rationale | Area |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `RANK_THRESHOLDS` | `[100, 300, 700, 1,400, 2,500, 4,200, 6,600, 10,000, 15,000]` cumulative rank progress for ranks 2 to 10; `MAX_RANK` `10` | unsourced | none found | 2026-11-27 | No published Mass_Transit_Rank thresholds retrieved. | Invented, roughly quadratic growth (TUNE). | C |
| `DELIVERY_AWARDS.xp` | `10 + 5 * rank + 10 * requirementCount` XP per completed Delivery_Task | unsourced | none found | 2026-11-27 | No published per-task experience found. | Invented (TUNE). | C |
| `DELIVERY_AWARDS.railTokens` | `1 + 1 * rank + 1 * requirementCount` Rail_Tokens per completed Delivery_Task | unsourced | none found | 2026-11-27 | No published per-task Rail_Token amount found. | Invented (TUNE). | C |
| `DELIVERY_AWARDS.passProgress` | `5 + 2 * rank + 5 * requirementCount` Train_Pass progress per completed Delivery_Task | unsourced | none found | 2026-11-27 | No published per-task Train_Pass progress found. | Invented (TUNE). | C |
| `TRAIN_PASS_TIERS` | 8 tiers; thresholds `20, 60, 120, 200, 300, 430, 600, 800`; rewards `1,000 simoleons`, `5 railTokens`, `4,000 simoleons`, `2 cityCash`, `15 railTokens`, `10,000 simoleons`, `5 cityCash`, `30 railTokens` | unsourced | none found | 2026-11-27 | No published Train_Pass tier thresholds or rewards found. | Invented (TUNE). | C |
| `MAX_RANK` | `10` (`RANK_THRESHOLDS.length + 1`) | unsourced | none found | 2026-11-27 | No published highest Mass_Transit_Rank retrieved. | Invented, derived from `RANK_THRESHOLDS` (TUNE). | C |
## Camera controller (`components/camera-controller.ts`, buildit-mechanics-parity-rebuild task 15.8)
Values of `CAMERA_CONFIG`. The limits are set by Requirement 24 of this spec; no published original values were retrieved.
| Constant | Value | Status | Source | Retrieved | Reason | Placeholder rationale | Area |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `CAMERA_CONFIG.zoomMin` / `zoomMax` | `0.5` / `2.0` | unsourced | none found | 2026-11-27 | No published camera zoom limits retrieved. | Taken from Requirement 24.1 (TUNE). | D |
| `CAMERA_CONFIG.tiltMinDeg` / `tiltMaxDeg` | `30` / `60` degrees | unsourced | none found | 2026-11-27 | No published camera tilt limits retrieved. | Taken from Requirement 24.1 (TUNE). | D |
| `CAMERA_CONFIG.rotationStepDeg` | `90` degrees (rotation 0 to 360) | unsourced | none found | 2026-11-27 | No published rotation increment retrieved. | Taken from Requirement 24.1 (TUNE). | D |
| `CAMERA_CONFIG.panThresholdPx` | `8` px | unsourced | none found | 2026-11-27 | No published drag threshold retrieved. | Taken from Requirement 24.3 (TUNE). | D |
| `CAMERA_CONFIG.doubleTapMaxGapMs` / `doubleTapMaxDistancePx` | `300` ms / `24` px | unsourced | none found | 2026-11-27 | No published double-tap timing retrieved. | Taken from Requirement 24.5 (TUNE). | D |
| `CAMERA_CONFIG.centreDurationMs` | `500` ms | unsourced | none found | 2026-11-27 | No published centring duration retrieved. | Upper bound from Requirement 24.5 (TUNE). | D |
| `CAMERA_CONFIG.pinchUpdateBudgetMs` | `100` ms | unsourced | none found | 2026-11-27 | No published pinch latency retrieved. | Taken from Requirement 24.2 (TUNE). | D |
| `CAMERA_CONFIG.basePixelsPerUnit` | `48` px per world unit at zoom 1 | unsourced | none found | 2026-11-27 | No published view scale retrieved. | Invented (TUNE). | D |

## Full-city visual thresholds (`lib/game/city-fixture.ts`, buildit-mechanics-parity-rebuild task 15.10)
Each comparison in `e2e/visual-fullcity.spec.ts` fails when more than the threshold percentage of pixels differ from its Visual_Baseline (Requirement 25.4). The same threshold applies to the day and the night comparison of an angle. The values are invented tolerances, not taken from a source; they are tighter for the angle with the largest ground area and looser where anti-aliased building edges and shadows cover more of the frame. Camera values are in `docs/camera-reference-sheet.md`. Performance budget (`PERFORMANCE_BUDGET`): 60 warm-up frames, then an average frame time of at most 33 ms over 300 frames.
| Constant | Value | Status | Source | Retrieved | Reason | Placeholder rationale | Area |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `REFERENCE_ANGLES[top-down].thresholdPercent` | `1` % | unsourced | none found | 2026-11-27 | No published tolerance. | Invented (TUNE). | N |
| `REFERENCE_ANGLES[isometric].thresholdPercent` | `2` % | unsourced | none found | 2026-11-27 | No published tolerance. | Invented (TUNE). | N |
| `REFERENCE_ANGLES[street-level].thresholdPercent` | `3` % | unsourced | none found | 2026-11-27 | No published tolerance. | Invented (TUNE). | N |
| `REFERENCE_ANGLES[skyline].thresholdPercent` | `3` % | unsourced | none found | 2026-11-27 | No published tolerance. | Invented (TUNE). | N |
| `PERFORMANCE_BUDGET` | warm-up `60` frames, measured `300` frames, max average `33` ms | unsourced | Requirement 25.10 | 2026-11-27 | Set by this spec. | Taken from Requirement 25.10 (TUNE). | N |
