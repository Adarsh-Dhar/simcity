# Design Document

## Overview

The Game today ships simplified stand-ins for several SimCity BuildIt systems: trains that mint passengers and Rail Currency from population alone, a Future District with invented Neo Credits and two generic OMEGA products, three invented Vu disasters, five fixed Contest assignments, a fixed 30-day Mayor's Pass epoch, five regions carrying custom names, and a visual layer that falls back to `GenericBox` for unmodeled buildings. This feature replaces each simplified mechanic with its sourced, real counterpart, then recreates the corresponding visuals. It does not add a new panel on top of an existing simplified system; where a prior spec's system is simplified, this feature rewrites or removes that system in place and records the change.

The work has two phases, mirroring the requirement groups:

1. **Source audit and mechanics** (Requirements 1-16): build `docs/parity-audit.md`, extend `docs/parity-sources.md` and `docs/parity-changes.md`, and rewrite the Train, OMEGA, Dr. Vu, Contest, Mayor's Pass, Festival, VIP, Meteorology, Hot Spot, Architect Shop, City Wars and Port systems against sourced values.
2. **Visual recreation** (Requirements 17-25): close the `KNOWN_FALLBACKS` gap, add regional styles, vehicle and train models, environment detail, animation and lighting, UI/icon parity, camera/touch behavior, and the full-city screenshot gate.

Every new or changed numeric constant gets exactly one row in `docs/parity-sources.md`, marked `sourced` (with URL and retrieval date) or `unsourced` (with a reason and placeholder rationale). This is already enforced for `lib/game/tuning.ts` by `lib/game/parity-sources.test.ts`; this feature extends that enforcement to `lib/game/config.ts` and adds the audit-report and unsourced-listing tests from Requirement 1.

### Research summary

I checked whether this repository already has empirical SimCity BuildIt reference data checked in. `docs/parity-sources.md` (73 lines) documents the *existing* invented values — `TRAINS`, `VU_TOWER`, `MAYORS_PASS`, `CONTEST`, `ARCHITECT_SHOP`, `VIP_RATE`, `HOT_SPOT_UPGRADE_COSTS` — all marked `unsourced`, confirming the requirements' framing. No file in the repo contains sourced BuildIt wiki/community data for these systems; the requirements direct that this sourcing work be done as the first delivery step (Requirement 1) by consulting the official SimCity BuildIt wiki and community documentation during implementation of each mechanic, not fabricated in this design.

Because sourcing is itself graded work product (`docs/parity-audit.md`, `docs/parity-sources.md` rows with real URLs and retrieval dates), this design does not invent specific BuildIt numeric values (train car prices, Vu disaster radii, Pass season calendar dates, etc.) — doing so would violate Requirement 1's premise that "passing tests do not prove parity" and would create unsourced numbers dressed up as sourced ones. Instead, the design fixes the **shape** of every catalogue (fields, types, ranges) so that sourcing work fills in values without further schema change, and the Testing Strategy specifies property tests that hold for *any* sourced catalogue satisfying that shape. Task execution is expected to perform the actual source lookups via web research and record them in `docs/parity-sources.md` before or alongside writing each catalogue module, exactly as Requirement 1 mandates.

## Architecture

### Module boundaries (unchanged pattern)

The Game already separates **pure game logic** (`lib/game/*.ts`, no I/O) from **server orchestration** (`lib/server/*.ts`, DB transactions, idempotency, HTTP validation) and **presentation** (`components/*.tsx`, R3F scene + panels). This feature keeps that boundary. Each rewritten mechanic:

