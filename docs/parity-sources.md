# Parity sources

Every numeric design value that is not derived from a published rule is recorded here with its value, status and source note.

- **sourced**: the value comes from a published SimCity BuildIt rule or document, named in the note.
- **unsourced**: the value is an invented design choice or a placeholder (marked TUNE or SRC? in the plan). EA does not publish most costs, so it can change freely.

Meaning and defaults for tuning constants are also in `docs/tuning.md`.

## Exports of `lib/game/tuning.ts`

One row per exported constant. Type-only exports (`CombatCost`, `AttackActionDef`, `DisasterCardDef`) hold no values and are not listed.

| Constant | Value | Status | Source note |
| --- | --- | --- | --- |
| `FIRST_REGION_CAPITAL_LEVEL` | `25` | unsourced | Invented design choice; Capital_City level that unlocks the first Themed_Region. |
| `REGION_POPULATION_MILESTONES` | `forest: 0, desert: 15_000, industrial: 250_000, tundra: 1_000_000, island: 10_000_000` | unsourced | Placeholder thresholds (TUNE). Ladder order forest, desert, industrial, tundra, island follows the M1 plan; the numbers are not published. |
| `PORT` | `minCrates: 6, maxCrates: 12, shipDurationMs: 14_400_000 (4 h), baseMaxQty: 3, levelsPerQty: 10, maxQtyCap: 12, rewardMultiplier: 1.5, bonusFraction: 0.25, arrivalWaitMs: 3_600_000 (1 h), skipBaseCost: 1, skipCostPerHour: 1` | unsourced | Invented design choices for the Port. |
| `STREETCARS` | `stopBuildingId: "streetcar_stop", trackBuildingId: "streetcar_track", demandReductionFactor: 0.7, serviceRadius: 12, speedTilesPerSecond: 1.5` | unsourced | Invented design choices; ids are internal names, the numbers are not published. |
| `HOT_SPOT_UPGRADE_COSTS` | `[100, 250, 600, 1500]` | unsourced | Placeholder (TUNE). Regional_Currency cost to raise a Hot_Spot from level n to n + 1 (index n - 1); EA does not publish it. |
| `hotSpotBonusFactor` growth | `1 + (level - 1) * 0.15` | unsourced | Invented design choice (TUNE); EA does not publish per-level Hot_Spot bonus growth. Multiplies each Hot_Spot's `bonusValue` before the max-not-sum step; `SPECIALIZATION_CAPS` still bounds the result. |
| `TRAINS` | `trackBuildingId: "train_track", stationBuildingId: "train_station", speedTilesPerSecond: 3, dwellSeconds: 20, passengersPerThousandResidentsPerHour: 40, stationCapacity: 200, capacityByLevel: [20, 30, 45, 65, 90], railCurrencyPerPassenger: 1, buyCost: 5000, upgradeCostByLevel: [200, 600, 1500, 4000], maxLevel: 6, maxTrains: 6, tripsPerSettle: 500` | unsourced | Invented design choices; EA does not publish these. Level 6 capacity holds the level-5 value (`capacityByLevel` has 5 entries). The 5 -> 6 upgrade reuses the last cost, 4000 (`upgradeCostByLevel` has 4 entries). `maxTrains` applies per Rail_Line. |
| `VU_TOWER` | `buildingId: "vu_tower", unlockPopulation: 90_000, cost: 40_000, maxLevel: 5, cooldownMs: 3_600_000 (1 h), upgradeCostByLevel: [100, 300, 700, 1500], disasters: { vu_blackout: { requiredLevel: 1, items: { vu_circuit: 1 }, radius: 4, basePoints: 20, pointsPerBuilding: 2 }, vu_tremor: { requiredLevel: 2, items: { vu_coil: 1, vu_circuit: 1 }, radius: 5, basePoints: 40, pointsPerBuilding: 3 }, vu_meltdown: { requiredLevel: 3, items: { vu_lens: 1, vu_coil: 1 }, radius: 6, basePoints: 70, pointsPerBuilding: 4 } }` | unsourced | Invented design choices; EA does not publish these. Upgrade costs are in Vu_Points. |
| `vu_circuit`, `vu_coil`, `vu_lens` (Special_Items) and their keyed reward rows (`golden_vu_circuit`, `platinum_vu_coil`, `platinum_vu_lens`) | `maxHeld: 99`; weights 2, 2, 1 | unsourced | Invented names, caps and drop weights. |
| `vu_tower` (building) | `3x3, cost 40_000 Simoleons, buildSeconds: 7200, jobs: 20, unlockPopulation: 90_000` | unsourced | Invented footprint, build time and jobs. |
| `MAYORS_PASS` | `tiers: 30, seasonMs: 2_592_000_000 (30 days), price: { premium: 100, premium_plus: 250 } City_Cash, premiumPlusStorageBoost: { amount: 100, durationMs: 604_800_000 (7 days) }` | unsourced | Invented design choices; `premiumPlusStorageBoost` is an unsourced placeholder. Purchases are simulated, so the prices are not real prices. |
| `CONTEST` | `assignmentsPerWeek: 5, weeklyPassPointCap: 500, leagueCount: 6, promotionFraction: 0.2` | unsourced | Placeholder tuning for weekly Assignments and Contest of Mayors leagues; EA does not publish these numbers. |
| `CITY_WARS_CONFIG` | `maxMemberDifference: 5, roundDurationMs: 86_400_000 (24 h), matchmakingPeriodMs: 900_000 (15 min), minMembers: 2, participationReward: 200, winnerReward: 500, maxRetries: 3, retryIntervalMs: 10_000, defenceReductionPercent: 50, repairCostPerDamagePoint: 10, maxBuildingDamage: 100, monsterHealth: 1_000, monsterAttackIntervalMs: 600_000, monsterMaxStrikesPerSweep: 3, monsterStrikeDamage: 15, monsterVictoryPool: 1_000` | unsourced | Invented design choices for City Wars and Monster_Trouble. |
| `ATTACK_ACTIONS` | `graffiti` (200 Simoleons, 10 pts, 60 s cooldown, 1 hit, 10 dmg); `wrecking_crew` (1_000 Simoleons, 40 pts, 300 s, 2 hits, 25 dmg); `air_strike` (3 City_Cash, 120 pts, 900 s, 3 hits, 40 dmg); `shield_wall` (500 Simoleons, 15 pts, 600 s, defence for 3_600_000 ms, 100 monster dmg) | unsourced | Invented costs, points, cooldowns and damage. |
| `ARCHITECT_SHOP` | `slots: 4, rotationMs: 86_400_000 (24 h)` | unsourced | Placeholder (TUNE); EA does not publish the Architect's Shop slot count or rotation length. The offer pool in `lib/game/architect.ts` is original. |
| `VIP_RATE` | `10` (VIP points per City Cash spent) | unsourced | Placeholder (TUNE); EA does not publish the VIP rate. `VIP_MILESTONES` in `lib/game/vip.ts` are likewise placeholders. |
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

`ARCHITECT_SHOP` and `VIP_RATE` (added to `lib/game/tuning.ts` by M8 task 15.2) are in the main table above. These other M8 items are also unsourced placeholders, because EA does not publish the numbers:

- **Meteorology Center**: its building values (cost, footprint, build time, jobs, unlock) and the forecast and disaster-warning tuning are invented.
- **VIP milestones**: `VIP_MILESTONES` in `lib/game/vip.ts`, the point thresholds and their rewards, are placeholders (TUNE).
- **Architect pool**: the offer pool in `lib/game/architect.ts`, its items, prices and weights, is original and unsourced.

## Constants added in `lib/game/config.ts` by M10 (task 19.1)

| Constant | Change | Value | Status | Source note |
| --- | --- | --- | --- | --- |
| `TRAFFIC.assignmentChunks` | New | `2` | unsourced | Invented tuning (TUNE). Number of parts each zone's trip is split into when routed, so parallel roads of equal cost share load. `loadPerResident` and `loadPerCommercialActivity` are unchanged. |
