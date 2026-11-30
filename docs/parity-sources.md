# Parity sources

Every numeric design value that is not derived from a published rule is recorded here with its value, status and source note.

- **sourced**: the value comes from a published SimCity BuildIt rule or document, named in the note.
- **unsourced**: the value is an invented design choice or a placeholder (marked TUNE or SRC? in the plan). EA does not publish most costs, so it can change freely.

Ledger tables carry a final **Confidence** column distinguishing three cases: `verified` (a sourced value taken from a published rule or document), `measured` (a value measured directly in the running game or a legitimate in-game reference) and `approximation` (an unsourced placeholder or tuned stand-in). `sourced` rows are `verified`; `unsourced` rows are `approximation`. `measured` is reserved for values obtained by direct observation; none are recorded yet.

Meaning and defaults for tuning constants are also in `docs/tuning.md`.

## Exports of `lib/game/tuning.ts`

One row per exported constant. Type-only exports (`CombatCost`, `AttackActionDef`, `DisasterCardDef`) hold no values and are not listed.

| Constant | Value | Status | Source note | Confidence |
| --- | --- | --- | --- | --- |
| `FIRST_REGION_CAPITAL_LEVEL` | `25` | sourced | Capital_City level that gates the first Official_Region (Green Valley). Source: https://forums.ea.com/discussions/simcity-buildit-en/re-simcity-buildit---all-about-regions/10467984 (retrieved 2026-11-27). | verified |
| `REGION_POPULATION_MILESTONES` | `forest: 0, desert: 15_000, industrial: 250_000, tundra: 1_000_000, island: 10_000_000` | sourced | Total-population gates for the 2nd to 5th Official_Region (keys keep the previous ids: desert = Cactus Canyon, industrial = Limestone Cliffs, tundra = Frosty Fjords, island = Sunny Isles); `forest: 0` means Green Valley has no population gate. Source: https://wikiwiki.jp/simcitybuild/%E5%9C%B0%E5%9F%9F (retrieved 2026-11-27). | verified |
| `PORT` | `minCrates: 3, maxCrates: 3, shipDurationMs: 64_800_000 (18 h), baseMaxQty: 4, levelsPerQty: 1_000_000, maxQtyCap: 4, rewardMultiplier: 1.5, bonusFraction: 0, goldenKeyBonus: 1, arrivalWaitMs: 21_600_000 (6 h), skipBaseCost: 10, skipCostPerHour: 0` | unsourced | Crate count, quantity and Golden Key bonus sourced from the Cargo Ship Dock guide (3 slots of 1 to 4); `shipDurationMs`, `arrivalWaitMs`, `skipBaseCost` and `skipCostPerHour` sourced since task 11.4 (see their rows). `rewardMultiplier` and `goldenKeyBonus` remain unsourced. | approximation |
| `STREETCARS` | `stopBuildingId: "streetcar_stop", trackBuildingId: "streetcar_track", demandReductionFactor: 0.7, serviceRadius: 12, speedTilesPerSecond: 1.5` | unsourced | Invented design choices; ids are internal names, the numbers are not published. | approximation |
| `HOT_SPOT_UPGRADE_COSTS` | removed | unsourced | Removed by buildit-mechanics-parity-rebuild task 11.1; replaced by `HOT_SPOT_UPGRADE_COST_BY_LEVEL` in `lib/game/hotspots.catalogue.ts` (see the Hot_Spot catalogue section). | approximation |
| `hotSpotBonusFactor` growth | changed (was `1 + (level - 1) * 0.15`, then an invented multiplier table) | unsourced | Removed by task 11.1; now returns `1 + HOT_SPOT_BOOST_BY_LEVEL[level - 1]` (see the Hot_Spot catalogue section). | approximation |
| `TRAINS` | `trackBuildingId: "train_track", stationBuildingId: "train_station", speedTilesPerSecond: 3, dwellSeconds: 20, maxTrains: 6` | unsourced | Invented design choices; EA does not publish these. The passive-loop and level fields (`passengersPerThousandResidentsPerHour`, `stationCapacity`, `capacityByLevel`, `railCurrencyPerPassenger`, `buyCost`, `upgradeCostByLevel`, `maxLevel`, `tripsPerSettle`) were removed by the Train rewrite (task 3.1). `maxTrains` applies per Rail_Line. | approximation |
| `VU_TOWER` | `buildingId: "vu_tower", unlockPopulation: 90_000, cost: 40_000, maxLevel: 18` | sourced | https://simcity-buildit.fandom.com/wiki/Vu_Tower and https://tradenotwarclub.wordpress.com/2020/12/08/vu-tower/ (retrieved 2026-11-28). `cooldownMs`, `upgradeCostByLevel` and `disasters` were removed by the Vu rewrite; they now live in `lib/game/vu.catalogue.ts` (see the Dr. Vu catalogue section). | verified |
| `vu_circuit`, `vu_coil`, `vu_lens` (Special_Items) and their keyed reward rows (`golden_vu_circuit`, `platinum_vu_coil`, `platinum_vu_lens`) | `maxHeld: 99`; weights 2, 2, 1 | unsourced | Invented names, caps and drop weights. | approximation |
| `vu_tower` (building) | `3x3, cost 40_000 Simoleons, buildSeconds: 43_200, jobs: 20, unlockPopulation: 90_000` | unsourced | Cost, unlock population and build time (12 h) are sourced (https://simcity-buildit.fandom.com/wiki/Vu_Tower). The 3x3 footprint and `jobs: 20` are invented. | approximation |
| `MAYORS_PASS` | `tiers: 48, price: { premium: 100, premium_plus: 250 } City_Cash, premiumPlusStorageBoost: { amount: 40, durationMs: 604_800_000 (7 days) }` | unsourced | `tiers: 48` is sourced since task 15.1 (see the `MAYORS_PASS.tiers` row); the prices are invented design choices; `premiumPlusStorageBoost.amount` is sourced since task 11.3 (see the `#amount` row), its `durationMs` is an unsourced placeholder. Purchases are simulated, so the prices are not real prices. | approximation |
| `CONTEST` | `assignmentsPerWeek: 5, weeklyPassPointCap: 1_000_000, leagueCount: 6` | unsourced | `leagueCount` is sourced (6 Leagues, https://simcity-buildit.fandom.com/wiki/Contest_of_Mayors, retrieved 2026-11-28); `promotionFraction` was removed by task 11.2 (see the Contest rows). `assignmentsPerWeek` and `weeklyPassPointCap` remain unsourced placeholders; `weeklyPassPointCap` was scaled from 500 to 1,000,000 by task 15.1 (see its row). | approximation |
| `CITY_WARS_CONFIG` | `maxMemberDifference: 5, preparationMs: 43_200_000 (12 h), attackMs: 129_600_000 (36 h), cooldownMs: 165_600_000 (46 h), roundDurationMs: 172_800_000 (48 h = preparation + attack), matchmakingPeriodMs: 900_000 (15 min), minMembers: 2, participationReward: 200, winnerReward: 500, maxRetries: 3, retryIntervalMs: 10_000, defenceReductionPercent: 50, repairCostPerDamagePoint: 10, maxBuildingDamage: 100, monsterHealth: 1_000, monsterAttackIntervalMs: 600_000, monsterMaxStrikesPerSweep: 3, monsterStrikeDamage: 15, monsterVictoryPool: 1_000` | unsourced | `preparationMs`, `attackMs` and `roundDurationMs` are sourced (see their rows); the remaining fields are invented design choices for City Wars and Monster_Trouble. | approximation |
| `ATTACK_ACTIONS` | `graffiti` (200 Simoleons, 10 pts, 60 s cooldown, 1 hit, 10 dmg); `wrecking_crew` (1_000 Simoleons, 40 pts, 300 s, 2 hits, 25 dmg); `air_strike` (3 City_Cash, 120 pts, 900 s, 3 hits, 40 dmg); `shield_wall` (500 Simoleons, 15 pts, 600 s, defence for 3_600_000 ms, 100 monster dmg) | unsourced | Invented costs, points, cooldowns and damage. | approximation |
| `ARCHITECT_SHOP` | removed | unsourced | Removed by buildit-mechanics-parity-rebuild task 11.2; replaced by `ARCHITECT_SLOT_COUNT` and `ARCHITECT_ROTATION_MS` in `lib/game/architect.catalogue.ts` (see the Architect_Shop catalogue section). | approximation |
| `DISASTER_CARDS` | `blackout` (50 pts, 1 h, production x0.5, income x1); `recession` (50 pts, 1 h, production x1, income x0.5); `earthquake` (100 pts, 2 h, production x0.5, income x0.5) | unsourced | Invented points, durations and multipliers. | approximation |

## Constants changed in `lib/game/config.ts` by M1

| Constant | Change | Value | Status | Source note | Confidence |
| --- | --- | --- | --- | --- | --- |
| `THEMED_REGIONS` | Removed (audit-remediation task 10.1) | The Region_Ladder (list, order, Capital level gate, population gates) is read from `OFFICIAL_REGIONS` in `lib/game/regions.catalogue.ts` only | unsourced | Legacy structure; the sourced gates live in the `OFFICIAL_REGIONS.gates` row. Holds no value now. | approximation |
| `RETIRED_REGIONS` | New | `tech` (Tech Highlands), `retired: true`, no `populationMilestone` | unsourced | `tech` has no Official_Region (`RETIRED_REGION_MAP.tech` is none). It cannot be founded. Existing `tech` currency and store goods still resolve; a `tech` Satellite_City is not loaded and is reported (audit-remediation Req 3.5). The old 40_000 placeholder milestone is deleted. | approximation |
| `ALL_REGION_DEFS` | Rebuilt from `OFFICIAL_REGIONS` plus `RETIRED_REGIONS` | `[...OFFICIAL_REGIONS (id, name, theme, currency) + OFFICIAL_REGION_PRESENTATION, ...RETIRED_REGIONS]` | unsourced | Derived list for lookups of existing cities and currencies; holds no new number. | approximation |
| `OFFICIAL_REGION_PRESENTATION` | New (task 10.1) | Output multipliers (x2 on selected goods) and scene layout per Official_Region id, carried over from the previous custom regions | unsourced | No published source for per-region production multipliers or scene palettes; these are original values kept so existing Satellite_Cities keep producing and rendering. | approximation |
| `ThemedRegionDef.retired` | New optional field | `true` only for retired regions | unsourced | Marks regions removed from the founding ladder. | approximation |
| `REGIONAL_STORE_ITEMS` | Built from `ALL_REGION_DEFS`; item ids and `regionId` now use official ids (`green_valley_keys`, ...) | Regional goods for the five official regions, including `tech` | unsourced | Keeps regional goods of retired regions purchasable and resolvable. Prices are the existing invented values. | approximation |

## Constants added in `lib/game/config.ts` and `lib/game/types.ts` by M4 (task 7.1)

| Constant | Change | Value | Status | Source note | Confidence |
| --- | --- | --- | --- | --- | --- |
| `CityState.neoCredits` | New optional field | Absent means 0 | unsourced | Original name (Neo Credits); changed only by Future_District delivery or Neo Exchange transactions. | approximation |
| `BuildingDef.futureOnly` | New optional field | `true` on every Future District building | unsourced | Placement outside a Future_District is rejected (rule added in a later M4 task). | approximation |
| `neo_exchange`, `neo_vault`, `neo_bank`, `courier_drone` (buildings) | New | Costs 25_000, 18_000, 30_000, 8_000 Simoleons; unlock level 30; `neo_vault` storageCapacity 200; `neo_bank` taxBonus 0.05 | unsourced | Invented footprints, costs, build times, jobs and bonuses; EA does not publish these. | approximation |
| `omega_pod`, `omega_loft`, `omega_spire` (Omega residences) and their `HOUSING_CAPACITY` rows | New | Costs 12_000, 30_000, 80_000; capacity 60, 140, 320; power and water needs 6, 14, 30 | unsourced | Invented values. | approximation |
| `OMEGA_MATERIAL_IDS` (`omega_alloy`, `omega_crystal`) and `omega_alloy_factory`, `omega_crystal_factory` | New | Factory costs 12_000, 15_000; unlock levels 30, 31; trade reference prices 20, 24 | unsourced | Invented values; recipes come from `rawFactory` in `FACTORY_RECIPES`. | approximation |
| `OMEGA_ITEM_IDS` (`omega_cell`, `omega_core`), `omega_workshop` and its `ITEM_RECIPES` row | New | Workshop cost 14_000; `craft_omega_cell` (2 alloy + 1 circuit, 600 s), `craft_omega_core` (2 crystal + 1 cell, 1200 s); sale prices 160, 320 | unsourced | Invented values. | approximation |
| `SERVICE_NETWORKS.control` and `control_hub` | New network and provider | `control_hub`: cost 20_000, maintenance 40/h, capacity 60, range 20, `service.kind: "control"` | unsourced | Invented values. Coverage wiring (`NET_KINDS`) is added in a later M4 task. | approximation |

## Constants added in `lib/game/tuning.ts` by M5 (task 9.2)
| Constant | Change | Value | Status | Source note | Confidence |
| --- | --- | --- | --- | --- | --- |
| `CONTEST` | New block (`promotionFraction` removed by task 11.2) | `assignmentsPerWeek` 5, `weeklyPassPointCap` 1_000_000 (500 before task 15.1), `leagueCount` 6 | unsourced | `leagueCount` is sourced (task 11.2); the other two are placeholders. | approximation |

## M8 placeholders (unsourced)

`ARCHITECT_SHOP` (added to `lib/game/tuning.ts` by M8 task 15.2) is in the main table above. `VIP_RATE` was removed by buildit-mechanics-parity-rebuild task 9.1. These other M8 items are also unsourced placeholders, because EA does not publish the numbers:

- **Meteorology Center**: its building values (cost, footprint, build time, jobs, unlock) and the forecast and disaster-warning tuning are invented.
- **VIP milestones**: `VIP_MILESTONES` was removed by task 9.1; see `VIP_MONTHLY_TIERS` in the VIP section at the end of this file.
- **Architect pool**: the offer pool in `lib/game/architect.ts`, its items, prices and weights, is original and unsourced.

## Constants added in `lib/game/config.ts` by M10 (task 19.1)

| Constant | Change | Value | Status | Source note | Confidence |
| --- | --- | --- | --- | --- | --- |
| `TRAFFIC.assignmentChunks` | New | `2` | unsourced | Invented tuning (TUNE). Number of parts each zone's trip is split into when routed, so parallel roads of equal cost share load. `loadPerResident` and `loadPerCommercialActivity` are unchanged. | approximation |

## Audit rows (buildit-mechanics-parity-rebuild, task 1.1)

One row per invented or checked value, split out of the grouped rows above so each value has its own status. The grouped rows above stay in place and are not repeated here. Columns: constant, value, status, source (URL or `none found`), retrieval date (YYYY-MM-DD), reason (unsourced rows), placeholder rationale (unsourced rows), audit area (see `docs/parity-audit.md`), confidence (`verified` / `measured` / `approximation`, see the top of this file). A dash means the field does not apply.

| Constant | Value | Status | Source | Retrieved | Reason | Placeholder rationale | Area | Confidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `VU_TOWER.unlockPopulation` | `90_000` | sourced | https://simcity-buildit.fandom.com/wiki/Vu_Tower | 2026-11-27 | — | — | G | verified |
| `VU_TOWER.cost` | `40_000` Simoleons | sourced | https://simcity-buildit.fandom.com/wiki/Vu_Tower | 2026-11-27 | — | — | G | verified |
| `vu_tower.buildSeconds` | `43_200` | sourced | https://simcity-buildit.fandom.com/wiki/Vu_Tower (12 hours) | 2026-11-27 | — | Replaces the invented 7,200 s. | G | verified |
| `TRAINS.passengersPerThousandResidentsPerHour` | `40` | unsourced | none found | 2026-11-27 | No source found. Passenger generation from population is not a published mechanic. | Invented stand-in. Removed by the Train rewrite. | C | approximation |
| `TRAINS.railCurrencyPerPassenger` | `1` | unsourced | none found | 2026-11-27 | No source found. | Invented stand-in. Removed by the Train rewrite. | C | approximation |
| `TRAINS.tripsPerSettle` | `500` | unsourced | none found | 2026-11-27 | No source found. | Settlement cap for the removed passive loop. | C | approximation |
| `TRAINS.speedTilesPerSecond` | `3` | unsourced | none found | 2026-11-27 | No source found. | Invented animation speed. | C | approximation |
| `TRAINS.dwellSeconds` | `20` | unsourced | none found | 2026-11-27 | No source found. | Invented station dwell time. | C | approximation |
| `TRAINS.stationCapacity` | `200` | unsourced | none found | 2026-11-27 | No source found. | Invented passenger cap for the removed passive loop. | B | approximation |
| `TRAINS.capacityByLevel` | `[20, 30, 45, 65, 90]` | unsourced | none found | 2026-11-27 | No source found for train capacity. | Invented. Replaced by per-car capacities. | B | approximation |
| `TRAINS.buyCost` | `5000` | unsourced | none found | 2026-11-27 | No source found for train cost. | Invented. Replaced by per-item Train_Shop prices. | B | approximation |
| `TRAINS.upgradeCostByLevel` | `[200, 600, 1500, 4000]` | unsourced | none found | 2026-11-27 | No source found. | Invented level upgrades. Removed by the Train rewrite. | B | approximation |
| `TRAINS.maxLevel` | `6` | unsourced | none found | 2026-11-27 | No source found. | Invented. | B | approximation |
| `TRAINS.maxTrains` | `6` | unsourced | none found | 2026-11-27 | No source found. | Invented. | B | approximation |
| `VU_TOWER.disasters` | removed (`vu_blackout`, `vu_tremor`, `vu_meltdown` and their radii, base points, per-building points, items) | unsourced | none found | 2026-11-27 | The three disasters are not in the published catalogue. | Invented. Removed by the Vu rewrite (task 5.1). | G | approximation |
| `VU_TOWER.maxLevel` | `18` | sourced | https://tradenotwarclub.wordpress.com/2020/12/08/vu-tower/ | 2026-11-27 | — | — | G | verified |
| `MAYORS_PASS.seasonMs` | removed | unsourced | none found (https://simcity-buildit.fandom.com/wiki/Mayor's_Pass lists season lengths of 3 to 6 weeks, which contradicts a fixed 30 days) | 2026-11-27 | The published lengths vary per season. | Deleted from `lib/game/tuning.ts` by task 7.1; `SEASON_CALENDAR` replaces it. | I | approximation |
| `MAYORS_PASS.tiers` | `48` (was `30`, changed by task 15.1) | sourced | https://simcity-buildit.fandom.com/wiki/Mayor's_Pass states 48 tiers per season since Season 34 (Wayback Machine snapshot of the same URL; season 27 had 52, https://simcity-buildit.fandom.com/wiki/Mayors_Pass_Season_27:_European_Classics) | 2026-11-28 | — | — | I | verified |
| `MAYORS_PASS.price` | `premium: 100, premium_plus: 250` City_Cash | unsourced | none found | 2026-11-27 | Purchases are simulated, so real prices do not apply. | Intentional simulated price. | I | approximation |
| `MAYORS_PASS.premiumPlusStorageBoost` | `durationMs: 604_800_000` (7 days; the `amount` has its own `#amount` row) | unsourced | https://simcity-buildit.fandom.com/wiki/Mayor's_Pass says the Premium+ storage boost lasts for the duration of the season (4 weeks in current seasons), not a fixed 7 days | 2026-11-28 | The Game stores a fixed duration in ms from the purchase time, and the season length per window is itself unsourced, so no exact value can be stored. | Placeholder kept (TUNE). | I | approximation |
| `MAYORS_PASS.premiumPlusStorageBoost#amount` | `40` (was `100`, changed by task 11.3) | sourced | https://simcity-buildit.fandom.com/wiki/Mayor's_Pass (Wayback Machine snapshot of the same URL) | 2026-11-28 | — | — | I | verified |
| `MAYORS_PASS_THRESHOLDS` | 48 cumulative values, 5,000 (tier 1) to 799,870 (tier 48); per-tier increments 5,000 (tier 1), 8,920 (tiers 2-15), 16,250 (16-27), 28,500 (28-35), 32,330 (36-38), 15,000 (39-48); cumulative 649,870 at tier 38 | sourced | https://simcity-buildit.fandom.com/wiki/Mayor%E2%80%99s_Pass_Season_56:_Vibrant_Chicago (Wayback Machine snapshot) | 2026-11-28 | — | Applied by task 15.1 (was 30 invented values, 100 to 11,700). The table is one season's (the page says a new tier point set began in Season 56); the Game reuses it for every season. The Game's point earning was scaled to match (see the `PASS_WEEKLY_POINT_CAP`, `CONTEST.weeklyPassPointCap` and `STANDARD_ASSIGNMENTS` rows). | I | verified |
| `MAYORS_PASS_REWARDS` | per-tier table for three tracks, 48 entries each | unsourced | https://simcity-buildit.fandom.com/wiki/Mayor%E2%80%99s_Pass_Season_56:_Vibrant_Chicago (season-specific rewards such as Popsicles, Snowflake Coins and a themed building per season) | 2026-11-28 | Published rewards are season-themed items and currencies that the Game does not have, so they cannot be stored as Game rewards. Tiers 1-30 are the existing invented values; tiers 31-48 (added by task 15.1) are placeholders that continue the same 5-tier cycle (Simoleons, materials, City_Cash, storage expansion or trade voucher, key) with the same per-track step sizes. | Invented. | I | approximation |
| `CONTEST.assignmentsPerWeek` | `5` | unsourced | none found | 2026-11-27 | No source found. | Invented. | H | approximation |
| `CONTEST.weeklyPassPointCap` | `1_000_000` (was `500`, scaled 2,000 times by task 15.1) | unsourced | none found (the Season 56 page says the cap depends on the League, values in images only) | 2026-11-28 | No source found. Scaled with the sourced 48 thresholds: assignment Pass points are 2,000 times their former values, so a 5 slot week earns at most 250,000, and a 4 week season at the 1,000,000 weekly cap or less can reach tier 48 (799,870). | Invented; the ratio of cap to best weekly earning (4 to 1) is unchanged. | H | approximation |
| `CONTEST.leagueCount` | `6` | sourced | https://simcity-buildit.fandom.com/wiki/Contest_of_Mayors | 2026-11-28 | — | — | H | verified |
| `CONTEST.promotionFraction` | removed by task 11.2 (was `0.2`); replaced by `LEAGUE_PROMOTION_POSITIONS` and `LEAGUE_DEMOTION_POSITIONS` | sourced | https://simcity-buildit.fandom.com/wiki/Contest_of_Mayors | 2026-11-28 | — | — | H | verified |
| `LEAGUE_GROUP_SIZE` | `100` mayors per League group | sourced | https://simcity-buildit.fandom.com/wiki/Contest_of_Mayors | 2026-11-28 | — | — | H | verified |
| `LEAGUE_PROMOTION_POSITIONS` | `[30, 30, 20, 20, 10, 0]` top positions promoted, Neighborhood to Megalopolis | sourced | https://simcity-buildit.fandom.com/wiki/Contest_of_Mayors | 2026-11-28 | — | — | H | verified |
| `LEAGUE_DEMOTION_POSITIONS` | `[0, 20, 20, 20, 20, 20]` bottom positions demoted, Neighborhood to Megalopolis | sourced | https://simcity-buildit.fandom.com/wiki/Contest_of_Mayors | 2026-11-28 | — | — | H | verified |
| `ASSIGNMENT_CATALOGUE#categories` | 10 task categories (produce and collect, upgrade, war, Vu Tower, delivery, expand, earn, export and trade, design challenge, train) | sourced | https://simcity-buildit.fandom.com/wiki/Contest_of_Mayors_Task_list | 2026-11-27 | The wiki lists these task categories for Contest of Mayors. | Used as `ContestTaskCategory` in `lib/game/contest.catalogue.ts`. | H | verified |
| `ASSIGNMENT_CATALOGUE#groupAndLength` | 5 day contest, 100 mayors per group | sourced | https://help.ea.com/en-gb/help/simcity/simcity-buildit/simcity-buildit-contest-of-mayors/ | 2026-11-27 | EA Help states both. | Not used by the Game: it keeps a 7 day Contest_Week. | H | verified |
| `STANDARD_ASSIGNMENTS` | 15 definitions: duration 24 to 72 h, targets, Contest points 10 to 15, Pass points 30,000 to 50,000 (were 15 to 25, scaled 2,000 times by task 15.1) | unsourced | none found for Game values (the Contest_of_Mayors page gives Mayor's Pass points of 895 to 2,905 per assignment, a different scale) | 2026-11-28 | Only the category list is sourced. Names, durations, targets and points are not. Pass points are scaled 2,000 times so tier 1 (5,000 points) takes one assignment and tier 48 (799,870) is reachable in a 4 week season with the best five assignments each week (5 x 50,000 x 4 = 1,000,000). | Invented. Replaces the eight `ASSIGNMENT_TEMPLATES`. | H | approximation |
| `FESTIVAL_ASSIGNMENTS` | 4 definitions (`light_lanterns`, `host_glow_parade`, `decorate_canals`, `visit_harbor_lights`) | unsourced | none found | 2026-11-27 | The Festival of Lights assignments are original content. | Invented. Carried over from the gap-closure Festival data. | H | approximation |
| `FESTIVAL_ASSIGNMENT_TOKENS` | `5` Festival_Tokens per festival assignment | unsourced | none found | 2026-11-27 | No source found. | Invented. | H | approximation |
| `ASSIGNMENT_CATALOGUE` | `STANDARD_ASSIGNMENTS` plus `FESTIVAL_ASSIGNMENTS` | unsourced | none found | 2026-11-27 | Composed from the two rows above. | Invented. | H | approximation |
| `FESTIVAL_ASSIGNMENT_IDS` | the 4 festival ids | unsourced | none found | 2026-11-27 | Derived from `FESTIVAL_ASSIGNMENTS`. | Invented. | H | approximation |
| `ASSIGNMENT_SLOTS` | `5` | unsourced | none found (a wiki note for Mayor's Pass Season 56 gives 15 weekly milestone assignments of which 10 can be completed, https://simcity-buildit.fandom.com/wiki/Mayor%E2%80%99s_Pass_Season_56:_Vibrant_Chicago, which describes a different list) | 2026-11-27 | The slot count of the choose-one loop is not published. | Invented. Equals `CONTEST.assignmentsPerWeek`. | H | approximation |
| `STANDARD_CHOICES_PER_SLOT` | `3` | unsourced | none found | 2026-11-27 | No source found. | Invented. | H | approximation |
| `FESTIVAL_CHOICES_PER_SLOT` | `4` | unsourced | none found | 2026-11-27 | The 24 November 2026 update count is not found. | Invented. Must exceed the standard count. | H | approximation |
| `STANDARD_REROLLS_PER_WEEK` | `2` | unsourced | none found | 2026-11-27 | No source found. | Invented. | H | approximation |
| `REROLL_COST_SIMOLEONS` | `500` Simoleons per Reroll | unsourced | none found | 2026-11-27 | No source found. | Invented placeholder for server-side Reroll charging (Req 8.2). | H | approximation |
| `FESTIVAL_REROLL_MULTIPLIER` | `2` | unsourced | none found | 2026-11-27 | No web source found. | Fixed by Requirement 11.4 of this spec, not by a published source. | H | approximation |
| `WEEKLY_CONTEST_POINT_CAP` | `1000` Contest points per week from assignments | unsourced | none found | 2026-11-27 | No source found. | Invented. | H | approximation |
| `LEAGUE_REWARD_TABLE` | `[100, 200, 300, 400, 500, 600]` | unsourced | none found | 2026-11-27 | No source found. | Invented. Same values as the previous `100 * (league + 1)`. | H | approximation |
| `contest#failedSlotRule` | a failed slot accepts a new pick from its offered set | unsourced | none found | 2026-11-27 | No source found for what happens to a slot after its timer ends. | Invented rule. | H | approximation |
| `contest#promotionDemotion` | per League: top `ceil(n * LEAGUE_PROMOTION_POSITIONS[league] / 100)` promoted and bottom `ceil(n * LEAGUE_DEMOTION_POSITIONS[league] / 100)` demoted, never overlapping | unsourced | https://simcity-buildit.fandom.com/wiki/Contest_of_Mayors | 2026-11-28 | The positions out of 100 are sourced (see the two `LEAGUE_*_POSITIONS` rows). Scaling them to a group that is not 100 players, and rounding up, is not published. | Invented scaling; equals the published positions for exactly 100 players. | H | approximation |
| `HOT_SPOT_UPGRADE_COSTS#perLevel` | `[100, 250, 600, 1500]` | unsourced | none found | 2026-11-27 | No source found. | Invented. Removed by task 11.1. | M | approximation |
| `hotSpotBonusFactor#growth` | `0.15` per level | unsourced | none found | 2026-11-27 | No source found. | Invented. Removed by task 11.1. | M | approximation |
| `HOT_SPOTS.unlockPopulation` | `1_000` | unsourced | none found (https://simcity-buildit.fandom.com/wiki/Hot_Spots says hot spots unlock at regional population thresholds but this audit found no numbers) | 2026-11-27 | No threshold source found. | Invented. | M | approximation |
| `ARCHITECT_SHOP.slots` | `4` | unsourced | none found | 2026-11-27 | No source found. | Invented. Removed by task 11.2; now `ARCHITECT_SLOT_COUNT`. | M | approximation |
| `ARCHITECT_SHOP.rotationMs` | `86_400_000` (24 h) | unsourced | none found | 2026-11-27 | No source found. | Invented. Removed by task 11.2; now `ARCHITECT_ROTATION_MS`. | M | approximation |
| `VIP_RATE#perValue` | `10` points per City_Cash | unsourced | none found | 2026-11-27 | No source found. | Invented. Replaced by per-purchase points. | K | approximation |
| `VIP_MILESTONES` | thresholds in `lib/game/vip.ts` | unsourced | none found | 2026-11-27 | No source found. | Invented. | K | approximation |
| `VIP_MONTHLY_TIERS` | 5 tiers, thresholds 100 to 5_000 | unsourced | none found (https://www.ea.com/games/simcity/simcity-buildit/news/mayors-vip-club says points are earned per eligible offer but lists no tiers) | 2026-11-27 | No tier thresholds or rewards published. | Invented. Replaces `VIP_MILESTONES`. | K | approximation |
| `VIP_PURCHASE_POINTS` | 4 store items, 30 to 250 points | unsourced | none found (same page; offers show their points in the Webstore only) | 2026-11-27 | No per-offer values published. | Invented. | K | approximation |
| `VIP_PERMANENT_CONVERSION_DIVISOR` | `10` | unsourced | none found | 2026-11-27 | No conversion rule exists in any source. | Invented. | K | approximation |
| `PORT.minCrates` and `PORT.maxCrates` | `3`, `3` | sourced | https://simcity-buildit.fandom.com/wiki/Cargo_Ship_Dock (3 slots, not crates) | 2026-11-28 | — | — | M | verified |
| `PORT.shipDurationMs` | `64_800_000` (18 h; was `14_400_000`, changed by task 11.4) | sourced | https://simcity-buildit.fandom.com/wiki/Cargo_Ship_Dock (Wayback Machine snapshot of the same URL) | 2026-11-28 | — | — | M | verified |
| `PORT.arrivalWaitMs` | `21_600_000` (6 h; was `3_600_000`, changed by task 11.4) | sourced | https://simcity-buildit.fandom.com/wiki/Cargo_Ship_Dock (Wayback Machine snapshot of the same URL) | 2026-11-28 | — | — | M | verified |
| `PORT.baseMaxQty`, `levelsPerQty`, `maxQtyCap` | `4`, `1_000_000`, `4` | sourced | https://simcity-buildit.fandom.com/wiki/Cargo_Ship_Dock (1 to 4 items per slot) | 2026-11-28 | — | — | M | verified |
| `PORT.rewardMultiplier` and `bonusFraction` | `1.5`, `0.25` | unsourced | none found | 2026-11-27 | No source found. | Invented. | M | approximation |
| `PORT.skipBaseCost` and `skipCostPerHour` | `10`, `0` (was `1`, `1`, changed by task 11.4) | sourced | https://simcity-buildit.fandom.com/wiki/Cargo_Ship_Dock (Wayback Machine snapshot of the same URL) | 2026-11-28 | — | — | M | verified |
| `CITY_WARS_CONFIG.preparationMs` | `43_200_000` (12 h) | sourced | https://simcity-buildit.fandom.com/wiki/Club_Wars and the EA Answers FAQ (see the City Wars audit section): a war has a 12 h preparation phase | 2026-11-29 | — | Replaces the single 24 h scoring window; scoring now runs only in the attack phase. | M | verified |
| `CITY_WARS_CONFIG.attackMs` | `129_600_000` (36 h) | sourced | https://simcity-buildit.fandom.com/wiki/Club_Wars (see the City Wars audit section): a 36 h attack phase | 2026-11-29 | — | — | M | verified |
| `CITY_WARS_CONFIG.cooldownMs` | `165_600_000` (46 h) | sourced | https://help.ea.com Club Wars help and the EA Forums FAQ (see the City Wars audit section): a 46 h cool-down before a Club can start another war (the Club Wars wiki states 12 h; the sources conflict, the longer EA Help value is used) | 2026-11-29 | Enforced in `runMatchmaking` eligibility and `joinMatchmaking`. | — | M | verified |
| `CITY_WARS_CONFIG.roundDurationMs` | `172_800_000` (48 h = 12 h preparation + 36 h attack) | sourced | https://simcity-buildit.fandom.com/wiki/Club_Wars (derived from the sourced phase lengths; `ends_at` is the attack-phase end) | 2026-11-29 | Replaces the invented 24 h round. | — | M | verified |
| `FIRST_REGION_CAPITAL_LEVEL#published` | `25` | sourced | https://forums.ea.com/discussions/simcity-buildit-en/re-simcity-buildit---all-about-regions/10467984 | 2026-11-27 | — | — | A | verified |
| `REGION_POPULATION_MILESTONES#published` | `15_000, 250_000, 1_000_000, 10_000_000` | sourced | https://wikiwiki.jp/simcitybuild/%E5%9C%B0%E5%9F%9F | 2026-11-27 | — | — | A | verified |

Notes on the last two rows. They record the published values. The grouped rows for the same constants stay `unsourced` until task 2.1 changes the ladder to the official regions and moves those rows to `sourced`, as Requirement 2.7 requires. The published source says the first region is a free choice among five, and the ladder with `forest` first does not follow that.

## Numeric exports of `lib/game/config.ts` (buildit-mechanics-parity-rebuild, task 1.2)

One row per exported numeric constant that had no row. These are engine and unit constants, not published game values. `lib/game/parity-sources.test.ts` fails when a numeric export of `config.ts` has no row.

| Constant | Value | Status | Source note | Confidence |
| --- | --- | --- | --- | --- |
| `BUILD_MARGIN` | `2` | unsourced | Invented layout margin in tiles around the buildable area. Not a published value. | approximation |
| `PEOPLE_PER_HOUSEHOLD` | `4` | unsourced | Invented population conversion. Not a published value. | approximation |
| `DAY_MS` | `24 * 60 * 60 * 1000` | unsourced | Unit conversion, not a game value; no source needed. | approximation |
| `HOUR_MS` | `60 * 60 * 1000` | unsourced | Unit conversion, not a game value; no source needed. | approximation |
| `MAX_LEVEL` | `99` | sourced | https://wikiwiki.jp/simcitybuild/%E3%83%AC%E3%83%99%E3%83%AB and https://forums.ea.com/discussions/simcity-buildit-en/what-is-the-max-level-in-the-simcity/10373178 retrieved 2026-11-29 | verified |
| `LEVEL_XP_REQUIREMENTS` | 100-entry table; index = current level, value = XP needed to reach the next level (index 99 is the published 84,803,000 XP requirement for the theoretical level 100) | sourced | https://wikiwiki.jp/simcitybuild/%E3%83%AC%E3%83%99%E3%83%AB retrieved 2026-11-29 | verified |
| `OFFLINE_LIMIT_SECONDS` | `SIMULATION.settleCapHours * 3600` | unsourced | Derived from the invented `SIMULATION.settleCapHours` offline settlement cap. | approximation |
| `PLOT_SIZE` | `8` | unsourced | Internal grid chunk size, not a published value. | approximation |
| `UTILITY_ABANDONMENT_DELAY_SECONDS` | `ABANDONMENT.gracePeriodSeconds` | unsourced | Derived from the invented abandonment grace period. | approximation |
| `BULLDOZE_REFUND_FRACTION` | `0.5` | unsourced | Invented refund fraction. Not a published value. | approximation |
| `EVENT_EPOCH_MS` | `Date.UTC(2024, 0, 1)` | unsourced | Internal anchor date for event windows, not a published value. | approximation |
| `CITY_SCHEMA_VERSION` | `5` | unsourced | Internal save format version, not a game value. | approximation |
| `MAX_RECIPE_CHAIN` | `10` | unsourced | Internal guard against recursive recipe chains, not a published value. | approximation |

## Train_Shop catalogue (buildit-mechanics-parity-rebuild, task 3.1)

Constants of `lib/game/trains.catalogue.ts`. Retrieval attempt 2026-11-27: a web search found only the Mass Transit page (https://simcity-buildit.fandom.com/wiki/Mass_Transit) and per-train pages, with no Train_Car price, capacity or car-count table; the fetch of https://simcity-buildit.fandom.com/wiki/Trains failed (network error). All rows are therefore unsourced placeholders.

| Constant | Value | Status | Source | Retrieved | Reason | Placeholder rationale | Area | Confidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `TRAIN_CARS` | 11 cars: ids `passenger_basic`, `passenger_standard`, `passenger_double`, `passenger_express`, `passenger_luxury`, `cargo_boxcar`, `cargo_hopper`, `cargo_tanker`, `cargo_refrigerated`, `cargo_flatbed`, `cargo_armoured`; 5 passenger and 6 cargo | unsourced | none found | 2026-11-27 | No published list of the 11 Train_Cars was found, so the ids and the passenger/cargo split are invented. | Count of 11 comes from Requirement 3.2; names and kinds are placeholders (TUNE). | B | approximation |
| `TRAIN_CARS.passenger_basic` | kind `passenger`, capacity `40`, price `2,000` simoleons, unlock rank `1` | unsourced | none found | 2026-11-27 | No published capacity, price, currency or unlock rank for this car. | Invented, ordered so later ranks hold larger cars (TUNE). | B | approximation |
| `TRAIN_CARS.passenger_standard` | kind `passenger`, capacity `60`, price `6,000` simoleons, unlock rank `1` | unsourced | none found | 2026-11-27 | No published capacity, price, currency or unlock rank for this car. | Invented, ordered so later ranks hold larger cars (TUNE). | B | approximation |
| `TRAIN_CARS.passenger_double` | kind `passenger`, capacity `90`, price `15,000` simoleons, unlock rank `2` | unsourced | none found | 2026-11-27 | No published capacity, price, currency or unlock rank for this car. | Invented, ordered so later ranks hold larger cars (TUNE). | B | approximation |
| `TRAIN_CARS.passenger_express` | kind `passenger`, capacity `120`, price `30` cityCash, unlock rank `3` | unsourced | none found | 2026-11-27 | No published capacity, price, currency or unlock rank for this car. | Invented, ordered so later ranks hold larger cars (TUNE). | B | approximation |
| `TRAIN_CARS.passenger_luxury` | kind `passenger`, capacity `160`, price `40` railTokens, unlock rank `4` | unsourced | none found | 2026-11-27 | No published capacity, price, currency or unlock rank for this car. | Invented, ordered so later ranks hold larger cars (TUNE). | B | approximation |
| `TRAIN_CARS.cargo_boxcar` | kind `cargo`, capacity `30`, price `2,500` simoleons, unlock rank `1` | unsourced | none found | 2026-11-27 | No published capacity, price, currency or unlock rank for this car. | Invented, ordered so later ranks hold larger cars (TUNE). | B | approximation |
| `TRAIN_CARS.cargo_hopper` | kind `cargo`, capacity `50`, price `7,000` simoleons, unlock rank `2` | unsourced | none found | 2026-11-27 | No published capacity, price, currency or unlock rank for this car. | Invented, ordered so later ranks hold larger cars (TUNE). | B | approximation |
| `TRAIN_CARS.cargo_tanker` | kind `cargo`, capacity `70`, price `18,000` simoleons, unlock rank `2` | unsourced | none found | 2026-11-27 | No published capacity, price, currency or unlock rank for this car. | Invented, ordered so later ranks hold larger cars (TUNE). | B | approximation |
| `TRAIN_CARS.cargo_refrigerated` | kind `cargo`, capacity `100`, price `25` railTokens, unlock rank `3` | unsourced | none found | 2026-11-27 | No published capacity, price, currency or unlock rank for this car. | Invented, ordered so later ranks hold larger cars (TUNE). | B | approximation |
| `TRAIN_CARS.cargo_flatbed` | kind `cargo`, capacity `140`, price `40` cityCash, unlock rank `4` | unsourced | none found | 2026-11-27 | No published capacity, price, currency or unlock rank for this car. | Invented, ordered so later ranks hold larger cars (TUNE). | B | approximation |
| `TRAIN_CARS.cargo_armoured` | kind `cargo`, capacity `200`, price `80` railTokens, unlock rank `5` | unsourced | none found | 2026-11-27 | No published capacity, price, currency or unlock rank for this car. | Invented, ordered so later ranks hold larger cars (TUNE). | B | approximation |
| `MAX_CARS_PER_TRAIN` | `6` | unsourced | none found | 2026-11-27 | No published maximum number of cars per Train. | Invented; validated by `validateTrainConfig` (rule `max_cars`). | B | approximation |
| `TRAIN_SHOP_TRAIN` | id `train`, price `5,000` simoleons, unlock rank `1` | unsourced | none found | 2026-11-27 | No published Train price. | Reuses the former `TRAINS.buyCost` value (TUNE). | B | approximation |
| `TRAINS.buyCost`, `TRAINS.capacityByLevel`, `TRAINS.upgradeCostByLevel`, `TRAINS.maxLevel`, `TRAINS.stationCapacity`, `TRAINS.passengersPerThousandResidentsPerHour`, `TRAINS.railCurrencyPerPassenger`, `TRAINS.tripsPerSettle` | removed | unsourced | none found | 2026-11-27 | See the audit rows above. | Deleted from `lib/game/tuning.ts` by task 3.1; no longer constants of the game. | B, C | approximation |
## VIP Club catalogue (`lib/game/vip.catalogue.ts`, buildit-mechanics-parity-rebuild task 9.1)
EA's announcement (https://www.ea.com/games/simcity/simcity-buildit/news/mayors-vip-club, retrieved 2026-11-27 from search snippets only; the page itself could not be fetched) says eligible Webstore offers show their VIP point value and that points are added automatically. It publishes no per-offer values, tier thresholds or tier rewards, so the values below are unsourced. `VIP_RATE` and `VIP_MILESTONES` were removed.
| Constant | Value | Status | Source note | Confidence |
| --- | --- | --- | --- | --- |
| `VIP_MONTHLY_TIERS` | thresholds `100, 300, 800, 2_000, 5_000`; rewards: tier 1 5_000 Simoleons; tier 2 15_000 Simoleons + 5 City_Cash; tier 3 40_000 + 10; tier 4 100_000 + 25; tier 5 250_000 + 60 | unsourced | No published tier thresholds or rewards found. Invented placeholders (TUNE). Replaces the permanent `VIP_MILESTONES`. | approximation |
| `VIP_PURCHASE_POINTS` | `pass_premium: 100, pass_premium_plus: 250, bundle_starter: 30, bundle_explorer: 60` | unsourced | EA says each eligible offer displays its points but publishes no values. Invented placeholders (TUNE). Store items not listed earn no points (Req 14.2). | approximation |
| `VIP_PERMANENT_CONVERSION_DIVISOR` | `10` | unsourced | Conversion rule: current-month points = floor(permanent points / 10). The old rate was 10 points per City_Cash, so this maps permanent points back to City_Cash spent. Invented. | approximation |
## Official_Regions catalogue (buildit-mechanics-parity-rebuild, task 2.1)
Rows for `lib/game/regions.catalogue.ts`. Columns as in the audit table above.
| Constant | Value | Status | Source | Retrieved | Reason | Placeholder rationale | Area | Confidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `OFFICIAL_REGIONS.gates` | Green Valley: Capital level 25; Cactus Canyon 15_000; Limestone Cliffs 250_000; Frosty Fjords 1_000_000; Sunny Isles 10_000_000 population; `>=` | sourced | https://wikiwiki.jp/simcitybuild/%E5%9C%B0%E5%9F%9F | 2026-11-27 | — | — | A | verified |
| `OFFICIAL_REGIONS.names` | Green Valley, Cactus Canyon, Limestone Cliffs, Frosty Fjords, Sunny Isles | sourced | https://simcity-buildit.fandom.com/wiki/Regions | 2026-11-27 | — | — | A | verified |
| `OFFICIAL_REGIONS.green_valley` | buildings `green_factory`, `eco_shop`; resource and good `recycled_fabric`; currency Leaf Simoleons | sourced | https://simcity-buildit.fandom.com/wiki/Recycled_Fabric | 2026-11-27 | — | — | A | verified |
| `OFFICIAL_REGIONS.cactus_canyon` | buildings `oil_plant`, `car_parts`; resource and good `crude_oil`; currency Cactus Simoleons | sourced | https://simcity-buildit.fandom.com/wiki/Oil_Plant | 2026-11-27 | — | — | A | verified |
| `OFFICIAL_REGIONS.limestone_cliffs` | buildings `mulberry_grove`, `silk_store`; resource and good `silk`; currency Lime Simoleons | sourced | https://simcity-buildit.fandom.com/wiki/Silk | 2026-11-27 | — | — | A | verified |
| `OFFICIAL_REGIONS.frosty_fjords` | buildings `fishery`, `fish_marketplace`; resource and good `fish`; currency Fish Simoleons | sourced | https://simcity-buildit.fandom.com/wiki/Fish | 2026-11-27 | — | — | A | verified |
| `OFFICIAL_REGIONS.sunny_isles` | buildings `coconut_farm`, `tropical_products_store`; resource and good `coconut`; currency Wave Simoleons | sourced | https://simcity-buildit.fandom.com/wiki/Coconut | 2026-11-27 | — | — | A | verified |
| `OFFICIAL_REGIONS.currencies` | Leaf, Cactus, Lime, Fish and Wave Simoleons | sourced | https://simcity-buildit.fandom.com/wiki/Regional_Simoleons | 2026-11-27 | — | — | A | verified |
| `REGIONAL_GOOD_PRICE` | `10` regional currency per unit | unsourced | none found | 2026-11-27 | No source found for a regional-currency price of a regional raw item. | Invented price so `purchaseRegionalGood` has a cost. | A | approximation |
| `RETIRED_REGION_MAP` | `forest` -> `green_valley`, `desert` -> `cactus_canyon`, `industrial` -> `limestone_cliffs`, `tundra` -> `frosty_fjords`, `island` -> `sunny_isles`, `tech` -> none | unsourced | none found | 2026-11-27 | The mapping is the Game's own migration rule, matched by ladder position; no published source applies. | Internal mapping so saves load: `migrateRegion` remaps `satelliteTheme`, `regionalCurrency` keys and `regionTimeSettings` keys; `tech` has no target and is reported, not changed; holds no game number. | A | approximation |


## Dr. Vu catalogue (`lib/game/vu.catalogue.ts`, buildit-mechanics-parity-rebuild task 5.1)

| Constant | Value | Status | Source | Retrieved | Reason | Placeholder rationale | Area | Confidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `DISASTER_CATALOGUE#entries` | 6 families x 3 tiers: meteor_strike, earthquake, alien_invasion, tornado, lightning_storm, robot; ids `<family>_<tier>` | sourced | https://tradenotwarclub.wordpress.com/2020/12/08/vu-tower/ | 2026-11-27 | — | — | G | verified |
| `DISASTER_CATALOGUE.requiredItems (quantity)` | items consumed per tier: meteor 2/3/4, earthquake 3/4/5, alien 4/5/6, tornado 5/6/7, lightning 6/7/8, robot 7/8/9 | sourced | https://tradenotwarclub.wordpress.com/2020/12/08/vu-tower/ | 2026-11-27 | — | — | G | verified |
| `DISASTER_CATALOGUE.requiredItems (item kind)` | meteor `vu_circuit`, earthquake `vu_coil`, alien `vu_lens`, tornado `vu_circuit`, lightning `vu_coil`, robot `vu_lens` | unsourced | none found | 2026-11-27 | The source gives the count of Vu items, not which of the three kinds (Gloves, Batteries, Remotes) each disaster uses. The Game item ids `vu_circuit`/`vu_coil`/`vu_lens` stand in for them. | Invented assignment of one kind per family. | G | approximation |
| `DISASTER_CATALOGUE.requiredTowerLevel` | meteor 1/3/6, earthquake 2/5/9, alien 4/8/11, tornado 7/12/15, lightning 10/14/17, robot 13/16/18 | sourced | https://tradenotwarclub.wordpress.com/2020/12/08/vu-tower/ | 2026-11-27 | — | — | G | verified |
| `DISASTER_CATALOGUE.radius` | `zones destroyed + 2` tiles; zones destroyed per tier: meteor 2/3/4, earthquake 2/4/6, alien 2/3/4, tornado 4/6/8, lightning 4/5/7, robot 5/6/7 | unsourced | none found | 2026-11-27 | The source gives the number of zones destroyed, not a radius in tiles. The Game damages every building within the radius rather than a fixed count. | Invented radius formula. | G | approximation |
| `DISASTER_CATALOGUE.cooldownMs` | `3_600_000` (1 h) for every disaster | unsourced | none found | 2026-11-27 | No source found for a per-disaster cooldown. | Invented. Kept at the previous value. | G | approximation |
| `DISASTER_CATALOGUE.rewards.vuPoints` | meteor 1, earthquake 2, alien 3, tornado 4, lightning 5, robot 6 (same for every tier) | sourced | https://tradenotwarclub.wordpress.com/2020/12/08/vu-tower/ | 2026-11-27 | — | — | G | verified |
| `DISASTER_CATALOGUE.rewards.items` | `golden_key`: meteor 1/2/3, earthquake 1/2/3, alien 2/3/4, tornado 2/3/4, lightning 3/4/5, robot 5/6/7 | sourced | https://tradenotwarclub.wordpress.com/2020/12/08/vu-tower/ | 2026-11-27 | — | — | G | verified |
| `DISASTER_CATALOGUE.recoveryLoop` | one action per damaged building: deliver `metal` x2 (Easy: earthquake, tornado), x6 (Medium: meteor, lightning), x12 (Hard: alien, robot) | unsourced | https://tradenotwarclub.wordpress.com/2020/12/08/vu-tower/ (gives the Easy 2 and Hard 12 examples, with nails) | 2026-11-27 | Medium quantity (6) is not published, and nails are mapped to the Game material `metal`. | Interpolated Medium quantity; material mapping is invented. | G | approximation |
| `DISASTER_CATALOGUE.recoveryReward` | `simoleons: 500` per recovered building | sourced | https://tradenotwarclub.wordpress.com/2020/12/08/vu-tower/ | 2026-11-27 | — | — | G | verified |
| `VU_UPGRADE_POINTS` | `[10, 20, ..., 170]` Vu_Points for level n -> n + 1 (17 entries) | unsourced | none found | 2026-11-27 | The source gives upgrade costs in Simoleons (20,000 rising to 280,000) and says upgrades need a points threshold, but publishes no per-level Vu_Points values. Requirement 9.8 uses Vu_Points. | Invented `10 * n` placeholder. Not yet replaceable from a source. | G | approximation |
| `VU_MAX_LEVEL` | `18` | sourced | https://tradenotwarclub.wordpress.com/2020/12/08/vu-tower/ | 2026-11-27 | — | — | G | verified |
| `DISASTER_BY_ID` | lookup map of `DISASTER_CATALOGUE` by id; no values of its own | sourced | https://tradenotwarclub.wordpress.com/2020/12/08/vu-tower/ | 2026-11-27 | — | — | G | verified |
| `VU_DISASTER_IDS` | the 18 ids of `DISASTER_CATALOGUE`; no values of its own | sourced | https://tradenotwarclub.wordpress.com/2020/12/08/vu-tower/ | 2026-11-27 | — | — | G | verified |

## Festival of Lights catalogue (`lib/game/festival.catalogue.ts`, buildit-mechanics-parity-rebuild task 8.1)

Retrieval attempt 2026-11-27: the EA page https://www.ea.com/games/simcity/simcity-buildit/news/festival-of-lights could not be fetched (network error); a search snippet names Serenity Shore and says the update adds new buildings, but gives no costs, tier thresholds or dates. The wiki page https://simcity-buildit.fandom.com/wiki/Seasonal_Currency says seasonal currency expires when its season ends (snippet only), which is the only sourced rule below.

| Constant | Value | Status | Source | Retrieved | Reason | Placeholder rationale | Area | Confidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `FESTIVAL_SEASON` | `startUtc` 2026-11-24T00:00Z, `endUtc` 2026-12-15T00:00Z | unsourced | none found (the start date is the 24 November 2026 update date from the requirements; no end date was found) | 2026-11-27 | The season end is not published in the pages reached. | Start is the update date; end is start plus 21 days (TUNE). | J | approximation |
| `FESTIVAL_COUNTDOWN_REFRESH_MS` | `1000` | unsourced | none found (a UI refresh interval set by Requirement 13.6 of this spec, not a published game value) | 2026-11-27 | The refresh rate is a client display choice with no published source. | Requirement 13.6 asks for at least one refresh per second. | J | approximation |
| `FESTIVAL_TOKEN_EXPIRY` | `keepFraction: 0` (the balance becomes 0 when the season ends) | sourced | https://simcity-buildit.fandom.com/wiki/Seasonal_Currency | 2026-11-27 | — | — | J | verified |
| `SERENITY_SHORE_ID` | `serenity_shore` | sourced | https://www.ea.com/games/simcity/simcity-buildit/news/festival-of-lights (search snippet names Serenity Shore) | 2026-11-27 | — | — | J | verified |
| `SMALL_CANAL_ID` | `small_canal` | unsourced | none found (named by the requirements) | 2026-11-27 | No page reached names Small Canal. | Name comes from Requirement 13. | J | approximation |
| `FESTIVAL_RENAMED_BUILDINGS` | `lantern_pier` -> `serenity_shore`, `glimmer_canal` -> `small_canal` | unsourced | none found | 2026-11-27 | Internal rename record; no values of its own. | Logged in `docs/parity-changes.md`. | J | approximation |
| `FESTIVAL_MAX_LEVEL` | `3` | unsourced | none found | 2026-11-27 | The number of levels is not published. | Invented (TUNE). Same maximum as the old `lantern_pier`. | J | approximation |
| `FESTIVAL_UPGRADES` | Serenity_Shore: L2 30 tokens + 20 planks + 20 stone, L3 60 tokens + 40 planks + 30 bricks. Small_Canal: L2 20 tokens + 15 stone, L3 40 tokens + 30 stone + 15 bricks | unsourced | none found | 2026-11-27 | Per-level token and material costs are not published. | Invented (TUNE). | J | approximation |
| `FESTIVAL_BASE_APPEARANCE` | `shore_plain`, `canal_plain` | unsourced | none found | 2026-11-27 | Appearance ids are original. | Original ids for the level-1 look. | J | approximation |
| `FESTIVAL_REWARD_TIERS` | thresholds 25, 75, 150, 300 cumulative tokens; rewards 2,000 and 5,000 Simoleons, 10 and 25 City_Cash | unsourced | none found | 2026-11-27 | Tier thresholds and rewards are not published. | Invented (TUNE). | J | approximation |
| `FESTIVAL_SEASONAL_BUILDINGS` | `serenity_shore` (4x2, 4,000 coins + 30 planks), `small_canal` (2x2, 500 coins + 10 stone), `lantern_garden`, `aurora_pavilion`, `beacon_arch` (unchanged costs) | unsourced | none found | 2026-11-27 | Sizes, costs and unlock levels are not published. | Invented (TUNE). Carried over from the gap-closure Festival data, with materials added to the two upgradeable buildings. | J | approximation |

## Mayor's Pass catalogue (`lib/game/mayorsPass.catalogue.ts`, buildit-mechanics-parity-rebuild task 7.1)
| Constant | Value | Status | Source | Retrieved | Reason | Placeholder rationale | Area | Confidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `SEASON_CALENDAR` | 3 seasons, UTC, start inclusive and end exclusive: `season_2026_10` 2026-10-05 to 2026-11-02, `season_2026_11` 2026-11-02 to 2026-12-14, `season_2027_01` 2027-01-04 to 2027-02-01; each has 48 tiers whose thresholds and rewards are `MAYORS_PASS_THRESHOLDS` and `MAYORS_PASS_REWARDS` | unsourced | none found (the Mayor's Pass wiki pages list lengths of 3 to 6 weeks but no dates in the pages reached, https://simcity-buildit.fandom.com/wiki/Mayor's_Pass) | 2026-11-27 | No published start and end dates, tier thresholds or per-tier rewards. | Invented windows with lengths of 4 to 6 weeks and a gap before the last season (TUNE). | I | approximation |
| `PASS_WEEKLY_POINT_CAP` | `1_000_000` points per pass week (was `500`, scaled 2,000 times by task 15.1) | unsourced | none found (the Season 56 page says the cap depends on the League and shows the values only in images) | 2026-11-28 | No published weekly cap. Scaled with the sourced thresholds (see `CONTEST.weeklyPassPointCap`). | Invented; equals `CONTEST.weeklyPassPointCap`. Per-source point values come from the assignment definitions (`passPoints`), which are unsourced too. | I | approximation |
| `PASS_WEEK_MS` | `604_800_000` (7 days), counted from the season start | unsourced | none found | 2026-11-27 | The week boundary used by the cap is not published. | Invented. | I | approximation |

## Hot_Spot catalogue (`lib/game/hotspots.catalogue.ts`, buildit-mechanics-parity-rebuild task 11.1)

| Constant | Value | Status | Source | Retrieved | Reason | Placeholder rationale | Area | Confidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `HOT_SPOT_MAX_LEVEL` | `10` | sourced | https://simcity-buildit.fandom.com/wiki/Hot_Spots | 2026-11-27 | — | — | M | verified |
| `HOT_SPOT_PLACEMENT_RULE` | `any_region` (every Hot_Spot may be placed in any Region or the Capital City) | sourced | https://www.help.ea.com/en-za/help/simcity/simcity-buildit/hot-spots-in-simcity-buildit | 2026-11-27 | — | The `native_only` rejection path stays implemented in `hotSpotPlacementAllowed` but is not the active rule. | M | verified |
| `HOT_SPOT_UPGRADE_CURRENCY` | `native_region` (the Regional_Currency of the Hot_Spot's native region, whichever Region it is placed in) | sourced | https://forums.ea.com/discussions/simcity-buildit-en/re-hotspot-upgrades/10462737 and https://simcity-buildit.fandom.com/wiki/Regional_Simoleons | 2026-11-27 | — | — | M | verified |
| `HOT_SPOT_NATIVE_REGIONS` | 5 Hot_Spots, one per Official_Region (`green_valley`, `cactus_canyon`, `limestone_cliffs`, `frosty_fjords`, `sunny_isles`; previously `forest`, `desert`, `industrial`, `tundra`, `island`) | unsourced | https://simcity-buildit.fandom.com/wiki/Hot_Spots (regional tie is sourced; the wiki lists 4 specialization Hot_Spots per Region, plus event ones, and this Game has 1 per region) | 2026-11-27 | The building names and the one-per-region count are original. | Original buildings tied to the sourced region-currency rule. | M | approximation |
| `HOT_SPOT_UPGRADE_COST_BY_LEVEL` | `[2300, 3400, 5000, 7400, 11000, 16500, 24500, 36600, 54600]` (was `[50, 120, 240, 420, 700, 1100, 1700, 2500, 3600]`, changed by task 11.4) | sourced | https://simcity-buildit.fandom.com/wiki/Hot_Spots (the 2x2 Hot Spot table) | 2026-11-28 | — | — | M | verified |
| `HOT_SPOT_UPGRADE_COST_2X3_BY_LEVEL` | `[1800, 2700, 4000, 5900, 8800, 13200, 19600, 29300, 43700]` | sourced | https://simcity-buildit.fandom.com/wiki/Hot_Spots (the 2x3 Hot Spot table; no Game Hot_Spot has that footprint, kept for the sourced catalogue) | 2026-11-29 | — | — | M | verified |
| `HOT_SPOT_BOOST_BY_LEVEL` | `[0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.5, 0.6, 0.7, 0.8]` (was `HOT_SPOT_BONUS_BY_LEVEL` `[1, 1.1, ..., 2.62]`, an invented multiplier) | sourced | https://simcity-buildit.fandom.com/wiki/Hot_Spots (Boost 15% to 80% for levels 1 to 10) | 2026-11-29 | The effect model was corrected: a Hot_Spot now multiplies the bonus of specialization buildings inside its Area by (1 + boost) instead of scaling its own invented `bonusValue`. | — | M | verified |
| `HOT_SPOT_AREA_BY_LEVEL` | square `12x12` to `26x26`, wide `12x14` to `26x28` per level 1 to 10 | sourced | https://simcity-buildit.fandom.com/wiki/Hot_Spots (Area column of both tables) | 2026-11-29 | Stored as tile extents; the effect radius is half the larger extent. Non-square footprints use the wide table (approximation). | — | M | verified |
| `HOT_SPOT_EPIC_POINTS_BY_LEVEL` | `[1, 1, 2, 2, 2, 3, 3, 4, 4, 5]` | sourced | https://simcity-buildit.fandom.com/wiki/Hot_Spots (Epic Points column) | 2026-11-29 | — | — | M | verified |
| `HOT_SPOT_UPGRADE_POPULATION` | per-specialization regional population per level (Education 1,000 to 280,000; Transportation 1,500 to 440,000; Entertainment 3,000 to 860,000; Gambling 3,500 to 1,000,000) | sourced | https://simcity-buildit.fandom.com/wiki/Hot_Spots (population requirement table) | 2026-11-29 | Values are stored in the catalogue but not enforced: the Game has no per-region population, only the city total. | — | M | verified |
| `Hot_Spot per-level population goal enforcement` | not implemented | unsourced | https://simcity-buildit.fandom.com/wiki/Hot_Spots (the sourced goals are in `HOT_SPOT_UPGRADE_POPULATION`) | 2026-11-29 | The Game tracks no per-region population, so `upgradeHotSpot` cannot check the goal. | Not modelled. | M | approximation |

## Time control (`lib/game/lighting.ts`, buildit-mechanics-parity-rebuild task 10.1)

| Constant | Value | Status | Source note | Confidence |
| --- | --- | --- | --- | --- |
| `TIME_SETTING_STEP` | `0.01` hours | unsourced | none found; EA does not publish the time-step size. Placeholder implied by the 0.00-23.99 range in Requirement 15.1. | approximation |
| `TIME_SETTING_MAX` | `23.99` hours | unsourced | none found; no citable page states the maximum. The value comes from the 0.00-23.99 range in Requirement 15.1. | approximation |
| `CAPITAL_REGION_ID` | `"capital"` | unsourced | Internal key for the Capital in `regionTimeSettings`; holds no game number. | approximation |
| `PRESET_HOURS` | `cycle: 9, sunrise: 6, noon: 12, sunset: 18, midnight: 0` | unsourced | Invented fixed hours for the five modes (Requirement 15.8); EA publishes none. | approximation |
| `HOUR_ANCHORS` | `midnight 0, sunrise 6, noon 12, sunset 18, midnight 24` | unsourced | Invented hours at which the existing presets apply; lighting between them is a linear blend. | approximation |
| `lightingAtHour` night lights | on when hour < 6 or >= 18 | unsourced | Invented window-light threshold. | approximation |

## OMEGA catalogue (`lib/game/omega.catalogue.ts`, buildit-mechanics-parity-rebuild task 4.1)

Removed by this task: `futureOnly` placement (`BuildingDef.futureOnly`), the `neo_exchange`, `neo_vault`, `neo_bank` and `courier_drone` buildings, `OMEGA_MATERIAL_IDS`, `OMEGA_ITEM_IDS`, `omega_alloy_factory`, `omega_crystal_factory`, `omega_workshop`, and their recipes and prices. The M4 rows above for those constants are superseded.

| Constant | Value | Status | Source | Retrieved | Reason | Placeholder rationale | Area | Confidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `OMEGA_RESIDENTIAL_TYPES` | `omega_pod`, `omega_loft`, `omega_spire` | unsourced | none found | 2026-11-27 | No source found for the ids or the split of the OMEGA residence into three building types; the wiki lists one OMEGA Zone with 6 tiers. | Kept the three existing ids so saves and models keep resolving. | D | approximation |
| `OMEGA_LAB_TYPE` | `omega_lab` | unsourced | none found | 2026-11-27 | Original id; the wiki names the building OMEGA Lab. | Game-original identifier. | D | approximation |
| `OMEGA_RESEARCH_CENTER_TYPE` | `omega_research_center` | unsourced | none found | 2026-11-27 | Original id; the wiki names the building OMEGA Research Center. | Game-original identifier. | D | approximation |
| `OMEGA_BUILDING_TYPES` | the three residences, the Lab and the Research Center; no values of its own | unsourced | none found | 2026-11-27 | Derived list of ids. | Holds no number. | D | approximation |
| `OMEGA_COMPONENTS` | `omega_material_1`, `omega_material_2`, `omega_material_3` (small, medium, large containers) | unsourced | none found | 2026-11-27 | The wiki says OMEGA Material comes in sizes and tiers I to III, with no published item names. | Original names for the three container sizes. | D | approximation |
| `OMEGA_RESEARCH_ITEMS` | `omega_item_1`, `omega_item_2`, `omega_item_3` | unsourced | none found | 2026-11-27 | The wiki lists OMEGA items by tier with no published full table. | Original names; one per component tier. | D | approximation |
| `OMEGA_LAB_PRODUCTION_COST` | `7_000` Simoleons per production | sourced | https://simcity-buildit.fandom.com/wiki/OMEGA_Lab | 2026-11-27 | — | — | D | verified |
| `OMEGA_LAB_SLOTS` | `1` slot per OMEGA_Lab | unsourced | none found | 2026-11-27 | The wiki describes producing one OMEGA Material in an open Lab; it gives no slot count. | One slot per Lab matches the described flow. | D | approximation |
| `OMEGA_RESEARCH_SLOTS` | `4` slots per OMEGA_Research_Center | sourced | https://simcity-buildit.fandom.com/wiki/OMEGA_Research_Center | 2026-11-27 | — | — | D | verified |
| `OMEGA_LAB_DURATION_SECONDS` | `omega_material_1` 3_600, `omega_material_2` 14_400, `omega_material_3` 28_800 | unsourced | https://simcity-buildit.fandom.com/wiki/OMEGA_Items | 2026-11-28 | The wiki gives ranges per size: OMEGA I 30 minutes to 2 hours, II 2 to 5 hours, III 5 to 8 hours. No single duration is published. 3_600, 14_400 and 28_800 each lie inside their range and are kept. | Invented points inside the sourced range. | D | approximation |
| `OMEGA_RESEARCH_RECIPES#durationSeconds` | `omega_material_1` 3_600, `omega_material_2` 10_800, `omega_material_3` 28_800 (OMEGA I 1 hour, II 3 hours, III 8 hours). Changed from `omega_material_2` 14_400 by task 11.2 | sourced | https://simcity-buildit.fandom.com/wiki/OMEGA_Items and https://simcity-buildit.fandom.com/wiki/OMEGA_Research_Center | 2026-11-28 | — | — | D | verified |
| `OMEGA_RESEARCH_RECIPES` | component to research item (I to I, II to II, III to III); the durations are in the `#durationSeconds` row above | unsourced | https://simcity-buildit.fandom.com/wiki/OMEGA_Items (each OMEGA Material yields 1, 2 or 3 OMEGA Items plus 2, 4 or 8 regular items) | 2026-11-28 | The pages give the yield per material size but no item names, so the output ids and the one-item-per-component mapping are not published. | Invented; one research item per component. | D | approximation |
| `OMEGA_MAX_LEVEL` | `6` | sourced | https://simcity-buildit.fandom.com/wiki/OMEGA_Zone | 2026-11-27 | — | — | D | verified |
| `OMEGA_UPGRADE_LEVELS` | levels 2 to 6: Simoleons 10_000, 20_000, 40_000, 80_000, 160_000; components and research quantities per level as in `lib/game/omega.catalogue.ts` | unsourced | https://simcity-buildit.fandom.com/wiki/OMEGA_Zone | 2026-11-27 | The wiki says each upgrade needs OMEGA items plus other items, with no per-level quantities or Simoleon costs found. | Invented escalating values; levels without sourced data are listed in the Change_Log. | D | approximation |
| `omega_lab` and `omega_research_center` | buildings: costs 50_000 and 60_000 Simoleons; 3x3; unlock level 30; build time 3_600 s; power need 4 | unsourced | none found | 2026-11-27 | No published cost, footprint or build time was found. | Invented; unlock level 30 follows the OMEGA Zone page. | D | approximation |
| `omega_residences` | `omega_pod`, `omega_loft`, `omega_spire` are now main-city buildings (no `futureOnly`); costs and needs unchanged | unsourced | none found | 2026-11-27 | Values unchanged from the earlier M4 rows; only the district gate was removed. | Kept invented values until sourced. | D | approximation |
| `control_hub` | building is now a main-city building (no `futureOnly`); values unchanged | unsourced | none found | 2026-11-27 | Values unchanged from the earlier M4 rows; ControlNet rules are rebuilt in task 4.2. | Kept until task 4.2. | D | approximation |
| `NEO_MALL_TYPE` | `neomall` | unsourced | none found | 2026-11-27 | Original id; the wiki names the building NeoMall. | Game-original identifier. | E | approximation |
| `NEO_BANK_TYPE` | `neobank` | unsourced | none found | 2026-11-27 | Original id; the wiki names the building NeoBank. Not `neo_bank`, which was the removed Future District building. | Game-original identifier. | E | approximation |
| `NEO_STORAGE_TYPE` | `neostorage` | unsourced | none found | 2026-11-27 | Original id; the wiki names the building NeoStorage. | Game-original identifier. | E | approximation |
| `NEO_MALL_PRICE_FACTOR` | `1` (NeoSimoleons per unit equals the unit's reference price, whole units, minimum 1) | unsourced | none found | 2026-11-27 | No published NeoMall sale prices were found. | Invented 1:1 conversion from `TRADE_REFERENCE_PRICES`. | E | approximation |
| `NEO_BANK_CAPACITY` | `50_000` NeoSimoleons | unsourced | none found | 2026-11-27 | No published NeoBank capacity was found. | Invented placeholder. | E | approximation |
| `NEO_STORAGE_CAPACITY` | `500` storage units per NeoStorage | unsourced | none found | 2026-11-27 | The wiki (https://simcity-buildit.fandom.com/wiki/OMEGA_Items) says the OMEGA Storage building adds 5 to the separate OMEGA item storage (10, then 15, up to 245). The Game adds city Storage_Capacity, so the 5 is not the same quantity and 500 is kept. | Invented placeholder, larger than the 100 of a Warehouse. | E | approximation |
| `NEO_BANK_KEY_LIMIT` | `50` remembered collection keys | unsourced | none found | 2026-11-27 | Engine setting, not a published value. | Bounds saved state; matches the style of `IDEMPOTENCY_LIMIT`. | E | approximation |
| `neomall`, `neobank`, `neostorage` | buildings: costs 80_000, 70_000, 60_000 Simoleons; footprints 4x3, 3x3, 4x4; unlock level 30; build time 3_600 s; power need 6, 4, none; `neostorage` adds `NEO_STORAGE_CAPACITY` | unsourced | none found | 2026-11-27 | No published cost, footprint or build time was found. | Invented; unlock level 30 follows the OMEGA Zone page. | E | approximation |
| `ControlNet range` | `control_hub` radius 20, capacity 60, demand 1 per OMEGA building; every OMEGA building (residences, Lab, Research Center, NeoMall, NeoBank, NeoStorage) consumes it | unsourced | none found | 2026-11-27 | No published ControlNet range or capacity was found; `control_hub` values are unchanged. | Kept; only the consumer list widened to all OMEGA buildings (`coverage.ts`). | E | approximation |
| `SKY_BRIDGE_QUALIFYING_LEVEL` | `3` | unsourced | none found | 2026-11-27 | No published qualifying level for a Sky Bridge was found. | Invented placeholder (task 4.3). | F | approximation |
| `SKY_BRIDGE_MAX_SPAN` | `12` tiles between building centres | unsourced | none found | 2026-11-27 | No published maximum span was found. | Invented placeholder. | F | approximation |
| `SKY_BRIDGE_COST` | `20_000` Simoleons | unsourced | none found | 2026-11-27 | No published Sky Bridge cost was found. | Invented placeholder. | F | approximation |
| `SKY_BRIDGE_REFUND` | `0` Simoleons on removal | unsourced | none found | 2026-11-27 | No refund rule is recorded (Req 8.6 allows 0). | None recorded, so 0. | F | approximation |
| `DRONES_PER_OMEGA_BUILDING`, `DRONE_FLEET_MAX` | `1` drone per active OMEGA building, at most `8` | unsourced | none found | 2026-11-27 | No published Emergency Drone count or source of drones was found. | Invented so drones exist without a new building. | F | approximation |
| `DRONE_RESPONSE_SECONDS` | `30`; a dispatched drone always resolves the event | unsourced | none found | 2026-11-27 | No published response duration or success rule was found. | Invented placeholder. | F | approximation |
## City Wars and Port audit (`lib/game/cityWars.ts`, `lib/game/port.ts`, buildit-mechanics-parity-rebuild task 11.3)
Retrieval 2026-11-27, from search snippets only (fetches of https://simcity-buildit.fandom.com/wiki/Club_Wars and https://simcity-buildit.fandom.com/wiki/Cargo_Ship_Dock failed with a network error). Sources reached: https://www.help.ea.com/en-za/help/simcity/simcity-buildit/introducing-simcity-buildit-club-wars, https://forums.ea.com/discussions/simcity-buildit-en/faq---club-wars/10386538, https://answers.ea.com/t5/SimCity-BuildIt/FAQ-Club-Wars/m-p/6400441, https://simcity-buildit.fandom.com/wiki/Club_Wars, https://simcity-buildit.fandom.com/wiki/Club_War_Arenas, https://simcity-buildit.fandom.com/wiki/Cargo_Ship_Dock, https://simcity-buildit.fandom.com/wiki/Airport. No Port value was changed. City Wars values that map to published rules were updated on 2026-11-29 (phases and cool-down); the remaining differences are recorded below.

### City Wars differences (Requirement 16.11)
Sourced facts: a war has a 12 h preparation phase and a 36 h attack phase (EA Answers FAQ, wiki); after a war ends there is a 46 h cool-down before the Club can start another (EA Help, EA Forums FAQ); the Club leaders choose when to start a war; players launch Disaster_Cards at enemy cities to earn war points; a shield triggers when a city takes a set amount of damage; club members are rewarded when their Club scores more war points than the opponent; there are 6 arenas that unlock Battle Boosters.

| Rule or value | Game | Source | Classification | Reason |
| --- | --- | --- | --- | --- |
| Round length and phases (`CITY_WARS_CONFIG.roundDurationMs` 172_800_000, `preparationMs` 43_200_000, `attackMs` 129_600_000) | a 12 h preparation phase, then a 36 h attack phase (48 h total); scoring runs only in the attack phase | 12 h preparation plus 36 h attack (48 h) | sourced (implemented 2026-11-29) | `city_war_rounds.attack_starts_at` (migration 0130) marks the attack window; scoring, combat and monster strikes are gated on it. |
| Post-war cool-down (`CITY_WARS_CONFIG.cooldownMs` 165_600_000) | a Club cannot enter another war until 46 h after its latest round ended | 46 h cool-down (EA Help, EA Forums FAQ; the Club Wars wiki states 12 h, the sources conflict and the longer value is used) | sourced (implemented 2026-11-29) | Enforced in `runMatchmaking` eligibility and `joinMatchmaking`. |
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

| Constant | Value | Status | Source | Retrieved | Reason | Placeholder rationale | Area | Confidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `PORT.minCrates`, `PORT.maxCrates` | `3`, `3` | sourced | https://simcity-buildit.fandom.com/wiki/Cargo_Ship_Dock (3 slots, not crates) | 2026-11-28 | — | — | M | verified |
| `PORT.shipDurationMs`, `PORT.arrivalWaitMs` | `64_800_000`, `21_600_000` (were `14_400_000`, `3_600_000`, changed by task 11.4) | sourced | https://simcity-buildit.fandom.com/wiki/Cargo_Ship_Dock (Wayback Machine snapshot of the same URL) | 2026-11-28 | — | — | M | verified |
| `PORT.baseMaxQty`, `levelsPerQty`, `maxQtyCap` | `4`, `1_000_000`, `4` | sourced | https://simcity-buildit.fandom.com/wiki/Cargo_Ship_Dock (1 to 4 items per slot, not per crate) | 2026-11-28 | — | — | M | verified |
| `PORT.rewardMultiplier`, `bonusFraction` | `1.5`, `0` | unsourced | https://simcity-buildit.fandom.com/wiki/Cargo_Ship_Dock (reward is small, below the sale price) | 2026-11-28 | The source says the reward is small; the Simoleon ship bonus was removed (`bonusFraction` 0) and the full-load bonus is now Golden Keys. `rewardMultiplier` remains an invented deviation for playability. | Invented; kept as a deviation for playability. | M | approximation |
| `PORT.goldenKeyBonus` | `1` | unsourced | none found | 2026-11-28 | The guide mentions a bonus for a full shipment but gives no Golden Key amount. | UNSOURCED placeholder. | M | approximation |
| `PORT.skipBaseCost`, `skipCostPerHour` | `10`, `0` (were `1`, `1`, changed by task 11.4) | sourced | https://simcity-buildit.fandom.com/wiki/Cargo_Ship_Dock (Wayback Machine snapshot of the same URL) | 2026-11-28 | — | — | M | verified |
| Crate item and quantity choice (`itemPool`, `generateCargoShip`) | any unlocked material or item, seeded by account, level and arrival | unsourced | https://simcity-buildit.fandom.com/wiki/Cargo_Ship_Dock (commercial items by difficulty) | 2026-11-27 | The source asks for commercial items only. | Invented; kept. | M | approximation |
## Architect_Shop catalogue (`lib/game/architect.catalogue.ts`, buildit-mechanics-parity-rebuild task 11.2)
| Constant | Value | Status | Source | Retrieved | Reason | Placeholder rationale | Area | Confidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `ARCHITECT_SLOT_COUNT` | `4` | unsourced | https://www.ea.com/games/simcity/simcity-buildit/news/update-84-patch-notes (confirms a rotating selection, gives no count) | 2026-11-27 | No source found for the slot count. | Invented; kept from the previous `ARCHITECT_SHOP.slots`. | M | approximation |
| `ARCHITECT_ROTATION_MS` | `86_400_000` (24 h) | unsourced | none found for the Architect's Shop (the Train_Shop changes every 24 h, https://forums.ea.com/discussions/simcity-buildit-en/re-new-update-trains-are-here/10475845) | 2026-11-27 | No source found for the Architect's Shop interval. | Invented; kept from the previous `ARCHITECT_SHOP.rotationMs`. | M | approximation |
| `ARCHITECT_POOL` | 8 original items, each `quantity: 1`, currency `cityCash`, prices 10 to 30 | unsourced | none found | 2026-11-27 | No per-item, quantity or price source found. | Invented names and prices; offers are the first slots of a shuffle seeded by the rotation index only. | M | approximation |

## Delivery dispatch (`lib/game/railDispatch.ts`, buildit-mechanics-parity-rebuild task 3.2)

Constants of `DELIVERY`. No published Delivery_Task, slot or trip-time data was found (the Mass Transit page https://simcity-buildit.fandom.com/wiki/Mass_Transit has no such table), so every row is an unsourced placeholder. A Delivery_Requirement is `{ itemId: "passenger" | "cargo", quantity: minimum capacity of that car kind }`, so a task has 1 or 2 requirements. Trip duration is derived from the existing `TRAINS.speedTilesPerSecond` and `TRAINS.dwellSeconds` (out and back along the line plus a dwell at each station), clamped to `DELIVERY.minTripSeconds`..`maxTripSeconds`.

| Constant | Value | Status | Source | Retrieved | Reason | Placeholder rationale | Area | Confidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `DELIVERY.minSlots` | `1` | unsourced | none found | 2026-11-27 | No published slot count per rank. | Lower bound from Requirement 4.1 (TUNE). | C | approximation |
| `DELIVERY.maxSlots` | `6` | unsourced | none found | 2026-11-27 | No published slot count per rank. | Upper bound from Requirement 4.1 (TUNE). | C | approximation |
| `DELIVERY.ranksPerExtraSlot` | `2` | unsourced | none found | 2026-11-27 | No published unlock schedule for slots. | Invented: one extra slot per 2 ranks (TUNE). | C | approximation |
| `DELIVERY.secondRequirementRank` | `2` | unsourced | none found | 2026-11-27 | No published task shape. | Invented: tasks may carry a second requirement from rank 2 (TUNE). | C | approximation |
| `DELIVERY.baseCapacity` | `20` | unsourced | none found | 2026-11-27 | No published task capacities. | Invented lower bound of required capacity at rank 0 (TUNE). | C | approximation |
| `DELIVERY.capacityPerRank` | `15` | unsourced | none found | 2026-11-27 | No published task capacities. | Invented growth of the lower bound per rank (TUNE). | C | approximation |
| `DELIVERY.spreadBase` | `20` | unsourced | none found | 2026-11-27 | No published task capacities. | Invented base width of the capacity range (TUNE). | C | approximation |
| `DELIVERY.spreadPerRank` | `15` | unsourced | none found | 2026-11-27 | No published task capacities. | Invented growth of the range width per rank (TUNE). | C | approximation |
| `DELIVERY.maxCapacity` | `400` | unsourced | none found | 2026-11-27 | No published task capacities. | Cap so each requirement is reachable with 3 cars of its kind, within `MAX_CARS_PER_TRAIN` for two requirements (Requirement 4.12). | C | approximation |
| `DELIVERY.minTimeLimitSeconds` | `1_800` | unsourced | none found | 2026-11-27 | No published task time limits. | Invented; inside the 60..86,400 s range of Requirement 4.1 (TUNE). | C | approximation |
| `DELIVERY.maxTimeLimitSeconds` | `14_400` | unsourced | none found | 2026-11-27 | No published task time limits. | Invented; inside the 60..86,400 s range of Requirement 4.1 (TUNE). | C | approximation |
| `DELIVERY.rewardPerCapacity` | `5` | unsourced | none found | 2026-11-27 | No published task rewards. | Invented Simoleons per unit of required capacity (TUNE). | C | approximation |
| `DELIVERY.rewardPerRank` | `50` | unsourced | none found | 2026-11-27 | No published task rewards. | Invented flat Simoleon bonus per rank (TUNE). | C | approximation |
| `DELIVERY.minTripSeconds` | `1` | unsourced | none found | 2026-11-27 | No published trip times. | Lower bound from Requirement 4.2. | C | approximation |
| `DELIVERY.maxTripSeconds` | `86_400` | unsourced | none found | 2026-11-27 | No published trip times. | Upper bound from Requirement 4.2. | C | approximation |

## Base building catalogue (buildit-parity-audit-remediation, task 11.5)

One row per `BUILDINGS` key and attribute (Requirement 14.2), replacing the earlier rows that grouped buildings by category. Attributes: `cost`, `buildTime` (seconds), `footprint` (width x height in tiles), `unlockLevel` and `capacity`. `capacity` has a row only for a building that defines one (`HOUSING_CAPACITY`, `storageCapacity` or `service.capacity`); a building with no capacity has no `capacity` row. `lib/game/building-sources.test.ts` fails and names each `BUILDINGS` key, or key and attribute, that has no row here.

Totals: 234 buildings, 967 rows (234 `cost`, 234 `buildTime`, 234 `footprint`, 234 `unlockLevel`, 31 `capacity`); 39 `sourced` and 928 `unsourced`. `vu_tower` has sourced values: `cost`, `buildTime` and the population gate of `unlockLevel` (the `unlockLevel` row is sourced for the population gate; the level 1 value is not stated by the source). `meteorology_center` has sourced `cost` (free) and `unlockLevel` (level 7, one per Region) from the EA announcement of 2026-08-11. `epic_department` has sourced `cost` (free) and `unlockLevel` (level 16) from the Epic Projects sources of 2026-11-29. No page retrieved in this audit states any other per-building value, so those values stay as in `lib/game/config.ts` and appear in the Residual_Gap_List. The per-building status (`matched`, `changed`, `not_sourced`) is in `docs/parity-audit.md`, "Base catalogue diff". The Game values in `config.ts` are unchanged by this task.

| Building attribute | Value | Status | Source URL | Retrieved on | Reason | Placeholder rationale | Confidence |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `dirt_road.cost` | 5 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `dirt_road.buildTime` | 0 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `dirt_road.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `dirt_road.unlockLevel` | level 1 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `street.cost` | 10 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `street.buildTime` | 0 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `street.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `street.unlockLevel` | level 1 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `roundabout.cost` | 80 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `roundabout.buildTime` | 0 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `roundabout.footprint` | 4x4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `roundabout.unlockLevel` | level 4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `avenue.cost` | 30 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `avenue.buildTime` | 0 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `avenue.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `avenue.unlockLevel` | level 6 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `highway.cost` | 80 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `highway.buildTime` | 0 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `highway.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `highway.unlockLevel` | level 14 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `residential_zone.cost` | free | unsourced | none found | 2026-11-29 | No source states this value for this building. | New residential definition building; zones are placed without a Simoleon cost in the Game model. | approximation |
| `residential_zone.buildTime` | 0 s | unsourced | none found | 2026-11-29 | No source states this value for this building. | Zones are usable as placed in the Game model. | approximation |
| `residential_zone.footprint` | 2x2 | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings (2x2 footprint) | 2026-11-29 | — | — | verified |
| `residential_zone.unlockLevel` | level 1 | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings (unlocked at level 1, no requirements) | 2026-11-29 | — | — | verified |
| `old_town_house.cost` | free | unsourced | none found | 2026-11-29 | No source states this value for this building. | New residential definition building. | approximation |
| `old_town_house.buildTime` | 0 s | unsourced | none found | 2026-11-29 | No source states this value for this building. | Zones are usable as placed in the Game model. | approximation |
| `old_town_house.footprint` | 2x2 | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings (2x2 footprint) | 2026-11-29 | — | — | verified |
| `old_town_house.unlockLevel` | level 6 | unsourced | none found | 2026-11-29 | The roster gives an unlock requirement (Mayor's Pass season / update) but not a single city level. | Approximation pending the real gating model. | approximation |
| `latin_america_zone.cost` | free | unsourced | none found | 2026-11-29 | No source states this value for this building. | New residential definition building. | approximation |
| `latin_america_zone.buildTime` | 0 s | unsourced | none found | 2026-11-29 | No source states this value for this building. | Zones are usable as placed in the Game model. | approximation |
| `latin_america_zone.footprint` | 2x2 | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings (2x2 footprint) | 2026-11-29 | — | — | verified |
| `latin_america_zone.unlockLevel` | level 6 | unsourced | none found | 2026-11-29 | The roster gives an unlock requirement (Mayor's Pass season / update) but not a single city level. | Approximation pending the real gating model. | approximation |
| `kyoto_house.cost` | free | unsourced | none found | 2026-11-29 | No source states this value for this building. | New residential definition building. | approximation |
| `kyoto_house.buildTime` | 0 s | unsourced | none found | 2026-11-29 | No source states this value for this building. | Zones are usable as placed in the Game model. | approximation |
| `kyoto_house.footprint` | 2x2 | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings (2x2 footprint) | 2026-11-29 | — | — | verified |
| `kyoto_house.unlockLevel` | level 6 | unsourced | none found | 2026-11-29 | The roster gives an unlock requirement (Mayor's Pass season / update) but not a single city level. | Approximation pending the real gating model. | approximation |
| `florentine_zone.cost` | free | unsourced | none found | 2026-11-29 | No source states this value for this building. | New residential definition building. | approximation |
| `florentine_zone.buildTime` | 0 s | unsourced | none found | 2026-11-29 | No source states this value for this building. | Zones are usable as placed in the Game model. | approximation |
| `florentine_zone.footprint` | 2x2 | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings (2x2 footprint) | 2026-11-29 | — | — | verified |
| `florentine_zone.unlockLevel` | level 6 | unsourced | none found | 2026-11-29 | The roster gives an unlock requirement (Mayor's Pass season / update) but not a single city level. | Approximation pending the real gating model. | approximation |
| `art_nouveau_zone.cost` | free | unsourced | none found | 2026-11-29 | No source states this value for this building. | New residential definition building. | approximation |
| `art_nouveau_zone.buildTime` | 0 s | unsourced | none found | 2026-11-29 | No source states this value for this building. | Zones are usable as placed in the Game model. | approximation |
| `art_nouveau_zone.footprint` | 2x2 | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings (2x2 footprint) | 2026-11-29 | — | — | verified |
| `art_nouveau_zone.unlockLevel` | level 6 | unsourced | none found | 2026-11-29 | The roster gives an unlock requirement (Mayor's Pass season / update) but not a single city level. | Approximation pending the real gating model. | approximation |
| `parisian_zone.cost` | free | unsourced | none found | 2026-11-29 | No source states this value for this building. | Residential zones are placed without a Simoleon cost in the Game model. | approximation |
| `parisian_zone.buildTime` | 0 s | unsourced | none found | 2026-11-29 | No source states this value for this building. | Zones are usable as placed in the Game model. | approximation |
| `parisian_zone.footprint` | 2x2 | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings (2x2 footprint) | 2026-11-29 | — | — | verified |
| `parisian_zone.unlockLevel` | level 1 | unsourced | none found | 2026-11-29 | The real gate is a completed Airport, modelled by `unlockCondition`, not a city level. | Placeholder level so the structured condition does the gating. | approximation |
| `london_town_zone.cost` | free | unsourced | none found | 2026-11-29 | No source states this value for this building. | Residential zones are placed without a Simoleon cost in the Game model. | approximation |
| `london_town_zone.buildTime` | 0 s | unsourced | none found | 2026-11-29 | No source states this value for this building. | Zones are usable as placed in the Game model. | approximation |
| `london_town_zone.footprint` | 2x2 | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings (2x2 footprint) | 2026-11-29 | — | — | verified |
| `london_town_zone.unlockLevel` | level 1 | unsourced | none found | 2026-11-29 | The real gate is 3 completed Airport deliveries to London, modelled by `unlockCondition`, not a city level. | Placeholder level so the structured condition does the gating. | approximation |
| `tokyo_town_zone.cost` | free | unsourced | none found | 2026-11-29 | No source states this value for this building. | Residential zones are placed without a Simoleon cost in the Game model. | approximation |
| `tokyo_town_zone.buildTime` | 0 s | unsourced | none found | 2026-11-29 | No source states this value for this building. | Zones are usable as placed in the Game model. | approximation |
| `tokyo_town_zone.footprint` | 2x2 | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings (2x2 footprint) | 2026-11-29 | — | — | verified |
| `tokyo_town_zone.unlockLevel` | level 1 | unsourced | none found | 2026-11-29 | The real gate is 3 completed Airport deliveries to Tokyo, modelled by `unlockCondition`, not a city level. | Placeholder level so the structured condition does the gating. | approximation |
| `omega_zone.cost` | free | unsourced | none found | 2026-11-29 | No source states this value for this building. | Residential zones are placed without a Simoleon cost in the Game model. | approximation |
| `omega_zone.buildTime` | 0 s | unsourced | none found | 2026-11-29 | No source states this value for this building. | Zones are usable as placed in the Game model. | approximation |
| `omega_zone.footprint` | 2x2 | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings (2x2 footprint) | 2026-11-29 | — | — | verified |
| `omega_zone.unlockLevel` | level 30 | unsourced | none found | 2026-11-29 | The real gate is a completed NeoMall (which itself unlocks at level 30); the level mirrors the NeoMall gate approximately. | Approximation pending the real gating model. | approximation |
| `green_valley_zone.cost` | free | unsourced | none found | 2026-11-29 | No source states this value for this building. | Residential zones are placed without a Simoleon cost in the Game model. | approximation |
| `green_valley_zone.buildTime` | 0 s | unsourced | none found | 2026-11-29 | No source states this value for this building. | Zones are usable as placed in the Game model. | approximation |
| `green_valley_zone.footprint` | 2x2 | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings (2x2 footprint) | 2026-11-29 | — | — | verified |
| `green_valley_zone.unlockLevel` | level 1 | unsourced | none found | 2026-11-29 | The real gate is owning the Green Valley region, modelled by `unlockCondition`, not a city level. | Placeholder level so the structured condition does the gating. | approximation |
| `cactus_canyon_zone.cost` | free | unsourced | none found | 2026-11-29 | No source states this value for this building. | Residential zones are placed without a Simoleon cost in the Game model. | approximation |
| `cactus_canyon_zone.buildTime` | 0 s | unsourced | none found | 2026-11-29 | No source states this value for this building. | Zones are usable as placed in the Game model. | approximation |
| `cactus_canyon_zone.footprint` | 2x2 | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings (2x2 footprint) | 2026-11-29 | — | — | verified |
| `cactus_canyon_zone.unlockLevel` | level 1 | unsourced | none found | 2026-11-29 | The real gate is owning the Cactus Canyon region, modelled by `unlockCondition`, not a city level. | Placeholder level so the structured condition does the gating. | approximation |
| `sunny_isles_zone.cost` | free | unsourced | none found | 2026-11-29 | No source states this value for this building. | Residential zones are placed without a Simoleon cost in the Game model. | approximation |
| `sunny_isles_zone.buildTime` | 0 s | unsourced | none found | 2026-11-29 | No source states this value for this building. | Zones are usable as placed in the Game model. | approximation |
| `sunny_isles_zone.footprint` | 2x2 | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings (2x2 footprint) | 2026-11-29 | — | — | verified |
| `sunny_isles_zone.unlockLevel` | level 1 | unsourced | none found | 2026-11-29 | The real gate is owning the Sunny Isles region, modelled by `unlockCondition`, not a city level. | Placeholder level so the structured condition does the gating. | approximation |
| `frosty_fjords_zone.cost` | free | unsourced | none found | 2026-11-29 | No source states this value for this building. | Residential zones are placed without a Simoleon cost in the Game model. | approximation |
| `frosty_fjords_zone.buildTime` | 0 s | unsourced | none found | 2026-11-29 | No source states this value for this building. | Zones are usable as placed in the Game model. | approximation |
| `frosty_fjords_zone.footprint` | 2x2 | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings (2x2 footprint) | 2026-11-29 | — | — | verified |
| `frosty_fjords_zone.unlockLevel` | level 1 | unsourced | none found | 2026-11-29 | The real gate is owning the Frosty Fjords region, modelled by `unlockCondition`, not a city level. | Placeholder level so the structured condition does the gating. | approximation |
| `limestone_cliffs_zone.cost` | free | unsourced | none found | 2026-11-29 | No source states this value for this building. | Residential zones are placed without a Simoleon cost in the Game model. | approximation |
| `limestone_cliffs_zone.buildTime` | 0 s | unsourced | none found | 2026-11-29 | No source states this value for this building. | Zones are usable as placed in the Game model. | approximation |
| `limestone_cliffs_zone.footprint` | 2x2 | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings (2x2 footprint) | 2026-11-29 | — | — | verified |
| `limestone_cliffs_zone.unlockLevel` | level 1 | unsourced | none found | 2026-11-29 | The real gate is owning the Limestone Cliffs region, modelled by `unlockCondition`, not a city level. | Placeholder level so the structured condition does the gating. | approximation |
| `small_factory.cost` | free | sourced | https://scbuildit.hubsinfo.net/database/?ISubCateg=Factory and https://wikiwiki.jp/simcitybuild/工業 | 2026-11-29 | — | — | verified |
| `small_factory.buildTime` | 60 s | unsourced | none found | 2026-11-29 | No source states a build time for this building. | Placeholder pending in-game capture. | approximation |
| `small_factory.footprint` | 4x4 | unsourced | none found | 2026-11-29 | The supply pack gives pollution areas, not placement footprints. | Matches the previous factory placeholder size (TUNE). | approximation |
| `small_factory.unlockLevel` | level 1 | sourced | https://wikiwiki.jp/simcitybuild/工業 (starting factory) | 2026-11-29 | — | — | verified |
| `basic_factory.cost` | 500 coins | sourced | https://scbuildit.hubsinfo.net/database/?ISubCateg=Factory | 2026-11-29 | — | — | verified |
| `basic_factory.buildTime` | 60 s | unsourced | none found | 2026-11-29 | No source states a build time for this building. | Placeholder pending in-game capture. | approximation |
| `basic_factory.footprint` | 4x4 | unsourced | none found | 2026-11-29 | The supply pack gives pollution areas, not placement footprints. | Matches the previous factory placeholder size (TUNE). | approximation |
| `basic_factory.unlockLevel` | level 1, population 4_000 | unsourced | none found | 2026-11-29 | The real gate is population 4,000 (`unlockPopulation`), not a city level. | Placeholder level; the population gate carries the real requirement. | approximation |
| `mass_production_factory.cost` | 7000 coins | sourced | https://scbuildit.hubsinfo.net/database/?ISubCateg=Factory | 2026-11-29 | — | — | verified |
| `mass_production_factory.buildTime` | 60 s | unsourced | none found | 2026-11-29 | No source states a build time for this building. | Placeholder pending in-game capture. | approximation |
| `mass_production_factory.footprint` | 4x4 | unsourced | none found | 2026-11-29 | The supply pack gives pollution areas, not placement footprints. | Matches the previous factory placeholder size (TUNE). | approximation |
| `mass_production_factory.unlockLevel` | level 1, population 27_000 | unsourced | none found | 2026-11-29 | The real gate is population 27,000 (`unlockPopulation`), not a city level. | Placeholder level; the population gate carries the real requirement. | approximation |
| `high_tech_factory.cost` | 20000 coins | sourced | https://scbuildit.hubsinfo.net/database/?ISubCateg=Factory | 2026-11-29 | — | — | verified |
| `high_tech_factory.buildTime` | 60 s | unsourced | none found | 2026-11-29 | No source states a build time for this building. | Placeholder pending in-game capture. | approximation |
| `high_tech_factory.footprint` | 4x4 | unsourced | none found | 2026-11-29 | The supply pack gives pollution areas, not placement footprints. | Matches the previous factory placeholder size (TUNE). | approximation |
| `high_tech_factory.unlockLevel` | level 1, population 80_000 | unsourced | none found | 2026-11-29 | The real gate is population 80,000 (`unlockPopulation`), not a city level. | Placeholder level; the population gate carries the real requirement. | approximation |
| `nano_tech_factory.cost` | 50000 coins | sourced | https://scbuildit.hubsinfo.net/database/?ISubCateg=Factory | 2026-11-29 | — | — | verified |
| `nano_tech_factory.buildTime` | 60 s | unsourced | none found | 2026-11-29 | No source states a build time for this building. | Placeholder pending in-game capture. | approximation |
| `nano_tech_factory.footprint` | 4x4 | unsourced | none found | 2026-11-29 | The supply pack gives pollution areas, not placement footprints. | Matches the previous factory placeholder size (TUNE). | approximation |
| `nano_tech_factory.unlockLevel` | level 1, population 150_000 | unsourced | none found | 2026-11-29 | The real gate is population 150,000 (`unlockPopulation`), not a city level. | Placeholder level; the population gate carries the real requirement. | approximation |
| `green_factory.cost` | 15000 coins | unsourced | none found | 2026-11-29 | The regional factory rows are community_reference_unverified in the supply pack. | Community value kept pending in-game capture; regional currency question unresolved. | approximation |
| `green_factory.buildTime` | 60 s | unsourced | none found | 2026-11-29 | No source states a build time for this building. | Placeholder pending in-game capture. | approximation |
| `green_factory.footprint` | 4x4 | unsourced | none found | 2026-11-29 | The supply pack gives pollution areas, not placement footprints. | Matches the previous factory placeholder size (TUNE). | approximation |
| `green_factory.unlockLevel` | level 25 | sourced | https://wikiwiki.jp/simcitybuild/工業 (level 25 + region) | 2026-11-29 | — | — | verified |
| `oil_plant.cost` | 15000 coins | unsourced | none found | 2026-11-29 | The regional factory rows are community_reference_unverified in the supply pack. | Community value kept pending in-game capture; regional currency question unresolved. | approximation |
| `oil_plant.buildTime` | 60 s | unsourced | none found | 2026-11-29 | No source states a build time for this building. | Placeholder pending in-game capture. | approximation |
| `oil_plant.footprint` | 4x4 | unsourced | none found | 2026-11-29 | The supply pack gives pollution areas, not placement footprints. | Matches the previous factory placeholder size (TUNE). | approximation |
| `oil_plant.unlockLevel` | level 25 | sourced | https://wikiwiki.jp/simcitybuild/工業 (level 25 + region) | 2026-11-29 | — | — | verified |
| `mulberry_grove.cost` | 15000 coins | unsourced | none found | 2026-11-29 | The regional factory rows are community_reference_unverified in the supply pack. | Community value kept pending in-game capture; regional currency question unresolved. | approximation |
| `mulberry_grove.buildTime` | 60 s | unsourced | none found | 2026-11-29 | No source states a build time for this building. | Placeholder pending in-game capture. | approximation |
| `mulberry_grove.footprint` | 4x4 | unsourced | none found | 2026-11-29 | The supply pack gives pollution areas, not placement footprints. | Matches the previous factory placeholder size (TUNE). | approximation |
| `mulberry_grove.unlockLevel` | level 25 | sourced | https://wikiwiki.jp/simcitybuild/工業 (level 25 + region) | 2026-11-29 | — | — | verified |
| `coconut_farm.cost` | 15000 coins | unsourced | none found | 2026-11-29 | The regional factory rows are community_reference_unverified in the supply pack. | Community value kept pending in-game capture; regional currency question unresolved. | approximation |
| `coconut_farm.buildTime` | 60 s | unsourced | none found | 2026-11-29 | No source states a build time for this building. | Placeholder pending in-game capture. | approximation |
| `coconut_farm.footprint` | 4x4 | unsourced | none found | 2026-11-29 | The supply pack gives pollution areas, not placement footprints. | Matches the previous factory placeholder size (TUNE). | approximation |
| `coconut_farm.unlockLevel` | level 25 | sourced | https://wikiwiki.jp/simcitybuild/工業 (level 25 + region) | 2026-11-29 | — | — | verified |
| `fishery.cost` | 15000 coins | unsourced | none found | 2026-11-29 | The regional factory rows are community_reference_unverified in the supply pack. | Community value kept pending in-game capture; regional currency question unresolved. | approximation |
| `fishery.buildTime` | 60 s | unsourced | none found | 2026-11-29 | No source states a build time for this building. | Placeholder pending in-game capture. | approximation |
| `fishery.footprint` | 4x4 | unsourced | none found | 2026-11-29 | The supply pack gives pollution areas, not placement footprints. | Matches the previous factory placeholder size (TUNE). | approximation |
| `fishery.unlockLevel` | level 25 | sourced | https://wikiwiki.jp/simcitybuild/工業 (level 25 + region) | 2026-11-29 | — | — | verified |
| `building_supplies_store.cost` | 100 coins | unsourced | none found | 2026-11-29 | Shop prices are community_reference_unverified in the supply pack. | Community value kept pending in-game capture. | approximation |
| `building_supplies_store.buildTime` | 120 s | unsourced | none found | 2026-11-29 | No source states a build time for this building. | Placeholder pending in-game capture. | approximation |
| `building_supplies_store.footprint` | 2x2 | unsourced | none found | 2026-11-29 | The supply pack gives shop prices/unlocks, not placement footprints. | Matches the previous shop placeholder size (TUNE). | approximation |
| `building_supplies_store.unlockLevel` | level 1 | unsourced | none found | 2026-11-29 | Unlock levels are community_reference_unverified in the supply pack. | Community value kept pending in-game capture. | approximation |
| `gardening_supplies_store.cost` | 13_000 coins | unsourced | none found | 2026-11-29 | Shop prices are community_reference_unverified in the supply pack. | Community value kept pending in-game capture. | approximation |
| `gardening_supplies_store.buildTime` | 120 s | unsourced | none found | 2026-11-29 | No source states a build time for this building. | Placeholder pending in-game capture. | approximation |
| `gardening_supplies_store.footprint` | 2x2 | unsourced | none found | 2026-11-29 | The supply pack gives shop prices/unlocks, not placement footprints. | Matches the previous shop placeholder size (TUNE). | approximation |
| `gardening_supplies_store.unlockLevel` | level 14 | unsourced | none found | 2026-11-29 | Unlock levels are community_reference_unverified in the supply pack. | Community value kept pending in-game capture. | approximation |
| `donut_shop.cost` | 17_000 coins | unsourced | none found | 2026-11-29 | Shop prices are community_reference_unverified in the supply pack. | Community value kept pending in-game capture. | approximation |
| `donut_shop.buildTime` | 120 s | unsourced | none found | 2026-11-29 | No source states a build time for this building. | Placeholder pending in-game capture. | approximation |
| `donut_shop.footprint` | 2x2 | unsourced | none found | 2026-11-29 | The supply pack gives shop prices/unlocks, not placement footprints. | Matches the previous shop placeholder size (TUNE). | approximation |
| `donut_shop.unlockLevel` | level 18 | unsourced | none found | 2026-11-29 | Unlock levels are community_reference_unverified in the supply pack. | Community value kept pending in-game capture. | approximation |
| `fast_food_restaurant.cost` | 25_000 coins | unsourced | none found | 2026-11-29 | Shop prices are community_reference_unverified in the supply pack. | Community value kept pending in-game capture. | approximation |
| `fast_food_restaurant.buildTime` | 120 s | unsourced | none found | 2026-11-29 | No source states a build time for this building. | Placeholder pending in-game capture. | approximation |
| `fast_food_restaurant.footprint` | 2x2 | unsourced | none found | 2026-11-29 | The supply pack gives shop prices/unlocks, not placement footprints. | Matches the previous shop placeholder size (TUNE). | approximation |
| `fast_food_restaurant.unlockLevel` | level 25 | unsourced | none found | 2026-11-29 | Unlock levels are community_reference_unverified in the supply pack. | Community value kept pending in-game capture. | approximation |
| `home_appliances_store.cost` | 30_000 coins | unsourced | none found | 2026-11-29 | Shop prices are community_reference_unverified in the supply pack. | Community value kept pending in-game capture. | approximation |
| `home_appliances_store.buildTime` | 120 s | unsourced | none found | 2026-11-29 | No source states a build time for this building. | Placeholder pending in-game capture. | approximation |
| `home_appliances_store.footprint` | 2x2 | unsourced | none found | 2026-11-29 | The supply pack gives shop prices/unlocks, not placement footprints. | Matches the previous shop placeholder size (TUNE). | approximation |
| `home_appliances_store.unlockLevel` | level 29 | unsourced | none found | 2026-11-29 | Unlock levels are community_reference_unverified in the supply pack. | Community value kept pending in-game capture. | approximation |
| `sports_shop.cost` | 80_000 coins | unsourced | none found | 2026-11-29 | Shop prices are community_reference_unverified in the supply pack. | Community value kept pending in-game capture. | approximation |
| `sports_shop.buildTime` | 120 s | unsourced | none found | 2026-11-29 | No source states a build time for this building. | Placeholder pending in-game capture. | approximation |
| `sports_shop.footprint` | 2x2 | unsourced | none found | 2026-11-29 | The supply pack gives shop prices/unlocks, not placement footprints. | Matches the previous shop placeholder size (TUNE). | approximation |
| `sports_shop.unlockLevel` | level 35 | unsourced | none found | 2026-11-29 | Unlock levels are community_reference_unverified in the supply pack. | Community value kept pending in-game capture. | approximation |
| `toy_shop.cost` | 100_000 coins | unsourced | none found | 2026-11-29 | Shop prices are community_reference_unverified in the supply pack. | Community value kept pending in-game capture. | approximation |
| `toy_shop.buildTime` | 120 s | unsourced | none found | 2026-11-29 | No source states a build time for this building. | Placeholder pending in-game capture. | approximation |
| `toy_shop.footprint` | 2x2 | unsourced | none found | 2026-11-29 | The supply pack gives shop prices/unlocks, not placement footprints. | Matches the previous shop placeholder size (TUNE). | approximation |
| `toy_shop.unlockLevel` | level 40 | unsourced | none found | 2026-11-29 | Unlock levels are community_reference_unverified in the supply pack. | Community value kept pending in-game capture. | approximation |
| `bureau_of_restoration.cost` | 250_000 coins | unsourced | none found | 2026-11-29 | Shop prices are community_reference_unverified in the supply pack. | Community value kept pending in-game capture. | approximation |
| `bureau_of_restoration.buildTime` | 120 s | unsourced | none found | 2026-11-29 | No source states a build time for this building. | Placeholder pending in-game capture. | approximation |
| `bureau_of_restoration.footprint` | 2x2 | unsourced | none found | 2026-11-29 | The supply pack gives shop prices/unlocks, not placement footprints. | Matches the previous shop placeholder size (TUNE). | approximation |
| `bureau_of_restoration.unlockLevel` | level 45 | unsourced | none found | 2026-11-29 | Unlock levels are community_reference_unverified in the supply pack. | Community value kept pending in-game capture. | approximation |
| `country_store.cost` | 300_000 coins | unsourced | none found | 2026-11-29 | Shop prices are community_reference_unverified in the supply pack. | Community value kept pending in-game capture. | approximation |
| `country_store.buildTime` | 120 s | unsourced | none found | 2026-11-29 | No source states a build time for this building. | Placeholder pending in-game capture. | approximation |
| `country_store.footprint` | 2x2 | unsourced | none found | 2026-11-29 | The supply pack gives shop prices/unlocks, not placement footprints. | Matches the previous shop placeholder size (TUNE). | approximation |
| `country_store.unlockLevel` | level 50 | unsourced | none found | 2026-11-29 | Unlock levels are community_reference_unverified in the supply pack. | Community value kept pending in-game capture. | approximation |
| `dessert_shop.cost` | 350_000 coins | unsourced | none found | 2026-11-29 | Shop prices are community_reference_unverified in the supply pack. | Community value kept pending in-game capture. | approximation |
| `dessert_shop.buildTime` | 120 s | unsourced | none found | 2026-11-29 | No source states a build time for this building. | Placeholder pending in-game capture. | approximation |
| `dessert_shop.footprint` | 2x2 | unsourced | none found | 2026-11-29 | The supply pack gives shop prices/unlocks, not placement footprints. | Matches the previous shop placeholder size (TUNE). | approximation |
| `dessert_shop.unlockLevel` | level 55 | unsourced | none found | 2026-11-29 | Unlock levels are community_reference_unverified in the supply pack. | Community value kept pending in-game capture. | approximation |
| `eco_shop.cost` | 13_000 coins | unsourced | none found | 2026-11-29 | Shop prices are community_reference_unverified in the supply pack. | Community value kept pending in-game capture. | approximation |
| `eco_shop.buildTime` | 120 s | unsourced | none found | 2026-11-29 | No source states a build time for this building. | Placeholder pending in-game capture. | approximation |
| `eco_shop.footprint` | 2x2 | unsourced | none found | 2026-11-29 | The supply pack gives shop prices/unlocks, not placement footprints. | Matches the previous shop placeholder size (TUNE). | approximation |
| `eco_shop.unlockLevel` | level 25 | sourced | https://wikiwiki.jp/simcitybuild/ (level 25 + region) | 2026-11-29 | — | — | verified |
| `car_parts_store.cost` | 13_000 coins | unsourced | none found | 2026-11-29 | Shop prices are community_reference_unverified in the supply pack. | Community value kept pending in-game capture. | approximation |
| `car_parts_store.buildTime` | 120 s | unsourced | none found | 2026-11-29 | No source states a build time for this building. | Placeholder pending in-game capture. | approximation |
| `car_parts_store.footprint` | 2x2 | unsourced | none found | 2026-11-29 | The supply pack gives shop prices/unlocks, not placement footprints. | Matches the previous shop placeholder size (TUNE). | approximation |
| `car_parts_store.unlockLevel` | level 25 | sourced | https://wikiwiki.jp/simcitybuild/ (level 25 + region) | 2026-11-29 | — | — | verified |
| `silk_store.cost` | 13_000 coins | unsourced | none found | 2026-11-29 | Shop prices are community_reference_unverified in the supply pack. | Community value kept pending in-game capture. | approximation |
| `silk_store.buildTime` | 120 s | unsourced | none found | 2026-11-29 | No source states a build time for this building. | Placeholder pending in-game capture. | approximation |
| `silk_store.footprint` | 2x2 | unsourced | none found | 2026-11-29 | The supply pack gives shop prices/unlocks, not placement footprints. | Matches the previous shop placeholder size (TUNE). | approximation |
| `silk_store.unlockLevel` | level 25 | sourced | https://wikiwiki.jp/simcitybuild/ (level 25 + region) | 2026-11-29 | — | — | verified |
| `tropical_products_store.cost` | 13_000 coins | unsourced | none found | 2026-11-29 | Shop prices are community_reference_unverified in the supply pack. | Community value kept pending in-game capture. | approximation |
| `tropical_products_store.buildTime` | 120 s | unsourced | none found | 2026-11-29 | No source states a build time for this building. | Placeholder pending in-game capture. | approximation |
| `tropical_products_store.footprint` | 2x2 | unsourced | none found | 2026-11-29 | The supply pack gives shop prices/unlocks, not placement footprints. | Matches the previous shop placeholder size (TUNE). | approximation |
| `tropical_products_store.unlockLevel` | level 25 | sourced | https://wikiwiki.jp/simcitybuild/ (level 25 + region) | 2026-11-29 | — | — | verified |
| `fish_market.cost` | 13_000 coins | unsourced | none found | 2026-11-29 | Shop prices are community_reference_unverified in the supply pack. | Community value kept pending in-game capture. | approximation |
| `fish_market.buildTime` | 120 s | unsourced | none found | 2026-11-29 | No source states a build time for this building. | Placeholder pending in-game capture. | approximation |
| `fish_market.footprint` | 2x2 | unsourced | none found | 2026-11-29 | The supply pack gives shop prices/unlocks, not placement footprints. | Matches the previous shop placeholder size (TUNE). | approximation |
| `fish_market.unlockLevel` | level 25 | sourced | https://wikiwiki.jp/simcitybuild/ (level 25 + region) | 2026-11-29 | — | — | verified |
| `cottage.cost` | 100 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `cottage.buildTime` | 60 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `cottage.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `cottage.unlockLevel` | level 1 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `cottage.capacity` | 4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `small_house.cost` | 250 coins, 10 planks | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `small_house.buildTime` | 180 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `small_house.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `small_house.unlockLevel` | level 2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `small_house.capacity` | 8 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `townhouse.cost` | 600 coins, 20 planks, 10 bricks | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `townhouse.buildTime` | 600 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `townhouse.footprint` | 4x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `townhouse.unlockLevel` | level 4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `townhouse.capacity` | 16 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `apartment_block.cost` | 1_500 coins, 30 bricks, 20 metal | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `apartment_block.buildTime` | 1_800 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `apartment_block.footprint` | 4x4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `apartment_block.unlockLevel` | level 6 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `apartment_block.capacity` | 40 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `highrise.cost` | 3_500 coins, 60 bricks, 40 metal | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `highrise.buildTime` | 3_600 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `highrise.footprint` | 4x4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `highrise.unlockLevel` | level 9 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `highrise.capacity` | 90 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `farm.cost` | 150 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `farm.buildTime` | 120 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `farm.footprint` | 4x4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `farm.unlockLevel` | level 1 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `forestry_camp.cost` | 200 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `forestry_camp.buildTime` | 180 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `forestry_camp.footprint` | 4x4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `forestry_camp.unlockLevel` | level 1 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `quarry.cost` | 400 coins, 20 planks | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `quarry.buildTime` | 300 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `quarry.footprint` | 4x4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `quarry.unlockLevel` | level 3 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `iron_mine.cost` | 800 coins, 30 planks | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `iron_mine.buildTime` | 420 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `iron_mine.footprint` | 4x4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `iron_mine.unlockLevel` | level 5 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `metal_factory.cost` | 300 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `metal_factory.buildTime` | 60 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `metal_factory.footprint` | 4x4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `metal_factory.unlockLevel` | level 1 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `wood_factory.cost` | 300 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `wood_factory.buildTime` | 60 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `wood_factory.footprint` | 4x4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `wood_factory.unlockLevel` | level 1 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `plastic_factory.cost` | 600 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `plastic_factory.buildTime` | 60 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `plastic_factory.footprint` | 4x4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `plastic_factory.unlockLevel` | level 3 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `seed_factory.cost` | 800 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `seed_factory.buildTime` | 60 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `seed_factory.footprint` | 4x4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `seed_factory.unlockLevel` | level 4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `mineral_factory.cost` | 1_200 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `mineral_factory.buildTime` | 60 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `mineral_factory.footprint` | 4x4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `mineral_factory.unlockLevel` | level 6 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `chemical_factory.cost` | 2_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `chemical_factory.buildTime` | 60 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `chemical_factory.footprint` | 4x4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `chemical_factory.unlockLevel` | level 9 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `lumber_mill.cost` | 500 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `lumber_mill.buildTime` | 480 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `lumber_mill.footprint` | 4x4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `lumber_mill.unlockLevel` | level 3 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `brickworks.cost` | 800 coins, 20 planks | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `brickworks.buildTime` | 720 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `brickworks.footprint` | 4x4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `brickworks.unlockLevel` | level 5 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `factory.cost` | 1_500 coins, 40 planks, 20 metal | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `factory.buildTime` | 900 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `factory.footprint` | 6x4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `factory.unlockLevel` | level 7 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `general_store.cost` | 300 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `general_store.buildTime` | 240 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `general_store.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `general_store.unlockLevel` | level 2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `grocery.cost` | 500 coins, 10 planks | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `grocery.buildTime` | 300 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `grocery.footprint` | 4x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `grocery.unlockLevel` | level 3 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `cafe.cost` | 400 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `cafe.buildTime` | 240 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `cafe.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `cafe.unlockLevel` | level 4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `market_square.cost` | 1_100 coins, 20 planks | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `market_square.buildTime` | 480 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `market_square.footprint` | 4x4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `market_square.unlockLevel` | level 5 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `bank.cost` | 1_200 coins, 20 bricks | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `bank.buildTime` | 600 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `bank.footprint` | 4x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `bank.unlockLevel` | level 8 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `mall.cost` | 3_000 coins, 50 bricks, 30 metal | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `mall.buildTime` | 1_200 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `mall.footprint` | 6x4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `mall.unlockLevel` | level 11 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `hardware_store.cost` | 2_500 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `hardware_store.buildTime` | 120 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `hardware_store.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `hardware_store.unlockLevel` | level 4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `farmers_market.cost` | 5_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `farmers_market.buildTime` | 120 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `farmers_market.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `farmers_market.unlockLevel` | level 8 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `fashion_store.cost` | 22_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `fashion_store.buildTime` | 120 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `fashion_store.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `fashion_store.unlockLevel` | level 19 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `bakery.cost` | 1_800 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `bakery.buildTime` | 300 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `bakery.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `bakery.unlockLevel` | level 11 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `electronics_store.cost` | 3_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `electronics_store.buildTime` | 420 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `electronics_store.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `electronics_store.unlockLevel` | level 13 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `furniture_store.cost` | 8_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `furniture_store.buildTime` | 120 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `furniture_store.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `furniture_store.unlockLevel` | level 10 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `clay_factory.cost` | 500 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `clay_factory.buildTime` | 90 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `clay_factory.footprint` | 4x4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `clay_factory.unlockLevel` | level 3 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `sand_factory.cost` | 600 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `sand_factory.buildTime` | 110 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `sand_factory.footprint` | 4x4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `sand_factory.unlockLevel` | level 5 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `cotton_factory.cost` | 800 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `cotton_factory.buildTime` | 130 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `cotton_factory.footprint` | 4x4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `cotton_factory.unlockLevel` | level 7 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `copper_factory.cost` | 1_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `copper_factory.buildTime` | 140 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `copper_factory.footprint` | 4x4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `copper_factory.unlockLevel` | level 8 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `rubber_factory.cost` | 1_300 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `rubber_factory.buildTime` | 160 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `rubber_factory.footprint` | 4x4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `rubber_factory.unlockLevel` | level 10 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `grain_factory.cost` | 1_600 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `grain_factory.buildTime` | 180 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `grain_factory.footprint` | 4x4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `grain_factory.unlockLevel` | level 12 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `sugar_factory.cost` | 1_900 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `sugar_factory.buildTime` | 200 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `sugar_factory.footprint` | 4x4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `sugar_factory.unlockLevel` | level 14 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `salt_factory.cost` | 2_200 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `salt_factory.buildTime` | 220 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `salt_factory.footprint` | 4x4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `salt_factory.unlockLevel` | level 16 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `resin_factory.cost` | 2_600 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `resin_factory.buildTime` | 240 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `resin_factory.footprint` | 4x4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `resin_factory.unlockLevel` | level 18 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `silica_factory.cost` | 3_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `silica_factory.buildTime` | 260 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `silica_factory.footprint` | 4x4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `silica_factory.unlockLevel` | level 20 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `fiber_factory.cost` | 3_400 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `fiber_factory.buildTime` | 280 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `fiber_factory.footprint` | 4x4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `fiber_factory.unlockLevel` | level 22 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `dye_factory.cost` | 3_800 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `dye_factory.buildTime` | 300 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `dye_factory.footprint` | 4x4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `dye_factory.unlockLevel` | level 24 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `pottery_studio.cost` | 1_200 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `pottery_studio.buildTime` | 240 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `pottery_studio.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `pottery_studio.unlockLevel` | level 8 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `glassworks.cost` | 1_500 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `glassworks.buildTime` | 270 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `glassworks.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `glassworks.unlockLevel` | level 9 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `textile_shop.cost` | 1_800 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `textile_shop.buildTime` | 300 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `textile_shop.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `textile_shop.unlockLevel` | level 10 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `wire_shop.cost` | 2_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `wire_shop.buildTime` | 300 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `wire_shop.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `wire_shop.unlockLevel` | level 11 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `tire_shop.cost` | 2_200 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `tire_shop.buildTime` | 330 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `tire_shop.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `tire_shop.unlockLevel` | level 12 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `tailor.cost` | 2_500 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `tailor.buildTime` | 360 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `tailor.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `tailor.unlockLevel` | level 13 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `pasta_house.cost` | 2_600 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `pasta_house.buildTime` | 360 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `pasta_house.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `pasta_house.unlockLevel` | level 14 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `garden_center.cost` | 2_800 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `garden_center.buildTime` | 390 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `garden_center.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `garden_center.unlockLevel` | level 15 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `candy_shop.cost` | 3_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `candy_shop.buildTime` | 390 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `candy_shop.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `candy_shop.unlockLevel` | level 16 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `soap_shop.cost` | 3_200 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `soap_shop.buildTime` | 420 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `soap_shop.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `soap_shop.unlockLevel` | level 17 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `deli.cost` | 3_400 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `deli.buildTime` | 420 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `deli.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `deli.unlockLevel` | level 18 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `sports_store.cost` | 3_600 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `sports_store.buildTime` | 450 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `sports_store.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `sports_store.unlockLevel` | level 19 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `appliance_store.cost` | 4_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `appliance_store.buildTime` | 480 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `appliance_store.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `appliance_store.unlockLevel` | level 21 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `lighting_store.cost` | 4_300 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `lighting_store.buildTime` | 510 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `lighting_store.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `lighting_store.unlockLevel` | level 22 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `pharmacy.cost` | 4_600 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `pharmacy.buildTime` | 540 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `pharmacy.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `pharmacy.unlockLevel` | level 23 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `bookshop.cost` | 5_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `bookshop.buildTime` | 540 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `bookshop.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `bookshop.unlockLevel` | level 24 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `paint_shop.cost` | 5_500 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `paint_shop.buildTime` | 570 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `paint_shop.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `paint_shop.unlockLevel` | level 26 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `toy_store.cost` | 6_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `toy_store.buildTime` | 600 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `toy_store.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `toy_store.unlockLevel` | level 27 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `jewelry_store.cost` | 6_500 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `jewelry_store.buildTime` | 630 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `jewelry_store.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `jewelry_store.unlockLevel` | level 28 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `tool_depot.cost` | 7_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `tool_depot.buildTime` | 660 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `tool_depot.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `tool_depot.unlockLevel` | level 30 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `trade_depot.cost` | 1_500 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `trade_depot.buildTime` | 300 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `trade_depot.footprint` | 4x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `trade_depot.unlockLevel` | level 1, population 8_000 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `global_trade_hq.cost` | 4_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `global_trade_hq.buildTime` | 900 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `global_trade_hq.footprint` | 4x4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `global_trade_hq.unlockLevel` | level 1, population 10_000 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `green_valley_export_hq.cost` | 5_000 coins | unsourced | none found | 2026-11-29 | No source states this value for this building. | Export HQ placeholder pending in-game capture; region_owned gate not expressed in this column. | approximation |
| `green_valley_export_hq.buildTime` | 300 s | unsourced | none found | 2026-11-29 | No source states this value for this building. | Export HQ placeholder pending in-game capture; region_owned gate not expressed in this column. | approximation |
| `green_valley_export_hq.footprint` | 3x2 | unsourced | none found | 2026-11-29 | No source states this value for this building. | Export HQ placeholder pending in-game capture; region_owned gate not expressed in this column. | approximation |
| `green_valley_export_hq.unlockLevel` | level 1 | unsourced | none found | 2026-11-29 | No source states this value for this building. | Export HQ placeholder pending in-game capture; region_owned gate not expressed in this column. | approximation |
| `cactus_canyon_export_hq.cost` | 5_000 coins | unsourced | none found | 2026-11-29 | No source states this value for this building. | Export HQ placeholder pending in-game capture; region_owned gate not expressed in this column. | approximation |
| `cactus_canyon_export_hq.buildTime` | 300 s | unsourced | none found | 2026-11-29 | No source states this value for this building. | Export HQ placeholder pending in-game capture; region_owned gate not expressed in this column. | approximation |
| `cactus_canyon_export_hq.footprint` | 3x2 | unsourced | none found | 2026-11-29 | No source states this value for this building. | Export HQ placeholder pending in-game capture; region_owned gate not expressed in this column. | approximation |
| `cactus_canyon_export_hq.unlockLevel` | level 1 | unsourced | none found | 2026-11-29 | No source states this value for this building. | Export HQ placeholder pending in-game capture; region_owned gate not expressed in this column. | approximation |
| `limestone_cliffs_export_hq.cost` | 5_000 coins | unsourced | none found | 2026-11-29 | No source states this value for this building. | Export HQ placeholder pending in-game capture; region_owned gate not expressed in this column. | approximation |
| `limestone_cliffs_export_hq.buildTime` | 300 s | unsourced | none found | 2026-11-29 | No source states this value for this building. | Export HQ placeholder pending in-game capture; region_owned gate not expressed in this column. | approximation |
| `limestone_cliffs_export_hq.footprint` | 3x2 | unsourced | none found | 2026-11-29 | No source states this value for this building. | Export HQ placeholder pending in-game capture; region_owned gate not expressed in this column. | approximation |
| `limestone_cliffs_export_hq.unlockLevel` | level 1 | unsourced | none found | 2026-11-29 | No source states this value for this building. | Export HQ placeholder pending in-game capture; region_owned gate not expressed in this column. | approximation |
| `frosty_fjords_export_hq.cost` | 5_000 coins | unsourced | none found | 2026-11-29 | No source states this value for this building. | Export HQ placeholder pending in-game capture; region_owned gate not expressed in this column. | approximation |
| `frosty_fjords_export_hq.buildTime` | 300 s | unsourced | none found | 2026-11-29 | No source states this value for this building. | Export HQ placeholder pending in-game capture; region_owned gate not expressed in this column. | approximation |
| `frosty_fjords_export_hq.footprint` | 3x2 | unsourced | none found | 2026-11-29 | No source states this value for this building. | Export HQ placeholder pending in-game capture; region_owned gate not expressed in this column. | approximation |
| `frosty_fjords_export_hq.unlockLevel` | level 1 | unsourced | none found | 2026-11-29 | No source states this value for this building. | Export HQ placeholder pending in-game capture; region_owned gate not expressed in this column. | approximation |
| `sunny_isles_export_hq.cost` | 5_000 coins | unsourced | none found | 2026-11-29 | No source states this value for this building. | Export HQ placeholder pending in-game capture; region_owned gate not expressed in this column. | approximation |
| `sunny_isles_export_hq.buildTime` | 300 s | unsourced | none found | 2026-11-29 | No source states this value for this building. | Export HQ placeholder pending in-game capture; region_owned gate not expressed in this column. | approximation |
| `sunny_isles_export_hq.footprint` | 3x2 | unsourced | none found | 2026-11-29 | No source states this value for this building. | Export HQ placeholder pending in-game capture; region_owned gate not expressed in this column. | approximation |
| `sunny_isles_export_hq.unlockLevel` | level 1 | unsourced | none found | 2026-11-29 | No source states this value for this building. | Export HQ placeholder pending in-game capture; region_owned gate not expressed in this column. | approximation |
| `cargo_dock.cost` | 2_500 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `cargo_dock.buildTime` | 600 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `cargo_dock.footprint` | 4x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `cargo_dock.unlockLevel` | level 8 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `wind_turbine.cost` | 400 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `wind_turbine.buildTime` | 180 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `wind_turbine.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `wind_turbine.unlockLevel` | level 2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `power_plant.cost` | 1_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `power_plant.buildTime` | 600 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `power_plant.footprint` | 4x4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `power_plant.unlockLevel` | level 2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `solar_farm.cost` | 1_200 coins, 20 planks | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `solar_farm.buildTime` | 600 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `solar_farm.footprint` | 4x4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `solar_farm.unlockLevel` | level 6 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `water_tower.cost` | 500 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `water_tower.buildTime` | 300 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `water_tower.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `water_tower.unlockLevel` | level 2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `water_pump.cost` | 900 coins, 20 planks | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `water_pump.buildTime` | 420 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `water_pump.footprint` | 4x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `water_pump.unlockLevel` | level 5 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `sewage_outlet.cost` | 600 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `sewage_outlet.buildTime` | 300 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `sewage_outlet.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `sewage_outlet.unlockLevel` | level 3 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `sewage_outlet.capacity` | 40 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `sewage_plant.cost` | 2_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `sewage_plant.buildTime` | 900 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `sewage_plant.footprint` | 4x4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `sewage_plant.unlockLevel` | level 9 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `sewage_plant.capacity` | 160 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `garbage_dump.cost` | 700 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `garbage_dump.buildTime` | 300 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `garbage_dump.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `garbage_dump.unlockLevel` | level 3 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `garbage_dump.capacity` | 40 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `recycling_center.cost` | 2_200 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `recycling_center.buildTime` | 900 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `recycling_center.footprint` | 4x4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `recycling_center.unlockLevel` | level 10 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `recycling_center.capacity` | 160 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `septic_tank.cost` | 300 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `septic_tank.buildTime` | 120 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `septic_tank.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `septic_tank.unlockLevel` | level 2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `septic_tank.capacity` | 12 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `compost_site.cost` | 350 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `compost_site.buildTime` | 120 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `compost_site.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `compost_site.unlockLevel` | level 2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `compost_site.capacity` | 12 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `water_works.cost` | 2_400 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `water_works.buildTime` | 900 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `water_works.footprint` | 4x4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `water_works.unlockLevel` | level 11 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `bus_stop.cost` | 500 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `bus_stop.buildTime` | 180 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `bus_stop.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `bus_stop.unlockLevel` | level 4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `bus_stop.capacity` | 30 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `streetcar_stop.cost` | 800 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `streetcar_stop.buildTime` | 120 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `streetcar_stop.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `streetcar_stop.unlockLevel` | level 8 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `streetcar_track.cost` | 60 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `streetcar_track.buildTime` | 0 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `streetcar_track.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `streetcar_track.unlockLevel` | level 8 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `train_track.cost` | 100 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `train_track.buildTime` | 0 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `train_track.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `train_track.unlockLevel` | level 12 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `train_station.cost` | 3_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `train_station.buildTime` | 1_200 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `train_station.footprint` | 4x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `train_station.unlockLevel` | level 12 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `train_station.capacity` | 150 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `fire_station.cost` | 900 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `fire_station.buildTime` | 600 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `fire_station.footprint` | 4x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `fire_station.unlockLevel` | level 5 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `fire_station.capacity` | 30 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `police_station.cost` | 1_200 coins, 10 bricks | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `police_station.buildTime` | 600 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `police_station.footprint` | 4x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `police_station.unlockLevel` | level 6 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `police_station.capacity` | 30 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `clinic.cost` | 1_000 coins, 20 bricks | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `clinic.buildTime` | 600 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `clinic.footprint` | 4x4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `clinic.unlockLevel` | level 7 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `clinic.capacity` | 40 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `school.cost` | 1_500 coins, 30 bricks, 10 planks | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `school.buildTime` | 900 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `school.footprint` | 4x4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `school.unlockLevel` | level 8 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `school.capacity` | 40 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `fire_post.cost` | 450 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `fire_post.buildTime` | 240 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `fire_post.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `fire_post.unlockLevel` | level 3 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `fire_post.capacity` | 12 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `fire_hq.cost` | 2_600 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `fire_hq.buildTime` | 1_200 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `fire_hq.footprint` | 4x4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `fire_hq.unlockLevel` | level 10 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `fire_hq.capacity` | 120 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `police_kiosk.cost` | 500 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `police_kiosk.buildTime` | 240 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `police_kiosk.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `police_kiosk.unlockLevel` | level 3 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `police_kiosk.capacity` | 12 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `police_hq.cost` | 3_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `police_hq.buildTime` | 1_200 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `police_hq.footprint` | 4x4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `police_hq.unlockLevel` | level 11 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `police_hq.capacity` | 120 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `first_aid_post.cost` | 450 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `first_aid_post.buildTime` | 240 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `first_aid_post.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `first_aid_post.unlockLevel` | level 3 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `first_aid_post.capacity` | 12 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `hospital.cost` | 3_200 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `hospital.buildTime` | 1_500 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `hospital.footprint` | 4x4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `hospital.unlockLevel` | level 11 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `hospital.capacity` | 140 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `kindergarten.cost` | 600 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `kindergarten.buildTime` | 300 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `kindergarten.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `kindergarten.unlockLevel` | level 4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `kindergarten.capacity` | 12 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `college.cost` | 3_500 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `college.buildTime` | 1_500 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `college.footprint` | 4x4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `college.unlockLevel` | level 12 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `college.capacity` | 140 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `city_hall.cost` | free | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `city_hall.buildTime` | 0 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `city_hall.footprint` | 4x4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `city_hall.unlockLevel` | level 1 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `vu_tower.cost` | 40_000 coins | sourced | https://simcity-buildit.fandom.com/wiki/Vu_Tower (Cost 40,000 Simoleons) | 2026-11-28 | — | — | verified |
| `vu_tower.buildTime` | 43_200 s | sourced | https://simcity-buildit.fandom.com/wiki/Vu_Tower (Build time 12 hours (43,200 s)) | 2026-11-28 | — | — | verified |
| `vu_tower.footprint` | 3x3 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `vu_tower.unlockLevel` | level 1, population 90_000 | sourced | https://simcity-buildit.fandom.com/wiki/Vu_Tower (Unlock at population 90,000) | 2026-11-28 | — | — | verified |
| `meteorology_center.cost` | free | sourced | https://www.ea.com/games/simcity/simcity-buildit/news/metorology-center ("free to build") | 2026-11-29 | — | Changed from 6_000 coins; EA confirms the Meteorology Center is free to build. | verified |
| `meteorology_center.buildTime` | 1_800 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `meteorology_center.footprint` | 3x3 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `meteorology_center.unlockLevel` | level 7, max 1 per city | sourced | https://www.ea.com/games/simcity/simcity-buildit/news/metorology-center ("minimum level is Level 7", "one Meteorology Center in each Region, including your Capital City") | 2026-11-29 | — | Changed from level 12; one-per-Region maps to `maxPerCity: 1` because each Region is a separate city. | verified |
| `epic_department.cost` | free | sourced | https://help.ea.com/en/articles/simcity/simcity-buildit/epic-projects/ ("free to build") | 2026-11-29 | — | New building added by the Epic Projects rebuild; EA confirms the Department is free to build. | verified |
| `epic_department.buildTime` | 60 s | unsourced | none found | 2026-11-29 | No source states a build time for the Department of Epic Projects. | UNSOURCED placeholder. | approximation |
| `epic_department.footprint` | 2x2 | unsourced | none found | 2026-11-29 | No source states the Department's footprint. | UNSOURCED placeholder. | approximation |
| `epic_department.unlockLevel` | level 16 | sourced | https://simcity-buildit.fandom.com/wiki/Epic_Projects ("The Department is unlocked at level 16") | 2026-11-29 | — | — | verified |
| `maxis_manor.cost` | free at placement (SimCash via `performMaxisManorAction`) | unsourced | none found | 2026-11-28 | No source states this value for this building. | Placeable Manor added by the BuildIt parity patch; placement itself costs nothing. | approximation |
| `maxis_manor.buildTime` | 0 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | UNSOURCED placeholder. | approximation |
| `maxis_manor.footprint` | 2x2 | unsourced | https://simcitybuildit.wiki.fc2.com/wiki/%4Daxis%E9%82%B8 (single community source) | 2026-11-28 | Single source only, not cross-checked. | Matches `MAXIS_MANOR_FOOTPRINT`. | approximation |
| `maxis_manor.unlockLevel` | level 22 | unsourced | https://simcitybuildit.wiki.fc2.com/wiki/%4Daxis%E9%82%B8 (single community source) | 2026-11-28 | Single source only, not cross-checked. | Matches `MAXIS_MANOR_UNLOCK_LEVEL`. | approximation |
| `control_hub.cost` | 20_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `control_hub.buildTime` | 2_400 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `control_hub.footprint` | 4x4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `control_hub.unlockLevel` | level 30 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `control_hub.capacity` | 60 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `omega_pod.cost` | 12_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `omega_pod.buildTime` | 600 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `omega_pod.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `omega_pod.unlockLevel` | level 30 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `omega_pod.capacity` | 60 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `omega_loft.cost` | 30_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `omega_loft.buildTime` | 1_800 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `omega_loft.footprint` | 4x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `omega_loft.unlockLevel` | level 30 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `omega_loft.capacity` | 140 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `omega_spire.cost` | 80_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `omega_spire.buildTime` | 3_600 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `omega_spire.footprint` | 4x4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `omega_spire.unlockLevel` | level 30 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `omega_spire.capacity` | 320 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `omega_lab.cost` | 50_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `omega_lab.buildTime` | 3_600 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `omega_lab.footprint` | 3x3 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `omega_lab.unlockLevel` | level 30 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `omega_research_center.cost` | 60_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `omega_research_center.buildTime` | 3_600 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `omega_research_center.footprint` | 3x3 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `omega_research_center.unlockLevel` | level 30 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `neomall.cost` | 80_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `neomall.buildTime` | 3_600 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `neomall.footprint` | 4x3 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `neomall.unlockLevel` | level 30 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `neobank.cost` | 70_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `neobank.buildTime` | 3_600 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `neobank.footprint` | 3x3 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `neobank.unlockLevel` | level 30 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `neostorage.cost` | 60_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `neostorage.buildTime` | 3_600 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `neostorage.footprint` | 4x4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `neostorage.unlockLevel` | level 30 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `neostorage.capacity` | 500 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `park.cost` | 200 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `park.buildTime` | 120 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `park.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `park.unlockLevel` | level 2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `playground.cost` | 350 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `playground.buildTime` | 180 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `playground.footprint` | 4x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `playground.unlockLevel` | level 3 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `plaza.cost` | 1_100 coins, 20 planks | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `plaza.buildTime` | 480 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `plaza.footprint` | 4x4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `plaza.unlockLevel` | level 5 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `water.cost` | 600 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `water.buildTime` | 120 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `water.footprint` | 4x4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `water.unlockLevel` | level 3 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `canal.cost` | 400 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `canal.buildTime` | 90 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `canal.footprint` | 6x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `canal.unlockLevel` | level 4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `bridge.cost` | 700 coins, 10 planks | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `bridge.buildTime` | 150 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `bridge.footprint` | 4x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `bridge.unlockLevel` | level 4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `sports_field.cost` | 1_400 coins, 30 planks | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `sports_field.buildTime` | 600 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `sports_field.footprint` | 6x4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `sports_field.unlockLevel` | level 6 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `lake_park.cost` | 2_500 coins, 40 planks | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `lake_park.buildTime` | 900 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `lake_park.footprint` | 6x6 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `lake_park.unlockLevel` | level 9 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `warehouse.cost` | 600 coins, 30 planks | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `warehouse.buildTime` | 480 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `warehouse.footprint` | 4x4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `warehouse.unlockLevel` | level 3 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `warehouse.capacity` | 100 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_flower_garden.cost` | 300 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_flower_garden.buildTime` | 120 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_flower_garden.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_flower_garden.unlockLevel` | level 2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_fountain_park.cost` | 1_200 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_fountain_park.buildTime` | 480 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_fountain_park.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_fountain_park.unlockLevel` | level 6 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_library.cost` | 2_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_library.buildTime` | 900 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_library.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_library.unlockLevel` | level 8 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_university.cost` | 6_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_university.buildTime` | 3_600 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_university.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_university.unlockLevel` | level 14 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_cinema.cost` | 3_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_cinema.buildTime` | 1_200 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_cinema.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_cinema.unlockLevel` | level 10 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_stadium.cost` | 12_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_stadium.buildTime` | 5_400 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_stadium.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_stadium.unlockLevel` | level 18 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_casino.cost` | 20_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_casino.buildTime` | 7_200 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_casino.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_casino.unlockLevel` | level 20 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_statue.cost` | 8_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_statue.buildTime` | 3_600 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_statue.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_statue.unlockLevel` | level 12 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_monument.cost` | 30_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_monument.buildTime` | 10_800 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_monument.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_monument.unlockLevel` | level 22 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_bus_depot.cost` | 2_500 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_bus_depot.buildTime` | 900 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_bus_depot.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_bus_depot.unlockLevel` | level 9 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_subway.cost` | 9_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_subway.buildTime` | 3_600 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_subway.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_subway.unlockLevel` | level 16 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_playground.cost` | 500 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_playground.buildTime` | 180 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_playground.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_playground.unlockLevel` | level 3 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_city_square.cost` | 1_800 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_city_square.buildTime` | 600 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_city_square.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_city_square.unlockLevel` | level 7 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_botanic_garden.cost` | 3_500 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_botanic_garden.buildTime` | 1_200 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_botanic_garden.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_botanic_garden.unlockLevel` | level 11 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_zen_park.cost` | 6_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_zen_park.buildTime` | 2_400 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_zen_park.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_zen_park.unlockLevel` | level 15 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_primary_academy.cost` | 2_200 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_primary_academy.buildTime` | 900 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_primary_academy.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_primary_academy.unlockLevel` | level 9 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_art_school.cost` | 3_800 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_art_school.buildTime` | 1_800 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_art_school.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_art_school.unlockLevel` | level 12 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_science_museum.cost` | 5_500 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_science_museum.buildTime` | 2_700 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_science_museum.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_science_museum.unlockLevel` | level 15 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_research_lab.cost` | 9_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_research_lab.buildTime` | 4_500 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_research_lab.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_research_lab.unlockLevel` | level 19 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_arcade.cost` | 2_600 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_arcade.buildTime` | 900 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_arcade.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_arcade.unlockLevel` | level 11 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_theater.cost` | 4_500 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_theater.buildTime` | 1_800 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_theater.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_theater.unlockLevel` | level 13 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_amusement_park.cost` | 9_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_amusement_park.buildTime` | 3_600 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_amusement_park.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_amusement_park.unlockLevel` | level 17 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_concert_hall.cost` | 15_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_concert_hall.buildTime` | 6_000 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_concert_hall.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_concert_hall.unlockLevel` | level 20 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_lottery_kiosk.cost` | 6_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_lottery_kiosk.buildTime` | 1_800 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_lottery_kiosk.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_lottery_kiosk.unlockLevel` | level 18 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_card_club.cost` | 10_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_card_club.buildTime` | 3_600 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_card_club.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_card_club.unlockLevel` | level 19 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_racetrack.cost` | 18_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_racetrack.buildTime` | 5_400 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_racetrack.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_racetrack.unlockLevel` | level 21 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_slot_hall.cost` | 24_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_slot_hall.buildTime` | 7_200 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_slot_hall.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_slot_hall.unlockLevel` | level 22 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_grand_casino.cost` | 40_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_grand_casino.buildTime` | 10_800 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_grand_casino.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_grand_casino.unlockLevel` | level 24 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_clock_tower.cost` | 5_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_clock_tower.buildTime` | 2_400 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_clock_tower.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_clock_tower.unlockLevel` | level 11 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_obelisk.cost` | 12_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_obelisk.buildTime` | 5_400 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_obelisk.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_obelisk.unlockLevel` | level 15 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_grand_arch.cost` | 22_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_grand_arch.buildTime` | 8_100 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_grand_arch.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_grand_arch.unlockLevel` | level 20 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_sky_tower.cost` | 40_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_sky_tower.buildTime` | 12_600 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_sky_tower.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_sky_tower.unlockLevel` | level 24 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_taxi_stand.cost` | 1_500 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_taxi_stand.buildTime` | 600 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_taxi_stand.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_taxi_stand.unlockLevel` | level 8 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_tram_stop.cost` | 4_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_tram_stop.buildTime` | 1_800 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_tram_stop.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_tram_stop.unlockLevel` | level 12 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_rail_station.cost` | 14_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_rail_station.buildTime` | 5_400 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_rail_station.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_rail_station.unlockLevel` | level 18 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_air_terminal.cost` | 28_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_air_terminal.buildTime` | 9_000 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_air_terminal.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_air_terminal.unlockLevel` | level 23 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_dawn_shrine.cost` | 1_500 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_dawn_shrine.buildTime` | 600 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_dawn_shrine.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_dawn_shrine.unlockLevel` | level 6 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_dawn_temple.cost` | 6_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_dawn_temple.buildTime` | 2_400 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_dawn_temple.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_dawn_temple.unlockLevel` | level 12 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_lotus_shrine.cost` | 1_700 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_lotus_shrine.buildTime` | 600 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_lotus_shrine.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_lotus_shrine.unlockLevel` | level 7 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_lotus_temple.cost` | 6_500 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_lotus_temple.buildTime` | 2_400 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_lotus_temple.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_lotus_temple.unlockLevel` | level 13 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_star_shrine.cost` | 1_900 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_star_shrine.buildTime` | 600 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_star_shrine.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_star_shrine.unlockLevel` | level 8 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_star_temple.cost` | 7_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_star_temple.buildTime` | 2_400 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_star_temple.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_star_temple.unlockLevel` | level 14 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_stone_shrine.cost` | 2_100 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_stone_shrine.buildTime` | 600 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_stone_shrine.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_stone_shrine.unlockLevel` | level 9 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_stone_temple.cost` | 7_500 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_stone_temple.buildTime` | 2_400 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_stone_temple.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_stone_temple.unlockLevel` | level 15 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_tide_shrine.cost` | 2_300 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_tide_shrine.buildTime` | 600 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_tide_shrine.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_tide_shrine.unlockLevel` | level 10 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_tide_temple.cost` | 8_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_tide_temple.buildTime` | 2_400 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_tide_temple.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_tide_temple.unlockLevel` | level 16 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_grove_shrine.cost` | 2_500 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_grove_shrine.buildTime` | 600 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_grove_shrine.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_grove_shrine.unlockLevel` | level 11 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_grove_temple.cost` | 8_500 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_grove_temple.buildTime` | 2_400 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_grove_temple.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_grove_temple.unlockLevel` | level 17 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_ember_shrine.cost` | 2_700 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_ember_shrine.buildTime` | 600 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_ember_shrine.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_ember_shrine.unlockLevel` | level 12 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_ember_temple.cost` | 9_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_ember_temple.buildTime` | 2_400 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_ember_temple.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_ember_temple.unlockLevel` | level 18 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_hot_forest_cafe.cost` | 3_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_hot_forest_cafe.buildTime` | 1_200 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_hot_forest_cafe.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_hot_forest_cafe.unlockLevel` | level 10 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_hot_desert_bazaar.cost` | 5_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_hot_desert_bazaar.buildTime` | 1_800 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_hot_desert_bazaar.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_hot_desert_bazaar.unlockLevel` | level 13 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_hot_industrial_pier.cost` | 8_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_hot_industrial_pier.buildTime` | 3_000 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_hot_industrial_pier.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_hot_industrial_pier.unlockLevel` | level 16 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_hot_tundra_lodge.cost` | 12_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_hot_tundra_lodge.buildTime` | 4_500 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_hot_tundra_lodge.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_hot_tundra_lodge.unlockLevel` | level 19 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_hot_island_resort.cost` | 18_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_hot_island_resort.buildTime` | 6_000 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_hot_island_resort.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_hot_island_resort.unlockLevel` | level 22 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_food_court.cost` | 3_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_food_court.buildTime` | 1_200 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_food_court.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_food_court.unlockLevel` | level 10 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_night_market.cost` | 5_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_night_market.buildTime` | 1_800 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_night_market.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_night_market.unlockLevel` | level 14 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_beach_club.cost` | 4_500 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_beach_club.buildTime` | 1_800 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_beach_club.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_beach_club.unlockLevel` | level 13 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_rooftop_lounge.cost` | 8_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_rooftop_lounge.buildTime` | 3_000 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_rooftop_lounge.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_rooftop_lounge.unlockLevel` | level 17 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_tech_hub.cost` | 12_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_tech_hub.buildTime` | 4_500 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_tech_hub.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_tech_hub.unlockLevel` | level 19 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_skyline_lofts.cost` | 18_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_skyline_lofts.buildTime` | 6_000 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_skyline_lofts.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `spec_skyline_lofts.unlockLevel` | level 21 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `bp_lantern_arch.cost` | 500 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `bp_lantern_arch.buildTime` | 120 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `bp_lantern_arch.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `bp_lantern_arch.unlockLevel` | level 1 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `deco_mosaic_bench.cost` | 200 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `deco_mosaic_bench.buildTime` | 60 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `deco_mosaic_bench.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `deco_mosaic_bench.unlockLevel` | level 1 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `bp_terrace_garden.cost` | 1_500 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `bp_terrace_garden.buildTime` | 360 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `bp_terrace_garden.footprint` | 4x4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `bp_terrace_garden.unlockLevel` | level 1 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `deco_wind_chimes.cost` | 350 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `deco_wind_chimes.buildTime` | 90 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `deco_wind_chimes.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `deco_wind_chimes.unlockLevel` | level 1 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `bp_glass_pavilion.cost` | 3_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `bp_glass_pavilion.buildTime` | 600 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `bp_glass_pavilion.footprint` | 4x4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `bp_glass_pavilion.unlockLevel` | level 1 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `deco_koi_pond.cost` | 600 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `deco_koi_pond.buildTime` | 150 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `deco_koi_pond.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `deco_koi_pond.unlockLevel` | level 1 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `serenity_shore.cost` | 4_000 coins, 30 planks | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `serenity_shore.buildTime` | 1_200 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `serenity_shore.footprint` | 4x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `serenity_shore.unlockLevel` | level 10 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `small_canal.cost` | 500 coins, 10 stone | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `small_canal.buildTime` | 60 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `small_canal.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `small_canal.unlockLevel` | level 10 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `lantern_garden.cost` | 1_500 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `lantern_garden.buildTime` | 300 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `lantern_garden.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `lantern_garden.unlockLevel` | level 10 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `aurora_pavilion.cost` | 5_000 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `aurora_pavilion.buildTime` | 1_500 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `aurora_pavilion.footprint` | 4x4 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `aurora_pavilion.unlockLevel` | level 12 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `beacon_arch.cost` | 2_500 coins | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `beacon_arch.buildTime` | 600 s | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `beacon_arch.footprint` | 2x2 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |
| `beacon_arch.unlockLevel` | level 11 | unsourced | none found | 2026-11-28 | No source states this value for this building. | Existing catalogue value kept (TUNE). | approximation |

### Residential upgrades, service coverage, specialization bonuses and level progression (Requirements 17.4, 17.5)

| Rule | Where | Status | Reason | Placeholder rationale | Confidence |
| --- | --- | --- | --- | --- | --- |
| Residential upgrade requirement for `cottage`, `small_house`, `townhouse`, `apartment_block`, `highrise` (level and cost of each step) | `BUILDINGS`, `HOUSING_CAPACITY` | unsourced | No published upgrade requirement table retrieved. | Invented capacities and unlock levels (TUNE). | approximation |
| Service coverage rule per service (`fire_station`, `police_station`, `clinic`, `school`, `fire_post`, `fire_hq`, `police_kiosk`, `police_hq`, `first_aid_post`, `hospital`, `kindergarten`, `college`, `city_hall`): radius and capacity | `SERVICE_NETWORKS`, `service.radius` | unsourced | No published coverage radius or capacity found. | Invented radii in tiles (TUNE). | approximation |
| Specialization bonus per specialization (`parks`, `education`, `entertainment`, `gambling`, `landmarks`, `transportation`, `worship`, `hot_spots`): bonus type, value, radius and unlock population | `SPECIALIZATIONS` | unsourced | No published bonus values found. | Invented (TUNE). | approximation |
| Level progression table: `LEVEL_XP_REQUIREMENTS[1..99]` gives the XP needed to reach the next level; `MAX_LEVEL` is 99 | `LEVEL_XP_REQUIREMENTS`, `xpNeededForLevel`, `MAX_LEVEL` | sourced | Published per-level XP requirements retrieved from https://wikiwiki.jp/simcitybuild/%E3%83%AC%E3%83%99%E3%83%AB on 2026-11-29; level 99's published 84,803,000 XP is the requirement for the theoretical level 100 and is not used because the game caps at 99. | — | verified |
| XP award amounts (`XP_AWARDS`, objective `rewardXp` range) | `XP_AWARDS`, `PROGRESSION` | unsourced | No published per-action XP award table retrieved; residential upgrade XP is known to be level-scaled but the exact per-stage ranges were not retrieved. | Invented approximations (TUNE); construction/collection per-coin/per-unit XP rules were removed rather than kept as invented values. | approximation |

## Mass Transit catalogue (buildit-mechanics-parity-rebuild, task 3.3)

Constants of `lib/game/massTransit.catalogue.ts`. No source with these values was retrieved (see the Train_Shop catalogue note above); all are unsourced placeholders.

| Constant | Value | Status | Source | Retrieved | Reason | Placeholder rationale | Area | Confidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `RANK_THRESHOLDS` | `[100, 300, 700, 1,400, 2,500, 4,200, 6,600, 10,000, 15,000]` cumulative rank progress for ranks 2 to 10; `MAX_RANK` `10` | unsourced | none found | 2026-11-27 | No published Mass_Transit_Rank thresholds retrieved. | Invented, roughly quadratic growth (TUNE). | C | approximation |
| `DELIVERY_AWARDS.xp` | `10 + 5 * rank + 10 * requirementCount` XP per completed Delivery_Task | unsourced | none found | 2026-11-27 | No published per-task experience found. | Invented (TUNE). | C | approximation |
| `DELIVERY_AWARDS.railTokens` | `1 + 1 * rank + 1 * requirementCount` Rail_Tokens per completed Delivery_Task | unsourced | none found | 2026-11-27 | No published per-task Rail_Token amount found. | Invented (TUNE). | C | approximation |
| `DELIVERY_AWARDS.passProgress` | `5 + 2 * rank + 5 * requirementCount` Train_Pass progress per completed Delivery_Task | unsourced | none found | 2026-11-27 | No published per-task Train_Pass progress found. | Invented (TUNE). | C | approximation |
| `TRAIN_PASS_TIERS` | 8 tiers; thresholds `20, 60, 120, 200, 300, 430, 600, 800`; rewards `1,000 simoleons`, `5 railTokens`, `4,000 simoleons`, `2 cityCash`, `15 railTokens`, `10,000 simoleons`, `5 cityCash`, `30 railTokens` | unsourced | none found | 2026-11-27 | No published Train_Pass tier thresholds or rewards found. | Invented (TUNE). | C | approximation |
| `MAX_RANK` | `10` (`RANK_THRESHOLDS.length + 1`) | unsourced | none found | 2026-11-27 | No published highest Mass_Transit_Rank retrieved. | Invented, derived from `RANK_THRESHOLDS` (TUNE). | C | approximation |
## Camera controller (`components/camera-controller.ts`, buildit-mechanics-parity-rebuild task 15.8)
Values of `CAMERA_CONFIG`. The limits are set by Requirement 24 of this spec; no published original values were retrieved.
| Constant | Value | Status | Source | Retrieved | Reason | Placeholder rationale | Area | Confidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `CAMERA_CONFIG.zoomMin` / `zoomMax` | `0.5` / `2.0` | unsourced | none found | 2026-11-27 | No published camera zoom limits retrieved. | Taken from Requirement 24.1 (TUNE). | D | approximation |
| `CAMERA_CONFIG.tiltMinDeg` / `tiltMaxDeg` | `30` / `60` degrees | unsourced | none found | 2026-11-27 | No published camera tilt limits retrieved. | Taken from Requirement 24.1 (TUNE). | D | approximation |
| `CAMERA_CONFIG.rotationStepDeg` | `90` degrees (rotation 0 to 360) | unsourced | none found | 2026-11-27 | No published rotation increment retrieved. | Taken from Requirement 24.1 (TUNE). | D | approximation |
| `CAMERA_CONFIG.panThresholdPx` | `8` px | unsourced | none found | 2026-11-27 | No published drag threshold retrieved. | Taken from Requirement 24.3 (TUNE). | D | approximation |
| `CAMERA_CONFIG.doubleTapMaxGapMs` / `doubleTapMaxDistancePx` | `300` ms / `24` px | unsourced | none found | 2026-11-27 | No published double-tap timing retrieved. | Taken from Requirement 24.5 (TUNE). | D | approximation |
| `CAMERA_CONFIG.centreDurationMs` | `500` ms | unsourced | none found | 2026-11-27 | No published centring duration retrieved. | Upper bound from Requirement 24.5 (TUNE). | D | approximation |
| `CAMERA_CONFIG.pinchUpdateBudgetMs` | `100` ms | unsourced | none found | 2026-11-27 | No published pinch latency retrieved. | Taken from Requirement 24.2 (TUNE). | D | approximation |
| `CAMERA_CONFIG.basePixelsPerUnit` | `48` px per world unit at zoom 1 | unsourced | none found | 2026-11-27 | No published view scale retrieved. | Invented (TUNE). | D | approximation |

## Full-city visual thresholds (`lib/game/city-fixture.ts`, buildit-mechanics-parity-rebuild task 15.10)
Each comparison in `e2e/visual-fullcity.spec.ts` fails when more than the threshold percentage of pixels differ from its Visual_Baseline (Requirement 25.4). The same threshold applies to the day and the night comparison of an angle. The values are invented tolerances, not taken from a source; they are tighter for the angle with the largest ground area and looser where anti-aliased building edges and shadows cover more of the frame. Camera values are in `docs/camera-reference-sheet.md`. Performance budget (`PERFORMANCE_BUDGET`): 60 warm-up frames, then an average frame time of at most 33 ms over 300 frames.
| Constant | Value | Status | Source | Retrieved | Reason | Placeholder rationale | Area | Confidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `REFERENCE_ANGLES[top-down].thresholdPercent` | `1` % | unsourced | none found | 2026-11-27 | No published tolerance. | Invented (TUNE). | N | approximation |
| `REFERENCE_ANGLES[isometric].thresholdPercent` | `2` % | unsourced | none found | 2026-11-27 | No published tolerance. | Invented (TUNE). | N | approximation |
| `REFERENCE_ANGLES[street-level].thresholdPercent` | `3` % | unsourced | none found | 2026-11-27 | No published tolerance. | Invented (TUNE). | N | approximation |
| `REFERENCE_ANGLES[skyline].thresholdPercent` | `3` % | unsourced | none found | 2026-11-27 | No published tolerance. | Invented (TUNE). | N | approximation |
| `PERFORMANCE_BUDGET` | warm-up `60` frames, measured `300` frames, max average `33` ms | unsourced | Requirement 25.10 | 2026-11-27 | Set by this spec. | Taken from Requirement 25.10 (TUNE). | N | approximation |

## Maxis Manor catalogue (`lib/game/maxisManor.catalogue.ts`, buildit-parity-audit-remediation task 8.1)
Every value comes from one community page, https://simcitybuildit.wiki.fc2.com/wiki/%4Daxis%E9%82%B8 , not cross-checked against a second source, so each is recorded `unsourced` (Requirements 17.1, 17.2).

| Constant | Value | Status | Source | Retrieved | Reason | Placeholder rationale | Area | Confidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `MAXIS_MANOR_UNLOCK_LEVEL` | `22` | unsourced | https://simcitybuildit.wiki.fc2.com/wiki/%4Daxis%E9%82%B8 (single community source) | 2026-11-28 | Single source only, not cross-checked. | Value taken from that page. | P | approximation |
| `MAXIS_MANOR_REQUIRED_BUILDING` | `vu_tower` | unsourced | https://simcitybuildit.wiki.fc2.com/wiki/%4Daxis%E9%82%B8 (single community source) | 2026-11-28 | Single source only, not cross-checked. | Value taken from that page. | P | approximation |
| `MAXIS_MANOR_SIMCASH_COSTS` | `[1000, 2000, 4000, 8000]` SimCash for the first four | unsourced | https://simcitybuildit.wiki.fc2.com/wiki/%4Daxis%E9%82%B8 (single community source) | 2026-11-28 | Single source only, not cross-checked. | Value taken from that page. | P | approximation |
| `MAXIS_MANOR_MAX_COUNT` | `7` | unsourced | https://simcitybuildit.wiki.fc2.com/wiki/%4Daxis%E9%82%B8 (single community source) | 2026-11-28 | Single source only, not cross-checked. | Value taken from that page. | P | approximation |
| `MAXIS_MANOR_RANGE` | `22` x `22` tiles | unsourced | https://simcitybuildit.wiki.fc2.com/wiki/%4Daxis%E9%82%B8 (single community source) | 2026-11-28 | Single source only, not cross-checked. | Value taken from that page. | P | approximation |
| `MAXIS_MANOR_FOOTPRINT` | `2` x `2` tiles | unsourced | https://simcitybuildit.wiki.fc2.com/wiki/%4Daxis%E9%82%B8 (single community source) | 2026-11-28 | Single source only, not cross-checked. | Value taken from that page. | P | approximation |
| `MAXIS_MANOR_BUILDING_ID` | `maxis_manor` | unsourced | none found | 2026-11-28 | Internal building id; no published value exists. | Matches the `maxis_manor` BuildingDef added for placeable Manors. | P | approximation |
## Epic Projects catalogue (`lib/game/epicProjects.catalogue.ts`, Epic Projects rebuild 2026-11-29)
Sources: EA Help "Epic Projects" (https://help.ea.com/en/articles/simcity/simcity-buildit/epic-projects/) and https://simcity-buildit.fandom.com/wiki/Epic_Projects (retrieved 2026-11-29). The earlier fake material-project catalogue (`EPIC_PROJECTS`, `EPIC_MATERIAL_QTY_*`) is removed.
| Constant | Value | Status | Source | Retrieved | Reason | Placeholder rationale | Area | Confidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `EPIC_DEPARTMENT_UNLOCK_LEVEL` | `16` | sourced | https://simcity-buildit.fandom.com/wiki/Epic_Projects | 2026-11-29 | — | — | O | verified |
| `EPIC_PROJECT_UNLOCK_LEVEL` | `24` | sourced | https://simcity-buildit.fandom.com/wiki/Epic_Projects | 2026-11-29 | — | — | O | verified |
| `EPIC_PROJECT_DURATION_MS` | `86_400_000` (24 h) | sourced | https://help.ea.com/en/articles/simcity/simcity-buildit/epic-projects/ ("limited time"), wiki ("no longer than 24 hours") | 2026-11-29 | — | — | O | verified |
| `EPIC_POPULATION_MULTIPLIER` | `1.31` | sourced | https://simcity-buildit.fandom.com/wiki/Epic_Projects (2,411 vs 1,836 residents, +31%) | 2026-11-29 | — | — | O | verified |
| `EPIC_FIRST_START_COST` | `1_000` Simoleons | sourced | https://simcity-buildit.fandom.com/wiki/Epic_Projects ("first project in a specific specialization costs 1,000 Simoleons") | 2026-11-29 | — | — | O | verified |
| `EPIC_REPEAT_START_COST_STEP` | `500` Simoleons per previous start | unsourced | none found | 2026-11-29 | The wiki says later projects "cost an increasing amount" without numbers. | Linear approximation (TUNE). | O | approximation |
| `EPIC_COOLDOWN_MS` | `86_400_000` (24 h) | unsourced | https://gamingroute.com/simcity-buildit-best-layout-epic-buildings/ ("waits 24 hours") single secondary source | 2026-11-29 | Single secondary source; EA only says "a cooldown". | 24 h approximation pending capture. | O | approximation |
| `EPIC_TOKEN_PERIOD_MS` | `86_400_000` (24 h) | sourced | https://help.ea.com/en/articles/simcity/simcity-buildit/epic-projects/ ("collect ... daily") | 2026-11-29 | — | — | O | verified |
| `EPIC_CAPABLE_SPECIALIZATIONS` | `education, transportation, entertainment, gambling, landmarks` | sourced | https://simcity-buildit.fandom.com/wiki/Epic_Projects (Education, Transportation, Beach, Entertainment, Mountain, Gambling, Landmarks, Space; Parks excluded). Beach/Mountain/Space Specializations do not exist in this build. | 2026-11-29 | — | — | O | verified |
| `EPIC_HAT_MOVE_COST_EARLY` / `EPIC_HAT_MOVE_COST_LATE` / `EPIC_HAT_MOVE_FULL_PRICE_MOVES` | `120` / `80` Simoleons / `12` moves | unsourced | https://simcity-buildit.fandom.com/wiki/Epic_Projects ("increase by 120 ... first 12 and then continue by 80") — wording ambiguous | 2026-11-29 | The published sentence does not define the exact fee curve. | Flat 120 then 80 approximation (TUNE). | O | approximation |
| `EPIC_TASKS_PER_BUILDING` | `6` tasks per covering building | unsourced | none found | 2026-11-29 | No source lists task counts. | Approximation (TUNE). | O | approximation |
| `EPIC_TASK_QTY_MIN` / `EPIC_TASK_QTY_MAX` | `1` / `5` items | unsourced | sources disagree (1-5 vs 1-6) | 2026-11-29 | https://gamingroute.com says 1 to 5; https://www.levelwinner.com says 1-6. | Lower bound used (TUNE). | O | approximation |
| `EPIC_TASK_POINTS_MIN` / `EPIC_TASK_POINTS_MAX` | `1` / `6` points per task | unsourced | https://gamingroute.com ("pays that building's Epic Points", 1 to 6 implied) | 2026-11-29 | Exact per-building Epic Point table is not published. | Derived from building cost (TUNE). | O | approximation |
| `EPIC_TIERS` | Turtle 40, Llama 100, Cheetah 200 points | sourced | https://simcity-buildit.fandom.com/wiki/Epic_Projects (2026 values; supersedes older 10/80/160) | 2026-11-29 | — | — | O | verified |
## Airport catalogue (`lib/game/airport.catalogue.ts`, buildit-parity-audit-remediation task 6.1)
Cost, build time and the unlock population (120,000) are sourced from https://simcity-buildit.fandom.com/wiki/Airport (retrieved 2026-11-28; the population from the Airport guide on the same page). No reviewed BuildIt page gives the SimCash skip price, footprint, jobs or any cargo airline requirement, duration or reward, so those are unsourced placeholders (Requirement 15.18). Airline names come from https://simcity.fandom.com/wiki/Airport_shipments, a general SimCity wiki.
| Constant | Value | Status | Source | Retrieved | Reason | Placeholder rationale | Area | Confidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `AIRPORT_BUILDING_ID` | `airport` | unsourced | none found | 2026-11-28 | Internal id, not a published value. | Internal name. | Q | approximation |
| `AIRPORT_COST` | `80_000` Simoleons | sourced | https://simcity-buildit.fandom.com/wiki/Airport | 2026-11-28 | — | — | Q | verified |
| `AIRPORT_BUILD_SECONDS` | `111_600` s (31 h) | sourced | https://simcity-buildit.fandom.com/wiki/Airport | 2026-11-28 | — | — | Q | verified |
| `AIRPORT_SKIP_PRICE_SIMCASH` | `100` SimCash | unsourced | none found | 2026-11-28 | The wiki says the build can be skipped with SimCash but gives no price. | Invented (TUNE). | Q | approximation |
| `AIRPORT_UNLOCK_POPULATION` | `120_000` | sourced | https://simcity-buildit.fandom.com/wiki/Airport (Airport guide) | 2026-11-28 | — | — | Q | verified |
| `AIRPORT_FOOTPRINT` | `4` x `4` tiles | unsourced | none found | 2026-11-28 | No cited BuildIt source for the footprint. | Invented (TUNE). | Q | approximation |
| `AIRPORT_JOBS` | `40` | unsourced | none found | 2026-11-28 | No cited BuildIt source for jobs. | Invented (TUNE). | Q | approximation |
| `AIRLINE_DESTINATIONS` | `paris`, `london`, `tokyo`; requirements, durations 14_400 / 21_600 / 28_800 s, rewards 20_000 / 30_000 / 40_000 simoleons | unsourced | none found | 2026-11-28 | Only the three airline names are cited (a general SimCity wiki); no BuildIt requirements, durations or rewards found. | Invented (TUNE). | Q | approximation |

## Sourced value pass: regions, Train_Shop, deliveries and Mass Transit (buildit-parity-audit-remediation, task 11.1)

Retrieval 2026-11-28. Direct fetches of https://simcity-buildit.fandom.com/wiki/Mass_Transit, https://simcity-buildit.fandom.com/wiki/Trains, https://forums.ea.com/discussions/simcity-buildit-en/new-train-gameplay-train-deliveries/13373572 and https://forums.ea.com/discussions/simcity-buildit-en/trains---faq/13365430 failed with a network error (ECONNRESET), so only search snippets were reached. A snippet cannot be checked against its page and none gives a complete value set for a catalogue entry. No code value was changed, and every row above for `regions.catalogue.ts`, `trains.catalogue.ts`, `massTransit.catalogue.ts` and `railDispatch.ts` keeps its status.

Residual_Gap_List entries for this pass (sources searched, and the information missing):

- **Regions, Regional_Good price** (`REGIONAL_GOOD_PRICE`, all five regions): sources searched were https://simcity-buildit.fandom.com/wiki/Recycled_Fabric, https://simcity-buildit.fandom.com/wiki/Regional_Simoleons and https://simcity-buildit.fandom.com/wiki/Green_Valley. The Recycled_Fabric snippet gives a sale price of 30 Simoleons, which is a Simoleon sale price and not a price in Leaf Simoleons. No page reached states a price of a regional raw item in regional currency, so the 10 stays unsourced.
- **Regions, buildings, resources and goods**: the existing sourced rows (`OFFICIAL_REGIONS.*`) are unchanged. The `regions.catalogue.ts` `sources` records for `eco_shop`, `car_parts`, `silk_store`, `fish_marketplace`, `tropical_products_store` and `crude_oil` cite pages other than the ones in the `OFFICIAL_REGIONS.*` ledger rows. They were not re-verified in this pass.
- **Train_Cars** (`TRAIN_CARS.*`, capacity, price, currency, unlock rank; `MAX_CARS_PER_TRAIN`; `TRAIN_SHOP_TRAIN`): sources searched were the Mass Transit and Trains wiki pages, the EA forum "Train Deliveries" and "Trains - FAQ" posts (snippets only) and the per-train wiki pages. Missing: the names, kinds, capacities, prices and currencies of the 11 cars, and the maximum cars per train. One snippet of the forum post says cargo cars unlock at Mass Transit levels 2, 5, 15, 25, 35 and 45. It was not applied: it could not be verified on the page, it maps no capacity or price, and rank 45 conflicts with the Game's `MAX_RANK` of 10, which is itself unsourced. Passenger-car unlock ranks were not found.
- **Delivery_Tasks** (`DELIVERY.*`): missing are task quantity, reward, experience, timer and rank threshold. The forum snippet says only that requirements scale with Mass Transit rank and unlocked cars.
- **Rail_Tokens and Train_Pass** (`DELIVERY_AWARDS.railTokens`, `TRAIN_PASS_TIERS`, `RANK_THRESHOLDS`, `MAX_RANK`): missing are Rail_Token amounts, Train_Pass tier thresholds and rewards, and rank thresholds. A snippet of https://simcity-buildit.fandom.com/wiki/Train_Pass_Season_1:_Electric_Train_Season says tiers 1 to 25 take 70,200 points, which describes the passenger-dispatch Train Pass, not the Delivery-based pass modelled here, so it was not applied.

Requirements 4.4 to 4.7 hold with the current values and are covered by existing tests: `lib/game/railDispatch.test.ts` (generated tasks fit three cars of each kind within `MAX_CARS_PER_TRAIN`), `lib/game/trains.test.ts` (insufficient funds and `max_cars` reject with state unchanged), `lib/game/massTransit.test.ts` and `lib/game/trains-idempotency.property.test.ts` (idempotent replay).
## Sourced value pass: OMEGA, Dr. Vu and Contest (buildit-parity-audit-remediation, task 11.2)
Retrieval 2026-11-28. The live fandom pages failed with ECONNRESET on retry (https://simcity-buildit.fandom.com/wiki/OMEGA_Zone, `OMEGA_Lab`, `Vu_Tower`, `Contest_of_Mayors`), as did the EA pages. The page text was read from Wayback Machine snapshots of the same URLs (web.archive.org, snapshots from 2024-2026; the snapshots of `OMEGA_Items`, `OMEGA_Research_Center` and `OMEGA_Lab` are 2025-01-26, `OMEGA_Zone` 2026-01-28, `Vu_Tower` 2026-01-31, `Contest_of_Mayors` 2026-03-01, and an earlier 2024 snapshot of each). https://tradenotwarclub.wordpress.com/2020/12/08/vu-tower/ was fetched directly. Search snippets were used only to locate pages. Rows marked sourced cite the original wiki URL.
Values changed by this pass:
- `OMEGA_RESEARCH_RECIPES.omega_material_2.durationSeconds`: 14_400 to 10_800 (Research Center processing time, OMEGA II 3 hours).
- `CONTEST.promotionFraction` (0.2, one fraction for all Leagues) removed. `LEAGUE_PROMOTION_POSITIONS` `[30, 30, 20, 20, 10, 0]`, `LEAGUE_DEMOTION_POSITIONS` `[0, 20, 20, 20, 20, 20]` and `LEAGUE_GROUP_SIZE` `100` replace it, read by `nextLeague` in `lib/game/contest.ts`.
Values checked and unchanged because they already equal the source: the 18 disasters of `DISASTER_CATALOGUE` (items consumed, zones destroyed, Golden Keys, Vu Points, tower level), `VU_MAX_LEVEL` 18, the 500 Simoleon repair reward, `OMEGA_LAB_PRODUCTION_COST` 7_000, `OMEGA_RESEARCH_SLOTS` 4, `OMEGA_MAX_LEVEL` 6, `CONTEST.leagueCount` 6 (the status changed to sourced). Two sources (the wiki and the reddit-based summary) agree for the Vu catalogue; no conflict was found.
Residual_Gap_List entries for this pass (sources searched, and the information missing):
- **OMEGA, Lab durations** (`OMEGA_LAB_DURATION_SECONDS`): `OMEGA_Items` and `OMEGA_Lab` give ranges only (30 minutes to 2 hours, 2 to 5 hours, 5 to 8 hours). The current values lie inside the ranges and stay unsourced.
- **OMEGA, upgrade levels** (`OMEGA_UPGRADE_LEVELS`): `OMEGA_Zone` gives OMEGA Items per tier as ranges (tier 1: 1-2, 2: 2-3, 4: 3-4, 5: 5-6, 6: 7-8; the tier 3 row is missing) and no Simoleon costs, so no per-level value can be stored exactly (Requirement 5.1).
- **OMEGA, NeoSimoleon income and population**: `OMEGA_Zone` gives a maximum population of 2,550 and NeoSimoleons per tier 100, 130, 155, 175, 190, 200. The Game's three residence buildings (`omega_pod`, `omega_loft`, `omega_spire`) do not map onto 6 tiers, so these are not applied. They belong to `config.ts`, outside this task.
- **OMEGA, buildings**: `OMEGA_Lab` and `OMEGA_Research_Center` are 2x2 (the Game uses 3x3) and the Lab is capped at 10 per city with an NeoSimoleon price ladder (2,500 to 40,000). They are `BUILDINGS` entries in `config.ts`, outside the files this task covers, so they stay unsourced rows.
- **OMEGA, `NEO_STORAGE_CAPACITY`**: the source quantity (+5 OMEGA item storage) is a different quantity from the Game's city Storage_Capacity (500), so it was not applied.
- **OMEGA, NeoMall, NeoBank, ControlNet, Sky_Bridge, Emergency_Drone values**: no page reached states a capacity, price, range or count for them (`OMEGA_Zone` only says they need ControlNet and Drone services).
- **Dr. Vu, cooldown, radius, item kinds, Vu_Points to upgrade, caps and weights** (`DISASTER_CATALOGUE.cooldownMs`, `.radius`, `.requiredItems (item kind)`, `VU_UPGRADE_POINTS`, `vu_circuit`/`vu_coil`/`vu_lens` caps and weights): the sources give zones destroyed, three Vu item names (Gloves, Batteries, Remotes) without the per-disaster kind, and Simoleon upgrade costs, with no cooldown, radius in tiles, Vu_Points threshold, cap or drop weight. Medium repair quantity (6) is not published (Easy 2 and Hard 12 are).
- **Dr. Vu, Simoleon upgrade cost**: `Vu_Tower` lists the cost to reach levels 2 to 18 as 20,000, 25,000, 30,000, 40,000, 50,000, 60,000, 80,000, 100,000, 120,000, 140,000, 160,000, 180,000, 200,000, 220,000, 240,000, 260,000, 280,000 Simoleons. The Game upgrades with Vu_Points only and has no Simoleon upgrade cost, so adding it would be a mechanic change and it was not applied.
- **Contest, assignment structure** (`STANDARD_ASSIGNMENTS`, `ASSIGNMENT_SLOTS`, `CONTEST.assignmentsPerWeek`, `STANDARD_CHOICES_PER_SLOT`, `FESTIVAL_CHOICES_PER_SLOT`, `STANDARD_REROLLS_PER_WEEK`, `FESTIVAL_REROLL_MULTIPLIER`): the 2026 `Contest_of_Mayors` page describes 3 Daily Assignments (dispatch 5 trains, earn 10,000 Simoleons, upgrade 2 residential buildings), 15 Weekly Milestone Assignments of which 10 can be completed, and 75 Bonus Assignments activated with 10 to 40 Golden Tickets. That is a different structure from the Game's choose-one-of-N slots. The 2024 snapshot describes a different structure again (30 to 60 tasks by League, 5 day contest), so the two versions of the source conflict. The current values stay.
- **Contest, assignment points and durations**: the wiki gives plumbob ranges of 560 to 5,040 and Mayor's Pass points of 895 to 2,905 per assignment. The Game's Contest points 10 to 15 are a different scale and are not replaced. The Pass points were scaled 2,000 times to 30,000 to 50,000 by task 15.1 to fit the sourced 48 thresholds; they stay unsourced.
- **Contest, reroll** (`REROLL_COST_SIMOLEONS`): the wiki says a Milestone Assignment can be replaced for 5 SimCash. The Game charges 500 Simoleons per Reroll of a choice, in the server, ledger and tests. The two mechanisms are not the same, so the value stays.
- **Contest, weekly caps** (`WEEKLY_CONTEST_POINT_CAP`, `CONTEST.weeklyPassPointCap`): the wiki says plumbob points have no cap and Mayor's Pass points have a weekly cap by League with no values stated. An EA forum snippet says the cap was raised without a number. Both stay.
- **Contest, League rewards** (`LEAGUE_REWARD_TABLE`): the wiki gives prizes per League and position as Simoleons, keys, SimCash and Speed-Up Tokens, not a single number. The Game's table of 100 to 600 stays.
- **Contest, week length**: the 2026 page says a contest lasts 7 days and the 2024 page says 5 days with a 2 day break. The Game keeps 7 days; the existing `ASSIGNMENT_CATALOGUE#groupAndLength` row is unchanged.
## Sourced value pass: Mayor's Pass, Festival of Lights and VIP (buildit-parity-audit-remediation, task 11.3)
Retrieval 2026-11-28. The live fandom pages failed with ECONNRESET, as did https://www.ea.com/games/simcity/simcity-buildit/news/festival-of-lights and https://www.ea.com/games/simcity/simcity-buildit/news/mayors-vip-club. `Mayor's_Pass`, `Seasonal_Currency` and `Mayor's_Pass_Season_56:_Vibrant_Chicago` were read from Wayback Machine snapshots of the same URLs. The Wayback Machine holds no snapshot of the two EA pages, of any Festival of Lights wiki page or of any VIP wiki page (availability API and fetch returned nothing), so those were reached only as search snippets. Rows marked sourced cite the original URL.
Values changed by this pass:
- `MAYORS_PASS.premiumPlusStorageBoost.amount`: 100 to 40 (the `Mayor's_Pass` page: Premium+ gives a 40 temporary storage boost for the season). Saves keep their current `tempStorage` until it expires (at most 7 days), so no migration is needed.
Values checked and unchanged:
- `FESTIVAL_TOKEN_EXPIRY` (`keepFraction: 0`) still agrees with `Seasonal_Currency` (seasonal currency expires when its season ends). The expiry, token-balance and insufficient-token rules are covered by `lib/game/festival.test.ts`, `festival-expiry.property.test.ts` and `festival-upgrade.property.test.ts`.
Residual_Gap_List entries for this pass (sources searched, and the information missing):
- **Mayor's Pass, tier count and thresholds** (`MAYORS_PASS.tiers`, `MAYORS_PASS_THRESHOLDS`): `Mayor's_Pass` states 48 tiers since Season 34 (85 in Seasons 1 and 2, 42 in 3 to 20, 52 in 21 to 33). The Season 56 page lists 48 per-tier points: tier 1 5,000; tiers 2 to 15 8,920 each; 16 to 27 16,250; 28 to 35 28,500; 36 to 38 32,330; 39 to 48 15,000; 649,870 cumulative for tier 38 and 799,870 for tier 48. Applied by task 15.1 (decision: use the sourced thresholds and scale the unsourced inputs). They are one season's table (the page says a new tier point set began in Season 56), and the Game earned Pass points from assignments worth 15 to 25 with a weekly cap of 500, so tier 1 was unreachable. Task 15.1 scaled the unsourced assignment Pass points and both weekly caps by 2,000 (`passPoints` 30,000 to 50,000, `PASS_WEEKLY_POINT_CAP` and `CONTEST.weeklyPassPointCap` 1,000,000), each still unsourced. Rewards for tiers 31 to 48 are unsourced placeholders. Saved progress is migrated by task 15.2.
- **Mayor's Pass, rewards** (`MAYORS_PASS_REWARDS`): published rewards are season-themed (Popsicles, Snowflake Coins, Golden Tickets, SimCash, a building per season) and do not map to the Game's reward kinds. Free and Premium have 38 reward tiers and Premium+ has 10 more (tiers 39 to 48).
- **Mayor's Pass, prices** (`MAYORS_PASS.price`): Premium costs 4.99 USD and Premium+ 8.99 USD. The Game sells them for City_Cash in a simulated store, so real prices do not apply.
- **Mayor's Pass, Premium+ tier advance**: the pages say Premium+ advances 5 tiers on purchase. The Game does not implement this and it has no ledger row. It is not a value change.
- **Mayor's Pass, calendar and length** (`SEASON_CALENDAR`, `PASS_WEEK_MS`): current seasons last 4 weeks (Season 34 onward) and the wiki lists real dates up to Season 63 (2026-01-07 to 2026-01-28). The Game's windows (`season_2026_11` lasts 6 weeks) are placeholders for dates after the wiki list, and no source gives later dates, so they stay.
- **Mayor's Pass, weekly cap** (`PASS_WEEKLY_POINT_CAP`, `CONTEST.weeklyPassPointCap`): the cap depends on the League. The Season 56 page shows the values only in images.
- **Mayor's Pass, saved points** (task 15.2): points saved in the old unit (`mayors_pass_progress`, `contest_weekly_pass_points`) are rescaled 2,000 times by `migrations/0127_pass_point_scale.sql`, never below the threshold of the tier already reached. Claims are untouched. Details in `docs/parity-changes.md`, "Task 15.2".
- **Mayor's Pass, storage boost duration** (`MAYORS_PASS.premiumPlusStorageBoost.durationMs`): the wiki says the boost lasts for the season, which differs from the fixed 7 days. Season windows are unsourced, so the value stays.
- **Festival of Lights, all values** (`FESTIVAL_SEASON` end, `FESTIVAL_UPGRADES`, `FESTIVAL_REWARD_TIERS`, `FESTIVAL_SEASONAL_BUILDINGS`, `FESTIVAL_MAX_LEVEL`, `FESTIVAL_ASSIGNMENT_TOKENS`): sources searched were the two EA pages above, `Festival_of_Lights`, `Festival_of_Light`, `Festival_of_Lights_Offer` and `Serenity_Shore` on the wiki, and `Seasonal_Currency`. The EA snippets say that Festival of Lights brings new buildings, that Serenity Shore gets an upgrade with floating lanterns, and that a booster is easier to buy in shops. No page that could be read states a season start or end date, a token amount, an upgrade cost or a reward tier. The wiki pages named `Festival_of_Light(s)` describe the earlier Diwali offer, not the November 2026 season. All rows stay unsourced.
- **VIP Club, tiers, per-purchase points, conversion divisor** (`VIP_MONTHLY_TIERS`, `VIP_PURCHASE_POINTS`, `VIP_PERMANENT_CONVERSION_DIVISOR`): sources searched were the EA page `mayors-vip-club` (snippet: each eligible Webstore offer displays its VIP points, which are added to the Webstore balance) and the wiki (no VIP page exists in the Wayback Machine or the search index). No tier, point value or conversion rule is published in anything reached, so all three rows stay unsourced.
## Sourced value pass: Meteorology, Hot Spots, Architect, City Wars and Port (buildit-parity-audit-remediation, task 11.4)
Retrieval 2026-11-28. The live fandom pages failed with ECONNRESET. `Hot_Spots`, `Cargo_Ship_Dock` and `Club_Wars` were read from Wayback Machine snapshots of the same URLs (a 2025 capture, fetched through `web.archive.org/web/2025/<url>`). Rows marked sourced cite the original URL. The wiki has no page named `Meteorology_Center`, `Meteorology`, `Architect`, `Architect's_Shop` or `The_Architect's_Shop` (the archive returned a not-found page), and the EA page https://www.ea.com/games/simcity/simcity-buildit/news/metorology-center has no snapshot, so those were reached only as search snippets.
Values changed by this pass:
- `HOT_SPOT_UPGRADE_COST_BY_LEVEL`: `[50, 120, 240, 420, 700, 1100, 1700, 2500, 3600]` to `[2300, 3400, 5000, 7400, 11000, 16500, 24500, 36600, 54600]`. The `Hot_Spots` page lists Regional Simoleons per level for a "2x2 Hot Spot" (1,500, 2,300, 3,400, 5,000, 7,400, 11,000, 16,500, 24,500, 36,600, 54,600 for levels 1 to 10). Level 1 is the purchase price, so the cost to go from level n to n + 1 is the level n + 1 entry. Every Game Hot_Spot is 2x2 (`lib/game/config.ts`). The unit is the same (Regional Simoleons).
- `PORT.shipDurationMs`: 4 h to 18 h. `Cargo_Ship_Dock`: the ship that arrives stays for 18 hours.
- `PORT.arrivalWaitMs`: 1 h to 6 h. `Cargo_Ship_Dock`: a new ship arrives 6 hours later (also after "Request New Ship").
- `PORT.skipBaseCost`, `PORT.skipCostPerHour`: 1 and 1 to 10 and 0. `Cargo_Ship_Dock`: speeding up the next ship costs 10 SimCash, and the cost does not change with the time left. The Game's City_Cash is the SimCash equivalent.
Residual_Gap_List entries for this pass (sources searched, and the information missing):
- **Hot Spots, boost per level** (`HOT_SPOT_BOOST_BY_LEVEL`, `HOT_SPOT_AREA_BY_LEVEL`, `HOT_SPOT_EPIC_POINTS_BY_LEVEL`): applied on 2026-11-29. The page gives Boost 15% to 80%, Area 12x12 to 26x26 (2x2) and 12x14 to 26x28 (2x3) and Epic Points 1 to 5 for levels 1 to 10. The Game's effect model was re-expressed as an area boost: a Hot_Spot multiplies the bonus of specialization buildings inside its Area by (1 + boost), and its Area grows with level, instead of scaling its own invented `bonusValue`.
- **Hot Spots, upgrade population goals** (`HOT_SPOT_UPGRADE_POPULATION`): the sourced per-specialization goals (Education, Transportation, Entertainment, Gambling) are stored in the catalogue but not enforced — the Game has no per-region population, so `upgradeHotSpot` cannot check them (row `Hot_Spot per-level population goal enforcement` stays unsourced).
- **Hot Spots, other facts**: the 2x3 cost table is stored as `HOT_SPOT_UPGRADE_COST_2X3_BY_LEVEL` (no Game Hot_Spot has that footprint). The Game's five original Hot_Spots still do not match the wiki's four per region (Green Valley has two Transportation and no Gambling), so `HOT_SPOT_NATIVE_REGIONS` stays unsourced.
- **Meteorology** (`TIME_SETTING_STEP`, `TIME_SETTING_MAX`, `PRESET_HOURS`, `HOUR_ANCHORS`, `lightingAtHour` night lights): the EA news post says the Meteorology Center offers sunrise, high noon, sunset and midnight presets, finer time adjustment and a pause of the day-night cycle (snippet only). No page states preset hours, a step or a maximum, so every row stays unsourced and `lib/game/lighting.ts` is unchanged.
- **Architect** (`ARCHITECT_SLOT_COUNT`, `ARCHITECT_ROTATION_MS`, `ARCHITECT_POOL`): no wiki page for an Architect's Shop exists in the Wayback Machine, and searches returned only unrelated results. An EA forum post says the architect gives new building plans 30 minutes after a refresh, which is a different mechanic (building upgrade plans), so it was not applied. All rows stay unsourced and `architect.catalogue.ts` is unchanged.
- **City Wars, phase lengths and cool-down** (`CITY_WARS_CONFIG.preparationMs`, `attackMs`, `roundDurationMs`, `cooldownMs`): implemented on 2026-11-29. `Club_Wars` states a 12 h preparation phase and a 36 h attack phase; the EA Help cool-down is 46 h (the wiki states 12 h, so the longer sourced value is used). Rounds now carry `attack_starts_at` and matchmaking enforces the cool-down.
- **City Wars, other values** (`minMembers`, `ATTACK_ACTIONS.*`, `defenceReductionPercent`, `maxBuildingDamage`, rewards): `Club_Wars` states at least 10 members per Club, 24 Disaster Cards each costing War Items and energy, a shield after 10 to 15 damage depending on the arena, a 1 h knock-down timer, 7 arenas (earlier snippets said 6) and rewards of Platinum Keys, SimCash and War Simoleons per arena. The Game's `minMembers` 2 exists so a small server can match Clubs, its Actions are paid in Simoleons or City_Cash with no energy or War Items, and its shield is a points reduction. None of these map to a Game value without a new War Items, energy and arena model, so they stay unsourced.
- **Port, crates and rewards** (`minCrates`, `maxCrates`, `baseMaxQty`, `levelsPerQty`, `maxQtyCap`, `rewardMultiplier`, `bonusFraction`, `goldenKeyBonus`, `itemPool`): the page states 3 slots of 1 to 4 commercial items and a small Simoleon reward, and does not say whether 1 to 4 is the item types or the quantity per slot. The Game now generates exactly 3 crates of 1 to 4 items each; `rewardMultiplier` and `goldenKeyBonus` remain unsourced, and `itemPool` still draws from all unlocked items rather than commercial items only.

## Visual_Baseline thresholds (buildit-parity-audit-remediation 12.1)

| Scene | Baseline path stem (`e2e/visual-fullcity.spec.ts-snapshots/`, suffixed `-desktop-darwin.png` / `-mobile-darwin.png`) | Threshold (max differing pixels) | Source |
|---|---|---|---|
| Airport panel | `fullcity-airport` | 2% (`PANEL_THRESHOLD_PERCENT`) | unsourced, chosen for anti-aliasing and font rasterization variance |
| Epic Project cards | `fullcity-epic-epic-landmark-a`, `fullcity-epic-epic-landmark-b` | 2% | unsourced, same reason |
| Maxis Manor panel | `fullcity-manor` | 2% | unsourced, same reason |

## Ledger totals and Maxis Manor description (buildit-parity-audit-remediation, task 12.2)

Totals, counting every ledger row whose cell under the table's `Status` column is `sourced` or `unsourced` (recounted 2026-11-29; `lib/game/parity-counts.test.ts` regenerates these numbers from this file and `BUILDINGS`): before this feature (commit `0186f9b`) 37 `sourced` and 222 `unsourced`; the ledger now is 148 `sourced` and 1,046 `unsourced`. The current figure includes 831 per-building base catalogue rows (14 `sourced`, 817 `unsourced`). Excluding those, 134 `sourced` and 229 `unsourced`. The status table in `docs/parity-audit.md` repeats the current counts.

Maxis Manor (Requirement 17.1, 17.2): a utility building that gives fire, police and health coverage. It is one of the four year-round buildings in each of the Police, Fire and Health tabs (https://simcity-buildit.fandom.com/wiki/Police, https://simcity-buildit.fandom.com/wiki/Fire, https://simcity-buildit.fandom.com/wiki/Health). The range (22x22), footprint (2x2), SimCash costs (1,000, 2,000, 4,000 and 8,000 for the first four), maximum count (7) and unlock (level 22 with the Vu Tower built) come from one community page, https://simcitybuildit.wiki.fc2.com/wiki/Maxis%E9%82%B8, so every Maxis Manor row above is `unsourced`.

Visual areas (Requirement 18.5): the Airport panel, each Epic Project (`epic_landmark_a`, `epic_landmark_b`), the Maxis Manor panel and all four city-fixture angles are `demonstrated`, with baselines under `e2e/visual-fullcity.spec.ts-snapshots/` (see "Visual_Baseline thresholds" above). The city-fixture baselines are `fullcity-top-down-day`, `fullcity-top-down-night`, `fullcity-isometric-day`, `fullcity-isometric-night`, `fullcity-street-level-day`, `fullcity-street-level-night`, `fullcity-skyline-day` and `fullcity-skyline-night`, committed for `-desktop-darwin`, `-mobile-darwin` and `-linux`. Like the panel baselines they are self-consistency checks only: no comparison against legitimate reference captures of the original game exists, so visual similarity to BuildIt is not demonstrated.

## Sourced value pass: Club Wars and Disaster Cards (2026-11-29)

Retrieval 2026-11-29 from Wayback Machine snapshots of https://simcity-buildit.fandom.com/wiki/Club_Wars and https://simcity-buildit.fandom.com/wiki/Disaster_Cards (the live fandom pages return 403). These are reference facts for the next City Wars implementation pass; no Game constant changed, so every `CITY_WARS_CONFIG`, `ATTACK_ACTIONS` and `DISASTER_CARDS` row keeps its status.

Sourced original-game facts now on record:

- A Club needs at least 10 members with big enough cities to enter Club Wars; Seniors, Vice Presidents and the President start a war; an opponent with a similar rank is matched; the President or Vice Presidents can cancel only before an opponent is found.
- Phases: 12 h preparation (War Deliveries open for War Items), 36 h attack, then a cool-down (the page states 12 h; EA Help states 46 h — the Game uses the longer sourced value).
- Disasters: 24 cards in 6 classes (S, M, L, XL, XXL, A+, four each). Each requires War Items and Vu Energy and grants War Points to the player and the Club. Cards are unlocked with Disaster Cards for Golden or Platinum Keys; disasters upgrade to level 20 with more cards and Golden Keys. Named cards include Comic Hand, Shrink Ray, Giant Rock Monster, Not in Kansas (S); Magnetism, Tentacle, Flying Vu, Disco Twister (M); Plant, Blizzaster, Fishaster, Ancient (L); Hands of ..., 16 Tons, Spiders, Dance Shoes (XL); and A+ cards Doomsday Quack (all enemy cities), Electric Deity (three neighbouring cities), Shield Buster (removes shield) and Zest from Above (damage 4-12).
- Vu Energy: launch cost varies per disaster; starting energy and regeneration depend on the arena (per-arena values below).
- Defence: a city takes a set amount of damage (10 to 15 by arena) to trigger a shield; a shielded city cannot attack or be attacked until all damage is repaired; Shield Buster bypasses it. If every member of a Club is shielded, a 1 h knock-down timer runs and the other Club wins if nobody repairs in time. Repaired buildings reward War Items; unrepaired buildings are restored after the war.
- Arenas: 7 arenas (Mountainous Mayhem, Desert of Destruction, Frosty Tundra, Savannah, Volcanic Rush, City in the Sky, Space Rock Rumble). Per-arena sourced values — victory rewards (Platinum Keys / SimCash / War Simoleons): 1/10/1,000; 2/20/2,000; 3/30/3,000; 4/40/4,000; 5/50/5,000; 6/60/6,000; 7/70/7,000. Activation limit (Battle Boosters per war): 0, 5, 10, 15, 20, 25, 30. Shield trigger damage: 10, 11, 12, 13, 14, 15, 16. Starting Vu Energy: 6, 7, 8, 9, 10, 12, 12. Energy regeneration: 1/15m then 1/5m in the last 2 h; 1/10m then 1/3.33m; 1/5m then 1/1.66m; 1/3m then 1/1m for the top arenas (exact per-arena pairing per the table: arenas 1-2 use the first pair, 3-4 the second, 5-6 the third, 7 the fourth).
- Rewards: winning Club members get Platinum Keys, SimCash and War Simoleons by arena plus 5 War Chests; only participating members earn rewards. War Points advance the Vu Pass and War Rank.
- Battle Boosters: 7 boosters from Desert of Destruction up, 3 levels each (Energy Thief has 2), per-arena usage limit, no energy cost, usable under shield.
- War Store sells Disaster Cards (SimCash), War Items and Battle Boosters (War Simoleons). V.U.S.P.s appear randomly in the attack phase and pay War Points; only some disasters are effective against them.

Still missing for a faithful port: per-disaster energy cost, War Item cost, War Points and building-damage values (on each card's own page), the War Items/Booster catalogues and drop sources, V.U.S.P. mechanics detail, medal tables, and the Monster Trouble stat block.

## Residential zone catalogue (`lib/game/residential.catalogue.ts`, data-integrity Milestone 2, 2026-11-29)

Per-stage data for the residential Building_Plan lifecycle, one `ResidentialDefinition` per original-game residential building type. Stage 0 is the building as placed; stages 1..N-1 are the upgrades a plan requests. Sourced: the building roster, max populations, service-demand classes (1/2/5 units per service), unlock requirements, 2x2 footprints and the published population schedules for Residential Zone, Tokyo Town Zone and Parisian Zone. Unsourced approximations pending in-game capture: per-stage materials, Simoleon costs, construction times, per-stage unlock levels, appearance/building-type ids, regional style ids and tax rates.

| Constant | Value | Status | Source | Retrieved | Reason | Placeholder rationale | Area | Confidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `RESIDENTIAL_DEFINITIONS` | 15 residential types: Residential Zone, Old Town House, Latin America Zone, Kyoto House, Florentine Zone, Art Nouveau Zone, Parisian/London Town/Tokyo Town/OMEGA Zones and the five regional zones | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings and https://wikiwiki.jp/simcitybuild | 2026-11-29 | — | Roster, max populations, demand classes, unlock requirements and 2x2 footprints from community tables; airport-gated, NeoMall-gated and regional types are placeable through `unlockCondition` (Milestone 2). | residential | verified |
| `RESIDENTIAL_DEFINITION_IDS` | derived list of `RESIDENTIAL_DEFINITIONS` keys | unsourced | none found | 2026-11-29 | Derived identifier list; holds no game value of its own. | Convenience export. | residential | approximation |
| `RESIDENTIAL_SERVICE_DEMAND_UNITS.low` | `1` unit of each service network | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings and https://wikiwiki.jp/simcitybuild | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_SERVICE_DEMAND_UNITS.medium` | `2` units of each service network | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings and https://wikiwiki.jp/simcitybuild | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_SERVICE_DEMAND_UNITS.high` | `5` units of each service network | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings and https://wikiwiki.jp/simcitybuild | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_ZONE_MOVE_COOLDOWN_MS` | `null` (move cooldown disabled) | unsourced | none found | 2026-11-29 | The real move cooldown has not been measured in-game. | Disabled (`null`) until verified data replaces it; no cooldown is enforced. | residential | approximation |
| `RESIDENTIAL_PLAN_TTL_MS` | `null` (plan expiry / material re-roll disabled) | unsourced | none found | 2026-11-29 | The real plan-refresh rule has not been measured in-game (the original uses a manual hard-hat refresh/transfer of ~30 minutes, not modelled yet). | Disabled (`null`); plans never expire and materials are never re-rolled. | residential | approximation |
| `RESIDENTIAL_DEFINITIONS.*.stages[].materials` | per-stage material requirements (placeholder item ids and quantities) | unsourced | none found | 2026-11-29 | No published per-Evolution_Stage material table retrieved. | Explicit approximation pending in-game capture (TUNE). | residential | approximation |
| `RESIDENTIAL_DEFINITIONS.*.stages[].simoleonCost` | `0` per stage | unsourced | none found | 2026-11-29 | No published per-stage Simoleon cost retrieved. | Mechanism implemented (`coinsCost` on the plan stage), value unset pending capture. | residential | approximation |
| `RESIDENTIAL_DEFINITIONS.*.stages[].constructionSeconds` | 300 / 900 / 1_800 / 3_600 / 7_200 s by stage index | unsourced | none found | 2026-11-29 | No published per-stage construction times retrieved. | Invented escalating durations (TUNE). | residential | approximation |
| `RESIDENTIAL_DEFINITIONS.*.stages[].appearanceId` / `.buildingTypeId` / `.regionalStyleId` | `<defId>_e<stage>` / `<defId>_stage<stage>` / region or `capital` | unsourced | none found | 2026-11-29 | Placeholder ids until per-stage models and style tables exist. | Derived placeholders pending GLB assets and captures. | residential | approximation |
| `RESIDENTIAL_DEFINITIONS.*.taxPerResidentPerHour` / `.taxMultiplier` | per-demand-class rates carried over from the retired tier table | unsourced | none found | 2026-11-29 | No published residential tax rates retrieved. | Preserved approximations (TUNE). | residential | approximation |
| `RESIDENTIAL_DEFINITIONS.*.stages[].populationCapacity` (non-scheduled types) | linear-ish ramps ending at each type's sourced max population | unsourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings (max populations only) | 2026-11-29 | Max populations are sourced; intermediate per-stage values are not published for these types. | Explicit approximation ending at the sourced max (TUNE). | residential | approximation |
| `RESIDENTIAL_DEFINITIONS.*.unlockLevel` (non-Residential-Zone types) | 6 for the five style houses/zones, 1 for the airport/OMEGA/regional types (the structured `unlockCondition` carries the real gate), 30 for OMEGA Zone | unsourced | none found | 2026-11-29 | The roster gives unlock requirements (level, Mayor's Pass seasons, Airport deliveries, NeoMall, region ownership) but not a single city level per type. | Approximation pending the real gating model; `unlockCondition` implements the sourced gates. | residential | approximation |
| `RESIDENTIAL_DEFINITIONS.residential_zone.name` | Residential Zone | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_DEFINITIONS.residential_zone.serviceDemand` | low | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings and https://wikiwiki.jp/simcitybuild | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_DEFINITIONS.residential_zone.unlockLevel` | level 1, no requirements | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_DEFINITIONS.old_town_house.name` | Old Town House | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_DEFINITIONS.old_town_house.serviceDemand` | low | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings and https://wikiwiki.jp/simcitybuild | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_DEFINITIONS.latin_america_zone.name` | Latin America Zone | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_DEFINITIONS.latin_america_zone.serviceDemand` | low | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings and https://wikiwiki.jp/simcitybuild | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_DEFINITIONS.kyoto_house.name` | Kyoto House | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_DEFINITIONS.kyoto_house.serviceDemand` | low | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings and https://wikiwiki.jp/simcitybuild | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_DEFINITIONS.florentine_zone.name` | Florentine Zone | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_DEFINITIONS.florentine_zone.serviceDemand` | low | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings and https://wikiwiki.jp/simcitybuild | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_DEFINITIONS.art_nouveau_zone.name` | Art Nouveau Zone | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_DEFINITIONS.art_nouveau_zone.serviceDemand` | low | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings and https://wikiwiki.jp/simcitybuild | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_DEFINITIONS.parisian_zone.name` | Parisian Zone | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_DEFINITIONS.parisian_zone.serviceDemand` | medium | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings and https://wikiwiki.jp/simcitybuild | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_DEFINITIONS.london_town_zone.name` | London Town Zone | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_DEFINITIONS.london_town_zone.serviceDemand` | medium | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings and https://wikiwiki.jp/simcitybuild | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_DEFINITIONS.tokyo_town_zone.name` | Tokyo Town Zone | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_DEFINITIONS.tokyo_town_zone.serviceDemand` | medium | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings and https://wikiwiki.jp/simcitybuild | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_DEFINITIONS.green_valley_zone.name` | Green Valley Zone | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_DEFINITIONS.green_valley_zone.serviceDemand` | medium | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings and https://wikiwiki.jp/simcitybuild | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_DEFINITIONS.green_valley_zone.regionId` | `green_valley` | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_DEFINITIONS.cactus_canyon_zone.name` | Cactus Canyon Zone | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_DEFINITIONS.cactus_canyon_zone.serviceDemand` | medium | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings and https://wikiwiki.jp/simcitybuild | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_DEFINITIONS.cactus_canyon_zone.regionId` | `cactus_canyon` | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_DEFINITIONS.sunny_isles_zone.name` | Sunny Isles Zone | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_DEFINITIONS.sunny_isles_zone.serviceDemand` | medium | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings and https://wikiwiki.jp/simcitybuild | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_DEFINITIONS.sunny_isles_zone.regionId` | `sunny_isles` | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_DEFINITIONS.frosty_fjords_zone.name` | Frosty Fjords Zone | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_DEFINITIONS.frosty_fjords_zone.serviceDemand` | medium | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings and https://wikiwiki.jp/simcitybuild | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_DEFINITIONS.frosty_fjords_zone.regionId` | `frosty_fjords` | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_DEFINITIONS.limestone_cliffs_zone.name` | Limestone Cliffs Zone | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_DEFINITIONS.limestone_cliffs_zone.serviceDemand` | medium | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings and https://wikiwiki.jp/simcitybuild | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_DEFINITIONS.limestone_cliffs_zone.regionId` | `limestone_cliffs` | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_DEFINITIONS.omega_zone.name` | OMEGA Zone | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings and https://wikiwiki.jp/simcitybuild | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_DEFINITIONS.omega_zone.serviceDemand` | high | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings and https://wikiwiki.jp/simcitybuild | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_DEFINITIONS.omega_zone.unlockCondition` | completed NeoMall | sourced | https://simcity-buildit.fandom.com/wiki/Residential_Buildings (Requirements column: NeoMall) | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_DEFINITIONS.residential_zone.stages[0].populationCapacity` | `52` | sourced | https://namu.wiki/w/심시티빌드/시설 and https://scbuildit.hubsinfo.net | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_DEFINITIONS.residential_zone.stages[1].populationCapacity` | `104` | sourced | https://namu.wiki/w/심시티빌드/시설 and https://scbuildit.hubsinfo.net | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_DEFINITIONS.residential_zone.stages[2].populationCapacity` | `154` | sourced | https://namu.wiki/w/심시티빌드/시설 and https://scbuildit.hubsinfo.net | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_DEFINITIONS.residential_zone.stages[3].populationCapacity` | `313` | sourced | https://namu.wiki/w/심시티빌드/시설 and https://scbuildit.hubsinfo.net | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_DEFINITIONS.residential_zone.stages[4].populationCapacity` | `752` | sourced | https://namu.wiki/w/심시티빌드/시설 and https://scbuildit.hubsinfo.net | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_DEFINITIONS.residential_zone.stages[5].populationCapacity` | `1_836` | sourced | https://namu.wiki/w/심시티빌드/시설 and https://scbuildit.hubsinfo.net and https://simcity-buildit.fandom.com/wiki/Residential_Buildings | 2026-11-29 | hubsinfo's final row reads 836; namu.wiki and the published max population agree on 1,836. | — | residential | verified |
| `RESIDENTIAL_DEFINITIONS.tokyo_town_zone.stages[0].populationCapacity` | `52` | sourced | https://scbuildit.hubsinfo.net | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_DEFINITIONS.tokyo_town_zone.stages[1].populationCapacity` | `125` | sourced | https://scbuildit.hubsinfo.net | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_DEFINITIONS.tokyo_town_zone.stages[2].populationCapacity` | `185` | sourced | https://scbuildit.hubsinfo.net | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_DEFINITIONS.tokyo_town_zone.stages[3].populationCapacity` | `375` | sourced | https://scbuildit.hubsinfo.net | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_DEFINITIONS.tokyo_town_zone.stages[4].populationCapacity` | `902` | sourced | https://scbuildit.hubsinfo.net | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_DEFINITIONS.tokyo_town_zone.stages[5].populationCapacity` | `2_204` | sourced | https://scbuildit.hubsinfo.net and https://simcity-buildit.fandom.com/wiki/Residential_Buildings | 2026-11-29 | Final value corrected to the sourced 2,204 max population. | — | residential | verified |
| `RESIDENTIAL_DEFINITIONS.parisian_zone.stages[0].populationCapacity` | `52` | sourced | https://scbuildit.hubsinfo.net | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_DEFINITIONS.parisian_zone.stages[1].populationCapacity` | `125` | sourced | https://scbuildit.hubsinfo.net | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_DEFINITIONS.parisian_zone.stages[2].populationCapacity` | `185` | sourced | https://scbuildit.hubsinfo.net | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_DEFINITIONS.parisian_zone.stages[3].populationCapacity` | `375` | sourced | https://scbuildit.hubsinfo.net | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_DEFINITIONS.parisian_zone.stages[4].populationCapacity` | `902` | sourced | https://scbuildit.hubsinfo.net | 2026-11-29 | — | — | residential | verified |
| `RESIDENTIAL_DEFINITIONS.parisian_zone.stages[5].populationCapacity` | `2_019` | sourced | https://scbuildit.hubsinfo.net and https://simcity-buildit.fandom.com/wiki/Residential_Buildings | 2026-11-29 | — | — | residential | verified |
| `Building.evolutionStage` / `BuildingPlan.stageIndex` / `refreshedAt` / `expiresAt` / `lastMovedAt` / `CityState.residentialZonesMigratedAt` | new optional save fields | unsourced | n/a | 2026-11-29 | State fields, not game values; old saves lack them and fall back to definition defaults or are converted by `migrateResidentialZones`. | Added for the residential lifecycle; no published equivalent values exist. | residential | approximation |

## Supply catalogue (`lib/game/supply.catalogue.ts`, Milestone 3 supply-data integration, 2026-11-29)

Tiered factory buildings, raw-material production jobs, commercial buildings/recipes, Trade Depot max prices and the City Hall tax model, encoded from the community-reference pack in `1/` (wikiwiki.jp/simcitybuild, scbuildit.hubsinfo.net, simcity-buildit.fandom.com). Every value is `corroborated_community_reference` or `community_reference_unverified` — none is `measured`; in-game captures are still required before any value can be promoted. Rows the sources flag as anomalous/conflicted are kept out of runtime-ready fields and recorded with their review status.

| Constant | Value | Status | Source | Retrieved | Reason | Placeholder rationale | Area | Confidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `FACTORY_BUILDINGS` | 10 placeable factories (5 standard tiers + 5 regional) + slots/pollution/production scope | sourced | https://wikiwiki.jp/simcitybuild/工業 and https://scbuildit.hubsinfo.net/database/?ISubCateg=Factory | 2026-11-29 | — | Standard-tier prices/slots corroborated; regional rows community_reference_unverified; footprints/build times not published (4x4/60 s placeholders in BUILDINGS). | supply | verified |
| `AD_FACTORY_DEFINITION` | Ad Factory catalogue entry (level 4, 5 slots, ad-charge mechanic) | sourced | https://wikiwiki.jp/simcitybuild/工業 | 2026-11-29 | — | Catalogue-only; the source warns its ad-charge loop is not a normal factory, so it is not a placeable BUILDINGS row. | supply | verified |
| `FACTORY_COUNT_BY_LEVEL` | max factories per city level (1 at L1 up to 12 at L58) | unsourced | https://wikiwiki.jp/simcitybuild/工業 | 2026-11-29 | Community table; the source itself is not EA official and starting count is inferred. | community_reference_unverified; not yet wired into placement limits. | supply | approximation |
| `RAW_MATERIAL_JOBS` | 11 standard + 5 regional raw-material jobs: unlock level, seconds per unit, depot max price | sourced | https://scbuildit.hubsinfo.net/database/?ISubCateg=Raw-Materials and https://wikiwiki.jp/simcitybuild/工業 | 2026-11-29 | — | Standard rows corroborated; regional rows community_reference_unverified. | supply | verified |
| `STANDARD_RAW_MATERIAL_IDS` | derived list of standard raw-material ids | unsourced | none found | 2026-11-29 | Derived identifier list; holds no game value of its own. | Convenience export. | supply | approximation |
| `REGIONAL_RAW_MATERIAL_IDS` | derived list of regional raw-material ids | unsourced | none found | 2026-11-29 | Derived identifier list; holds no game value of its own. | Convenience export. | supply | approximation |
| `COMMERCIAL_BUILDINGS` | 19 shops: price, unlock level, three star-upgrade price/level pairs | sourced | https://wikiwiki.jp/simcitybuild/商業 | 2026-11-29 | — | community_reference_unverified; empty source cells kept as null, not defaulted. | supply | verified |
| `COMMERCIAL_RECIPES` | 89 recipes: inputs, minutes, speed-up cost, unlock level, required shop star, depot max price | sourced | https://wikiwiki.jp/simcitybuild/商業 and https://wikiwiki.jp/simcitybuild/生産時間 | 2026-11-29 | — | community_reference_unverified; anomalous/conflicted rows (sports_drink, football_shoes, protein_bar, kite, teddy_bear, car_tire, face_cream, fish_soup, fruit_and_berries price) keep review status and unresolved fields. | supply | verified |
| `TRADE_MAX_PRICE_STATUS` | per-item Trade Depot max price or null for conflicted rows | sourced | https://simcity-buildit.fandom.com/wiki/Trade_Depot and https://wikiwiki.jp/simcitybuild/商業 | 2026-11-29 | — | Seller's maximum listing price only; NOT a resident sale price and NOT a GTHQ midpoint (none published). Conflicted rows stay null. | supply | verified |
| `CITY_TAX_MODEL` | happiness→tax-rate brackets + piecewise population formula | unsourced | https://wikiwiki.jp/simcitybuild/税率と収入 | 2026-11-29 | Single community reference; the accumulation window is unstated. | community_reference_unverified; incompatible with the current per-resident hourly zone tax — recorded but NOT wired into the engine pending in-game validation. | supply | approximation |

## City Hall tax + Citizen Deals reference (`lib/game/cityTax.ts`, `lib/game/shipments.ts`, pack `buildit-cityhall-citizendeals-reference-2026-11-29`, 2026-11-29)

Community-reconstructed tax formula and deal mechanics. Classification is `community_reference` — NOT official_verified and NOT measured. The 336,710-population tax observation conflicts with the piecewise model (predicted ~16,260.78 vs observed 8,153) and remains unresolved; the pack's `city_tax_examples.csv` also contains one arithmetic typo (pop 5000 row claims 2881.5 where its own formula gives 2879.5). Deal reward generation is `unknown` — no supported `value × multiplier` rule exists; depot max prices are explicitly NOT substituted.

| Constant | Value | Status | Source | Retrieved | Reason | Placeholder rationale | Area | Confidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `populationBase` / `POPULATION_BANDS` | piecewise [min,max) bands: 5995+1.68p / 10665+0.7465p / 35740+0.2432p / 51000+0.09p / 84000+0.024p | sourced | https://wikiwiki.jp/simcitybuild/税率と収入 and pack city_tax_model.json | 2026-11-29 | — | community_reference; exclusive upper bounds per pack CSV; Capital City population only. | tax | verified |
| `happinessTaxRate` / `HAPPINESS_BRACKETS` | 0-9→0% … 90-100→20% | sourced | https://wikiwiki.jp/simcitybuild/税率と収入 | 2026-11-29 | — | community_reference. | tax | verified |
| `dailyTaxUnrounded` | base(pop) × ratePercent/100, unrounded | sourced | https://wikiwiki.jp/simcitybuild/税率と収入 | 2026-11-29 | — | Rounding unknown by design; internal value stays decimal until in-game display is captured. | tax | verified |
| `CITY_TAX_INTERVAL_SECONDS` | 86,400 (24h daily collection) | sourced | https://forums.ea.com/discussions/simcity-buildit-en/daily-income/10472062 | 2026-11-29 | — | community_reference; continuous-vs-fixed-daily accrual unconfirmed. | tax | verified |
| `CITY_TAX_SCOPE` | Capital City only; satellites excluded | sourced | https://forums.ea.com/discussions/simcity-buildit-en/daily-income/10472062 | 2026-11-29 | — | community_reference; validate before enabling regional tax. | tax | verified |
| `TAX_ANOMALY_336710` | model 16,260.78 vs forum 8,153 at pop 336,710 / 99% | unsourced | https://forums.ea.com/discussions/simcity-buildit-en/tax-is-a-percentage-of-what-simcity-buildit/10363910 | 2026-11-29 | Material unresolved conflict; do not pick a rounding rule or alter the formula to match either value. | Recorded as unresolved_conflict with both numbers. | tax | approximation |
| `SIMULATED_DEAL_REWARD_FIXTURE` | fractionOfReferenceValue 1.0, provenance `approximation` | unsourced | none found | 2026-11-29 | No supported reward-generation formula exists (pack rewardAlgorithm.status = unknown). | Development placeholder only; real rule requires capture set per data/citizen-deals/capture-template.csv. | deals | approximation |
| `generateDeals` regional path | single offer, regional_simoleons + regionalCurrencyId, held-items-only pool | sourced | https://www.reddit.com/r/SCBuildIt/comments/15gellg/ | 2026-11-29 | single_player_observation, low confidence. | Implemented as documented observation pending captures. | deals | approximation |
| `refreshDeals` Epic Project suppression | no new deals while an epic project is active | sourced | https://simcity.fandom.com/wiki/Business_deal | 2026-11-29 | community_reference. | — | deals | verified |
| `data/citizen-deals/capture-template.csv` | capture schema: item, qty, currency, amount, version, screenshot | unsourced | pack citizen_deal_capture_template.csv | 2026-11-29 | Template for measured deal captures; rows become `measured` only with screenshot + game version. | Empty template awaiting in-game captures. | deals | approximation |