- Lives in its own `lib/game/<system>.ts` module exporting pure functions `(city, ...args, now, idempotencyKey?) => ActionResult`, matching the existing `Action_Function` signature used by `trains.ts`, `vu.ts`, `hotspots.ts`, `future.ts`.
- Gets a case in `CityActionSchema` (zod, strict objects) and `engineCallFor` in `lib/server/cityActions.ts` if the action is a City Action (synchronous, single-city mutation). Systems that touch cross-city or server-only state (Contest standings, VIP month rollover, Mayor's Pass claims) keep using the existing `lib/server/*.ts` + `mutateStore`/`withTransaction` pattern already used by `lib/server/contest.ts`, `lib/server/vipClub.ts`, `lib/server/mayorsPass.ts`.
- Adds new `CityState` fields as **optional** (Requirement: "New CityState fields are optional, and saves made before this feature load through a migration"), following the existing optional-field + `migrateCity`/`SAVE_VERSION` pattern in `lib/accounts.ts` and `lib/server/saveMigration.ts`.

### Replaced vs. rewritten vs. removed systems

| System | Disposition | Old location | New/changed location |
|---|---|---|---|
| Train passengers/Rail Currency generation | Removed | `TRAINS` auto-settle in `lib/game/trains.ts` (`settleRail`, `passengersPerThousandResidentsPerHour`) | `lib/game/trains.ts` rewritten around `Train_Config`, `lib/game/railDispatch.ts` (new) for Delivery_Tasks |
| Train purchase/upgrade | Rewritten | `buyTrain`, `upgradeTrain` (level-based) | `lib/game/trains.ts` (car-based purchase, `Train_Config` assembly) |
| Future District, Neo Credits, Neo Exchange, generic OMEGA products | Removed | `lib/game/future.ts`, `components/neo-exchange-panel.tsx` | `lib/game/omega.ts` (new): `OMEGA_Building`/`OMEGA_Lab`/`OMEGA_Research_Center`/`NeoMall`/`NeoBank`/`NeoStorage`/`ControlNet` |
| Dr. Vu disaster catalogue | Rewritten (3 disasters removed, sourced catalogue added) | `VU_TOWER.disasters` in `lib/game/tuning.ts`, `lib/game/vu.ts` | `lib/game/vu.ts` rewritten against a sourced `DISASTER_CATALOGUE` |
| Contest assignments | Rewritten | `ASSIGNMENT_TEMPLATES` (5 fixed) in `lib/game/contest.ts` | `lib/game/contest.ts` rewritten against sourced assignment catalogue + `Assignment_Choice`/`Reroll` |
| Festival assignments/rerolls | Extended | `FESTIVAL_OF_LIGHTS_ASSIGNMENTS` (already present) | Wired into the rewritten weekly generator with sourced choice/reroll counts |
| Mayor's Pass season | Rewritten | Fixed 30-day epoch (`passSeasonAt` in `lib/game/mayorsPass.ts`) | `lib/game/mayorsPass.ts` rewritten against a `Season_Calendar` |
| Regions | Rewritten (renamed, re-gated) | `THEMED_REGIONS` (forest/desert/industrial/tundra/island) | `lib/game/regions.ts` + `config.ts` renamed to Official_Regions with Capital-level + population gates |
| Hot Spots | Rewritten (sourced costs/bonus) | `HOT_SPOT_UPGRADE_COSTS`, 15% growth | `lib/game/hotspots.ts` against sourced costs/bonus curve |
| Architect Shop | Rewritten (sourced slots/rotation/offers) | `ARCHITECT_SHOP` placeholder, `ARCHITECT_POOL` | `lib/game/architect.ts` against sourced data |
| VIP Club | Rewritten (monthly, not permanent) | `VIP_MILESTONES`, `VIP_RATE` permanent | `lib/game/vip.ts` rewritten to monthly tiers + rollover, `lib/server/vipClub.ts` rollover job |
| City Wars, Port | Audited, deltas recorded | `lib/game/cityWars.ts`, `lib/game/port.ts` | Same modules; values replaced or recorded as `Unsourced_Value` |
| Visual catalogue (`KNOWN_FALLBACKS`) | Extended | `components/building-models.tsx` | Same file; registry completed to 0 fallbacks |

### Migration architecture

Each rewritten mechanic that changes a stored shape (trains, Future District/OMEGA, regions, VIP permanent points) adds one step to the existing migration chain in `lib/accounts.ts` (`migrateCity`, `SAVE_VERSION` bump) and to `lib/server/saveMigration.ts`. Per Requirements 3.10-3.11, 6.9-6.10, 2.4-2.5 and 14.10, every migration step is:

- **Idempotent**: guarded by a per-step marker field (e.g. `omegaMigratedAt`, `railMigratedAt`) so re-running the migration is a no-op.
- **Transactional at the city level**: computed as a pure function over `CityState` returning either the migrated state or a typed failure; `lib/server/saveMigration.ts` only commits inside `withTransaction`, so a failure rolls back automatically (existing `prepareLocalSave`/`migrateLocalSave` split already separates pure computation from the transactional write).
- **Logged**: each conversion or refund appended to `docs/parity-changes.md` by the audit script (Requirement 1.8), and per-city conversions are recorded via the existing `writeAudit` call in `lib/server/saveMigration.ts`.

```mermaid
flowchart TD
    A[Load saved city, schemaVersion v] --> B{v < SAVE_VERSION?}
    B -- no --> Z[Use city as-is]
    B -- yes --> C[migrateCity: run each step in order]
    C --> C1[Region remap]
    C1 --> C2[Train to Train_Config + Rail_Token refund]
    C2 --> C3[Future District / Neo Credits to OMEGA]
    C3 --> C4[VIP permanent to monthly conversion]
    C4 --> D{All steps ok?}
    D -- no --> E[Return typed failure, caller rolls back transaction]
    D -- yes --> F[schemaVersion = SAVE_VERSION, commit in one transaction]
```

### Source audit and traceability pipeline

```mermaid
flowchart LR
    S1[docs/parity-audit.md\nSource_Audit_Report] -->|cites| S2[docs/parity-sources.md\nParity_Sources_Doc]
    S2 -->|row per constant| S3[lib/game/tuning.ts\nlib/game/config.ts]
    S3 -->|read by| T1[parity-sources.test.ts\nfails on missing row]
    S2 -->|read by| T2[parity-sources-shape.test.ts\nfails on malformed sourced/unsourced row]
    S4[docs/parity-changes.md\nChange_Log] -->|one entry per superseded behavior| S1
```

`lib/game/parity-sources.test.ts` already implements the "every tuning export has a row" check for `tuning.ts` (Requirement 1.6). This feature:
- Extends that test (or adds a sibling `config-sources.test.ts`) to cover newly-added numeric exports of `lib/game/config.ts` (region gates, OMEGA costs, etc.), per Requirement 1.6.
- Adds `lib/game/parity-sources-shape.test.ts` enforcing Requirement 1.7 (sourced rows need non-empty URL + `YYYY-MM-DD` date) and Requirement 1.10 (unsourced rows need non-empty reason + placeholder rationale).
- Adds a script/test that regenerates the "no findings" / "unsourced, grouped by area" sections of `docs/parity-audit.md` from `docs/parity-sources.md`, satisfying Requirements 1.1 and 1.9 without hand-maintained duplication drifting out of sync.

## Components and Interfaces

### 1. Regions (`lib/game/regions.ts`, `config.ts`)

```ts
export interface OfficialRegionDef {
  id: string                 // "green_valley" | "cactus_canyon" | "limestone_cliffs" | "frosty_fjords" | "sunny_isles"
  name: string
  order: 1 | 2 | 3 | 4 | 5
  gate: { kind: "capital_level"; level: number } | { kind: "population"; threshold: number }
  buildings: readonly string[]   // >= 1, each id resolvable in BUILDINGS
  resources: readonly string[]   // >= 1
  regionalGoods: readonly RegionalGoodDef[] // >= 1
}
export interface RegionalGoodDef { id: string; currencyId: string; price: number }

export const OFFICIAL_REGIONS: readonly OfficialRegionDef[] // length 5, order 1..5
export const RETIRED_REGION_MAP: Readonly<Record<string, string | null>> // previous id -> mapped Official_Region id, or null
export function regionGateMet(region: OfficialRegionDef, capitalLevel: number, totalPopulation: number): boolean
export function migrateRegion(city: CityState): { city: CityState; changeLogEntry?: { previousRegionId: string; mappedRegionId: string } }
```

`RETIRED_REGION_MAP` drives Requirement 2.4-2.5: a previous custom region id (`forest`, `desert`, `industrial`, `tundra`, `island`, `tech`) maps either to one `OfficialRegionDef.id` (migrated once, flagged by a `regionMigratedAt` marker) or to `null` (kept resolvable as a retired region, excluded from the founding ladder, data untouched). `purchaseRegionalGood` reuses the existing atomic debit/credit helper pattern already used by `trade.ts`'s listing functions (single state transition, no partial write) to satisfy Requirement 2.9-2.10.

### 2. Trains (`lib/game/trains.ts` rewrite, new `lib/game/railDispatch.ts`)

```ts
export type TrainCarKind = "passenger" | "cargo"
export interface TrainCarDef { id: string; kind: TrainCarKind; capacity: number; price: number; currencyId: string; unlock: UnlockCondition }
export const TRAIN_CARS: readonly TrainCarDef[]          // length 11
export interface TrainConfig { trainId: string; carIds: readonly string[] }    // ordered front-to-rear
export function validateTrainConfig(config: TrainConfig, carsById: ReadonlyMap<string, TrainCarDef>, maxCars: number): { ok: true } | { ok: false; rule: string }

export interface DeliveryTask { slotIndex: number; requirements: readonly DeliveryRequirement[]; timeLimitMs: number; reward: number; expiresAt: number; seed: string }
export interface DeliveryRequirement { carKind: TrainCarKind; minCapacity: number }
export function generateDeliveryTask(slotIndex: number, rank: number, seed: string): DeliveryTask     // pure, deterministic (Req 4.10)
export function dispatchTrain(city: CityState, lineId: string, trainId: string, slotIndex: number, now: number, idempotencyKey?: string): ActionResult
export function settleTrains(city: CityState, now: number): CityState   // return + replace expired slots; no passive income
```

`generateDeliveryTask` is a pure hash function of `(slotIndex, rank, seed)` using the existing `rngFor`/`hashString` helpers in `lib/game/rng.ts`, satisfying the determinism requirement (4.10) directly: identical inputs produce identical output because the PRNG is a pure seeded function. `dispatchTrain` checks, in order: train exists and is not away (4.8), rail line connected (4.9), config satisfies every requirement (4.3/4.12), task not expired/replaced (4.7) — each failure leaves state unchanged and returns a typed error, matching the existing `fail()` helper pattern in `vu.ts`/`hotspots.ts`. `settleTrains` is called from the existing `settle()` sweep in `engine.ts` (same place `settleRail` is called today) and only performs return-crediting and expiry-replacement — it must not mint tokens or passengers outside of `Delivery_Task` completion (Requirement 3.9).

Rank, Rail_Token and Train_Pass progress (Requirement 5) live in new optional `CityState.massTransit: { rankProgress: number; rank: number; railTokens: number; passProgress: number; passClaims: readonly number[] }`, updated by `dispatchTrain`'s return-credit path using sourced amounts keyed by `DeliveryTask` (looked up from the sourced table, not derived locally), mirroring the `PassProgress`/`PassClaims` shape already used by `mayorsPass.ts`.

### 3. OMEGA (`lib/game/omega.ts`, replacing `future.ts`)

```ts
export interface OmegaUpgradeLevelDef { level: number; simoleonCost: number; components: Readonly<Record<string, number>>; research: Readonly<Record<string, number>> }
export const OMEGA_UPGRADE_LEVELS: readonly OmegaUpgradeLevelDef[]
export function placeOmegaBuilding(city: CityState, type: string, x: number, y: number, now: number, idempotencyKey?: string): ActionResult
export function upgradeOmegaBuilding(city: CityState, buildingId: string, now: number, idempotencyKey?: string): ActionResult
export function sellToNeoMall(city: CityState, buildingId: string, goodId: string, qty: number, now: number, idempotencyKey?: string): ActionResult
export function collectNeoBank(city: CityState, now: number, idempotencyKey?: string): ActionResult   // idempotent via existing duplicateAction guard
export function controlNetCoverageFor(buildings: readonly Building[]): ReadonlySet<string>   // building ids inside coverage
export function migrateFutureDistrict(city: CityState): { city: CityState; conversions: ConversionLogEntry[]; unconvertible: ConversionLogEntry[] }
```

`collectNeoBank` follows the exact zero-accrual / idempotency-key pattern already implemented by `lib/game/trains.ts#collectRail` (reject when accrual is 0, same-key replay returns the original result via `duplicateAction`/`withIdempotencyKey`), satisfying Requirements 7.3, 7.4 and 7.9 by reusing a proven mechanism rather than inventing a new one. `controlNetCoverageFor` reuses the radius/coverage math pattern already in `lib/game/coverage.ts` (`computeCoverage`) rather than writing a second coverage engine. `NeoStorage` adds to `storageCapacity()` in `engine.ts` the same way other storage-extension buildings already do.

Future District removal (Requirement 6.8): `future.ts`'s `buyNeoCredits`/`sellNeoCredits`/`checkFutureDistrictCreation` and the `neo_exchange`/`neo_vault`/`neo_bank`/`courier_drone` building defs, and the two generic OMEGA products, are deleted; their `CityActionSchema` cases (`buyNeoCredits`, `sellNeoCredits`) are removed from `cityActions.ts`; `neo-exchange-panel.tsx` is deleted. `migrateFutureDistrict` is the one-time conversion step wired into the migration chain above.

### 4. Emergency Drones and Sky Bridges (`lib/game/omegaServices.ts`, new)

```ts
export interface EmergencyDroneState { id: string; status: "idle" | "dispatched"; targetEventId?: string; dispatchedAt?: number }
export function dispatchDroneIfAvailable(city: CityState, eventId: string, eventTile: { x: number; y: number }, now: number): CityState
export interface SkyBridge { id: string; anchorA: string; anchorB: string; createdAt: number }
export function requestSkyBridge(city: CityState, anchorA: string, anchorB: string, now: number, idempotencyKey?: string): ActionResult
export function removeSkyBridgesAnchoredTo(city: CityState, buildingId: string): { city: CityState; refunded: number }
```

`requestSkyBridge` validates, in order: distinct anchors + no existing pair (8.8), both OMEGA_Buildings at/above qualifying level (8.4), span within max (8.5), balance >= cost (8.8) — each check short-circuits with an unchanged-state error. `removeSkyBridgesAnchoredTo` is called from the existing `demolishBuilding`/`bulldozeBuilding` engine functions when the demolished building anchors a bridge, in the same state transition (Requirement 8.6).

### 5. Dr. Vu (`lib/game/vu.ts` rewrite)

```ts
export interface VuDisasterDef {
  id: string
  requiredItems: Readonly<Record<string, number>>   // 1-99 per item
  requiredTowerLevel: number
  radius: number
  cooldownMs: number
  rewards: { items: Readonly<Record<string, number>>; vuPoints: number }
  recoveryLoop: readonly RecoveryAction[]
}
export const DISASTER_CATALOGUE: readonly VuDisasterDef[]   // sourced; no vu_blackout/vu_tremor/vu_meltdown
export function launchVuDisaster(city: CityState, disasterId: string, x: number, y: number, now: number, idempotencyKey?: string): ActionResult
export function affectedBuildings(buildings: readonly Building[], center: { x: number; y: number }, radius: number): Building[]
export function completeRecoveryAction(city: CityState, buildingId: string, action: RecoveryAction, now: number, idempotencyKey?: string): ActionResult
```

The existing `launchVuDisaster` already implements the ordered-check / single-atomic-apply / idempotency-guard pattern (`duplicateAction`, consume-items-then-apply-then-cooldown) correctly per Requirements 9.3-9.6 and 9.12 — this rewrite keeps that control flow and swaps `VU_TOWER.disasters` for the sourced `DISASTER_CATALOGUE`, removing the three invented disaster ids. `affectedBuildings` is the existing `withinDisaster` helper from `disasters.ts`, reused (not reimplemented) so the radius invariant (Requirement 9.14) holds by construction — it is the single source of "what counts as affected" for both damage application and the invariant test.

### 6. Contest of Mayors (`lib/game/contest.ts` rewrite)

```ts
export interface AssignmentDef { id: string; festival?: boolean; durationMs: number; target: number; points: number; rewards: Reward[]; qualifyingAction: ActionMatcher }
export const ASSIGNMENT_CATALOGUE: readonly AssignmentDef[]        // replaces ASSIGNMENT_TEMPLATES
export const FESTIVAL_ASSIGNMENT_IDS: ReadonlySet<string>          // subset with festival: true
export function assignmentChoicesForSlot(weekIndex: number, league: number, slotIndex: number, festivalActive: boolean): readonly AssignmentDef[]  // pure, deterministic (Req 10.10, 11.2)
export function choicesPerSlot(festivalActive: boolean): number    // sourced; festival > standard (Req 11.3)
export function rerollsPerWeek(festivalActive: boolean): number    // festival = 2x standard (Req 11.4)
export function pickAssignmentChoice(state: ContestSlotState, choiceId: string): ContestSlotState | { error: string }
export function reroll(state: ContestSlotState, remainingRerolls: number): { state: ContestSlotState; remainingRerolls: number } | { error: string }
```

`assignmentChoicesForSlot` is a pure function of its three/four inputs using the seeded RNG helper, giving determinism (Requirement 10.10) directly. Season-boundary reroll clamping (Requirement 11.7, `min(remaining, standard - used)`) and mid-week festival-end completability (11.6) are implemented as pure reducers over `ContestSlotState` so they are unit-testable without server/DB involvement. `lib/server/contest.ts` keeps orchestrating week rollover, league ranking and reward claim idempotency exactly as it does today, substituting the new catalogue and choice/reroll counts.

### 7. Mayor's Pass (`lib/game/mayorsPass.ts` rewrite)

```ts
export interface PassSeasonDef { id: string; startsAtUtc: string; endsAtUtc: string; tiers: readonly PassTierDef[] }
export const SEASON_CALENDAR: readonly PassSeasonDef[]   // replaces fixed-epoch passSeasonAt
export function passSeasonAt(now: number): PassSeasonDef | undefined   // undefined when outside every season
export function nextSeasonAfter(now: number): PassSeasonDef | undefined
```

`passSeasonAt` changes from "always returns a season" (fixed epoch) to "may return `undefined`" (Requirement 12.3), so every caller in `lib/server/mayorsPass.ts` and `mayors-pass-panel.tsx` is updated to branch on the undefined case: disable point accrual, show next season's start date or "no upcoming season". `claimPassTier`/`checkPassClaim` gain a `season_ended` guard already present as an error code (`PassClaimErrorCode` already includes `"season_ended"`), so claim rejection after season end (12.4) is mostly already wired — only the season lookup source changes.

### 8. Festival of Lights (`lib/game/festival.ts` extension)

Existing `FESTIVAL_SHORE_BUILDING`/`FESTIVAL_CANAL_ITEM`/`FESTIVAL_LIGHT_BUILDINGS` are kept and extended with per-level upgrade costs (materials + `Festival_Token`) and an explicit `BUILDINGS` registration check (`lib/game/parity-sources.test.ts`-style test, Requirement 13.9). `Festival_Token` balance, upgrade levels and token-expiry-at-season-end live in optional `CityState.festival: { tokens: number; buildingLevels: Readonly<Record<string, number>>; claimedTiers: readonly number[] }`.

### 9. VIP Club (`lib/game/vip.ts` rewrite, `lib/server/vipClub.ts` rollover)

```ts
export interface VipMonthlyTier { threshold: number; reward: Reward }
export const VIP_MONTHLY_TIERS: readonly VipMonthlyTier[]           // replaces permanent VIP_MILESTONES
export function eligiblePurchasePoints(purchaseId: string): number | undefined  // undefined = not eligible (Req 14.2)
export function vipMonthKey(now: number): string                    // UTC "YYYY-MM"
export function rolloverVipMonth(city: CityState, now: number): { city: CityState; autoDelivered: Reward[] }
export function convertPermanentVipPoints(city: CityState): { city: CityState; convertedPoints: number }  // one-time migration step
```

`rolloverVipMonth` is idempotent per `vipMonthKey` (guarded by a stored `lastRolloverMonth` marker), satisfying Requirement 14.8. `lib/server/vipClub.ts` calls it inside the existing `withTransaction`/`mutateStore` wrapper, same transactional envelope `collectNeoBank`-style flows already use.

### 10. Meteorology Center (`lib/game/lighting.ts` extension)

`TimeOfDaySetting` gains a `preciseHour?: number` (0.00-23.99, stepped) and becomes **per-Region** rather than per-city: `CityState.regionTimeSettings?: Readonly<Record<string, number>>`. `setTimeOfDay` is extended to accept either a `LightingPresetId` (existing 5 presets, Requirement 15.8) or a precise `hour`, validated and rounded to the sourced step, rejected when time control is unlocked-but-invalid or not-yet-unlocked (15.6-15.7). Unlock state (`timeControlUnlocked: boolean`) persists independently of the `Meteorology_Center`'s continued existence (15.5).

### 11. Hot Spots, Architect Shop, City Wars, Port (Requirement 16)

No new module shapes — `lib/game/hotspots.ts`, `lib/game/architect.ts`, `lib/game/cityWars.ts`, `lib/game/port.ts` keep their existing function signatures (`upgradeHotSpot`, `buyArchitectOffer`, `architectOffers`, `generateCargoShip`, etc.). Only the backing constant tables (`HOT_SPOT_UPGRADE_COSTS`, bonus-growth formula, `ARCHITECT_SHOP`, `ARCHITECT_POOL`, `CITY_WARS_CONFIG`, `PORT`) are replaced with sourced values or explicitly filed as `Unsourced_Value` rows, per Requirement 16.6, 16.11-16.13. Native-region placement rules for Hot Spots (16.2-16.3) are a new pure predicate `hotSpotPlacementAllowed(hotSpot, region)` consulted by `placeBuilding` in `engine.ts`.

### 12. Visual layer (Requirements 17-25)

- **`components/building-models.tsx`**: complete `BUILDING_MODEL_REGISTRY` so `KNOWN_FALLBACKS` is empty (19.1, 19.7); `building-models.test.ts` already asserts this shape and needs no new test, only new registry entries. Each residential/OMEGA level gets a model with a distinct geometry hash (19.2), checked by a new `components/model-variety.test.ts` computing a structural hash (vertex/primitive signature) per model id and failing on same-footprint duplicates outside an explicit allow-list (19.6).
- **`components/region-styles.ts`** (new): one material/part override set per Official_Region, applied by `city-scene-3d.tsx` when instancing a building (19.4).
- **`components/road-models.ts`** (new) + `components/road-intersections.ts` (existing, extended): road piece selection already computes a connection-pattern key in `road-intersections.ts` (per `road-intersections.property.test.ts`); this feature maps that key to a model id and 90-degree rotation (20.1-20.2).
- **`components/vehicle-models.ts`**, **`components/train-models.tsx`** (new): original models for 4 vehicle categories and Train + 11 Train_Cars (20.3-20.4), driven by `vehicles.ts`/`trains.ts` state; LOD/culling logic (20.7-20.8) lives in `city-scene-3d.tsx`'s existing render-budget hook.
- **`components/landscaping.ts`** (new): tree species/variants per region, park/plaza models, water shader tweaks (21.1-21.5); low-power branch reads the existing device-capability flag already used elsewhere in `city-scene-3d.tsx`.
- **`components/construction-fx.tsx`, `components/night-lighting.ts`** (new): staged construction geometry, upgrade animation, deterministic window-lighting (hash of building id, reusing `hashString` from `lib/game/rng.ts`), street lamps/headlights, reduced-motion static fallback (22.1-22.9).
- **`components/icon-set/`** (new) + `docs/asset-ledger.md`: one icon per currency/item/building/service/token at 32/64px with ledger entries (23.1, 23.6-23.8).
- **`components/camera-controller.ts`** (new or extending existing camera logic if present): zoom/tilt/rotation clamps from one config object with per-value provenance comment (24.1), pinch/pan/double-tap handlers (24.2-24.7).
- **`e2e/visual-fullcity.spec.ts`** (new, alongside existing `e2e/visual.spec.ts`): `City_Fixture`, 4 `Reference_Angle`s × 2 lighting modes, threshold table sourced into `docs/parity-sources.md`, missing-baseline failure without auto-creation (25.1-25.7).

## Data Models

All new state is optional on `CityState` (`lib/game/types.ts`), loaded with safe defaults when absent, matching the existing optional-field convention (e.g. `neoCredits?`, `vu?`).

```ts
interface CityState {
  // existing fields unchanged …

  region: string                       // now resolves through ALL_OFFICIAL_AND_RETIRED_REGIONS
  regionMigratedAt?: number

  trains: TrainLineState[]             // TrainLineState.trains: { id, config: TrainConfig, awayUntil?: number }[]
  deliverySlots?: Readonly<Record<string /* lineId */, DeliveryTask[]>>
  massTransit?: { rankProgress: number; rank: number; railTokens: number; passProgress: number; passClaims: readonly number[] }
  railMigratedAt?: number

  omega?: {
    buildings: Readonly<Record<string /* buildingId */, { level: number }>>
    neoSimoleons: number
    neoBankAccrual: number
    skyBridges: readonly SkyBridge[]
    drones: readonly EmergencyDroneState[]
  }
  omegaMigratedAt?: number

  vu?: VuState                          // existing shape kept; disasters keyed by DISASTER_CATALOGUE ids now

  contest?: { /* existing shape, catalogue ids change */ }

  mayorsPass?: { /* existing PassProgress/PassClaims shape; season lookup now via SEASON_CALENDAR */ }

  festival?: { tokens: number; buildingLevels: Readonly<Record<string, number>>; claimedTiers: readonly number[] }

  vip?: { monthlyPoints: number; monthKey: string; claimedThisMonth: readonly number[]; lastRolloverMonth?: string }
  vipMigratedAt?: number

  timeControlUnlocked?: boolean
  regionTimeSettings?: Readonly<Record<string, number>>   // region id -> hour 0.00-23.99
}
```

`SAVE_VERSION` in `lib/accounts.ts` is bumped once; `migrateCity` gains one step per `*MigratedAt` marker above, each step a pure `(CityState) => CityState | MigrationFailure` composed in sequence, matching the existing single-function `migrateCity` shape.

### Parity_Sources_Doc row shape (enforced by tests, not new types)

```
| Constant | Value | Status (sourced\|unsourced) | Source note |
```
`sourced` rows additionally require, within the Source note or a parsed sub-field: a URL beginning `http://`/`https://` and a retrieval date `YYYY-MM-DD`. `unsourced` rows require a non-empty reason and placeholder rationale. This is the same single-table format already in `docs/parity-sources.md`; no schema change, only stricter parsing in the new `parity-sources-shape.test.ts`.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

Several acceptance criteria across different systems share the same shape: "an action succeeds and mutates state atomically iff its preconditions hold; otherwise state is unchanged." The property reflection below consolidates these into one generic pattern instantiated per system, rather than writing near-duplicate properties for every Train purchase, OMEGA upgrade, Vu Tower upgrade, Hot Spot upgrade, Festival building upgrade, Sky Bridge request and Mayor's Pass/VIP/Festival/Train-Pass reward claim.

### Redundancy elimination before formalizing properties

- **All-or-nothing action pattern** (Requirements 2.9-2.10, 3.3-3.5, 3.7, 5.4-5.6, 6.1-6.2, 6.4, 6.7, 8.3-8.5, 8.8, 9.3-9.6, 9.8-9.9, 12.11-12.12, 13.3, 13.10, 16.2-16.5, 16.9-16.10): every one of these is "action succeeds and debits/credits/levels-up exactly once iff every named precondition holds; any single failing precondition leaves state byte-identical and returns a specific reason." Collapsed into **Property 1** (parameterized by system and precondition) instead of ~15 separate properties.
- **Exactly-once claim/credit pattern** (Requirements 4.4-4.5, 5.1, 5.3, 5.7-5.9, 9.7, 9.11-9.12, 10.8, 10.12, 12.9-12.10, 13.4-13.5, 13.11, 14.1, 14.6-14.7): "a reward/credit is granted exactly once when its condition transitions to true, and claiming/crediting again is a no-op." Collapsed into **Property 2**.
- **Idempotency-key replay pattern** (Requirements 3.8, 7.9, 8.9, 9.12): "replaying a mutating request with an already-used idempotency key returns the original result without a second state change." Collapsed into **Property 3**, since it is one mechanism (`duplicateAction`/`withIdempotencyKey`) reused by every Action_Contract.
- **Guard-clause no-op pattern** (Requirements 4.7-4.9, 10.4, 15.6-15.7, 16.3): "a rejected request leaves the full city state unchanged, not just the specific field it would have modified." Collapsed into **Property 4**.
- **Pure-determinism pattern** (Requirements 4.10, 10.10, 16.8): "a generator is a pure function of its documented inputs: identical inputs on separate calls (and across process restarts, since no hidden global state is consulted) produce structurally identical output." Collapsed into **Property 5**.
- **All-or-nothing migration pattern** (Requirements 2.4-2.5, 3.10-3.11, 6.9-6.10, 14.10): "a migration step run twice equals the step run once (idempotent), and if it fails partway, the city is byte-identical to its pre-migration state." Collapsed into **Property 6**.
- Property 9.14 (Vu radius) and Property 4.12 (Delivery_Task satisfiability) are kept separate because they are genuine invariants about a *relationship* between two independently-varying quantities (radius vs. affected set; config vs. requirements), not instances of the five patterns above.
- Properties 7.2 and 7.5 (NeoBank credit and capacity cap) are merged into one property: the capped-accrual update is a single formula, not two separate behaviors.
- Properties 5.4-5.6 (Rail_Token purchases) are treated as the Train_Shop instance of Property 1 rather than a new property, since `lib/game/trains.ts` purchase and Rail_Token spend share one validation path.
- Property 13.4 (festival assignment token credit) is treated as the Contest instance of Property 2, since festival assignments complete through the same `claimAssignment`/settlement code path as standard assignments.
- Property 15.8 (lighting presets) is treated as a derived input to the Property 1/Property-4-shaped Meteorology Center validator (Properties 15 below), not an independent property.
- Property 10.5 (assignment timer expiry) is treated as the complement branch of Property 14 (assignment completion), not a separate property.

### Property 1: Purchases and upgrades are all-or-nothing

*For any* City_Action that purchases an item, places a building, or upgrades a building/tower/Hot_Spot/Train (Train_Shop purchases including Rail_Token spends, OMEGA_Building placement and upgrade, Dr_Vu_Tower upgrade, Hot_Spot upgrade, Serenity_Shore/Small_Canal upgrade, Premium/Premium+ activation, Architect_Shop purchase, Sky_Bridge creation, Regional_Good purchase), and *for any* starting balances, inventory and unlock/level state, the action succeeds and applies its full set of debits, credits and level/ownership changes in a single state transition if and only if every one of its documented preconditions holds (sufficient currency of the correct type, unlock condition met, not already at maximum level, tile/slot available, no conflicting existing state); if any one precondition fails, the resulting state's balances, inventory, levels and ownership are identical to the state before the call, and the result carries an error naming the specific failing precondition.

**Validates: Requirements 2.9, 2.10, 3.3, 3.4, 3.5, 3.7, 5.4, 5.5, 5.6, 6.1, 6.2, 6.4, 6.7, 8.3, 8.4, 8.5, 8.8, 9.3, 9.4, 9.5, 9.6, 9.8, 9.9, 12.11, 12.12, 13.3, 13.10, 16.2, 16.3, 16.4, 16.5, 16.9, 16.10**

### Property 2: Rewards and credits are granted exactly once per completion

*For any* completable unit of progress (a Delivery_Task return, a Mass_Transit_Rank/Rail_Token/Train_Pass-tier award, a Vu_Disaster resolution or Recovery_Loop completion, a Contest_Assignment or League reward, a Mayor's Pass tier, a Festival_Tokens reward tier, a VIP monthly tier, an Eligible_Purchase point award), and *for any* number of times the completing event is observed or the claim/settle function is invoked after the completion condition first becomes true, the reward, currency or progress amount is added to the player's state exactly once at the transition, and every subsequent observation, settle call, or claim attempt for the same already-granted reward returns the unchanged state and grants nothing additional.

**Validates: Requirements 4.4, 4.5, 5.1, 5.3, 5.7, 5.8, 5.9, 9.7, 9.11, 9.12, 10.8, 10.12, 12.9, 12.10, 13.4, 13.5, 13.11, 14.1, 14.2, 14.6, 14.7**

### Property 3: Idempotency-key replay never double-applies an effect

*For any* mutating City_Action or server action that accepts an idempotency key (Train_Shop purchase, NeoBank collection, Sky_Bridge request, Vu_Disaster launch), and *for any* number of repeated submissions carrying the same idempotency key already used for a successful first application, every repeated submission returns the exact result of the first successful application, and the player's balances, inventory and city state after any number of repeats equal the state after exactly one successful application.

**Validates: Requirements 3.8, 7.3, 7.9, 8.9, 9.12**

### Property 4: Rejected requests leave the entire city state unchanged

*For any* City_Action request that is rejected because a Train is away, a Delivery_Task has expired or been replaced, no Rail_Line is connected, an Assignment_Choice pick targets an already-picked slot or an unoffered choice, or a Time_Setting submission is out of range, non-numeric, targets an unowned Region, or arrives while time control is locked, the full city state (every balance, every building, every train, every slot, every Region's Time_Setting) after the rejected request is structurally equal to the city state before the request.

**Validates: Requirements 4.7, 4.8, 4.9, 10.4, 15.6, 15.7**

### Property 5: Generators are pure functions of their documented inputs

*For any* Delivery_Task generated from a given (slot index, Mass_Transit_Rank, seed), *for any* Assignment_Choice set generated from a given (week index, League, slot index), and *for any* Architect_Shop offer set generated from a given rotation index, calling the generator twice with the same inputs — including after the player's unrelated state has changed, or from two different player sessions — produces structurally identical output both times.

**Validates: Requirements 4.10, 10.10, 16.8**

### Property 6: Migrations are idempotent and all-or-nothing

*For any* pre-migration city (holding a retired-region id, legacy trains, Future_District/Neo Credits data, or permanent VIP points) and *for any* migration step, running the step once and running it twice produce the same resulting city (the second run is a no-op, detected by the step's own `*MigratedAt` marker), and if the step fails partway through, the resulting city is structurally equal to the pre-migration city, with the failure recorded and the step eligible to be re-run.

**Validates: Requirements 2.4, 2.5, 3.10, 3.11, 6.9, 6.10, 14.10**

### Property 7: NeoBank accrual is capped and credited atomically

*For any* starting NeoBank accrual and *for any* NeoMall sale price, the accrual after the sale equals the minimum of (previous accrual + sale price) and the sourced NeoBank capacity, and the accrual never exceeds the capacity after any sequence of sales.

**Validates: Requirements 7.2, 7.5**

### Property 8: ControlNet coverage determines OMEGA service effects

*For any* set of OMEGA_Buildings and ControlNet providers placed on the grid, an OMEGA_Building receives ControlNet service effects at any evaluation instant if and only if the building's tile lies within the independently-computed ControlNet coverage set at that instant; moving a building or provider so that coverage changes is reflected in the applied-effects set within one evaluation.

**Validates: Requirements 7.6, 7.7**

### Property 9: Emergency Drone dispatch depends on coverage and availability

*For any* fire, crime or health event starting on a tile and *for any* set of Emergency_Drones with their availability state, a drone is dispatched to the event if and only if the tile lies within ControlNet coverage and at least one drone is idle at that instant; when no drone is dispatched, the event's resolution duration and outcome are identical to the standard (non-drone) resolution for the same event.

**Validates: Requirements 8.1, 8.2**

### Property 10: Sky Bridge demolition removes the bridge and refunds atomically

*For any* existing Sky_Bridge and *for any* demolition of one of its two anchor OMEGA_Buildings, the resulting city state contains zero Sky_Bridges referencing the demolished building's id, and the player's currency balance has increased by exactly the sourced refund amount (which may be 0), applied in the same state transition as the demolition.

**Validates: Requirements 8.6**

### Property 11: Vu Disaster launch validation and application

*For any* Vu_Disaster definition, *for any* player's special-item holdings, Dr_Vu_Tower level and cooldown state, and *for any* launch point, the launch succeeds and atomically consumes the required items, applies the disaster to the affected building set, and starts the cooldown if and only if the player holds every required item in the required quantity, the tower level is at least the required level, and the disaster's cooldown is not active; if the launch is rejected, the player's items, every building and the cooldown are unchanged, and the result names the specific unmet precondition (missing items, tower level, or remaining cooldown).

**Validates: Requirements 9.3, 9.4, 9.5, 9.6**

### Property 12: Recovery completion restores pre-disaster state

*For any* building damaged by a Vu_Disaster and *for any* sequence of Recovery_Loop actions performed on it, the building is restored to its exact pre-disaster snapshot (every field equal) if and only if every action in that disaster's Recovery_Loop has been completed for that building, and the recovery reward is credited exactly once at the moment of full completion.

**Validates: Requirements 9.10, 9.11**

### Property 13: Affected buildings never exceed the disaster radius

*For any* launched Vu_Disaster at any launch point, every building in the resulting affected-building set lies within the disaster's radius of the launch point, and every building strictly outside the radius is absent from the affected-building set.

**Validates: Requirements 9.2, 9.14**

### Property 14: Delivery_Task config satisfiability is monotonic in capacity and car types

*For any* generated Delivery_Task and *for any* Train_Config whose attached Train_Cars include, for every requirement of the task, at least the required car kind and at least the required total capacity, dispatching that Train_Config against that task satisfies every requirement of the task.

**Validates: Requirements 4.1, 4.12**

### Property 15: Delivery dispatch validates the full requirement set

*For any* Delivery_Task and *for any* Train_Config, the dispatch succeeds if and only if the Train_Config satisfies every requirement in the task's requirement list; if dispatch is rejected, the result names the first unmet requirement in the task's requirement order, and the Train, its Delivery_Slot and the player's resources are unchanged.

**Validates: Requirements 4.2, 4.3**

### Property 16: Expired or returned Delivery_Tasks are always replaced

*For any* Delivery_Slot and *for any* elapsed time, if the slot's current Delivery_Task's time limit has elapsed without dispatch, or the dispatched Train carrying it has returned, the next settlement replaces that slot's task with a newly generated task whose identity (seed-derived fields) differs from the previous task's.

**Validates: Requirements 4.5, 4.6**

### Property 17: Mass_Transit_Rank equals the count of reached thresholds

*For any* starting rank progress and *for any* sequence of XP awards from completed Delivery_Tasks, the resulting Mass_Transit_Rank equals the number of rank thresholds less than or equal to the resulting total progress, capped at the highest defined rank, and every rank at or below that value has its Delivery_Tasks and Train_Cars unlocked.

**Validates: Requirements 5.2**

### Property 18: Reroll replaces the assignment and decrements the counter

*For any* Contest_Assignment slot with a remaining Reroll count of at least 1, rerolling replaces the slot's Assignment_Choice set with a set that differs from the previous set in at least one choice, and decrements the remaining Reroll count by exactly 1; rerolling a slot with a remaining count of 0 is rejected, returns a remaining count of 0, and leaves the current assignment, its timer and the reroll count unchanged.

**Validates: Requirements 10.6, 10.7**

### Property 19: Weekly Contest points never exceed the sourced cap

*For any* sequence of Contest_Assignment completions within one Contest_Week, the player's accumulated weekly Contest points after every completion is the minimum of the sum of all completed assignments' points and the sourced weekly point cap.

**Validates: Requirements 10.8**

### Property 20: League ranking matches a reference sort

*For any* set of League standings at Contest_Week end, the rank assigned to each player equals the rank that player would receive by sorting all standings in that League by Contest points in descending order (with the sourced tie-break rule), and promotion/demotion is applied to exactly the players whose computed rank crosses the sourced threshold.

**Validates: Requirements 10.9**

### Property 21: Festival assignments appear in every slot while the season is active

*For any* Contest_Week whose window overlaps the Festival_Season, and *for any* assignment slot in that week, the generated Assignment_Choices for that slot include at least one Festival of Lights assignment definition, and the number of choices offered is strictly greater than the standard (non-festival) choice count, and the week's Reroll allotment equals exactly 2 times the standard Reroll count.

**Validates: Requirements 11.2, 11.3, 11.4**

### Property 22: Mid-week festival-end reroll clamp

*For any* Contest_Week during which the Festival_Season ends, and *for any* (remaining Rerolls, Rerolls already used) pair at the moment of season end, the number of remaining Rerolls for the rest of that week equals the maximum of 0 and the minimum of the pre-end remaining count and (standard Reroll count minus Rerolls already used).

**Validates: Requirements 11.7**

### Property 23: Pass season lookup matches interval containment

*For any* Season_Calendar and *for any* instant, `passSeasonAt` returns the season whose start is less than or equal to the instant and whose end is strictly greater than the instant if exactly one such season exists in the calendar, and returns undefined if no season in the calendar contains the instant; when undefined, the stored points are unchanged and the next season after the instant (by start time) is reported, or "no upcoming season" if none exists.

**Validates: Requirements 12.2, 12.3**

### Property 24: Ended-season rewards are never claimable

*For any* Pass_Tier reward and *for any* instant at or after its Pass_Season's end, a claim for that reward is rejected with a season-ended reason and grants nothing, regardless of whether the tier's threshold was reached before the season ended.

**Validates: Requirements 12.4**

### Property 25: New season progress always starts at zero

*For any* player's end-of-season points and claimed-tier set, the first evaluation of that player's progress in the following Pass_Season shows zero points and an empty claimed-tier set, regardless of the previous season's values.

**Validates: Requirements 12.5**

### Property 26: Weekly point awards are capped, never truncated below zero

*For any* current weekly Mayor's Pass points and *for any* point award, the resulting weekly points equal the minimum of (current + award) and the sourced weekly point cap, and the result is never less than the current points.

**Validates: Requirements 12.8**

### Property 27: Reward claimability requires both threshold and track unlock

*For any* Pass_Tier, *for any* player's points and *for any* set of unlocked Pass_Tracks, the tier's reward is claimable on a given track if and only if the player's points are at or above that tier's threshold and that track is unlocked; the reward remains non-claimable on every locked track regardless of points.

**Validates: Requirements 12.9**

### Property 28: Premium+ storage boost is time-gated and capacity-safe

*For any* Premium_Plus_Boost activation instant and duration, the city's storage capacity includes the boost amount at any evaluation instant if and only if that instant is before the boost's expiry; after expiry, if the stored amount exceeds the reduced capacity, the stored amount is left unchanged and further additions are rejected until the stored amount falls at or below the reduced capacity.

**Validates: Requirements 12.13, 12.14**

### Property 29: Festival_Token balance resets by the sourced expiry rule at season end

*For any* Festival_Tokens balance held at the moment the Festival_Season ends, the resulting balance equals the sourced expiry rule applied to that balance, and the reported "amount expired" equals the pre-end balance minus the resulting balance.

**Validates: Requirements 13.8**

### Property 30: VIP monthly points reset and reward delivery is idempotent per month

*For any* player's VIP points and set of reached-but-unclaimed reward tiers at the moment a VIP_Month ends, the first rollover for that month delivers every reached-but-unclaimed reward exactly once and resets points to 0 for the new month, and any number of additional rollover invocations for that same already-rolled-over month deliver no additional rewards and leave the player's balances unchanged.

**Validates: Requirements 14.3, 14.4, 14.8**

### Property 31: Time_Setting submissions are validated and rounded consistently

*For any* submitted value, *for any* Region ownership state and *for any* time-control-unlock state, a Time_Setting change (whether submitted as a precise hour or selected as one of the five lighting presets) is accepted and the stored value is rounded to the nearest sourced step if and only if time control is unlocked, the value is numeric, the value lies within 0.00 to 23.99 inclusive, and the player owns the targeted Region; otherwise the stored Time_Setting is unchanged and the result identifies which condition failed.

**Validates: Requirements 15.1, 15.7, 15.8**

### Property 32: Time_Setting round-trips through save and load

*For any* valid Time_Setting stored for any Region, saving the CityState and loading it again returns a Time_Setting for that Region equal to the saved value.

**Validates: Requirements 15.10**

### Property 33: Meteorology Center removal preserves unlock and settings

*For any* set of persisted per-Region Time_Settings and unlock state, demolishing or moving the Meteorology_Center leaves every Region's persisted Time_Setting and the time-control-unlocked flag unchanged.

**Validates: Requirements 15.5**


## Error Handling

All pure `lib/game/*.ts` Action_Functions follow the existing repository-wide contract and this feature does not change it:

- Every Action_Function returns `ActionResult = { ok: true; state: CityState; events?: GameEvent[] } | { ok: false; error: PlacementError }`. There are no thrown exceptions for expected validation failures (insufficient currency, unmet unlock, invalid config, locked time control, expired task, active cooldown, etc.) — each is a typed `{ ok: false, error }` result, matching the existing pattern in `vu.ts`, `hotspots.ts`, `trains.ts`.
- `PlacementError.code` is extended with new codes as needed (e.g. `"no_rail"`, `"task_unavailable"`, `"coverage_required"`, `"season_ended"`, `"max_level"`, `"not_reached"`, `"already_claimed"`, `"rule_violation"`), following the existing `code` + human-readable `message` shape. Each new code is added once to `lib/shared/errorCodes.ts` (if the check belongs to a server-level action) or kept local to the module's `PlacementError` union (if it only occurs in a pure `lib/game/*.ts` function), matching the current split between `ERROR_CODES` (server) and `PlacementError` (engine).
- Every rejection is **state-preserving**: the function returns `{ ok: false, error }` before constructing any mutated city object, so the caller's existing `city` reference is never touched — this is how Property 4 (rejected requests leave state unchanged) is enforced structurally, not just tested.
- Idempotency-key replay (Property 3) continues to use the existing `duplicateAction(city, idempotencyKey)` guard at the top of each Action_Function and `withIdempotencyKey(...)` when committing the mutated state, exactly as `vu.ts#launchVuDisaster` and `trains.ts#collectRail` do today. New Action_Functions (OMEGA, Sky Bridge, Delivery dispatch) call the same two helpers rather than reimplementing idempotency.
- Migration failures (Property 6) are communicated as a typed `{ ok: false; error; reason }` from each pure migration step (mirroring `PrepareResult` in `saveMigration.ts`), and `lib/server/saveMigration.ts` only calls `updateCity`/`withTransaction` after every step in the chain returns `ok: true`; a single step's failure aborts the whole chain so the database row is never partially written.
- Zod validation at the HTTP boundary (`CityActionSchema` in `cityActions.ts`) continues to reject malformed payloads (wrong shape, out-of-range numbers, unknown enum values) before an Action_Function ever runs, using `z.strictObject` so unexpected extra fields (including any client-supplied balance, price or `now`) are rejected outright — the same defense already in place for every existing action.
- Source-data validation failures (Requirement 2.6: a Region definition missing a source for a building/resource/good) are caught by a load-time check in `lib/game/regions.ts` that throws during module initialization in development/test (fail fast, same pattern as other `config.ts` invariants) and is additionally covered by a dedicated test asserting the previous valid catalogue stays in effect if a new definition is rejected — modeled as a pure "validate candidate catalogue, keep previous on failure" function so it is testable without module-reload tricks.
- Test-suite enforcement failures (Requirements 1.6, 1.7, 1.10, 13.9, 19.6-19.7, 23.7-23.8) are plain vitest assertions that name every offending item in the failure message (constant name, row, building id, icon id), following the existing style already used by `lib/game/parity-sources.test.ts` and `components/building-models.test.ts`.

## Testing Strategy

### Unit and integration tests (examples, edges, catalogues)

- **Catalogue shape tests** (Requirements 2.1, 2.3, 3.2, 6.8, 9.2, 13.9, mirroring the existing `building-models.test.ts` style): assert exact counts, id uniqueness, field ranges, and cross-references between `BUILDINGS`/`tuning.ts`/`config.ts` and `docs/parity-sources.md`. These are one-shot structural facts about a fixed table, not generated-input behaviors, so property-based testing does not apply.
- **Reachability/removal tests** (Requirement 6.8, 9.1): grep-style or route-table assertions that no screen or API path exposes `buyNeoCredits`, `sellNeoCredits`, the Neo Exchange panel, or the three removed Vu disaster ids.
- **Source-audit and traceability tests** (Requirements 1.1, 1.2, 1.6, 1.7, 1.9, 1.10): extend `lib/game/parity-sources.test.ts` and add `lib/game/parity-sources-shape.test.ts` / `lib/game/parity-audit.test.ts`, following the existing pattern of reading the doc files directly with `node:fs` and asserting against the live `tuning.ts`/`config.ts` exports.
- **Visual/UI tests** (Requirements 17-25): snapshot tests (Playwright `toHaveScreenshot` as in the existing `e2e/visual.spec.ts`), DOM/registry assertions (`building-models.test.ts`-style), and the frame-time/pixel-diff gates in Requirement 25. PBT does not apply to this group — it is rendering, layout and asset-registry completeness, none of which exposes a pure input/output function with a universal property. Camera/touch behavior (Requirement 24) is covered by Playwright gesture simulations with concrete before/after assertions (pinch beyond each limit, pan beyond bounds), not generated-input property tests, because the "property" (clamping) is already captured precisely by Property 28's sibling-style formula tests at the unit level (`lib/game/camera-config.ts` if the clamp math is factored out as a pure function — if so, that pure function gets its own property test per the pattern above; the Playwright layer only needs representative examples).
- **Migration integration tests**: one test per migration step using `lib/server/__tests__/` DB-backed fixtures (matching the existing `saveMigration` test style), exercising the happy path and one failure-injection path per step (covered at the unit level by Property 6; the integration test additionally confirms the transactional rollback actually happens against a real `withTransaction` call).
- **City Wars and Port audits** (Requirement 16.11-16.13): comparison documented in `docs/parity-sources.md`; no new test beyond the existing `cityWars.test.ts`/`shipments.test.ts` style unit tests for any values that change, since behavior here is "replace a constant," not "add a new testable rule."

### Property-based tests

This feature is well suited to property-based testing for its mechanics layer: every rewritten system (Trains, OMEGA, Dr. Vu, Contest, Mayor's Pass, Festival, VIP, Meteorology, Hot Spots, Architect Shop) is implemented as a pure function over `CityState` with a large input space (balances, inventories, timestamps, configs) and clear universal properties (atomicity, idempotency, determinism, invariants) — exactly the profile PBT is built for. The visual/UI layer (Requirements 17-25) is excluded from PBT for the reasons given above.

- **Library**: `fast-check` (already a dependency, `^4.11.0`, used by the existing `*.property.test.ts` files such as `contracts-logic.property.test.ts`, `marketplace-logic.property.test.ts`, `vehicles.property.test.ts`). New property tests follow that file naming convention: `lib/game/<system>.property.test.ts` / `components/<system>.property.test.ts`.
- **Iterations**: every property test is configured with `fc.assert(fc.property(...), { numRuns: 100 })` at minimum (matching or exceeding the repository's existing property-test configuration).
- **Tagging**: every property test includes a comment immediately above the `it`/`test` block in the format `// Feature: buildit-mechanics-parity-rebuild, Property {number}: {property title}`, so each test traces back to exactly one property in this document.
- **Implementation**: each of the 33 properties above is implemented as exactly one property-based test. Generic patterns (Properties 1-6) are each implemented once per concrete instantiation named in their "Validates" line — i.e. Property 1 becomes one parameterized property test per system (Train_Shop, OMEGA, Vu Tower, Hot Spot, Festival buildings, Mayor's Pass track activation, Architect Shop, Sky Bridge, Regional_Good), sharing one `fast-check` arbitrary-generation helper for "a balance/precondition pair that is either satisfying or violating," rather than one single test spanning every system (which would not type-check across the different `ActionResult` payloads) or nine independently-authored near-duplicate tests (which would drift out of sync as systems evolve). The same approach applies to Properties 2, 3, 4 and 6.
- **Generators**: new `fast-check` arbitraries are added alongside existing ones (there is already an established pattern in `vehicles.property.test.ts` and `designRewardPlacement.property.test.ts` for generating `CityState` fragments) for: `TrainConfig`s, `DeliveryTask`s, `VuDisasterDef`-shaped launch attempts, `AssignmentDef` completion sequences, and `Season_Calendar` instants — each constrained to the valid ranges stated in the requirements (e.g. car capacity 1-9999, radius positive, cooldown positive integer seconds) so generated inputs are always within the documented domain.
- **Model-based properties** (Property 17 rank-from-thresholds, Property 20 league ranking, Property 23 season lookup): each ships with a small reference implementation (e.g. a naive `countThresholdsAtOrBelow`, a naive `Array.prototype.sort`-based ranker, a naive linear scan over the calendar) committed in the test file itself, and the property asserts the production function agrees with the reference across generated inputs — this is the standard model-based testing pattern already used implicitly by the repository's settlement property tests (`settlement.property.test.ts`).

### Balance between unit and property tests

Per the workflow's testing balance guidance, unit tests in this feature are reserved for: catalogue shape/count facts, specific documented examples (e.g. "the five lighting presets," "the 24 November 2026 Festival update"), integration points between pure `lib/game/*.ts` functions and `lib/server/*.ts` orchestration (one happy-path + one failure-path DB test per new server action), and the visual/UI assertions described above. Property tests carry the burden of exploring the input space for every atomicity, idempotency, determinism and invariant rule, so no attempt is made to additionally enumerate representative examples for cases the properties already cover with randomized inputs.
