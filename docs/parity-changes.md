# Parity change log

Each change to shipped behavior or to an existing test made by `buildit-parity-gap-closure` is recorded here, grouped by milestone. Each entry names the earlier spec whose behavior or test it changes.

## M1 Region ladder

| Change | Previous behavior | New behavior | Affected spec |
|---|---|---|---|
| Region ladder reorder | `THEMED_REGIONS` was `industrial, forest, tech, desert, island, tundra` with milestones 0 / 15,000 / 40,000 / 80,000 / 150,000 / 300,000 | `THEMED_REGIONS` is `forest, desert, industrial, tundra, island`. `forest` unlocks at Capital level 25 (`FIRST_REGION_CAPITAL_LEVEL`). Population milestones are desert 15,000, industrial 250,000, tundra 1,000,000, island 10,000,000 | `mayors-network-online`, `buildit-parity-completion` |
| `tech` region retired | `tech` was a foundable ladder region | `tech` moved to `RETIRED_REGIONS` with `retired: true`. Founding it returns `unknown_theme`. Existing `tech` Satellite_Cities still resolve through `ALL_REGION_DEFS`, and `highland_bits` stays spendable | `mayors-network-online`, `buildit-parity-completion` |
| `lib/game/tuning.test.ts` updated | Asserted the old `REGION_POPULATION_MILESTONES` map | Asserts the new five-region map | `buildit-parity-completion` |
| `lib/game/satellite.test.ts` updated | Used the first `THEMED_REGIONS` entry for the transfer test and had no retired-region case | Transfer test uses `industrial` by id. New test checks that `tech` cannot be founded, still resolves, and that the ladder ids are in order | `mayors-network-online`, `buildit-parity-completion` |
| Tests no longer index `THEMED_REGIONS` by position | `lib/server/__tests__/satellite.db.test.ts`, `lib/game/__tests__/mn-property-22.test.ts` and `lib/game/__tests__/bpc-property-27-31-region-ladder.test.ts` used `THEMED_REGIONS[0]` / `[1]` / `[index]` | They look regions up with `THEMED_REGIONS.find(r => r.id === "...")` (`forest`, `desert`), so later reorders do not break them | `mayors-network-online` (Property 22), `buildit-parity-completion` (Properties 27 to 31) |

## M2 Trains

| Change | Previous behavior | New behavior | Affected spec |
|---|---|---|---|
| Streetcar tests | No streetcar test changed | None. `lib/game/streetcars.ts` is unchanged, and the Train system lives in separate modules (`lib/game/trains.ts`, `TRAINS` in `lib/game/tuning.ts`) | `buildit-parity-completion` |
## M7 Future District
| Change | Previous behavior | New behavior | Affected spec |
|---|---|---|---|
| `lib/game/__tests__/property-1.test.ts` generator | `PLACEABLE` included every non-fixed building | `PLACEABLE` excludes `futureOnly` buildings. `validatePlacement` rejects them with code `locked` outside a Future District, which is not the plot lock the property checks | `simcity-buildit-parity` (Property 1) |
## M5 Events and contest
| Change | Previous behavior | New behavior | Affected spec |
|---|---|---|---|
| RNG helpers moved | `hashString`, `rngFor` and `randInt` lived in `lib/game/disasters.ts` | They live in `lib/game/rng.ts`, moved verbatim, so seeded output is unchanged. `lib/game/disasters.ts` imports only `randInt` and `rngFor` from `./rng`. `lib/game/contest.ts` uses the same two helpers | `simcity-buildit-parity` |
| Contest module | No contest | `lib/game/contest.ts` adds the Contest_Week assignments, built on `addPassPoints` from `lib/game/mayorsPass.ts`. `lib/game/events.ts` is unchanged | `buildit-parity-completion` |
| `Weekend Builders` and `Trade Festival` | Defined in `EVENT_TEMPLATES` (`lib/game/config.ts`) and driven by `lib/game/events.ts` | No change. `lib/game/__tests__/property-55.test.ts` and `lib/game/disasters.test.ts` pass (16 tests) | `simcity-buildit-parity` (Property 55) |

## M6 Hot Spots
| Change | Previous behavior | New behavior | Affected spec |
|---|---|---|---|
| Hot_Spots unlock Population | `HOT_SPOTS.unlockPopulation` was 4,000 | 1,000 | `buildit-parity-completion` |
| Region-tied Hot_Spots | Six Hot_Spots with no region tie | Five Hot_Spots, one per `THEMED_REGIONS` entry (`spec_hot_forest_cafe`, `spec_hot_desert_bazaar`, `spec_hot_industrial_pier`, `spec_hot_tundra_lodge`, `spec_hot_island_resort`), each with `nativeRegion` and `maxLevel` 5 | `buildit-parity-completion` |
| Old Hot_Spots retired | `spec_food_court`, `spec_night_market`, `spec_beach_club`, `spec_rooftop_lounge`, `spec_tech_hub`, `spec_skyline_lofts` were placeable | Kept with `retired: true`: saves still load and their bonus still applies, but placement is rejected and the Build_Menu omits them | `buildit-parity-completion` |
| Hot_Spot level factor | Bonus was the flat `bonusValue` | `specializationBonusFor` multiplies each Hot_Spot's `bonusValue` by `hotSpotBonusFactor(level)` (`1 + (level-1)*0.15`) before the max-not-sum step; `SPECIALIZATION_CAPS` still bounds the result | `buildit-parity-completion` |
| `property-19`, `property-1`, `bpc-property-32-34-specializations` and `components/ui-logic.test.ts` updated | Placement and Build_Menu tests drew from every building | They skip `retired` buildings, which can no longer be placed | `simcity-buildit-parity`, `buildit-parity-completion` |
## M7 Currency and economy
| Change | Previous behavior | New behavior | Affected spec |
|---|---|---|---|
| Premium currency label | The UI showed "City Cash" | `CURRENCY_LABELS` in `lib/game/config.ts` (`simoleons: "Simoleons"`, `cityCash: "SimCash"`) supplies every visible name in `components/` and the `unaffordable` message in `lib/game/engine.ts`. The `cityCash` field, ledger kinds and DB columns are unchanged | `buildit-parity-gap-closure` |
| Mayor's Pass thresholds explicit | `MAYORS_PASS_THRESHOLDS` was computed from `MAYORS_PASS_THRESHOLD_BASE` (100) and `MAYORS_PASS_THRESHOLD_STEP` (10) as `BASE*t + STEP*t*(t-1)` | `MAYORS_PASS_THRESHOLDS` in `lib/game/config.ts` is a literal array of 30 strictly increasing numbers (100 to 11,700) with the same values. The two constants are removed from `lib/game/tuning.ts` and `docs/parity-sources.md`. `tierForPoints` and `pointsToCompleteTrack` read the array unchanged. `lib/game/tuning.test.ts` no longer imports the constants | `buildit-parity-gap-closure` |
| Mayor's Pass rewards explicit | `MAYORS_PASS_REWARDS` was built by a `passReward` multiplier function | `MAYORS_PASS_REWARDS` is a literal per-tier table for each track (`free`, `premium`, `premium_plus`) with the same reward values as before; `passReward` in `config.ts` is removed | `buildit-parity-gap-closure` |

