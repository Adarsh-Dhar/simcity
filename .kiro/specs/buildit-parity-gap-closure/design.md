# Design Document

## Overview

This design implements the ten-milestone plan (M1–M10) against the actual codebase read during this phase. The Game is a Next.js + React Three Fiber + PostgreSQL + vitest application. The simulation core is pure: `lib/game/engine.ts` (2625 lines) holds `CityState`, `placeBuilding`, `validatePlacement`, `settle`, `storageCapacity`; `lib/game/config.ts` holds static data (`BUILDINGS`, `THEMED_REGIONS`, `ESSENTIAL_SERVICES`, `SPECIALIZATION_CAPS`, `SERVICE_NETWORKS`); `lib/game/tuning.ts` holds invented numeric constants and must not import `config.ts` (leaf module); `lib/server/cityActions.ts` is the zod-schema + dispatch layer every new Action must extend; `lib/server/pipeline.ts` wraps every Action in `SELECT ... FOR UPDATE`, idempotency and `settle`.

Every new system in M2–M9 follows the same three-layer shape already used by `lib/game/disasters.ts` / `lib/server/satellite.ts` / `lib/game/store.ts`:

1. A pure module under `lib/game/*.ts` exporting Action_Functions `(city, ...args, now, idempotencyKey?) => ActionResult`, beginning with `duplicateAction(city, idempotencyKey)` and ending with `withIdempotencyKey(state, idempotencyKey)` (the Idempotency_Guard, verified present in `engine.ts` lines 125–131 and reused by every existing Action, e.g. `placeBuilding` at engine.ts:1858, `expandPlot` at engine.ts:1925, `repairBuilding` in disasters.ts:191).
2. A zod schema added to the `CityActionSchema` discriminated union in `lib/server/cityActions.ts`, plus a `case` in `engineCallFor`.
3. UI panel(s) under `components/*.tsx` reading the new optional `CityState` fields.

### Code read before editing (Requirement 2)

