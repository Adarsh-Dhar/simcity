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