## M8 VIP Club and Architect's Shop
| Change | Previous behavior | New behavior | Affected spec |
|---|---|---|---|
| VIP spend hook in the ledger | `recordCityDiff` in `lib/server/ledger.ts` only wrote ledger entries for a city diff | After inserting the entries, it calls `recordVipSpend` (`lib/server/vipClub.ts`) in the same transaction whenever the `cityCash` delta is negative, crediting VIP points at `VIP_RATE` per City Cash spent. Ledger entries and balances are unchanged | `buildit-parity-gap-closure` (Req 14.6) |
## M10 Traffic model
| Change | Previous behavior | New behavior | Affected spec |
|---|---|---|---|
| `computeTraffic` body | Total demand (`population * loadPerResident` plus shop activity) was divided evenly over every connected road segment | Each active residential zone routes its share of the population to the nearest reachable shop or job through `findRoute`; load lands only on the segments of that route. Trips split into `TRAFFIC.assignmentChunks` parts so equal parallel roads share load. Zones with no reachable destination add none. Signature and return type unchanged | `simcity-buildit-parity` (Req 10) |
| `lib/game/__tests__/property-22.test.ts` | Single road with no buildings carried `population * loadPerResident` | The city adds one home and one shop beside the road, so a trip exists; expected load is `population * loadPerResident + loadPerCommercialActivity`, still scaled by the reduction multiplier | `simcity-buildit-parity` (Property 22) |
| `lib/game/__tests__/property-29.test.ts` | Asserted load equals total demand divided by connected road count | Asserts load keys, non-negativity, congestion iff load > capacity, and zero load when there is no residential zone | `simcity-buildit-parity` (Property 29) |

# buildit-mechanics-parity-rebuild

Entries below are planned supersessions known at the end of task 1.1. Each entry states the old behavior, the new behavior and the affected tests. The status column is `planned` until the rewriting task completes. Tests are named by their current file; the rewriting task confirms the exact list and updates the entry.

## Regions

| Change | Previous behavior | New behavior | Affected test files | Status |
|---|---|---|---|---|
| Official regions | Five custom regions (`forest`, `desert`, `industrial`, `tundra`, `island`) plus retired `tech` | Green Valley, Cactus Canyon, Limestone Cliffs, Frosty Fjords and Sunny Isles, gated by Capital level 25 and population 15,000 / 250,000 / 1,000,000 / 10,000,000 | `lib/game/tuning.test.ts`, `lib/game/satellite.test.ts`, `lib/server/__tests__/satellite.db.test.ts`, `lib/game/__tests__/mn-property-22.test.ts`, `lib/game/__tests__/bpc-property-27-31-region-ladder.test.ts` | planned |

## Trains

| Change | Previous behavior | New behavior | Affected test files | Status |
|---|---|---|---|---|
| Passive passengers and Rail Currency | Stations create passengers from population and accrue Rail Currency with no player action | Passengers and tokens come only from completed Delivery_Tasks | tests of `lib/game/trains.ts` (`lib/game/trains.test.ts` and the train property tests) | planned |
| Level-based trains | A train has a level (1 to 6) with a capacity and an upgrade cost | A train has a Train_Config of Train_Cars bought in the Train_Shop | tests of `lib/game/trains.ts` | planned |
| Rail Currency migration | Saved trains hold levels and Rail Currency | Each train converts to a default Train_Config, and consumed upgrades are refunded as Rail_Tokens | `lib/server/saveMigration` tests | planned |

## OMEGA

| Change | Previous behavior | New behavior | Affected test files | Status |
|---|---|---|---|---|
| Future District removed | A separate Future District holds OMEGA buildings | OMEGA buildings are placed in the main city | `lib/game/__tests__/future-district.test.ts` (deleted), `gap-property-17-future-founding.test.ts` (deleted), `gap-property-18-future-only-placement.test.ts` (deleted), `property-1.test.ts`, `config.test.ts`, `components/regional-props.test.ts`; replaced by `lib/game/omega.test.ts` | done (task 4.1) |
| Neo Credits and Neo Exchange removed | Neo Credits are bought and sold in the Neo Exchange | NeoSimoleons come from NeoMall sales and the NeoBank (task 4.2) | `lib/game/__tests__/gap-property-19-neo-credits.test.ts` (deleted), `lib/server/__tests__/neoActions.test.ts` (deleted), `lib/server/__tests__/neoExchange.db.test.ts` (deleted), `gap-property-20-courier-drone.test.ts` (deleted), `gap-regression.test.ts`; replaced by `lib/game/omega.test.ts` | done (task 4.1) |
| Generic OMEGA products removed | Two generic materials (`omega_alloy`, `omega_crystal`) and two items (`omega_cell`, `omega_core`) | OMEGA components and research items are made in the OMEGA_Lab and OMEGA_Research_Center | `lib/game/config.test.ts` (omega recipe tests rewritten as removal checks); replaced by `lib/game/omega.test.ts` | done (task 4.1) |
| OMEGA upgrade levels without sourced data | n/a | Levels 2 to 6 of `OMEGA_UPGRADE_LEVELS` have no sourced Simoleon, component or research quantities (placeholders) | `lib/game/omega.test.ts` | done (task 4.1) |
| Future District migration | Saves hold Future District data and Neo Credits | The OMEGA model, with each conversion logged | `lib/server/saveMigration` tests | planned |

## Dr. Vu

| Change | Previous behavior | New behavior | Affected test files | Status |
|---|---|---|---|---|
| Invented disasters removed | `vu_blackout`, `vu_tremor` and `vu_meltdown` | A sourced Disaster_Catalogue with item requirements, radius, cooldown, rewards and a Recovery_Loop | `lib/game/vu.test.ts`, `lib/game/__tests__/gap-property-11..16-vu-*.test.ts`, `lib/server/__tests__/vuActions.test.ts` | done (task 5.1) |
| Vu_Tower build time | `vu_tower` builds in 7,200 s | 43,200 s, from the wiki | `lib/game/vu.ts` tests that read the building | done (task 5.1) |
| Vu cooldown is per disaster | One tower-wide cooldown (`lastLaunchAt`, 1 h) | Each disaster id has its own cooldown (`VuState.cooldowns`); `lastLaunchAt` is kept as the last launch time | `gap-property-14-vu-cooldown.test.ts`, `vu.test.ts` | done (task 5.1) |
| Vu_Points awarded per disaster | `basePoints + pointsPerBuilding * buildings hit` | The sourced Vu_Points of the disaster (1 to 6), credited with `golden_key` rewards at launch, once per idempotency key | `gap-property-13-vu-points.test.ts`, `gap-property-11-vu-launch-gate.test.ts` | done (task 5.1) |
| Vu tower levels | 5 levels, upgrade costs 100 to 1500 Vu_Points | 18 levels, 17 placeholder Vu_Points costs (`VU_UPGRADE_POINTS`, unsourced) | `gap-property-15-vu-upgrade.test.ts` | done (task 5.1) |
| Vu launch request id | `disasterType` is `vu_blackout`, `vu_tremor` or `vu_meltdown` | `disasterType` is a `DISASTER_CATALOGUE` id such as `meteor_strike_1` | `lib/server/__tests__/vuActions.test.ts` | done (task 5.1) |

## Contest

| Change | Previous behavior | New behavior | Affected test files | Status |
|---|---|---|---|---|
| Fixed weekly assignments | Five fixed `ASSIGNMENT_TEMPLATES`, no choice, no reroll | Assignment_Choices per slot and a Reroll limit | tests of `lib/game/contest.ts`, `lib/server/contest` tests | done in `lib/game/contest.ts` and `contest.catalogue.ts` (task 6.1) |
| Assignment catalogue | Eight `ASSIGNMENT_TEMPLATES` with league-scaled targets, plus `FESTIVAL_OF_LIGHTS_ASSIGNMENTS` | `ASSIGNMENT_CATALOGUE` with fixed targets and timers. `gap-property-23` no longer asserts league-monotonic targets | `lib/game/__tests__/gap-property-23-assignment-targets.test.ts`, `m8-units.test.ts`, `contest.test.ts` | done |
| League reward | `100 * (league + 1)` | `LEAGUE_REWARD_TABLE` (same values), `claimLeagueReward` pays once | `lib/game/contest.test.ts` | done |