- **`lib/game/coverage.ts`** (384 lines): `computeCoverage` resolves `power`, `water`, `fire`, `police`, `clinic`, `school` through `resolveNet` (nearest-provider-with-capacity, Euclidean `dist` between footprint centers, `distToFootprint` for zone-network range checks) and `sewage`, `garbage`, `transport` through `resolveZoneNet` (provider-id order, zones assigned nearest-first up to capacity). `NET_KINDS` is a fixed array of 9 kinds. `ESSENTIAL_SERVICES` (config.ts:2033) is a `const` array of `{id, net}` pairs consumed by `serviceCoveragePercent`, `unservedPenalty`, `serviceHappinessPenalty`. Adding a `group` field to each `ESSENTIAL_SERVICES` entry is additive and does not touch `NET_KINDS`, `resolveNet`, or `resolveZoneNet`, so M6 cannot change coverage distance behavior by construction — the `group` field is read only by UI and the M11.6 regression property below pins this.
- **`lib/game/streetcars.ts`** (220 lines): `findStreetcarLines` builds tile→piece adjacency (`buildAdjacency`, 8-way touching footprints) over `isActivePiece` pieces (`status: "active"`, not abandoned/suspended, type is stop or track), then BFS (`bfs`) per unvisited piece to find connected components, keeping only components with ≥2 stops. Stops are ordered along the line by BFS distance from the component's farthest-from-arbitrary-start piece (`endA`). `streetcarAt` walks the resulting polyline back and forth by elapsed time and `STREETCARS.speedTilesPerSecond`. M2's `lib/game/rail.ts` generalizes this exact algorithm (adjacency + BFS components + stop ordering) parameterized by track/station building ids and `TRAINS.speedTilesPerSecond`, rather than duplicating it — `findStreetcarLines` stays byte-for-byte unchanged so `streetcars.test.ts` and `streetcarDemandMultiplier` (used by `traffic.ts`) are untouched.
- **`lib/game/traffic.ts`** (49 lines): `computeTraffic(buildings: Building[], population: number): TrafficState` is the exact signature `engine.ts` calls (engine.ts:1622, 1641) and `vehicles.ts` calls (vehicles.ts:302) to seed baseline congestion before routing. `TrafficState` (types.ts:102) is `{ load: Record<string, number>; congested: Record<string, boolean> }`, keyed by road building id. The current body computes one aggregate demand number (`population * TRAFFIC.loadPerResident * streetcarDemandMultiplier + commercial * TRAFFIC.loadPerCommercialActivity`) and divides it evenly across all connected road segments — it does not route trips. M10 replaces only the function body: the signature, return type and the two call sites stay identical, so `vehicles.property.test.ts` (which calls `computeTraffic` only indirectly through `simulateVehicles`, which already does its own `findRoute`-based congestion refinement at vehicles.ts:299-309) keeps passing unchanged (Req 17.1, 17.8).
- **`lib/game/engine.ts` placement validation** (`validatePlacement`, engine.ts:1807–1856): order is unknown-type → `fixed` → `designReward` gating → City Hall uniqueness → `validateSpecializationPlacement` (population/level/cost) → level gate → footprint bounds → locked-plot → occupancy → affordability → road-adjacency (skipped for roads and City Hall) → power/water availability. M3's Vu Tower one-per-city rule and population gate, and M4's Future-District-only building rule, are added as additional checks in this same function, following the existing City-Hall-uniqueness-check pattern (`req.type === CITY_HALL_ID && city.buildings.some(...)`) and the existing `validateSpecializationPlacement` population-gate pattern.
- **`lib/game/specializations.ts`** (lines 28–122): `specializationBonusFor(zone, buildings, type)` sums `def.bonusValue` from `operationalSpecs` (status active, connected, not suspended) whose radius covers the zone, with one exception already encoded: buildings whose `SPEC_BY_BUILDING.get(b.type)?.spec.id === "hot_spots"` contribute through a separate `hotSpotMax` (max, not sum) so overlapping Hot_Spots of the same bonus type don't stack — the final return is `Math.min(sum + hotSpotMax, SPECIALIZATION_CAPS[type])`. `SPECIALIZATION_CAPS` (config.ts:2155) is `Record<SpecializationBonusType, number>` with `happiness: 20`, `taxMultiplier: 0.5`, plus `populationCapacity`. M6 Hot Spot leveling multiplies each Hot_Spot's effective `bonusValue` by `hotSpotBonusFactor(level)` before this max/sum/cap logic runs; the cap and the max-not-sum rule for Hot_Spots are unchanged.
- **`storageCapacity` signature** (engine.ts:234): `storageCapacity(city: Pick<CityState, "buildings"> & { storageExpansionsUsed?: number }): number`, called from `storageFree`, `lib/server/store.ts`, `lib/server/pipeline.ts`, `lib/game/satellite.ts`, `components/inventory-panel.tsx`, `components/game-app.tsx`. It takes a structural subset, not a full `CityState`, so M7's Temp_Storage addend must be read from the same subset: the signature becomes `storageCapacity(city: Pick<CityState, "buildings"> & { storageExpansionsUsed?: number; tempStorage?: { amount: number; until: number }; now?: number })`, defaulting `now` to `Date.now()` only at call sites that don't already thread a server time (matching the existing `now = Date.now()` convention used by every Action_Function). All five call sites are updated to pass `tempStorage` and `now` where available (`pipeline.ts`, `game-app.tsx`, `inventory-panel.tsx` already have the city's `now`; `satellite.ts`'s cross-city transfer check uses the destination city's own clock).

## Architecture

```
lib/game/tuning.ts        (leaf: TRAINS, VU_TOWER, CONTEST, ARCHITECT_SHOP; no imports)
        │
lib/game/config.ts        (BUILDINGS, THEMED_REGIONS + retired, ESSENTIAL_SERVICES + group,
        │                   SPECIALIZATION_CAPS, SERVICE_NETWORKS + control, CURRENCY_LABELS)
        │
        ├── lib/game/rail.ts          (M2: line discovery, generalized from streetcars.ts)
        ├── lib/game/trains.ts        (M2: buy/upgrade/settle/collect)
        ├── lib/game/vu.ts            (M3: launch/upgrade)
        ├── lib/game/future.ts        (M4: founding gate, Neo Exchange, Control Grid collection)
        ├── lib/game/rng.ts           (M5: hashString/rngFor/randInt, moved from disasters.ts)
        ├── lib/game/contest.ts       (M5: assignments, leagues, settle)
        ├── lib/game/lighting.ts      (M8: LIGHTING_PRESETS, lightingAt)
        ├── lib/game/architect.ts     (M8: rotating shop)
        ├── lib/game/traffic.ts       (M10: route-based Trip_Load, same signature)
        ├── lib/game/coverage.ts      (M6: ESSENTIAL_SERVICES.group consumed, unchanged distances)
        ├── lib/game/specializations.ts (M6: Hot_Spot level factor)
        └── lib/game/engine.ts        (M3/M4: placement rules; M7: storageCapacity)
        │
lib/server/cityActions.ts  (schema + dispatch for every new Action)
lib/server/pipeline.ts      (settle + lock + idempotency, unchanged shape)
lib/server/contest.ts       (M5: server-side league/assignment persistence)
        │
components/*.tsx            (rail-panel, vu-tower-panel, satellite-panel future card,
                              contest-panel, architect-panel, buildings/* registry)
```

Dependency order mirrors Requirement 1.1 (M1→M10); within this design, sections follow the same order.

## Components and Interfaces

### M1 — Region ladder (`lib/game/tuning.ts`, `config.ts`, `themes.ts`, `satellite.ts`)

```ts
// tuning.ts
export const FIRST_REGION_CAPITAL_LEVEL = 25
export const REGION_POPULATION_MILESTONES = {
  forest: 15_000, desert: 250_000, industrial: 1_000_000, tundra: ..., island: 10_000_000,
} // placeholder values recorded as unsourced per Req 3.4; ladder order is forest, desert, industrial, tundra, island per Req 4.3
```

`THEMED_REGIONS` keeps its five ladder entries reordered to `forest, desert, industrial, tundra, island` and the existing `tech` entry gains `retired: true`. Two new exports are added to `config.ts`:

```ts
export const RETIRED_REGIONS: readonly ThemedRegionDef[] = THEMED_REGIONS.filter(r => r.retired)
export const ALL_REGION_DEFS: readonly ThemedRegionDef[] = [...THEMED_REGIONS, ...RETIRED_REGIONS_NOT_ALREADY_PRESENT]
```

`THEMED_REGIONS` itself stops being "ladder + tech" and becomes "ladder only" (five entries); `tech` moves out of `THEMED_REGIONS` into a sibling `RETIRED_REGIONS` array, and `ALL_REGION_DEFS = [...THEMED_REGIONS, ...RETIRED_REGIONS]` is the lookup used by `themedRegionById` (`themes.ts:5`) so a Satellite_City already in `tech` still resolves (Req 4.11). `regionUnlockStatus` (satellite.ts:43) keeps indexing `THEMED_REGIONS` for the ladder gate, so `tech` can never be the target of `checkSatelliteCreation` and returns `unknown_theme` by falling through the `index < 0` branch (Req 4.10) once it is no longer in `THEMED_REGIONS`.

Three existing tests index `THEMED_REGIONS` positionally (`THEMED_REGIONS[0]`, `THEMED_REGIONS[1]`) — `satellite.db.test.ts`, `mn-property-22.test.ts`, `bpc-property-27-31-region-ladder.test.ts`. Removing `tech` from index 2 shifts `desert`/`island`/`tundra` indices; these tests are updated to use `THEMED_REGIONS.find(r => r.id === "...")` instead of positional indices, and the Change_Log records this as an M1 entry against `mayors-network-online` and `buildit-parity-completion`.

`highland_bits` (the `tech` region's `regionalCurrency`) stays spendable: `lib/game/store.ts`'s `exchangeRegionalCurrency`/`creditRegionalCurrency` check `THEMED_REGIONS.some(r => r.id === regionId)` (store.ts:57, 82) — this check is widened to `ALL_REGION_DEFS.some(...)` so a `tech` Satellite_City (which can exist from a save made before this feature) still exchanges its currency (Req 4.12).

### M2 — Rail discovery and train operation (`lib/game/rail.ts`, `lib/game/trains.ts`)

`rail.ts` generalizes `streetcars.ts`'s adjacency+BFS shape:

```ts
export interface RailLine { id: string; pieceIds: string[]; stationIds: string[]; path: {x:number;y:number}[]; length: number }
export function findRailLines(buildings: Building[]): RailLine[]   // same algorithm as findStreetcarLines, parameterized on TRAINS track/station ids
```

Two new building definitions are added to `SERVICE_NETWORKS.transport.buildings` (config.ts:2015): `train_track` (a new line-piece analogous to `streetcar_track`) and `train_station` keeps its existing `config.ts:2015` entry (`cost 3000, unlockLevel 12, capacity 150, range 22`) but is no longer the generic "transport provider" alone — it now also doubles as a Rail_Line endpoint. `train_station` is already distinct from `bus_stop` as separate building ids (Req 5.2 is already true in the codebase); M2 only adds the distinct 3D model (currently both render through the shared `id === "bus_stop" || id === "train_station"` branch at `city-scene-3d.tsx:538` — this branch is split so `train_station` gets its own geometry, satisfying Req 6.12).

`trains.ts` holds the tuning block and Actions:

```ts
// tuning.ts
export const TRAINS = {
  speedTilesPerSecond: 3,
  dwellSeconds: 20,
  passengersPerThousandResidentsPerHour: 40,
  stationCapacity: 200,
  capacityByLevel: [20, 30, 45, 65, 90] as const, // index 0 = level 1
  railCurrencyPerPassenger: 1,
  buyCost: 5000, // Simoleons
  upgradeCostByLevel: [200, 600, 1500, 4000] as const, // Rail_Currency cost to reach level 2..5
  maxLevel: 6,
  maxTrains: 6,       // per Rail_Line? — recorded as unsourced; applied per-line
  tripsPerSettle: 500, // cap on simulated round trips per settle call, unsourced placeholder
} as const
```

All nine numbers above come directly from the tuning block specified for this milestone (speed 3 tiles/s, dwell 20s, 40 passengers per 1000 residents per hour, station cap 200, capacity by level `[20,30,45,65,90]`, 1 Rail_Currency per passenger, buy cost 5000, upgrade cost `[200,600,1500,4000]`, max 6 trains, 500 trips per settle) and are recorded in `docs/parity-sources.md` with status unsourced, since EA's real numbers are not published (per the Introduction's "EA does not publish most costs" rule). Note `capacityByLevel` has 5 entries but `maxLevel` is 6 — level 6's capacity is `capacityByLevel[4]` (the level-5 value) held flat, recorded as an explicit, documented choice in `docs/parity-sources.md` rather than left ambiguous.

```ts
export interface TrainState { id: string; lineId: string; level: number }
export interface RailState { lines: Record<string, { trains: TrainState[]; pendingRailCurrency: number }> }
// CityState.rail?: RailState; CityState.railCurrency?: number

export function buyTrain(city: CityState, lineId: string, now?: number, key?: string): ActionResult
export function upgradeTrain(city: CityState, lineId: string, trainId: string, now?: number, key?: string): ActionResult
export function settleRail(city: CityState, now: number): CityState   // called from engine.settle, mirrors how production jobs accrue
export function collectRail(city: CityState, now?: number, key?: string): ActionResult
```

`settleRail` runs inside `settle` (engine.ts:1531) alongside the existing job/zone settlement pass, using the same `capMs = SIMULATION.settleCapHours * HOUR_MS` cap already computed at engine.ts:1532 (Req 6.8 reuses the existing `settleCapHours`, not a new constant). For each `RailLine` with trains, `settleRail` computes round trips in the capped window from `TRAINS.speedTilesPerSecond` and `line.length`, loads each trip with `min(trainCapacity, waitingPassengers)` where waiting passengers accrue at `population/1000 * TRAINS.passengersPerThousandResidentsPerHour` capped by `TRAINS.stationCapacity` per station, and adds `passengers * TRAINS.railCurrencyPerPassenger` to `pendingRailCurrency`, capped at `TRAINS.tripsPerSettle` total trips per call (Req 6.7, 6.8).

`buyTrain`/`upgradeTrain`/`collectRail` follow the exact Idempotency_Guard + `payCost`/`spendCurrency` + `withIdempotencyKey` shape as `placeBuilding`/`repairBuilding`, rejecting with `unaffordable` (insufficient Simoleons/Rail_Currency) or `invalid_state` (max level) and leaving the city unchanged on any rejection (Req 6.4, 6.6).

UI: `components/city-scene-transit.tsx` (currently 146 lines, already renders streetcars) gains a `TrainLayer` using the same polyline-walk approach as its existing streetcar layer. `components/rail-panel.tsx` is new, modeled on `components/port-panel.tsx`'s list/buy/collect layout.

### M3 — Vu Tower (`lib/game/vu.ts`)

```ts
// tuning.ts
export const VU_TOWER = {
  unlockPopulation: 90_000,
  cost: 40_000, // Simoleons
  maxLevel: 5, // placeholder, unsourced
  cooldownMs: 3_600_000, // placeholder, unsourced
  upgradeCostByLevel: [...], // Vu_Points, unsourced
  disasters: {
    vu_blackout: { requiredLevel: 1, items: { vu_circuit: 1 }, radius: 4, basePoints: 20, pointsPerBuilding: 2 },
    vu_tremor:   { requiredLevel: 2, items: { vu_coil: 1, vu_circuit: 1 }, radius: 5, basePoints: 40, pointsPerBuilding: 3 },
    vu_meltdown: { requiredLevel: 3, items: { vu_lens: 1, vu_coil: 1 }, radius: 6, basePoints: 70, pointsPerBuilding: 4 },
  },
} as const
```

Placement: `validatePlacement` (engine.ts:1807) gains, after the existing `validateSpecializationPlacement` call and before the level gate, a `vu_tower`-specific check following the City-Hall-uniqueness pattern already in that function:

```ts
if (def.id === "vu_tower") {
  if (city.population < VU_TOWER.unlockPopulation) return err("locked", ...)
  if (city.buildings.some(b => b.type === "vu_tower")) return err("occupied", ...)
}
```

`vu.ts` Actions:

```ts
export interface VuState { points: number; level: number; lastLaunchAt?: number }
// CityState.vu?: VuState

export function launchVuDisaster(city: CityState, disasterType: keyof typeof VU_TOWER.disasters, x: number, y: number, now?: number, key?: string): ActionResult
export function upgradeVuTower(city: CityState, now?: number, key?: string): ActionResult
```

`launchVuDisaster` checks in order (Req 7.8–7.14): tower exists (`invalid_state`) → cooldown elapsed since `city.vu.lastLaunchAt` → tower level ≥ `disasters[type].requiredLevel` (`locked`) → items held ≥ `disasters[type].items` (`unaffordable`, items unchanged on reject). On success it reuses `applyDisaster`'s shape from `disasters.ts:117` (flag matching buildings with `BuildingDamage`) but restricted to non-road buildings within `disasters[type].radius` of the target tile and explicitly excluding the building whose type is `vu_tower`, then adds `disasters[type].basePoints + disasters[type].pointsPerBuilding * newlyDamagedCount` to `city.vu.points`. Damaged buildings are restored through the existing `repairBuilding` flow (disasters.ts:191) unchanged (Req 7.18), since Vu damage uses the same `BuildingDamage` shape.

`setDisastersEnabled` (disasters.ts:223) already exists and defaults to the Legacy_Disaster_Scheduler being opt-in — Req 7.19/7.20 require it stay off by default and `disasters.test.ts` pass unchanged; reading `disasters.ts:223` confirms `setDisastersEnabled` only flips `city.disastersEnabled`, and `applyScheduledDisasters` (disasters.ts:132) already early-returns `if (!city.disastersEnabled) return city`, so no change is needed there — the UI toggle is added to the existing disaster panel with a "Legacy" label, and `disasters.test.ts` is unaffected because the scheduler module itself is untouched.

### M4 — Future District and OMEGA (`lib/game/future.ts`)

Naming (Req 8.1), matching the user's mapping: Future_District theme id `future` / display name **Future District**; Neo Exchange id `neo_exchange`; currency field `CityState.neoCredits` labeled **Neo Credits**; Omega Residences as the residential tier set; Neo Vault id `neo_vault`; Neo Bank id `neo_bank`; Control_Grid service id `control_grid`; Courier_Drone building id `courier_drone`. Unlock gate: Capital level 30.

`future.ts`:

```ts
export function checkFutureDistrictCreation(capitalLevel: number, hasExistingFuture: boolean): { ok: true } | { ok: false; error: "locked" | "limit_reached" }
```

This follows the same shape as `checkSatelliteCreation` (satellite.ts:54) but with a single level gate (`capitalLevel >= 30`) instead of the ladder's population milestones, and a one-per-account cap mirroring `existingThemes.includes` (Req 8.2–8.4). `createSatelliteCity` (satellite.ts:67) is reused unchanged for the Future_District's initial state; `future` becomes a `ThemedRegionDef`-shaped entry with its own `mapLayout`, but is *not* added to `THEMED_REGIONS` (which is the ladder) — it is looked up through a parallel `FUTURE_DISTRICT_THEME` constant plus a widened `themedRegionById` that also checks it, since `future` has no population milestone and uses a different unlock function entirely.

Placement rule (Req 8.5): `validatePlacement` gains a check that a building flagged `futureOnly: true` in its `BuildingDef` is rejected unless `city.satelliteTheme === "future"`, following the same `def.fixed`/`def.designReward` gate pattern already in that function.

`neoCredits` (optional `CityState.neoCredits: number`) is debited/credited only from two call sites: the Future_District production-delivery path (reusing `collectBuildingOutput`'s existing reward-grant shape for `omega_*` recipes) and `neo_exchange` buy/sell Actions mirroring `lib/game/store.ts`'s `exchangeRegionalCurrency` (Req 8.6–8.8).

`SERVICE_NETWORKS` (config.ts:1929) gains a `control_grid` entry alongside the existing `power`/`water`/.../`transport` entries, with its own `capacity`/`radius` per provider building, so it is resolved by `computeCoverage`'s existing `resolveNet`/`NET_KINDS` loop (coverage.ts: `resolveNet("power")`, etc. — `control_grid` is appended to that fixed call sequence and to `NET_KINDS`). `courier_drone` buildings check `cov.served.control_grid.has(b.id)` during `settle`'s job-collection pass; when covered and the grid is powered (`isOperational` on the grid provider, coverage.ts), finished jobs for that city are auto-collected using the same job-finalization logic `collectBuildingOutput` (engine.ts:2300) already applies, called internally rather than requiring a client Action (Req 8.12–8.13).

Recipes: `omega_*` materials/items resolve through the existing `ITEM_RECIPES`/`FACTORY_RECIPES` maps (same shape as regional recipes), and `config.test.ts`'s existing recipe-consistency checks are extended to include the new ids (Req 8.16).

### M5 — Weekly assignments and Contest of Mayors (`lib/game/rng.ts`, `lib/game/contest.ts`)

`lib/game/rng.ts` is new and simply re-exports the three pure helpers currently private to `disasters.ts` (`hashString` at disasters.ts:30, `rngFor` at disasters.ts:39, `randInt` at disasters.ts:49) unchanged — same FNV-like hash, same mulberry-32-style generator, same signatures — and `disasters.ts` is edited to `import { hashString, rngFor, randInt } from "./rng"` instead of defining them locally. Because the function bodies are copied verbatim, `disasterSlot`/`disasterForSlot`'s output for every seed is unchanged (Req 9.1, 9.2), and `lib/game/disasters.test.ts`'s schedule assertions require no edits.

```ts
// tuning.ts
export const CONTEST = {
  assignmentsPerWeek: 5,          // unsourced placeholder
  weeklyPassPointCap: 500,        // unsourced placeholder
  leagueCount: 6,
  promotionFraction: 0.2,
} as const
```

```ts
// contest.ts
export function weekIndexAt(now: number): number
export function weekWindow(weekIndex: number): { startsAt: number; endsAt: number }  // endsAt(n) === startsAt(n+1) by construction (shared epoch, fixed week length)
export function assignmentsForWeek(weekIndex: number, league: number): Assignment[]   // pure function of (weekIndex, league) via rngFor(`contest|${weekIndex}|${league}`), same determinism pattern as disasterForSlot
export function nextLeague(currentLeague: number, rank: number, totalInLeague: number): number
export function settleContestWeek(accounts: ContestStanding[], now: number): ContestStanding[]
```

`assignmentsForWeek` reuses the exact `rngFor(seed)` + `randInt` pattern `disasterForSlot` (disasters.ts:62) already uses for deterministic, seed-keyed generation — seeding on `${weekIndex}|${league}` (not account id) gives Req 9.5 (same call ⇒ same result) and Req 9.8 (same league+week ⇒ same targets for every account) for free, and seeding the per-league target scale by `league` monotonically gives Req 9.9. `nextLeague` implements promotion of the top `ceil(count * CONTEST.promotionFraction)` ranks (capped at league 5) and demotion of the bottom ranks (floored at league 0), leaving the middle untouched (Req 9.14, 9.15). `settleContestWeek` is written to be idempotent by keying off a `settledWeekIndex` stamp on each standing row — a second call for the same `weekIndex` is a no-op (Req 9.17), the same "already applied" guard shape as the Idempotency_Guard but keyed on week instead of a client-supplied key.

Mayor's Pass point grants from Assignment claims go through a new wrapper around the existing `addPassPoints` (mayorsPass.ts) that clamps the *cumulative total granted from Assignments in the current Contest_Week* at `CONTEST.weeklyPassPointCap`, regardless of claim order — implemented by tracking `assignmentPassPointsGrantedThisWeek` on the CityState/account row and computing `min(remainingCap, assignmentReward)` before calling `addPassPoints` (Req 9.12).

Server additions: migration `0123_contest.sql` (new table for league standings, modeled on the existing `0122_mayors_pass_store.sql`), `lib/server/contest.ts` (modeled on `lib/server/mayorsPass.ts`'s locked-row read/claim shape), API routes for read/claim, and a contest panel component.

`Weekend Builders` and `Trade Festival` (existing events in `lib/game/events.ts`) are unmodified; if `CONTEST`'s weekly cadence interacts with the event-task bump plumbing (`bumpEventTask`, used throughout `engine.ts`), that interaction is additive only and is verified by the existing event tests continuing to pass (Req 9.20).

### M6 — Hot Spots and service taxonomy

**Hot Spots**: `HOT_SPOTS` spec entry (config.ts:2146, currently `unlockPopulation: 4000`) changes to `unlockPopulation: 1000` (Req 10.1–10.3). `extraSpecBuildings("hot_spots")` currently yields 6 buildings (`spec_food_court`, `spec_night_market`, `spec_beach_club`, `spec_rooftop_lounge`, `spec_tech_hub`, `spec_skyline_lofts`, config.ts:181–186) with no region tie. These six are replaced by five new Hot_Spot definitions, one per `THEMED_REGIONS` ladder entry (`forest, desert, industrial, tundra, island`), each carrying a new `nativeRegion: ThemedRegionId` field on `SpecializationBuildingDef` and a `level`/`maxLevel` pair (reusing the Building's existing `level` field rather than inventing a parallel one). A saved city with one of the six old ids is kept loadable and functional (Req 10.14) by keeping the six old ids as `BuildingDef` entries with `retired: true` (same flag added for the `tech` region) so `BUILDING_BY_ID.get` still resolves them for existing saves, while new placements only offer the five region-tied Hot_Spots.

```ts
export function hotSpotBonusFactor(level: number): number {
  return 1 + (level - 1) * 0.15 // unsourced placeholder, strictly increasing in level
}
```

`specializationBonusFor` (specializations.ts:96) already special-cases `hot_spots` with a max-not-sum rule (line 108: `if (SPEC_BY_BUILDING.get(b.type)?.spec.id === "hot_spots") hotSpotMax = Math.max(hotSpotMax, def.bonusValue)`); M6 multiplies the per-building `def.bonusValue` by `hotSpotBonusFactor(building.level)` before this comparison, so the existing `Math.min(sum + hotSpotMax, SPECIALIZATION_CAPS[type])` cap (line 111) continues to bound the result without any change to that line (Req 10.7).

`upgradeHotSpot` (new, in `specializations.ts` or a new `hotspots.ts`) and `debitRegionalCurrency` (new, symmetric to the existing `creditRegionalCurrency` in store.ts:56) follow the same reject-shape as `upgradeTrain`/`upgradeVuTower`: wrong-target (`not_found`), insufficient Regional_Currency of the Hot_Spot's `nativeRegion` (`unaffordable`, balance unchanged), or max level (`invalid_state`) (Req 10.9–10.13).

**Service taxonomy**: `ESSENTIAL_SERVICES` (config.ts:2033) gains a `group: "basic" | "emergency" | "specialization"` field per entry:

```ts
export const ESSENTIAL_SERVICES = [
  { id: "power", net: "power", group: "basic" },
  { id: "water", net: "water", group: "basic" },
  { id: "sewage", net: "sewage", group: "basic" },
  { id: "garbage", net: "garbage", group: "basic" },
  { id: "fire", net: "fire", group: "emergency" },
  { id: "police", net: "police", group: "emergency" },
  { id: "health", net: "clinic", group: "emergency" },
  { id: "education", net: "school", group: "specialization" },
] as const satisfies readonly { id: ServiceNetworkId; net: NetKind; group: "basic"|"emergency"|"specialization" }[]
```

`coverage.ts`'s consumers of `ESSENTIAL_SERVICES` (`unservedPenalty`, `serviceHappinessPenalty`, `serviceCoveragePercent`, `computeServiceCoverage`) iterate the array and read `.id`/`.net` only — none read `.group` — so no distance/coverage logic changes (Req 11.6, 11.7). `components/game-app.tsx`'s single consumer (`ESSENTIAL_SERVICES.find(s => s.net === kind)`, game-app.tsx:1080) is likewise untouched by the field addition; the UI headings (Req 11.5) are a new grouping pass over the same array in whatever component renders the service list, filtering by `.group`.

### M7 — Currency and economy

`CURRENCY_LABELS = { simoleons: "Simoleons", cityCash: "SimCash" } as const` is added to `config.ts`; every visible string in `components/*.tsx` and `app/**` that currently hard-codes "City Cash" is swapped to read `CURRENCY_LABELS.cityCash`. The underlying `cityCash` field, ledger `kind` strings, and DB columns are untouched (Req 12.3).

`MAYORS_PASS` (tuning.ts) gains `premiumPlusStorageBoost: { amount: number; durationMs: number }` (both unsourced placeholders). Buying the `premium_plus` track (existing purchase Action in `lib/game/mayorsPass.ts`) sets `city.tempStorage = { amount: MAYORS_PASS.premiumPlusStorageBoost.amount, until: now + MAYORS_PASS.premiumPlusStorageBoost.durationMs }`.

`storageCapacity` (engine.ts:234, signature confirmed above) becomes:

```ts
export function storageCapacity(
  city: Pick<CityState, "buildings"> & { storageExpansionsUsed?: number; tempStorage?: { amount: number; until: number } },
  now: number = Date.now(),
): number {
  const connected = computeConnected(city.buildings)
  const bonus = city.buildings.reduce((sum, b) => (b.status !== "active" || !connected.has(b.id) ? sum : sum + (defFor(b)?.storageCapacity ?? 0)), 0)
  const boost = city.tempStorage && now < city.tempStorage.until ? city.tempStorage.amount : 0
  return STORAGE.startingCapacity + bonus + Math.max(0, Math.floor(city.storageExpansionsUsed ?? 0)) * STORAGE_EXPANSION.amountPerUse + boost
}
```

`settle` (engine.ts:1531) removes `tempStorage` from the city once `now >= tempStorage.until` as part of its existing per-tick field normalization pass (Req 12.7), so the boost cannot be read as active after expiry even by a caller that doesn't pass `now` explicitly (the default `Date.now()` only matters for UI-side ad-hoc calls, e.g. `inventory-panel.tsx`, where "now" is definitionally the current time).

`MAYORS_PASS_THRESHOLDS` (currently derived at config.ts:2379 by `MAYORS_PASS_THRESHOLD_BASE * t + MAYORS_PASS_THRESHOLD_STEP * t * (t-1)`) becomes a literal 30-number array; `MAYORS_PASS_REWARDS` (config.ts:2408, currently built from a `passReward` multiplier function) becomes a literal per-tier, per-track reward table. `tierForPoints` (mayorsPass.ts:54) and `pointsToCompleteTrack` (mayorsPass.ts:64) already only index into `MAYORS_PASS_THRESHOLDS` by iteration/last-element — they need no logic change, only the data they read changes shape from generated to literal (Req 12.8, 12.9). `mayorsPass.property.test.ts` and any other test asserting the old formula's output are updated to assert against the new literal array, recorded in the Change_Log (Req 12.11).

### M8 — Meteorology Center, lighting, Architect's Shop, VIP Club

```ts
// lighting.ts
export interface LightingPreset { id: string; ambient: string; sun: string; sky: string; nightLights: boolean }
export const LIGHTING_PRESETS: Record<"sunrise"|"noon"|"sunset"|"midnight", LightingPreset> = { ... }
export type TimeOfDayMode = "cycle" | "sunrise" | "noon" | "sunset" | "midnight"
export function lightingAt(mode: TimeOfDayMode, now: number, paused: boolean, pausedAt?: number): LightingPreset
```

`lightingAt` returns a fixed preset for any non-`"cycle"` mode (Req 13.3); for `"cycle"` with `paused === true` it returns the preset computed at `pausedAt` regardless of `now` (Req 13.2), and for `"cycle"` unpaused it derives the preset from `now mod dayLengthMs` the same way `streetcarAt` derives polyline position from elapsed time (a direct analogue of the existing time→state pattern in `streetcars.ts`). `CityState.timeOfDay?: { mode: TimeOfDayMode; paused: boolean; pausedAt?: number }` is stored per Satellite_City (each `CityState` row already is one city, so "separately for each Satellite_City" (Req 13.7) is automatic — no extra keying needed). `setTimeOfDay` is a new Action requiring an active (`status: "active"`, connected) `meteorology_center` building in `city.buildings`, following the same precondition-gate shape as `validateSpecializationPlacement`.

```ts
// tuning.ts
export const ARCHITECT_SHOP = { slots: 4, rotationMs: 24 * 3_600_000 } as const // unsourced placeholders
// architect.ts
export function architectWindow(now: number): number  // floor(now / ARCHITECT_SHOP.rotationMs), same shape as disasterSlot
export function architectOffers(window: number): ArchitectOffer[]  // rngFor(`architect|${window}`), same determinism pattern as assignmentsForWeek/disasterForSlot
```

`"architect"` is added to the store `section` union already used for store items. VIP Club: migration `0124_vip_club.sql` plus server logic recording `vipPoints += cityCashSpent * VIP_RATE` on every City Cash spend, and milestone claims guarded by the same "claimed once" idempotency shape used elsewhere (`claimAchievementTier`, `claimObjective`).

### M9 — Visual catalogue

`components/city-scene-3d.tsx`'s single 1229-line model-selection chain (confirmed by reading the file: a long `if (id === ...)` chain starting at line ~530, e.g. the `bus_stop`/`train_station` branch at line 538) is split into `components/buildings/*.tsx` per-category modules with a `BUILDING_MODEL_REGISTRY: Record<string, ComponentType<ModelProps>>` lookup, falling back to a `GenericBox` component for any id not in the registry. `components/building-models.test.ts` iterates `BUILDINGS` (config.ts) and asserts every id either has a registry entry or is listed in a new `KNOWN_FALLBACKS: ReadonlySet<string>` (Req 15.2–15.4); today this set is empty by construction since no registry exists yet, so the task is to populate the registry until `KNOWN_FALLBACKS` can be empty for shipped ids.

Night lighting bloom, `water`/`canal`/`bridge` building definitions, region `mapLayout.props` rendering, palette application, mobile bottom-sheet build menu, pinch-zoom/pan, and 44px touch targets are UI-only additions layered onto the existing `ThemedRegionDef.mapLayout` (already read above: `{width, height, terrain, palette: {ground, accent, water}, props: string[]}`) — no new pure-logic module is required; these are implemented directly in `components/city-scene-3d.tsx` and a new `use-layout-mode.ts`-style mobile detection hook (the codebase already has `components/use-layout-mode.ts`, extended rather than duplicated).

### M10 — Traffic model

`computeTraffic(buildings: Building[], population: number): TrafficState` (signature pinned by the read above) is rewritten internally to route trips rather than divide an aggregate demand number:

1. Build a `RoadGraph` via the existing `buildRoadGraph` (vehicles.ts, already pure and exported).
2. For each active, connected residential building, find its nearest reachable job/shop destination via the existing `findRoute(graph, congestion, accessRoads(home), accessRoads(dest))` (vehicles.ts:185), using an initial zero-congestion map for the first pass (Req 17.2).
3. Each residential zone's trip count is `residents * TRAFFIC.loadPerResident`-equivalent (reusing the existing `TRAFFIC.loadPerResident`/`loadPerCommercialActivity` tuning rather than inventing new constants, per the "don't change behavior gratuitously" framing), assigned to every segment on its route.
4. Sum per-segment load across all zones into `TrafficState.load`; `congested[id] = isCongested(load[id], roadCapacity(id))` exactly as today (both helper functions, `roadCapacity` and `isCongested`, are unchanged exports).

This keeps the function signature and return type pinned (Req 17.1), makes load strictly path-local (Req 17.3), makes adding a parallel path strictly reduce the original path's peak load because some trips reroute onto the new path (Req 17.4), is deterministic because `findRoute`'s Dijkstra is already deterministic (sorted tie-breaks, per vehicles.ts:150) and the building iteration order is the stable `buildings` array order (Req 17.5), and assigns zero load for a zone whose `findRoute` call returns `null` (Req 17.6). `vehicles.ts`'s own `simulateVehicles` already calls `computeTraffic` once for a baseline and then independently refines congestion via its own vehicle-level routing (vehicles.ts:299-309) — that second pass is unchanged, so `vehicles.property.test.ts` keeps passing (Req 17.8).

## Data Models

All new `CityState` fields are optional, added to the interface in `lib/game/types.ts` without touching `CITY_SCHEMA_VERSION` (currently `5`, config.ts:2699) per Req 1.5, 1.6:

```ts
interface CityState {
  // ... existing fields unchanged ...
  rail?: { lines: Record<string, { trains: { id: string; level: number }[] }> }
  railCurrency?: number
  railPendingCurrency?: number
  vu?: { points: number; level: number; lastLaunchAt?: number }
  neoCredits?: number
  tempStorage?: { amount: number; until: number }
  timeOfDay?: { mode: "cycle" | "sunrise" | "noon" | "sunset" | "midnight"; paused: boolean; pausedAt?: number }
  // contest/assignment/VIP state lives server-side (lib/server/contest.ts tables), not on CityState,
  // mirroring how City_Wars season state is server-side today
}
```

A CityState saved before this feature loads with every field above absent, which the Engine already treats as "feature off / zero" by the existing `?? 0` / `?? default` convention used throughout `engine.ts` (e.g. `city.storageExpansionsUsed ?? 0`) — no migration step runs (Req 1.7).

## Error Handling

Every new Action reuses the existing `PlacementError`/`ActionResult` union (`{ code: "not_found"|"locked"|"unaffordable"|"invalid_state"|"occupied"|...; message: string }`) and the existing `err(code, message)` / `fail(error)` helpers already used throughout `engine.ts`, `disasters.ts`, `store.ts`. No new error-shape is introduced; new rejection reasons use existing codes (`locked` for population/level gates, `unaffordable` for currency/item shortfalls, `invalid_state` for max-level or missing-prerequisite-building, `not_found` for wrong-target or unknown ids, `occupied` for uniqueness violations), matching Req 7.8–7.16's named codes exactly.

## Parity sources and change log (Requirement 3)

`docs/parity-sources.md` is created listing, per exported constant of `lib/game/tuning.ts`: name, value, status (`sourced`/`unsourced`), source note. Every M2/M3/M5/M8 numeric block introduced in this design (`TRAINS`, `VU_TOWER`, `CONTEST`, `ARCHITECT_SHOP`, `hotSpotBonusFactor`'s growth rate, `MAYORS_PASS.premiumPlusStorageBoost`) is recorded `unsourced` since none of these numbers are published by EA — this matches the Introduction's explicit instruction that TUNE/SRC?-marked plan constants are unsourced placeholders. `lib/game/parity-sources.test.ts` is added: it imports every named export of `tuning.ts` via `Object.keys`, loads `docs/parity-sources.md`, and fails if any export lacks a matching row (Req 3.5) — this is a straightforward file-driven exhaustiveness check, not a generative property.

`docs/parity-changes.md` records, per milestone, each shipped-behavior or existing-test change forced by the plan overriding a prior spec: the M1 region-ladder reorder and the three positional-index test fixes, the M6 `HOT_SPOTS.unlockPopulation` 4000→1000 change and the six-building replacement, the M7 `MAYORS_PASS_THRESHOLDS`/`MAYORS_PASS_REWARDS` formula→literal change, and any other divergence found during implementation.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Region ladder gating is monotonic in level and population

For any Capital level L and Total_Population P, `regionUnlockStatus` reports the first ladder region unlocked if and only if L is at or above `FIRST_REGION_CAPITAL_LEVEL`, and reports any other ladder region unlocked if and only if P is at or above that region's `populationMilestone`.

**Validates: Requirements 4.6, 4.7, 4.8, 4.9**

### Property 2: Retired region is unreachable but resolvable

For any attempt to found the `tech` region, `checkSatelliteCreation` rejects with `unknown_theme`; for any existing Satellite_City already themed `tech`, `themedRegionById`/settle/save round-trip successfully.

**Validates: Requirements 4.10, 4.11**

### Property 3: Rail line discovery matches connectivity

For any set of `train_station` and `train_track` buildings, two stations belong to the same Rail_Line returned by `findRailLines` if and only if a path of contiguous track/station tiles connects them, and a station with no such path to another station belongs to no Rail_Line with ≥2 stations.

**Validates: Requirements 5.3, 5.4**

### Property 4: Rail discovery is deterministic

For any fixed set of buildings, calling `findRailLines` twice returns the same Rail_Lines (same piece sets, same station order).

**Validates: Requirements 5.7**

### Property 5: Train purchase is an affordability gate

For any CityState and Rail_Line, `buyTrain` succeeds and deducts exactly `TRAINS.buyCost` Simoleons if and only if the city's Simoleons are at least `TRAINS.buyCost`; otherwise the CityState is returned unchanged.

**Validates: Requirements 6.3, 6.4**

### Property 6: Train upgrade is a currency-and-level gate

For any train at level < `TRAINS.maxLevel` with Rail_Currency at least the upgrade cost for its level, `upgradeTrain` succeeds, deducts exactly that cost, and increases the level by 1; otherwise (insufficient Rail_Currency or already at `TRAINS.maxLevel`) the CityState is returned unchanged.

**Validates: Requirements 6.5, 6.6**

### Property 7: Rail accrual never exceeds capacity or the settle cap

For any elapsed offline time and any Rail_Line configuration, the passengers accrued by `settleRail` per round trip never exceed the running train's level capacity, and the elapsed time used for accrual never exceeds `SIMULATION.settleCapHours` hours.

**Validates: Requirements 6.7, 6.8**

### Property 8: Rail currency collection is exact and idempotent

For any pending Rail_Currency amount, `collectRail` adds exactly that amount to `railCurrency` and zeroes the pending amount; repeating the call with the same idempotency key adds it only once.

**Validates: Requirements 6.9, 6.10**

### Property 9: Rail currency invariant

For any sequence of rail Actions applied to a CityState, `railCurrency` and the pending Rail_Currency amount are never negative.

**Validates: Requirements 6.11**

### Property 10: Vu Tower placement is population-and-uniqueness gated

For any city population and existing-building set, placing a `vu_tower` succeeds if and only if population is at least `VU_TOWER.unlockPopulation` and no `vu_tower` already exists in the city.

**Validates: Requirements 7.4, 7.5**

### Property 11: Launching a Vu disaster is a layered precondition gate

For any city and chosen disaster type, `launchVuDisaster` is rejected with `invalid_state` when no Vu_Tower exists, with `locked` when the tower level is below the type's required level, with `unaffordable` (items unchanged) when required items are insufficient, and otherwise succeeds and consumes exactly the required items.

**Validates: Requirements 7.8, 7.9, 7.10, 7.11**

### Property 12: Vu disaster damage excludes roads and the tower

For any successful `launchVuDisaster` call, every newly damaged building lies within the disaster radius of the target tile, no road building is damaged, and the `vu_tower` building itself is never damaged.

**Validates: Requirements 7.12**

### Property 13: Vu points formula

For any successful `launchVuDisaster` call, the Vu_Points gained equal the disaster type's base points plus its points-per-building value multiplied by the number of newly damaged buildings.

**Validates: Requirements 7.13**

### Property 14: Vu disaster cooldown gate

For any two `launchVuDisaster` calls on the same tower, the second is rejected if it occurs before `VU_TOWER.cooldownMs` has elapsed since the first succeeded.

**Validates: Requirements 7.14**

### Property 15: Vu Tower upgrade is a currency-and-level gate

For any Vu Tower, `upgradeVuTower` succeeds and deducts exactly its tier's upgrade cost in Vu_Points while increasing level by 1 if and only if Vu_Points are at least that cost; otherwise the CityState is unchanged.

**Validates: Requirements 7.15, 7.16**

### Property 16: Tower level unlocks disaster types monotonically

For any two tower levels where the first is less than the second, the set of disaster types unlocked at the first level is a subset of those unlocked at the second.

**Validates: Requirements 7.17**

### Property 17: Future District founding is a level-and-uniqueness gate

For any Capital level and existing-Future_District state, founding a Future_District succeeds if and only if the Capital level is at least 30 and the account has no existing Future_District.

**Validates: Requirements 8.2, 8.3, 8.4**

### Property 18: Future-only buildings are confined to the Future District

For any building definition flagged future-only and any city, placement succeeds only when the city's theme is `future`.

**Validates: Requirements 8.5**

### Property 19: Neo Credits invariant

For any sequence of Actions applied to a Future_District CityState, `neoCredits` is never negative, and it changes only as a result of a delivery Action or a Neo Exchange transaction.

**Validates: Requirements 8.7, 8.8**

### Property 20: Courier Drone collection is gated by powered Control Grid coverage

For any city with a Courier_Drone and any Control_Grid coverage state, finished production jobs are auto-collected during settle if and only if the Courier_Drone is covered by a powered Control_Grid.

**Validates: Requirements 8.12, 8.13**

### Property 21: Weekly assignments are deterministic and exactly sized

For any week index and League, two calls to `assignmentsForWeek` return the same Assignments, and the result always contains exactly `CONTEST.assignmentsPerWeek` distinct templates.

**Validates: Requirements 9.5, 9.6**

### Property 22: Contest week windows tile exactly

For any week index n, `weekWindow(n).endsAt` equals `weekWindow(n + 1).startsAt`.

**Validates: Requirements 9.7**

### Property 23: Assignment targets are league-consistent and league-monotonic

For any two accounts in the same League and Contest_Week, their Assignment targets are identical; for any two Leagues where the first is lower than the second, the second's targets are higher.

**Validates: Requirements 9.8, 9.9**

### Property 24: Assignment claim is idempotent and cap-respecting regardless of order

For any sequence of Assignment claims within one Contest_Week, each Assignment's reward is granted at most once, and the cumulative Mayor's Pass points granted from Assignments never exceeds `CONTEST.weeklyPassPointCap`, regardless of the order in which Assignments are claimed.

**Validates: Requirements 9.11, 9.12**

### Property 25: League promotion and demotion bounds

For any League population and rank distribution, `settleContestWeek` promotes exactly the top `ceil(count * 0.2)` ranks by one League (capped at League 5) and demotes the bottom ranks by one League (floored at League 0), leaving all other accounts' League unchanged.

**Validates: Requirements 9.14, 9.15**

### Property 26: Contest settlement is idempotent

For any Contest_Week, calling `settleContestWeek` a second time for that same week leaves the League table unchanged from the first call's result.

**Validates: Requirements 9.17**

### Property 27: Hot Spots unlock boundary

For any city population, the Hot Spots specialization is unlocked if and only if population is at least `HOT_SPOTS.unlockPopulation` (1,000).

**Validates: Requirements 10.2, 10.3**

### Property 28: Hot Spot bonus factor is increasing in level

For any two Hot_Spot levels where the first is less than the second, `hotSpotBonusFactor` of the second is strictly greater than that of the first.

**Validates: Requirements 10.6**

### Property 29: Hot Spot bonus stays within the specialization cap

For any set of operational Hot_Spot and other Specialization buildings covering a zone, the summed bonus `specializationBonusFor` returns never exceeds `SPECIALIZATION_CAPS[type]`.

**Validates: Requirements 10.7**

### Property 30: Hot Spot upgrade is a target-currency-level gate

For any building and Regional_Currency balance, `upgradeHotSpot` succeeds and debits exactly the upgrade cost from the Hot_Spot's native region's currency while increasing its level by 1 if and only if the target is a non-maxed Hot_Spot and the native region's Regional_Currency balance is at least the upgrade cost; otherwise the CityState is unchanged.

**Validates: Requirements 10.9, 10.10, 10.11, 10.12, 10.13**

### Property 31: Service grouping does not change coverage

For any set of buildings, the coverage result (served/unserved sets and load) computed with the grouped `ESSENTIAL_SERVICES` is identical to the result computed before the `group` field existed.

**Validates: Requirements 11.6**

### Property 32: Temp Storage boost is time-gated and additive

For any CityState with a `tempStorage` value, `storageCapacity` includes the boost amount if and only if the query time is before `tempStorage.until`, and `settle` removes `tempStorage` once the query time reaches or passes `until`.

**Validates: Requirements 12.5, 12.6, 12.7**

### Property 33: Mayor's Pass tier functions are consistent with the threshold array

For any points value, `tierForPoints` returns the greatest tier index t such that `MAYORS_PASS_THRESHOLDS[t-1] <= points`, and `pointsToCompleteTrack` equals the array's last element.

**Validates: Requirements 12.8**

### Property 34: Paused cycle lighting is time-invariant

For any `now` values, `lightingAt("cycle", now, true, pausedAt)` returns the same Lighting_Preset regardless of `now`.

**Validates: Requirements 13.2**

### Property 35: Fixed-mode lighting matches its preset

For any mode other than `cycle`, `lightingAt` returns exactly the Lighting_Preset registered for that mode, independent of `now`.

**Validates: Requirements 13.3**

### Property 36: Time-of-day change requires an active Meteorology Center

For any city, `setTimeOfDay` succeeds if and only if the city contains an active, connected `meteorology_center`.

**Validates: Requirements 13.6**

### Property 37: Architect offers are deterministic and exactly sized

For any rotation window, two calls to `architectOffers` return the same offers, and the result always contains exactly `ARCHITECT_SHOP.slots` distinct items.

**Validates: Requirements 14.3, 14.4**

### Property 38: VIP points and milestone claims

For any City Cash amount spent, VIP points increase by exactly that amount multiplied by the VIP rate; for any VIP milestone, claiming it a second time grants nothing further.

**Validates: Requirements 14.6, 14.7**

### Property 39: Trip load is confined to the routed path

For any city with exactly one residential zone and one reachable destination connected by a single road path, every segment on that path receives positive Trip_Load and every segment off the path receives none.

**Validates: Requirements 17.3**

### Property 40: Adding a parallel path lowers peak load on the original path

For any loaded road path, adding a parallel connected road between the same endpoints does not increase, and for some configuration strictly decreases, the maximum Trip_Load on the original path.

**Validates: Requirements 17.4**

### Property 41: Traffic model is deterministic

For any city and population, calling `computeTraffic` twice on the same input returns the same Trip_Load for every segment.

**Validates: Requirements 17.5**

### Property 42: Unreachable zones carry no load

For any residential zone with no road-connected path to any destination, `computeTraffic` assigns it no Trip_Load.

**Validates: Requirements 17.6**

## Testing Strategy

**Unit tests** cover specific examples and edge cases that complement the properties above: the M1 ladder order and names (`forest, desert, industrial, tundra, island`), the `tech` retirement flag and `RETIRED_REGIONS`/`ALL_REGION_DEFS` exports, the M4 naming constants (`neo_exchange`, `neo_vault`, `neo_bank`, `control_grid`, `courier_drone`, Capital level 30), the M6 `group` assignment per service id (`power/water/sewage/garbage → basic`, `fire/police/health → emergency`, `education → specialization`), the M9 `KNOWN_FALLBACKS` exhaustiveness check against `BUILDINGS`, and the `TRAINS`/`VU_TOWER` literal tuning values. Each is a concrete, non-generative assertion better suited to an example test than a property.

**Property tests** (Properties 1–42 above) use `fast-check`, the library already in use throughout `lib/game/__tests__/*property*.test.ts`, run at a minimum of 100 iterations each, and are tagged `Feature: buildit-parity-gap-closure, Property N: <title>` per the existing convention seen in `mn-property-22.test.ts`'s header comment. Each new pure module (`rail.ts`, `trains.ts`, `vu.ts`, `future.ts`, `contest.ts`, `lighting.ts`, `architect.ts`, the rewritten `traffic.ts`) gets its own `*.property.test.ts` file alongside a plain `*.test.ts` for examples, matching the existing pairing convention (e.g. `streetcars.ts` has no separate property file but `vehicles.ts` has `vehicles.property.test.ts`; `specializations.ts`'s properties live in `bpc-property-32-34-specializations.test.ts`).

**Integration/infrastructure tests** (not property-based, per the PBT decision guide): the `lib/server/contest.ts` and `lib/server/future.ts`/satellite-extension locked-row read/claim paths get 1–3 example-based `.db.test.ts` cases (mirroring `settlementSaves.db.test.ts`), since they exercise Postgres locking and transactional behavior rather than pure input-varying logic. The M9 visual catalogue's Playwright baselines (`e2e/visual.spec.ts`) are snapshot/visual-regression tests, explicitly out of scope for PBT per the workflow's UI-rendering exclusion.