## Mayor's Pass

| Change | Previous behavior | New behavior | Affected test files | Status |
|---|---|---|---|---|
| Fixed 30 day season | `passSeasonAt` always returns a season from a fixed epoch | `passSeasonAt` reads a Season_Calendar and returns `undefined` outside every season | tests of `lib/game/mayorsPass.ts`, `lib/server/mayorsPass` tests | `lib/game/mayorsPass.property.test.ts`, `lib/game/tuning.test.ts` | done (task 7.1) |
| Season state, weekly cap, claims | One 30 day epoch window; no per-season reset or weekly cap in the Pass module; `MAYORS_PASS.seasonMs` | `SEASON_CALENDAR` in `lib/game/mayorsPass.catalogue.ts`; `nextSeasonAfter`, `enterSeason` (zero points and claims per season), `awardSeasonPoints` (weekly cap `PASS_WEEKLY_POINT_CAP`, clamps and discards the rest, no accrual outside a season); claims outside a season or after its end are rejected with `season_ended`. `MAYORS_PASS.seasonMs` removed | `lib/game/mayorsPass.property.test.ts`, `lib/game/tuning.test.ts` | done (task 7.1); server and panel wiring in 7.2 |

## Festival of Lights

| Change | Previous behavior | New behavior | Affected test files | Status |
|---|---|---|---|---|
| Festival tokens and building levels | Festival buildings exist without per-level upgrades or tokens | Festival_Token balance, Serenity_Shore and Small_Canal upgrade levels | tests of `lib/game/festival.ts` | planned |

## VIP Club

| Change | Previous behavior | New behavior | Affected test files | Status |
|---|---|---|---|---|
| Permanent VIP points | Points accrue at `VIP_RATE` per City_Cash spent and never reset | Points accrue per Eligible_Purchase and reset each UTC month | tests of `lib/game/vip.ts`, `lib/server/vipClub` tests | `lib/game/vip.ts` rewritten and `VIP_RATE` and `VIP_MILESTONES` removed (task 9.1); `gap-property-38-vip-points.test.ts` rewritten for tiers; server rollover, purchase points and panel done (task 9.2; the City Cash spend hook in `lib/server/ledger.ts` was removed) |

## Meteorology

| Change | Previous behavior | New behavior | Affected test files | Status |
|---|---|---|---|---|
| Time of day | One setting per city with five presets | One setting per Region, unlocked by the Meteorology_Center | tests of `lib/game/lighting.ts` | `lib/game/lighting.region.test.ts`; `regionTimeSettings`, `timeControlUnlocked`, `setRegionTimeOfDay` added (task 10.1); server action and UI pending |

## Hot Spots, Architect_Shop, Port

| Change | Previous behavior | New behavior | Affected test files | Status |
|---|---|---|---|---|
| Hot Spot values | `HOT_SPOT_UPGRADE_COSTS` (4 levels, max level 5) and a 15% bonus growth per level | Max level 10 and native-region currency are sourced; per-level costs and bonus are tables in `hotspots.catalogue.ts` recorded as unsourced; `hotSpotPlacementAllowed` applies the sourced any-region rule; `upgradeHotSpot` rejects at max level with code `max_level` | `lib/game/__tests__/gap-property-28-hotspot-factor.test.ts`, `lib/game/__tests__/gap-property-30-hotspot-upgrade.test.ts`, `lib/game/__tests__/hotspots.test.ts` | done (task 11.1) |
| Architect_Shop | 4 slots and a 24 h rotation from `ARCHITECT_SHOP`; unlimited repeat purchases; offers derived from the window index | Slot count, interval and pool moved to `architect.catalogue.ts` and recorded as unsourced (no source found); offers derive only from the rotation index; each offer can be bought once per player per rotation (`architectPurchases`); rejections name the cause (`not_found`, `already_claimed`, `unaffordable`) | `lib/game/architect.test.ts`, `lib/game/__tests__/gap-property-37-architect-offers.test.ts` | done (task 11.2) |
| Port | Invented crate counts and durations | Sourced values, or `unsourced` rows | tests of `lib/game/port.ts` | done (task 11.3): no source matches, values kept and recorded as Unsourced_Value rows; City Wars differences recorded as intentional deviations, no code change |

## Trains (task 3.1)

| Change | Previous behavior | New behavior | Affected test files | Status |
|---|---|---|---|---|
| Passive passengers and Rail Currency removed | `settleRail` accrued Rail Currency from population | `settleRail` is a no-op export; `collectRail` and `upgradeTrain` always reject | `lib/game/trains.test.ts`; removed `gap-property-6/7/8/9` rail tests | done |
| Train_Shop | `buyTrain` charged `TRAINS.buyCost`; levels 1 to 6 | `buyTrain` creates a train with an empty Train_Config; `purchaseTrainCar` buys 1 of 11 `TRAIN_CARS` by Simoleons, City Cash or Rail_Tokens; `setTrainConfig` validates with `validateTrainConfig` | `lib/game/trains.test.ts`, `lib/game/__tests__/gap-property-5-train-purchase.test.ts` | done |
| Official_Regions | Five custom regions (`forest`, `desert`, `industrial`, `tundra`, `island`) plus retired `tech`, with invented names, goods and unsourced gates | `lib/game/regions.catalogue.ts` defines `OFFICIAL_REGIONS` (Green Valley, Cactus Canyon, Limestone Cliffs, Frosty Fjords, Sunny Isles) with sourced buildings, resources and goods. Gates are Capital level 25, then population 15,000, 250,000, 1,000,000, 10,000,000 (`>=`). The `THEMED_REGIONS` ladder in `config.ts` stays in place for existing cities and tests until the later UI and save steps | `lib/game/regions-migration.property.test.ts`, `lib/game/regions-purchase.property.test.ts` (planned, tasks 2.2 and 2.3) | done |
| Region gate rows | `FIRST_REGION_CAPITAL_LEVEL` and `REGION_POPULATION_MILESTONES` were `unsourced` placeholders | Both rows are `sourced` with URLs and the retrieval date 2026-11-27 | `lib/game/parity-sources.test.ts` | done |
| Region migration (`migrateRegion`) | A city kept its previous custom region id | A city with `satelliteTheme` `forest`, `desert`, `industrial`, `tundra` or `island` is remapped once to `green_valley`, `cactus_canyon`, `limestone_cliffs`, `frosty_fjords` or `sunny_isles` and gets `regionMigratedAt`. Each remap returns one entry `{ previousRegionId, mappedRegionId }` for this log. `tech` maps to none: it stays resolvable by its id, is not on the ladder, and its city data is unchanged | `lib/game/regions-migration.property.test.ts` (planned, task 2.2) | done |
| Regional_Good purchase | Regional goods were `REGIONAL_STORE_ITEMS` granting special items | `purchaseRegionalGood` debits the region currency through `debitRegionalCurrency` and adds the good to the inventory in one state change, or changes nothing. `creditRegionalCurrency`, `debitRegionalCurrency` and `exchangeRegionalCurrency` in `lib/game/store.ts` now also accept Official_Region ids | `lib/game/regions-purchase.property.test.ts` (planned, task 2.3) | done |

## Festival of Lights buildings (task 8.1)

| Change | Previous behavior | New behavior | Affected test files | Status |
|---|---|---|---|---|
| Lantern Pier renamed | `FESTIVAL_SHORE_BUILDING` (`lantern_pier`, "Lantern Pier") was defined but not in `BUILDINGS` | Renamed to Serenity_Shore (`serenity_shore`, "Serenity Shore"); registered in `BUILDINGS` through `FESTIVAL_SEASONAL_BUILDINGS`. `FESTIVAL_SHORE_BUILDING` removed | `lib/game/festival.test.ts`, `lib/game/__tests__/m8-units.test.ts` | done |
| Glimmer Canal renamed | `FESTIVAL_CANAL_ITEM` (`glimmer_canal`, "Glimmer Canal") was defined but not in `BUILDINGS` | Renamed to Small_Canal (`small_canal`, "Small Canal"); registered in `BUILDINGS`. `FESTIVAL_CANAL_ITEM` removed | `lib/game/festival.test.ts`, `lib/game/__tests__/m8-units.test.ts` | done |
| Light buildings registered | `FESTIVAL_LIGHT_BUILDINGS` (`lantern_garden`, `aurora_pavilion`, `beacon_arch`) were not in `BUILDINGS` | Part of `FESTIVAL_BUILDINGS`, in `BUILDINGS` with `seasonal: true`. `FESTIVAL_LIGHT_BUILDINGS` removed | `lib/game/festival.test.ts` | done |
| Seasonal Build_Menu and placement | No seasonal buildings in the menu | `buildMenuGroups(defs, granted, now)` lists seasonal buildings only while `festivalActive(now)`; `validatePlacement(..., now)` rejects them with `season_ended` after the season (`locked` before it) | `components/ui-logic.test.ts` (menu test now passes a season time), `lib/game/festival.test.ts` | done |
| Upgrades, tiers, expiry | None | `upgradeFestivalBuilding`, `claimFestivalTier`, `expireFestivalTokens` in `lib/game/festival.ts`; `CityState.festival.earned` added (optional). Action routes are wired in task 13.1; token credit on assignment completion is task 6.2 | `lib/game/festival.test.ts` | done (pure functions) |

## Task 13.4: Vu, Contest, Pass, VIP, Meteorology and Architect panels

- All six panels use the shared `PanelLayout` (sheet below 768 px). New `components/meteorology-panel.tsx` (hour slider and presets through `setRegionTimeOfDay`) and `components/mechanics-panels-logic.ts`.
- Vu panel lists the catalogue with rewards and the Recovery_Loop actions (`completeRecoveryAction`).
- Known gap: the server has no contest pick or reroll endpoint. The Contest panel holds the picked choice, its timer and the reroll count on the device (localStorage per week and League). Claims and progress stay server-side. A server endpoint with persisted slot state is still needed for Req 10.3 to 10.7 to be authoritative.
## Task 16.1: Test audit for superseded behavior
Audit of `lib/`, `components/`, `app/`, `scripts/` and `e2e/` for tests that assert the superseded behavior. Tests were rewritten (not deleted) when their file is listed. The `planned` rows above are now `done` as listed here.
| Change | Previous behavior | New behavior | Affected test files | Status |
|---|---|---|---|---|
| Train auto-income, Rail Currency, passengers | Stations accrued passengers and Rail Currency passively | Income only from Delivery_Tasks; `settleRail` is a no-op, `collectRail` and `upgradeTrain` reject | `lib/game/trains.test.ts`, `lib/game/rail.test.ts`, `lib/game/railDispatch.test.ts`, `lib/game/trains-*.property.test.ts`, `lib/game/__tests__/gap-property-5-train-purchase.test.ts` | done |
| Future District, Neo Credits, Neo Exchange | Separate district, Neo Credits bought and sold at an exchange | OMEGA in the main city, NeoSimoleons from NeoMall and NeoBank; the old terms remain only in migration code and migration tests | `lib/game/omega.test.ts`, `lib/game/omega-neo.test.ts`, `lib/game/omega*.property.test.ts`, `lib/game/config.test.ts`, `lib/server/__tests__/migrationChain.db.test.ts` | done |
| `vu_blackout`, `vu_tremor`, `vu_meltdown` | Three invented disasters | 18 catalogue ids; `vu.test.ts` asserts the old ids are absent | `lib/game/vu.test.ts`, `lib/game/vu-*.property.test.ts`, `lib/game/__tests__/gap-property-11..15-vu-*.test.ts` | done |
| Fixed contest assignments | Five fixed assignments, no choice | Assignment choices, reroll limit, clamped targets | `lib/game/contest.test.ts`, `lib/game/contest-*.property.test.ts`, `lib/server/__tests__/contest.db.test.ts` | done |
| 30-day Pass epoch | Fixed 30-day epoch | Season calendar, weekly cap, `season_ended` | `lib/game/mayorsPass.property.test.ts`, `lib/game/pass-*.property.test.ts`, `lib/game/tuning.test.ts` | done |
| Custom region names | `forest`, `desert`, `industrial`, `tundra`, `island` | Official regions in `regions.catalogue.ts` plus a one-time migration. The legacy `THEMED_REGIONS` ladder stays in `config.ts` for existing saves, so these tests still assert it on purpose and the official ladder is asserted by the region tests | `lib/game/regions.official.test.ts`, `lib/game/regions.catalogue.test.ts`, `lib/game/regions-migration.property.test.ts`, `lib/game/regions-purchase.property.test.ts`; legacy ladder: `lib/game/satellite.test.ts`, `lib/game/__tests__/gap-region-ladder.test.ts` | done, legacy ladder retained |
| `VIP_MILESTONES`, `VIP_RATE` | Permanent points per City_Cash spent | Monthly points per Eligible_Purchase, tiers | `lib/game/vip.test.ts`, `lib/game/vip-*.property.test.ts`, `lib/game/__tests__/gap-property-38-vip-points.test.ts` | done |
| `HOT_SPOT_UPGRADE_COSTS` | 4 level costs, 15% growth | Catalogue tables, max level 10 | `lib/game/hotspots.property.test.ts`, `lib/game/__tests__/hotspots.test.ts`, `lib/game/__tests__/gap-property-30-hotspot-upgrade.test.ts` | done |
| `ARCHITECT_SHOP` | Constant with repeat purchases | `architect.catalogue.ts`, one purchase per rotation | `lib/game/architect.test.ts`, `lib/game/architect-*.property.test.ts` | done |
| Lantern Pier, Glimmer Canal | Placeholder festival buildings | Serenity Shore, Small Canal | `lib/game/festival.test.ts` | done |
| e2e specs | n/a | Audited `e2e/*.spec.ts`: screens (Satellite, Contests, Mayor's Pass, Port, Store), `data-region`, `pass-tier` and `design-reward` test ids all still exist, so no spec changed. Playwright was not run | `e2e/p1-workflows.spec.ts`, `e2e/visual.spec.ts` | no change needed |
| Payment audit false positive | `components/building-archetypes.ts` comment said "hazard-striped", which matches the forbidden `stripe` pattern | Comment says "hazard-banded". No behavior change | `components/store-logic.test.ts` | done |
| CAMERA_CONFIG audit rows | The eight `CAMERA_CONFIG` unsourced rows were missing from `docs/parity-audit.md` area D | Listed under area D | `lib/game/parity-audit.test.ts` | done |

## Task 11.1 (buildit-parity-audit-remediation): regions, Train_Shop, deliveries, Mass Transit

| Change | Previous value | New value | Row id | Reason |
|---|---|---|---|---|
| None applied | unchanged | unchanged | `REGIONAL_GOOD_PRICE`, `TRAIN_CARS.*`, `MAX_CARS_PER_TRAIN`, `TRAIN_SHOP_TRAIN`, `DELIVERY.*`, `DELIVERY_AWARDS.*`, `RANK_THRESHOLDS`, `TRAIN_PASS_TIERS` | No citable page that could be fetched states these values (fetches failed on 2026-11-28; snippets only). Rows stay `unsourced` and the gaps are listed in the "Sourced value pass" section of `docs/parity-sources.md`. |

## Task 11.2 (buildit-parity-audit-remediation): OMEGA, Dr. Vu, Contest catalogue

| Change | Previous value | New value | Row id | Reason |
|---|---|---|---|---|
| OMEGA II Research Center processing time | `OMEGA_RESEARCH_RECIPES.omega_material_2.durationSeconds` 14_400 | 10_800 | `OMEGA_RESEARCH_RECIPES#durationSeconds` (sourced) | https://simcity-buildit.fandom.com/wiki/OMEGA_Items and `OMEGA_Research_Center` give 1 h, 3 h and 8 h for OMEGA I, II and III. OMEGA I (3_600) and III (28_800) already matched. Test: `lib/game/omega.test.ts`. |
| League promotion and demotion | `CONTEST.promotionFraction` 0.2: top 20% promoted and the same count demoted in every League | Removed. `LEAGUE_PROMOTION_POSITIONS` `[30, 30, 20, 20, 10, 0]`, `LEAGUE_DEMOTION_POSITIONS` `[0, 20, 20, 20, 20, 20]` of `LEAGUE_GROUP_SIZE` 100; `nextLeague` scales them by `ceil(n * positions / 100)` | `CONTEST.promotionFraction`, `LEAGUE_GROUP_SIZE`, `LEAGUE_PROMOTION_POSITIONS`, `LEAGUE_DEMOTION_POSITIONS` (sourced); `contest#promotionDemotion` (unsourced scaling) | https://simcity-buildit.fandom.com/wiki/Contest_of_Mayors lists promotion and demotion positions per League for 100 mayors (same in the 2024 and 2026 snapshots). The scaling to other group sizes is not published. No active copy of 0.2 remains. Tests: `lib/game/__tests__/gap-property-25-league-movement.test.ts` rewritten, `lib/game/contest.test.ts` unchanged and passing. |
| League count | `CONTEST.leagueCount` 6, `unsourced` | 6, `sourced` | `CONTEST.leagueCount` | The same page lists 6 Leagues. Value unchanged. |
| Dr. Vu catalogue | 18 disasters, `VU_MAX_LEVEL` 18, 500 Simoleon repair reward | unchanged | `DISASTER_CATALOGUE.*`, `VU_MAX_LEVEL` | https://tradenotwarclub.wordpress.com/2020/12/08/vu-tower/ and the `Vu_Tower` wiki page agree with the stored values. Cooldown, radius, item kind, Vu_Points to upgrade, caps and weights have no source and stay `unsourced`. |
| Not applied | unchanged | unchanged | `OMEGA_LAB_DURATION_SECONDS`, `OMEGA_UPGRADE_LEVELS`, `NEO_STORAGE_CAPACITY`, `REROLL_COST_SIMOLEONS`, `STANDARD_ASSIGNMENTS`, `ASSIGNMENT_SLOTS`, `WEEKLY_CONTEST_POINT_CAP`, `LEAGUE_REWARD_TABLE`, other OMEGA and Contest rows | The sources give ranges only, describe a different structure (Daily, Weekly Milestone and Bonus Assignments; SimCash replace cost; OMEGA item storage +5), or conflict between the 2024 and 2026 page versions. Listed in the "Sourced value pass: OMEGA, Dr. Vu and Contest" section of `docs/parity-sources.md`. The live wiki failed with ECONNRESET; pages were read from Wayback snapshots. |
## Task 11.3 (buildit-parity-audit-remediation): Mayor's Pass, Festival of Lights, VIP
| Change | Previous value | New value | Row id | Reason |
|---|---|---|---|---|
| Premium+ storage boost amount | `MAYORS_PASS.premiumPlusStorageBoost.amount` 100 | 40 | `MAYORS_PASS.premiumPlusStorageBoost#amount` (sourced) | https://simcity-buildit.fandom.com/wiki/Mayor's_Pass states that Premium+ gives a 40 temporary storage boost for the season. Read from a Wayback Machine snapshot (live page ECONNRESET). `durationMs` stays 7 days (unsourced). Existing boosts expire within 7 days, so no migration. Tests: `lib/game/pass-premium.property.test.ts` reads the constant and passes. |
| Not applied | unchanged | unchanged | `MAYORS_PASS.tiers`, `MAYORS_PASS_THRESHOLDS`, `MAYORS_PASS_REWARDS`, `MAYORS_PASS.price`, `SEASON_CALENDAR`, `PASS_WEEKLY_POINT_CAP` | The wiki states 48 tiers and the Season 56 page lists 48 thresholds, but the table is season-specific, is about 800 times the Game's point scale and has season-themed rewards. Applying it would make tier 1 unreachable under the unsourced weekly cap of 500. Listed in the "Sourced value pass: Mayor's Pass, Festival of Lights and VIP" section of `docs/parity-sources.md`. |
| Not applied | unchanged | unchanged | `FESTIVAL_*` rows, `VIP_MONTHLY_TIERS`, `VIP_PURCHASE_POINTS`, `VIP_PERMANENT_CONVERSION_DIVISOR` | No page that could be read states the values (the EA pages have no Wayback snapshot and fail with ECONNRESET; snippets give no numbers). Rows stay `unsourced`. |
## Task 11.4 (buildit-parity-audit-remediation): Meteorology, Hot Spots, Architect, City Wars, Port
| Change | Previous value | New value | Row id | Reason |
|---|---|---|---|---|
| Hot_Spot upgrade costs | `HOT_SPOT_UPGRADE_COST_BY_LEVEL` `[50, 120, 240, 420, 700, 1100, 1700, 2500, 3600]` | `[2300, 3400, 5000, 7400, 11000, 16500, 24500, 36600, 54600]` | `HOT_SPOT_UPGRADE_COST_BY_LEVEL` (sourced) | https://simcity-buildit.fandom.com/wiki/Hot_Spots (2x2 Hot Spot table, Regional Simoleons per level; Wayback snapshot). All Game Hot_Spots are 2x2. Tests: `lib/game/__tests__/hotspots.test.ts` (new exact-table test); `lib/game/hotspots.property.test.ts` and `gap-property-30-hotspot-upgrade.test.ts` read the function and pass. Existing saves have no migration yet (task 11.6). |
| Port ship stay time | `PORT.shipDurationMs` 14_400_000 (4 h) | 64_800_000 (18 h) | `PORT.shipDurationMs` (sourced) | https://simcity-buildit.fandom.com/wiki/Cargo_Ship_Dock: the ship stays 18 hours. Tests: `lib/game/tuning.test.ts`, `lib/game/__tests__/bpc-property-38-41-port.test.ts`. Ships already stored keep their `departsAt`. |
| Port arrival wait | `PORT.arrivalWaitMs` 3_600_000 (1 h) | 21_600_000 (6 h) | `PORT.arrivalWaitMs` (sourced) | Same page: a new ship arrives 6 hours later. Stored `nextArrivalAt` values keep their time. Same tests. |
| Port skip cost | `PORT.skipBaseCost` 1, `PORT.skipCostPerHour` 1 (1 plus 1 per remaining hour) | 10 and 0 (flat 10 City_Cash) | `PORT.skipBaseCost`, `PORT.skipCostPerHour` (sourced) | Same page: speeding up the arrival costs 10 SimCash regardless of the time left. Same tests, with a new flat-cost assertion. |
| Not applied | unchanged | unchanged | `HOT_SPOT_BONUS_BY_LEVEL`, `HOT_SPOT_NATIVE_REGIONS`, Hot_Spot population goals | The wiki boost is 15% to 80% of an area effect, a different scale from the Game's multiplier on unsourced base bonuses. Population goals need per-region population, which the Game does not have. Rows stay `unsourced`. |
| Not applied | unchanged | unchanged | `TIME_SETTING_STEP`, `TIME_SETTING_MAX`, `PRESET_HOURS`, `HOUR_ANCHORS`, `ARCHITECT_SLOT_COUNT`, `ARCHITECT_ROTATION_MS`, `ARCHITECT_POOL` | No readable page states them: no wiki page exists for the Meteorology Center or the Architect's Shop, and the EA Meteorology post has no snapshot (snippet only). |
| Not applied | unchanged | unchanged | `CITY_WARS_CONFIG.*`, `ATTACK_ACTIONS.*`, `PORT.minCrates`, `maxCrates`, `baseMaxQty`, `levelsPerQty`, `maxQtyCap`, `rewardMultiplier`, `bonusFraction` | `Club_Wars` gives a 12 h preparation, 36 h attack and 12 h cooldown (conflicting with the 46 h cool-down in earlier EA FAQ snippets), 10 members minimum, and War Items and energy per Disaster Card, which the Game does not model. `Cargo_Ship_Dock` gives 3 slots of 1 to 4 items, which does not map to 6 to 12 level-scaled crates. Listed in the 11.4 section of `docs/parity-sources.md`. |


## Task 12.2 (buildit-parity-audit-remediation): audit documents

| Change | Previous value | New value | Row id | Reason |
|---|---|---|---|---|
| Audit status record | 12-item acceptance checklist (8 done, 4 partial, 0 open) | 21-row parity status table: 17 `complete` and 4 `partial` (Mayor's Pass, City Wars and Port, Base building catalogue, Full visual recreation evidence) | `docs/parity-audit.md` "Parity status table" | Requirement 1.4. Statuses are based on the code and tests present at 2026-11-28. No game value changed in this task. |
| Mayor's Pass status | `done` | `partial` | `MAYORS_PASS.tiers` | The source states 48 tiers; the Game keeps 30 because the published thresholds use a different point scale (task 11.3). |
| Drone_Dispatcher call sites | 0 outside tests | 1 (`lib/game/serviceEvents.ts:109`) | `docs/parity-audit.md` | Requirement 6.14. Wired by tasks 2.1 and 2.2. |
| Airport, Epic Projects, Maxis Manor | `defer` (absent) | implemented, `complete` | `AIRPORT_*`, `EPIC_*`, `MAXIS_MANOR_*` | Tasks 6, 7 and 8. Ledger rows exist; unsourced values stay in the Residual_Gap_List. |

## Task 15.1 (buildit-parity-audit-remediation): Mayor's Pass 48 tiers
Retrieval 2026-11-28. Source: https://simcity-buildit.fandom.com/wiki/Mayor%E2%80%99s_Pass_Season_56:_Vibrant_Chicago and https://simcity-buildit.fandom.com/wiki/Mayor's_Pass (Wayback Machine snapshots). Saved progress is migrated by task 15.2 (below).

| Change | Previous value | New value | Row id | Reason |
|---|---|---|---|---|
| Tier count | `MAYORS_PASS.tiers` 30 | 48 | `MAYORS_PASS.tiers` (now sourced) | The wiki states 48 tiers per season since Season 34. |
| Thresholds | `MAYORS_PASS_THRESHOLDS`, 30 invented values (100 to 11,700) | 48 cumulative values, 5,000 to 799,870 (649,870 at tier 38) | `MAYORS_PASS_THRESHOLDS` (now sourced) | The Season 56 per-tier table. |
| Rewards | `MAYORS_PASS_REWARDS`, 30 entries per track | 48 entries per track; tiers 1 to 30 unchanged, tiers 31 to 48 continue the existing 5-tier cycle | `MAYORS_PASS_REWARDS` (unsourced) | Published rewards are season-themed, so tiers 31 to 48 are placeholders. |
| Assignment Pass points | `passPoints` 15 to 25 | 30,000 to 50,000 (2,000 times) | `STANDARD_ASSIGNMENTS`, `FESTIVAL_ASSIGNMENTS` (unsourced) | Tier 1 needs 5,000 points; the best five assignments earn 250,000 a week. |
| Weekly Pass cap | `PASS_WEEKLY_POINT_CAP` 500 | 1,000,000 | `PASS_WEEKLY_POINT_CAP` (unsourced) | Same 2,000 times scale; the cap stays 4 times the best weekly earning. |
| Weekly Assignment Pass cap | `CONTEST.weeklyPassPointCap` 500 | 1,000,000 | `CONTEST.weeklyPassPointCap` (unsourced) | Same scale. |
| Tests | `tuning.test.ts` and `gap-property-33-pass-tiers.test.ts` asserted 30 tiers and 100 to 11,700 | assert 48 tiers, 5,000 / 649,870 / 799,870, 48 rewards per track; `tuning.test.ts` checks tier 1 and tier 48 are reachable in every `SEASON_CALENDAR` season | `lib/game/tuning.test.ts` | Task 15.1. |

## Task 15.2 (buildit-parity-audit-remediation): Mayor's Pass point migration

Pass points are stored only on the server: `mayors_pass_progress.points` and `.weekly_points`, and `contest_weekly_pass_points.points_granted`. `CityState` has no Pass fields, so no `runMigrationChain` step or city marker was added. Migration `migrations/0127_pass_point_scale.sql` (next number after 0126) converts the rows instead.

| Item | Rule |
|---|---|
| `points` | `max(points * 2,000, new threshold of the tier the old total had reached)`, capped at the `integer` maximum. Old tiers 1 to 30 keep their numbers in the new 48-tier table, so the tier reached never drops. Scaling alone already satisfies this for the current tables; the floor guarantees it. Totals below old tier 1 (under 100) scale only. |
| `weekly_points`, `points_granted` | `points * 2,000`, capped at the new weekly cap 1,000,000. |
| Claims | `mayors_pass_claims` is not touched, so claimed tiers stay claimed. Tiers 31 to 48 become claimable only through the new thresholds. |
| Marker | `pass_scale_version` column on both tables: 1 = old unit. Existing rows start at 1, are converted and set to 2; the column default is then 2, so later rows are never rescaled and a re-run changes nothing. |
| Down | Divides version 2 totals by 2,000 (rounded down) and drops the column. Lossy. |
| Pure mirror | `scalePassPoints`, `scaleWeeklyPassPoints`, `OLD_MAYORS_PASS_THRESHOLDS` in `lib/game/auditMigration.ts`; unit tests in `lib/game/__tests__/auditMigration.test.ts`, SQL check in `lib/server/__tests__/passPointScale.db.test.ts`. |

Failures: the SQL is set-based, so there is no per-row failure path; a row that cannot fit `integer` is clamped to the maximum. No change-log rows are written because the table-level conversion has no per-account audit hook.

## Task 16.1 (2026-11-29): City Wars phases and cool-down

Sources: https://simcity-buildit.fandom.com/wiki/Club_Wars, the EA Answers FAQ and the EA Help Club Wars page (see the "City Wars and Port audit" section of `docs/parity-sources.md`). The sources conflict on the cool-down (12 h on the wiki, 46 h on EA Help); the longer EA Help value is used.

| Change | Previous value | New value | Row id | Reason |
|---|---|---|---|---|
| Preparation phase | none; scoring ran for the whole round | `CITY_WARS_CONFIG.preparationMs` 43_200_000 (12 h) before the attack phase | `CITY_WARS_CONFIG.preparationMs` (sourced) | Published 12 h preparation phase. |
| Attack phase | the whole 24 h round | `CITY_WARS_CONFIG.attackMs` 129_600_000 (36 h); `roundDurationMs` is now 172_800_000 (48 h = 12 h + 36 h) | `CITY_WARS_CONFIG.attackMs`, `CITY_WARS_CONFIG.roundDurationMs` (sourced) | Published 36 h attack phase replaces the invented 24 h round. |
| Attack window | `starts_at <= now < ends_at` | `attack_starts_at <= now < ends_at`; `city_war_rounds.attack_starts_at` added by `migrations/0130_city_war_phases.sql` (existing rounds keep `attack_starts_at = starts_at`) | `CITY_WARS_CONFIG.roundDurationMs` (sourced) | Scoring, combat actions, monster strikes and the panel countdown are gated on the attack phase. |
| Post-war cool-down | none; a Club could re-enter matchmaking once its round settled | `CITY_WARS_CONFIG.cooldownMs` 165_600_000 (46 h); `runMatchmaking` eligibility and `joinMatchmaking` reject Clubs whose latest round ended less than 46 h ago | `CITY_WARS_CONFIG.cooldownMs` (sourced) | Published 46 h cool-down (EA Help; the wiki's 12 h conflicts, the longer value is used). |
| Client view | `CityWarData` had no phase fields | `attackStartsAt` and `phase` ("preparing" \| "attack" \| "ended") are returned by `getCityWar`; the panel hides matchmaking during a live round, polls during preparation and shows the attack-start countdown | — | The panel previously offered "Find a match" during the preparation phase. |
| Route tests | no API route tests for Epic Projects or Maxis Manor | `app/api/epic-projects/epic-projects.db.test.ts` (18 tests: GET, start, contribute, claim incl. idempotency) and `app/api/maxis-manor/maxis-manor.db.test.ts` (11 tests: GET, build incl. locked, insufficient funds, limit and idempotency) | — | Requirement 19 route coverage; both suites pass against PostgreSQL. |
| Not applied | unchanged | unchanged | `CITY_WARS_CONFIG.minMembers`, `matchmakingPeriodMs`, `maxMemberDifference`, rewards, monster tuning, `ATTACK_ACTIONS.*`, `DISASTER_CARDS.*` | Published rules need a War Items, energy and arena model the Game does not have; `minMembers` 2 keeps small servers matchable. Rows stay `unsourced`. |

## Data integrity milestone (2026-11-29)

| Change | Previous behavior | New behavior | Affected spec |
|---|---|---|---|
| `data/buildit/*.json` added | Game values lived only inside `lib/game/*.ts` with provenance recorded solely in `docs/parity-sources.md` | Twenty structured JSON snapshots (`buildings`, `residential`, `production`, `services`, `specializations`, `progression`, `regions`, `trains`, `omega`, `vu`, `contest`, `mayors-pass`, `festival`, `vip`, `city-wars`, `port`, `airport`, `epic-projects`, `maxis-manor`, `architect`, `visual-assets`) carry a `$provenance` record per value derived from the parity ledger | implementation plan Milestone 1 |
| `GameDataProvenance` added | No machine-readable provenance type | `lib/game/dataProvenance.ts` defines `sourceType` (`official` / `in_game_capture` / `community_reference` / `approximation`), `confidence` (`verified` / `corroborated` / `unverified`) and evidence fields | implementation plan Milestone 1 |
| `scripts/validate-buildit-data.ts` added | No catalogue validator | Rejects duplicate building ids, missing attributes, missing recipe inputs, invalid unlock levels, invalid reward/region/visual references, verified-without-provenance and approximation-marked-verified values, and `data/buildit` drift | implementation plan Milestone 1 |
| Dangling Mayor's Pass reward references removed | Tier-30 rewards on all three tracks granted `season_fountain`, `season_clock_tower`, `season_banner_arch`, `season_grand_gazebo`, `season_gilded_statue` — ids that resolve to no building or decoration anywhere in the catalogues | The three tier-30 rewards are now empty objects; the unsourced placeholder tiers are unchanged otherwise | `buildit-parity-gap-closure` (found by the new validator) |

## Residential zone evolution (data-integrity Milestone 2, 2026-11-29)

| Change | Previous behavior | New behavior | Affected spec |
|---|---|---|---|
| Per-stage residential data | `RESIDENTIAL_TIERS` stages carried only `materials` + `durationSeconds`; capacity was a single flat `residentCapacity` applied at plan completion | `lib/game/residential.catalogue.ts` derives `RESIDENTIAL_ZONE_DEFS` with per-stage `appearanceId`, `styleId`, `populationCapacity`, `coinsCost`, `unlockLevel`; plans store them on each `BuildingPlanStage` | implementation plan Milestone 2 |
| Population growth | `residents` stayed 0 until the whole plan completed, then jumped to `residentCapacity` | Residents grow to each completed stage's `populationCapacity` (never decreasing during upgrade plans); `evolutionStage` tracks completed stages for visuals | Req 2.5 superseded for intermediate stages; final capacity unchanged |
| Stage coin cost | none | `deliverMaterial` charges `stage.coinsCost` Simoleons when the completing delivery starts construction; fails `unaffordable` before any transfer | implementation plan Milestone 2 |
| Stage unlock levels | only the tier unlock was checked | `deliverMaterial` rejects stages whose `unlockLevel` exceeds `city.level` | implementation plan Milestone 2 |
| Plan refresh | plans never expired or re-rolled | `BuildingPlan.expiresAt`/`refreshedAt`; `settle` re-rolls unstarted stage materials deterministically after `RESIDENTIAL_PLAN_TTL_MS`; partial deliveries clamp to new requirements | implementation plan Milestone 2 |
| Move cooldown | zones could be moved freely | `moveBuilding` enforces `RESIDENTIAL_ZONE_MOVE_COOLDOWN_MS` on residential zones and stamps `lastMovedAt` | implementation plan Milestone 2 |
| Service demand | `zoneCapacityPeople` always used final `residentCapacity` | mid-plan zones demand the capacity of their last completed stage | implementation plan Milestone 2 |
| Visuals | housing models derived stage from upgrade `level` only | `modelForBuilding` prefers `Building.evolutionStage` (completed plan stages) | implementation plan Milestone 2 |

All new numeric values are unsourced approximations recorded in `docs/parity-sources.md` ("Residential zone catalogue"). Legacy houses (`small_house`, `highrise`, `HOUSING_UPGRADES` level multiplier) are unchanged and remain a known gap.

## Meteorology Center correction (2026-11-29)

Source: EA announcement "See the new Meteorology Center" (https://www.ea.com/games/simcity/simcity-buildit/news/metorology-center, retrieved 2026-11-29): level 7 unlock, free to build, one per Region including the Capital, storable after unlock, per-Region time settings, visitor-visible lighting, controls on the Photo Sharing, Submit Design and Design Challenge screens, lighting-only effect.

| Change | Previous behavior | New behavior | Affected spec |
|---|---|---|---|
| Unlock rule | `timeControlUnlocked` required a road-connected center (`connected` flag) | Placing the center sets `timeControlUnlocked` immediately; `settle` persists the flag once a center stands active; the derived check accepts any active or finishing center regardless of `connected` | `lib/game/lighting.ts`, `lib/game/engine.ts`; supersedes mechanics-parity Req 15.3's road-connected wording |
| Locked message | "A road-connected Meteorology_Center must be placed first." | "Place a Meteorology_Center first." | `lib/game/lighting.ts`, `components/meteorology-panel.tsx` |
| Sourced values | `meteorology_center.cost` and `.unlockLevel` were unsourced approximations | Both are `sourced`/`verified` in `docs/parity-sources.md` (level 7, free, one per Region; `maxPerCity: 1` maps to one per Region because each Region is a separate city) | `docs/parity-sources.md`, `docs/parity-audit.md`, `data/buildit/buildings.json` |
| Visitor lighting | `VisitSnapshot` carried buildings, level and population only; visitors always saw their own city's lighting | The snapshot now carries `timeOfDay`, `regionTimeSettings` and `satelliteTheme`; the visit scene renders the owner's selected Region lighting | `lib/server/visits.ts`, `lib/client/api.ts`, `components/game-app.tsx` |
| Design Challenge controls | The Design Challenge screen had no time controls | `DesignChallengePanel` accepts `city`/`act` and shows `TimeOfDayControl` when provided; Photo Sharing / Submit Design screens do not exist in this client yet | `components/design-challenge-panel.tsx`, `components/game-app.tsx` |

Remaining unsourced: `TIME_SETTING_STEP`, `TIME_SETTING_MAX`, `PRESET_HOURS`, `HOUR_ANCHORS`, the night-light window, `meteorology_center.buildTime` and `.footprint`.

## Epic Projects rebuild (2026-11-29)

Sources: EA Help "Epic Projects" (https://help.ea.com/en/articles/simcity/simcity-buildit/epic-projects/) and https://simcity-buildit.fandom.com/wiki/Epic_Projects (retrieved 2026-11-29).

| Change | Previous behavior | New behavior | Affected spec |
|---|---|---|---|
| Core model | Fake "material project" catalogue (`epic_landmark_a/b`, staged item contributions, simoleon/cityCash rewards) | Residential-zone conversion: fully upgraded zone + Epic-capable Specialization coverage → 24 h project → Epic Building | supersedes audit-remediation Req 16 |
| Department | none | New `epic_department` service building (free, level 16, one per city) required before projects | EA Help |
| Start | per-project unlock level only | City level 24, one project at a time, 24 h cooldown, per-Specialization start cost (1,000 first, rising after) | EA Help + wiki |
| Progress | material delivery per stage | Epic Tasks on covering Specialization buildings pay Epic Points; tiers Turtle 40 / Llama 100 / Cheetah 200 (Cheetah ends early) | EA Help + wiki |
| Reward | currency reward claim | Zone becomes an Epic Building: +31% population, daily Speed-Up Token Parts by tier, collectable into Special_Items | EA Help + wiki |
| Hat | none | `selectEpicTarget` places/moves the helmet; relocation costs Simoleons (120 early, 80 later — curve unsourced) | wiki |
| API | GET + start/contribute/claim with `projectId` | GET view + select/start/task/upgrade/collect with building/task ids | `app/api/epic-projects/` |
| Saves | `epicProjects` record per project id | Legacy `epicProjects` field kept but unused; new optional `epic` state and `Building.epic` are additive (no migration needed) | `lib/game/types.ts` |

Unsourced approximations: hat move fee curve, cooldown length (24 h), repeat-start cost step (500), tasks per building (6), task quantity bounds (1-5), per-task points (1-6 from building cost), regional Epic Building selection and Speed-Up Token assembly/use.

## OMEGA named research items and Hot Spot roster verification (2026-11-30)

| Change | Previous behavior | New behavior | Affected spec |
|---|---|---|---|
| OMEGA upgrade requirements | `OMEGA_UPGRADE_LEVELS` required legacy `omega_item_1..3` ids, so named research output could not satisfy upgrades | `researchTiers` requires any research item of container tier 1-3; `omegaResearchItemTier` maps named items to tiers and legacy `omega_item_N` ids to tier N for old saves | `lib/game/omega.catalogue.ts`, `lib/game/omega.ts`, `components/transit-panels-logic.ts`, `components/omega-panel.tsx` |
| OMEGA data export | `data/buildit/omega.json` carried `research` item requirements and stale provenance | Regenerated with `researchTiers` and updated field provenance; `scripts/buildit-data.ts`, `scripts/validate-buildit-data.ts` and migration/audit tests updated | `scripts/`, `data/buildit/omega.json` |
| Hot Spot models | The 20-entry community roster had no Visual_Catalogue models (KNOWN_FALLBACKS) | SPECS entries give each roster building an original archetype model; ledger regenerated | `components/building-archetypes.ts`, `docs/asset-ledger.md` |
| Hot Spot boost oracle | Property 33 test assumed every Hot_Spot uses the 2x2 (square) Area table | Oracle picks square/wide by footprint, mirroring `hotSpotEffectRadius` | `lib/game/__tests__/bpc-property-32-34-specializations.test.ts` |
| Specialization roster bound | Test capped every Specialization at 20 buildings including retired placeholders | Cap applies to non-retired buildings (hot_spots has exactly 20 active + 11 retired) | `lib/game/config.test.ts` |
| Parity counts | Audit/ledger totals predated the research-item and roster additions | Sourced after 192, unsourced after 1,271; `MAX_UNSOURCED` raised to 1271 | `docs/parity-audit.md`, `docs/parity-sources.md`, `lib/game/parity-audit.test.ts` |

## Regional factories/shops/recipes — supplemental pack integration (2026-11-30)

Source: `data_claude/buildit-supplemental-2026-11-30/regions/` (community_reference; independent second reconstruction of the regional supply chain).

| Change | Previous behavior | New behavior | Affected spec |
|---|---|---|---|
| Regional recipe unlock levels | All 15 regional `COMMERCIAL_RECIPES` rows had `unlockLevel: null` ("not published"), so none were runtime-wired | Unlock levels 25/30/35 per product tier recorded; the 12 unconflicted recipes now appear in `ITEM_RECIPES` and are craftable | `lib/game/supply.catalogue.ts`, `lib/game/config.ts` |
| Regional footprints | All factories were 4x4 and shops 2x2 placeholders | `footprint` added to `FACTORY_BUILDINGS`/`COMMERCIAL_BUILDINGS`; BUILDINGS uses it — regional factories 2x2 (fishery/coconut_farm 2x4), regional shops 2x2 | `lib/game/supply.catalogue.ts`, `lib/game/config.ts` |
| Per-star shop times | Only the fractional 10/15/20% reduction model existed | `REGIONAL_RECIPE_STAR_TIMES_MINUTES` records the pack's absolute [base,1★,2★,3★] minutes as reference data (corroborates the model; not wired) | `lib/game/supply.catalogue.ts` |
| Name/id mapping | Pack display names/ids differed from runtime ids with no reviewed mapping | `REGIONAL_PACK_ALIASES` maps car_parts→car_parts_store, fish_marketplace→fish_market, "Ecological Shoes"→eco_shoes, "String"→thread (plus regions-catalogue ids) | `lib/game/supply.catalogue.ts` |
| Source conflicts | Single-source rows only | `SUPPLEMENTAL_DATA_CONFLICTS` records 9 disagreements; unresolved rows (mulberry pollution, face_cream, car_tire, fish_soup price) keep review status and stay out of authoritative fields; fish_soup now has a 2-vs-1 community split for max price 400 vs 1100 | `lib/game/supply.catalogue.ts`, `docs/parity-sources.md` |

No save migration needed: footprint/unlock changes affect placement and recipe availability only; recipe and building ids are unchanged.
