# Design Document

## Overview

This design extends the existing single-player city builder — a pure-function engine (`lib/game/engine.ts`), a balance-data config module (`lib/game/config.ts`), a coverage/allocation module (`lib/game/coverage.ts`), React Three Fiber rendering (`components/city-scene-3d.tsx`), a React UI shell (`components/game-app.tsx`), and localStorage persistence (`lib/accounts.ts`) — to reach SimCity BuildIt-equivalent mechanics (Requirements 1–19).

The codebase already follows the shape this spec needs: every mutation goes through a pure function `(city, request, now, idempotencyKey?) => ActionResult`, all balance numbers live in `config.ts`, time only moves forward through `settle(city, now)`, and `CityState` is a single serializable object. The new mechanics are additive to that architecture rather than a rewrite:

- **Plots and expansion** (Req 1) is a new locked/unlocked overlay on the existing `GRID`/`BUILD_MARGIN` tile system, enforced in `validatePlacement`/`validateMove` and a new `expandPlot` action.
- **Building Plans** (Req 2) replace the direct-build/direct-upgrade path for the `housing` category only; other categories (`resource`, `industry`, `commercial`, `utility`, `service`, `park`, `storage`, `road`) keep instant-or-timer construction as today.
- **Raw factories with selectable recipes** (Req 3) generalize the existing `resource` category (farm/forestry/quarry/iron mine), which today has one fixed implicit "recipe" (passive buffer production), into a job-queue model that reuses the `ProductionJob` machinery already built for `industry` buildings.
- **Commercial crafting** (Req 4) generalizes the existing `industry` category's recipe/job system (already used by lumber mill, brickworks, factory) to also run inside `commercial` buildings, replacing today's passive shop-stock-sales model for crafted goods while keeping direct-to-resident sales for the output.
- **Inventory/storage** (Req 5) formalizes the existing `inventory` + `effectiveWarehouseCapacity` into a per-item-type capacity ledger that also holds crafted Items and Special_Items (the last excluded from the cap).
- **Service networks** (Req 6) extends `computeCoverage`'s existing provider/consumer allocation (today: power, water, fire, police, clinic, school) with sewage, garbage, and transport, plus maintenance suspension.
- **Specializations, Opinion Bubbles, Abandonment, Traffic, Roads, Currencies, Trade, Progression, Achievements, Events, Persistence, UI** (Req 7–19) are new modules that compose with the existing `settle`/action pattern, `GameEvent` stream, and `LedgerEntry` audit trail.

No backend, multiplayer, or EA assets are introduced. All new state is serialized inside `CityState` and persisted through the existing `lib/accounts.ts` `SavedCity` wrapper, with a schema-version bump and migration (Req 17).

## Architecture

```mermaid
graph TD
  subgraph UI ["components/ (React)"]
    GA[game-app.tsx<br/>panels, HUD, tools]
    CS[city-scene-3d.tsx<br/>R3F grid, buildings, bubbles, traffic]
  end

  subgraph Engine ["lib/game/ (pure functions)"]
    ACT[Action functions<br/>place, expandPlot, deliverMaterial,<br/>startFactoryJob, startCraftJob, createListing, ...]
    SET[settle(city, now)]
    COV[coverage.ts<br/>computeCoverage, service nets]
    TRF[traffic.ts<br/>computeTraffic]
    CFG[config.ts<br/>all balance numbers]
  end

  subgraph Persist ["lib/accounts.ts"]
    SAVE[saveCity / loadCity<br/>schema migration]
    LS[(localStorage)]
  end

  GA -->|dispatch request + idempotencyKey| ACT
  ACT -->|reads| CFG
  ACT -->|ActionResult| GA
  GA -->|every 1s tick| SET
  SET --> COV
  SET --> TRF
  SET -->|CityState| GA
  GA --> CS
  GA -->|debounced write| SAVE
  SAVE --> LS
  LS -->|load + migrate| SAVE
```

Design decisions and rationale:

- **No new runtime dependency for simulation logic.** Plots, plans, jobs, trade, achievements, and events are plain data transformations over `CityState`, matching the existing style. A property-based testing library is added as a dev dependency only (Testing Strategy).
- **Everything new is a field on `CityState`, not a new store.** This keeps `settle`'s "replay from `lastSettledAt` to `now`" model (Req 18.2, 18.3) working uniformly across old and new mechanics, and keeps persistence a single JSON blob (Req 17.8).
- **`ProductionJob` is reused, not duplicated**, for Raw_Factory jobs and Commercial_Building craft jobs — both become `category: "industry" | "commercial"` buildings with a `recipes: FactoryRecipe[] | ItemRecipe[]` config list and a player-selected `activeRecipeId` per job, instead of the current single implicit recipe per building.
- **Coverage, traffic, and abandonment are derived, not stored redundantly.** `Coverage` and `Traffic` snapshots are recomputed each settle segment (as coverage already is), and only their *effects* (tax deltas, Complaints, `connected` flags) are written back into `CityState`, preserving the idempotent-replay property.
- **All new costs/time/capacities are config-driven** (Req 18.4): new sibling tables to `BUILDINGS`, e.g. `PLOTS`, `RESIDENTIAL_TIERS`, `FACTORY_RECIPES`, `ITEM_RECIPES`, `SERVICE_NETWORKS`, `SPECIALIZATIONS`, `ROAD_TYPES`, `ACHIEVEMENTS`, `EVENT_TEMPLATES`.

## Components and Interfaces

### 1. Plots (`lib/game/plots.ts`, new)

```ts
export interface PlotDef {
  id: string                 // "plot-3-4" — grid coords of the plot's top-left in 8x8 units
  gx: number; gy: number     // plot-grid coordinates (GRID is 6x6 plots of 8x8 tiles)
  expansionCost: Partial<Record<SpecialItemId, number>>
}
export const PLOTS: readonly PlotDef[]               // defines cost per plot, non-decreasing by unlock order
export function plotIdForTile(x: number, y: number): string
export function isPlotUnlocked(city: CityState, plotId: string): boolean
export function adjacentUnlockedPlot(city: CityState, plotId: string): boolean
```

`CityState.unlockedPlots: string[]` (plot ids) is seeded in `createInitialCity` with the 9 central plots (Req 1.1). `validatePlacement`, `validateMove`, and the new road-drawing path check `plotIdForTile` for every footprint tile against `unlockedPlots` and return `locked` (Req 1.2).

New action:
```ts
export function expandPlot(city: CityState, plotId: string, now?: number, idempotencyKey?: string): ActionResult
```
Validates adjacency (edge-sharing only, Req 1.6) and Special_Item affordability (Req 1.4/1.5), deducts items, appends `unlockedPlots`, writes Ledger entries.

### 2. Residential Zones & Building Plans (extends `engine.ts`, `types.ts`)

```ts
export interface BuildingPlanStage {
  materials: Partial<Record<MaterialId, number>>   // required per material
  delivered: Partial<Record<MaterialId, number>>   // progress
  durationSeconds: number
  startedAt: number | null                          // set once delivered === required for all materials
  endsAt: number | null
}
export interface BuildingPlan {
  tier: "low" | "medium" | "high"
  stage: number           // 1-based index into RESIDENTIAL_TIERS[tier].stages
  stages: BuildingPlanStage[] // mirrors config but carries live `delivered`
}
// Building gains:
interface Building {
  // ...existing fields
  plan?: BuildingPlan          // present only for category "housing" mid-construction/upgrade
  residents?: number           // current occupants, ≤ tier capacity
  abandoned?: boolean
  complaints?: Complaint[]
}
```

New actions:
```ts
export function deliverMaterial(city, buildingId, material, qty, now?, key?): ActionResult   // Req 2.3
export function requestResidentialUpgrade(city, buildingId, now?, key?): ActionResult         // Req 2.8/2.9
```
`placeBuilding` is extended: when `def.category === "housing"`, it creates a `BuildingPlan` from `RESIDENTIAL_TIERS["low"]` instead of starting a timer immediately (Req 2.1); the existing `endsAt`/`status` fields are reused for the *stage* timer, populated once a stage's materials are fully delivered (Req 2.4). `settle` gains a step that advances a stage's timer the same way it advances construction `endsAt` today, and on stage completion either resets `delivered` to zero and moves to the next stage (Req 2.5) or completes the zone and adds `residents` capacity (Req 2.6). Connectivity-loss pausing (Req 2.12/2.13) stores `remainingMs` on the active stage instead of an absolute `endsAt`, converting to `endsAt` only while `connected`.

`RESIDENTIAL_TIERS` in `config.ts` holds stage counts, material lists, durations, Resident capacity, tax/resident/hour, tier multiplier, and unlock level (Req 2.11), replacing `HOUSING_UPGRADES`/`HOUSING_CAPACITY` for new builds (old saves migrate, Req 17.3).

### 3. Raw Factories (extends `resource` category → job-queue)

```ts
export interface FactoryRecipe {
  id: string
  output: MaterialId
  outputQty: number
  durationSeconds: number
  unlockLevel: number
}
// BuildingDef gains:
interface BuildingDef {
  // ...
  factoryRecipes?: FactoryRecipe[]   // 2-10 entries, replaces `produces` for Raw_Factory types
  factorySlots?: number              // 1-6
}
```
New actions:
```ts
export function startFactoryJob(city, buildingId, recipeId, now?, key?): ActionResult   // Req 3.3-3.5, 3.9
export function collectFactoryJob(city, buildingId, jobId, now?, key?): ActionResult     // Req 3.6-3.8
export function cancelFactoryJob(city, buildingId, jobId, now?, key?): ActionResult      // Req 3.10
```
These reuse `ProductionJob` with empty `inputs` (Raw_Factory jobs cost no materials, Req 3.10) and a `recipeId` field added to `ProductionJob`. `settle`'s existing per-segment job-advance loop (today keyed off `def.recipe`) is generalized to iterate `jobsByBuilding` regardless of whether the def is `industry`/`commercial`/raw-factory, settling at most `SIMULATION.settleCapHours` of offline time (Req 3.11, reusing the existing `settleCapHours` cap). Upgrade levels apply a config-defined time-reduction or slot-bonus (Req 3.12) via a new `factoryUpgradeLevel` on `Building`.

### 4. Commercial Crafting (extends `industry`-style recipes into `commercial`)

```ts
export interface ItemRecipe {
  id: string
  inputs: Partial<Record<MaterialId, number>>     // ≥1 each
  output: ItemId; outputQty: number
  durationSeconds: number
  unlockLevel: number
}
interface BuildingDef {
  itemRecipes?: ItemRecipe[]
  craftSlots?: number   // 1-10
}
```
Actions:
```ts
export function startCraftJob(city, buildingId, recipeId, now?, key?): ActionResult   // Req 4.2-4.5
export function collectCraftJob(city, buildingId, jobId, now?, key?): ActionResult     // Req 4.6-4.8
export function cancelCraftJob(city, buildingId, jobId, now?, key?): ActionResult      // Req 4.9, refund = JOBS.cancelRefundFraction (existing config)
```
This is the existing `startProductionJob`/`collectBuildingOutput`/`cancelProductionJob` trio, parameterized by a selected recipe instead of the single `def.recipe`, and made available on `commercial` category defs. The existing shop radius/sales model (`ShopSales`, `settleShopSales`) is kept for *selling crafted Items to Residents* (Req 4.11/4.12) — `sells.resources` now draws from `ItemId` outputs rather than raw resources directly, satisfying Req 4.10 (Item_Recipe outputs cover Building_Plan materials).

### 5. Inventory & Storage (`types.ts`, `engine.ts`)

`Inventory` becomes `Record<MaterialId | ItemId, number>`; `Special_Item`s move to a separate `specialItems: Record<SpecialItemId, number>` map that is excluded from `Storage_Capacity` (Req 5.2). `effectiveWarehouseCapacity` is renamed conceptually to `storageCapacity(city)` and keeps summing `storageCapacity` from connected, active buildings plus `STARTING_CITY` base (Req 5.3/5.9). A new action:
```ts
export function discardItem(city, itemId, qty, now?, key?): ActionResult   // Req 5.5/5.6
```
All material/item-adding paths (`deliverMaterial` reverse direction, `collectFactoryJob`, `collectCraftJob`, trade collection) share one helper `tryAddToInventory(city, id, qty)` that enforces the `storage_full` invariant (Req 5.7/5.8) in one place.

### 6. Service Networks (`coverage.ts` extension)

`NET_KINDS` grows from 6 to 9: add `"sewage" | "garbage" | "transport"`. `computeCoverage` already assigns consumers to nearest provider with spare capacity in a stable order (Req 6.3/6.4 — ascending distance, ties by id, matches current `Provider`/`Consumer` sort already in `coverage.ts`). The only new logic is:
- A *demand* function for sewage/garbage keyed to Residential_Zone capacity instead of fixed `needs`.
- A penalty hook in `settle`: zones in `cov.unserved.sewage`/`cov.unserved.garbage` get a tax multiplier and happiness penalty from `SERVICE_PENALTIES` config (Req 6.6).
- Maintenance suspension: each `service`/`utility` building gains `suspended: boolean`; `settle` deducts `SERVICE_NETWORKS[kind].maintenancePerHour` per connected hour if affordable (Req 6.10), else sets `suspended = true` and `computeCoverage` excludes suspended providers (Req 6.11/6.12).

UI: `game-app.tsx` info panel renders per-network served/unserved pills (Req 6.7) and a live coverage-radius preview while placing (reusing the existing ghost-tile preview machinery, Req 6.9).

### 7. Specializations (`lib/game/specializations.ts`, new config table)

```ts
export const SPECIALIZATIONS: Record<SpecializationId, {
  unlockPopulation: number
  buildings: string[]            // BuildingDef ids, 1-20
}>
```
Each specialization building's `BuildingDef` gains `specialization?: SpecializationId`, `bonusType: "happiness" | "taxMultiplier" | "populationCapacity"`, `bonusValue`, `coverageRadius`. `placeBuilding` checks `city.population >= SPECIALIZATIONS[spec].unlockPopulation` (Req 7.3) in addition to existing level/cost checks (Req 7.4/7.5). Bonus application happens in `settle`'s per-segment tax/happiness pass: in-radius, operational specialization buildings contribute additively, capped per type via `SPECIALIZATION_CAPS` (Req 7.10). `Build_Menu` groups by `specialization` and shows lock state (Req 7.12).

### 8. Opinion Bubbles & Complaints (`lib/game/complaints.ts`, new)

```ts
export interface Complaint { id: string; type: ComplaintType; buildingId: string; createdAt: number }
export const COMPLAINT_TYPES: Record<ComplaintType, { fixCategory: BuildingCategory | SpecializationId; icon: string }>
export function evaluateNeeds(zone: Building, cov: Coverage, traffic: TrafficState): ComplaintType[]
```
`settle` calls `evaluateNeeds` once per Residential_Zone per settle step (Req 8.1), diffing against `zone.complaints` to create new Complaints (Req 8.2) or drop resolved ones (Req 8.7). A per-zone cap (`COMPLAINT_DISPLAY_CAP`) limits rendered bubbles, oldest-first, while the Engine still retains every Complaint record (Req 8.9). Zero-complaint zones get the `happyResidentTaxMultiplier` (Req 8.8). `city-scene-3d.tsx` renders one billboard sprite per visible Opinion_Bubble above its zone (Req 8.4), suppressed for abandoned zones (Req 8.10).

### 9. Abandonment (extends Complaints + `settle`)

A zone's complaint history already carries `createdAt`; `settle` marks `abandoned = true` once any Complaint has been continuously active longer than `ABANDONMENT.gracePeriodSeconds` (Req 9.1), using the capped offline-time rule shared with job settlement (Req 9.6). Abandoned zones report `residents = 0`/tax `0` (Req 9.2) and are excluded from `population` (Req 9.7), recomputed in the same settle pass that flips the flag (Req 9.8). Restoration clears `abandoned` and restores `residents` to tier capacity once all Complaints clear (Req 9.3).

### 10. Traffic (`lib/game/traffic.ts`, new)

```ts
export interface TrafficState { load: Record<string /* roadSegmentId */, number>; congested: Record<string, boolean> }
export function computeTraffic(buildings: Building[], population: number): TrafficState
```
Pure function of `Population` and connected `Commercial_Building` activity (Req 10.1), using `TRAFFIC.loadPerResident`/`loadPerCommercialActivity` and per-road-type `ROAD_TYPES[type].trafficCapacity` (Req 10.2, enforced non-decreasing dirt < street < avenue ≤ highway at config-definition time, checked by a unit test). `settle` runs it once per segment, feeding `evaluateNeeds` for high-traffic Complaints (Req 10.5/10.6). The overlay toggle in `game-app.tsx` is a pure UI state flip (Req 10.9); `city-scene-3d.tsx` renders moving vehicle instances along segments and recolors congested segments (Req 10.8).

### 11. Road Drawing/Upgrading/Bulldozing (extends `engine.ts` road handling)

```ts
export function planRoadPath(city: CityState, start: {x,y}, end: {x,y}): { tiles: {x,y}[]; blocked: boolean[]; totalCost: number }  // pure, UI preview (Req 11.1)
export function placeRoadPath(city: CityState, tiles: {x,y}[], now?, key?): ActionResult        // Req 11.2-11.6, atomic
export function upgradeRoad(city: CityState, segmentId: string, now?, key?): ActionResult        // Req 11.7-11.9
export function bulldozeRoadPath(city: CityState, tiles: {x,y}[], now?, key?): ActionResult       // Req 11.10
export function bulldozeBuilding(city: CityState, buildingId: string, now?, key?): ActionResult   // Req 11.14, replaces silent demolishBuilding for refundable buildings
```
`planRoadPath` walks an orthogonal path (Manhattan routing, matching the existing 2-cell road snapping) and reuses `occupiedTiles`/`plotIdForTile` to flag blocked tiles without mutating state, satisfying the pure-preview requirement (Req 11.16 connected-sequence invariant is enforced by construction, not search). `ROAD_TYPES` config replaces ad hoc per-road `BuildingDef` cost/unlock fields with an explicit ordered table (dirt < street < avenue < highway) carrying `trafficCapacity`, `unlockLevel`, `bulldozeRefundFraction` (Req 11.12). `demolishBuilding` is kept internally but the player-facing path goes through `bulldozeBuilding`, which computes the refund and requires a confirmation step that's purely a UI concern (Req 11.13/11.15) — the Engine performs no state change until the action is actually dispatched.

### 12. Currencies & Special Items (`types.ts`, `engine.ts`)

`CityState.coins` is renamed/migrated to `simoleons`; a new `cityCash: number` field is added (both capped at `999_999_999`, Req 12.1/12.3). A generic helper:
```ts
export function addCurrency(city, currency: "simoleons" | "cityCash", amount: number, reason: string, now, key?): { state: CityState; entry: LedgerEntry }
```
centralizes the cap-and-ledger behavior (Req 12.3/12.10) and is used by every awarding path (level-up, objectives, achievements, events). `spendCityCashSpeedup(city, buildingId, now?, key?)` finishes an active timer early (Req 12.5). `specialItems` quantities are capped per type via `SPECIAL_ITEMS[type].maxHeld` (Req 12.8). Save migration (Req 12.11/12.12) is handled in `lib/accounts.ts`'s `migrateCity`.

### 13. Trade Depot & Global Trade HQ (`lib/game/trade.ts`, new)

```ts
export interface TradeListing { id: string; buildingId: string; itemId: MaterialId | ItemId; qty: number; price: number; expiresAt: number; proceeds: number }
export interface TradeOffer { id: string; itemId: MaterialId | ItemId | SpecialItemId; qty: number; price: number; sold: boolean }
export function createListing(city, buildingId, itemId, qty, price, now?, key?): ActionResult     // Req 13.2-13.5
export function collectListingProceeds(city, listingId, now?, key?): ActionResult                  // Req 13.8
export function cancelListing(city, listingId, now?, key?): ActionResult                           // Req 13.9/13.10
export function buyGlobalOffer(city, offerId, now?, key?): ActionResult                            // Req 13.15-13.18
```
Simulated buyer purchase rate is a pure function of `(listing.price, MARKET_REFERENCE_PRICES[itemId], MARKET.priceBandFraction)` evaluated inside `settle`'s per-segment loop (Req 13.6), reusing the existing `MARKET`/`MARKET_REFERENCE_PRICES` config and the price-band validation already implied by `MarketPrice` in `types.ts`. Expiry and storage-full-on-return are settle-time transitions into a `returnQueue: Record<string, number>` per city (Req 13.11/13.12). Quantity conservation across listings/return-queue/inventory/sold (Req 13.19) is the main correctness property for this area (see Property 13 below). `Global_Trade_HQ` offer refresh is a settle-time check against `lastOfferRefreshAt + refreshIntervalMinutes` (Req 13.14).

### 14. Progression (extends existing XP/level/objective code)

`xpNeededForLevel` and `gainXp` already exist and multi-level crossing is implied by `PROGRESSION`; this spec adds a `maxLevel` cap (Req 14.3) and an explicit unlock-level field requirement across every new config table (Req 14.4), satisfied by construction since every new def includes `unlockLevel`. `ensureObjectives`/`rollObjectives`/`rerollObjectives` already exist; new objective kinds (`deliver_material`, `craft_item`, `complete_trade`, `unlock_plot`) are added to `ObjectiveKind` and `OBJECTIVE_TEMPLATES` (Req 14.11). `claimObjective` already guards double-claim with `already_settled`-equivalent (today `invalid_state`); Req 14.12 standardizes this to `already_settled` for claim-after-claim across objectives/achievements/events.

### 15. Achievements (`lib/game/achievements.ts`, new)

```ts
export interface AchievementProgress { id: string; metric: number; claimedTiers: number[] }
export const ACHIEVEMENTS: Record<string, { metricKey: AchievementMetric; tiers: number[]; rewards: Reward[] }>
export function bumpAchievement(city, metric: AchievementMetric, amount: number): CityState   // monotonic increase, Req 15.3
export function claimAchievementTier(city, achievementId, tier, now?, key?): ActionResult     // Req 15.5-15.8
```
`bumpAchievement` is called alongside existing `bumpObjective` calls at the same call sites (placement, crafting, trading, plot expansion) so metrics never decrease (Req 15.3) and ready-to-claim tiers are marked the instant a threshold is crossed, even across multiple tiers in one update (Req 15.4).

### 16. Events (`lib/game/events.ts`, new)

```ts
export interface EventInstance { templateId: string; startsAt: number; endsAt: number; tasks: { id: string; progress: number; target: number }[]; claimed: boolean; claimable: boolean }
export function currentEventWindow(templateId: string, now: number): { startsAt: number; endsAt: number }  // deterministic UTC-derived (Req 16.12)
export function bumpEventTask(city, actionKind: string, now): CityState
export function claimEventReward(city, now?, key?): ActionResult
```
Windows are derived with a pure function of `(templateId, now)` using a fixed epoch and `durationHours` from `EVENT_TEMPLATES`, so any two clients computing the same `(templateId, now)` get an identical window without server coordination (Req 16.12). `settle` opens/closes events by comparing `now` against the current/next window and forfeits unclaimed rewards on transition (Req 16.9).

### 17. Persistence & Save Migration (`lib/accounts.ts`)

`SAVE_VERSION` bumps (current 4 → 5). `migrateCity` gains a v4→v5 step that: renames `coins`→`simoleons`, adds `cityCash: STARTING_CITY.startingCityCash`, adds `unlockedPlots` (defaulting to the 9 central plots), wraps existing housing buildings' in-progress upgrades into the new `BuildingPlan` shape, and initializes empty collections for jobs/complaints/listings/achievements/events. Parse/validation failure handling (Req 17.5) extends the existing `isCityState` guard: on failure, the raw string is copied to `localStorage["mayors-network:accounts:v2:corrupt:<timestamp>"]` before a fresh city is created. A newer-schema guard (Req 17.4) compares `saved.v > SAVE_VERSION` and refuses to load. `createInitialCity`'s demo-account variant seeds one example of every new state kind (Req 17.10) via a `seedDemoFixtures(city)` helper gated on `username === "demo_account"`.

### 18. Engine Determinism (cross-cutting)

No new interface; this is a constraint on every function above: no `Date.now()`/`Math.random()` inside action/settle logic (both already threaded through as `now` and seeded ids are generated by the caller layer in the current code — e.g. `uid()` — which remains outside the pure core's correctness surface since ids are opaque and not inputs to properties). `duplicateAction`/`withIdempotencyKey` (existing) are reused for every new action (Req 18.6).

### 19. UI for New Mechanics (`components/game-app.tsx`, `components/city-scene-3d.tsx`)

`Build_Menu` category enum changes from the current ad hoc grouping to the exact seven categories in Req 19.1 (`Residential, Roads, Factories, Commercial, Services, Specializations, Storage`); existing `BuildingCategory` values map onto these (`housing→Residential`, `road→Roads`, `industry→Factories`, `commercial→Commercial`, `utility|service→Services`, new `specialization`-flagged buildings → Specializations, `storage→Storage`; `park` buildings fold into Specializations' Parks group). New panel components (`InventoryPanel`, `TradeDepotPanel`, `GlobalTradeHQPanel`, `AchievementsPanel`, `EventsPanel`) follow the existing panel-open/close pattern already used for the overview/build screens (`ScreenId` state), each exclusive with the other four per Req 19.3.

## Data Models

```ts
// --- New CityState fields (additive; old fields renamed per migration) ---
interface CityState {
  // existing: id, level, xp, buildings, lastSettledAt, objectives, objectivesDate,
  // rerollsUsed, ledger, idempotencyKeys, warehouseCapacity (kept, now storage of materials+items only)
  simoleons: number           // renamed from `coins`
  cityCash: number            // new
  schemaVersion: number        // new, mirrors SavedCity.v but inside the serialized city too (Req 17.7)

  inventory: Record<MaterialId | ItemId, number>   // extends existing Inventory
  specialItems: Record<SpecialItemId, number>       // new, excluded from storageCapacity

  unlockedPlots: string[]                            // new

  pendingTaxes: number        // existing, unchanged semantics

  tradeListings: TradeListing[]                       // new
  tradeReturnQueue: Record<string, number>             // new, per item id
  globalOffers: TradeOffer[]                           // new
  globalOffersRefreshedAt: number                      // new

  achievements: Record<string, AchievementProgress>    // new
  event: EventInstance | null                           // new, at most one active (Req 16.2)
  lastEventEndedAt: number                              // new, for forfeiture + next-window display

  population: number           // new, derived-but-cached each settle (sum of non-abandoned residents)
}

interface Building {
  // existing: id, type, x, y, rotation, level, pendingLevel, status, endsAt, buffer, connected, jobs, autoRun
  plan?: BuildingPlan                 // new, housing only, present until final stage completes
  residents?: number                  // new, housing only
  abandoned?: boolean                 // new, housing only
  complaints?: Complaint[]            // new, housing only
  activeRecipeId?: string             // new, resource/industry/commercial — selected FactoryRecipe/ItemRecipe
  suspended?: boolean                 // new, utility/service/specialization — unpaid maintenance
  factoryUpgradeLevel?: number         // new, resource/industry
}

interface ProductionJob {
  // existing: id, buildingId, inputs, outputs, startedAt, endsAt, status, workDone
  recipeId: string           // new — which FactoryRecipe/ItemRecipe produced this job
}
```

Supporting config tables added to `config.ts` (all new literal data, no logic): `PLOTS`, `RESIDENTIAL_TIERS`, `FACTORY_RECIPES` (keyed by Raw_Factory building id), `ITEM_RECIPES` (keyed by Commercial_Building id), `SERVICE_NETWORKS`, `SERVICE_PENALTIES`, `SPECIALIZATIONS`, `SPECIALIZATION_CAPS`, `COMPLAINT_TYPES`, `ABANDONMENT`, `TRAFFIC`, `ROAD_TYPES`, `SPECIAL_ITEMS`, `ACHIEVEMENTS`, `EVENT_TEMPLATES`, `OBJECTIVE_TEMPLATES` (extended).

`MaterialId`, `ItemId`, `SpecialItemId` are new string literal unions in `config.ts`, replacing/extending today's `ResourceId` (raw materials: metal, wood, plastic, seeds, minerals, chemicals-feedstock per Req 3.1; crafted items: planks, bricks, cement, glass, tools per the glossary).

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

The prework analysis above classified every acceptance criterion and, where multiple criteria exercised the same underlying mechanism (e.g. an action's success path paired with its rejection branches, or a lifecycle's creation paired with its resolution), consolidated them into one parameterized property rather than testing each branch in isolation. UI timing, rendering, and static config-shape checks are covered by unit/example tests in the Testing Strategy, not by properties here.

### Property 1: Placement respects locked plots

*For any* city, unlocked-plot set, building type, and placement request, if any tile of the requested footprint lies on a locked plot, placing or moving SHALL be rejected with `locked` and the city SHALL be unchanged; otherwise the plot-lock check SHALL NOT block the placement.

**Validates: Requirements 1.2**

### Property 2: Plot expansion is a correct, idempotent-on-rejection resource exchange

*For any* city, locked plot, and Inventory of Special_Items: if the plot is edge-adjacent to an unlocked plot and the Inventory holds at least the required quantity of every Special_Item for that plot, expanding SHALL deduct exactly those quantities, unlock the plot, and write one Ledger entry per deducted item; if the Inventory holds less than any required quantity, expanding SHALL be rejected with `unaffordable`, report every missing item with its missing quantity, and leave the Inventory and unlocked-plot set unchanged; if the plot shares no edge with an unlocked plot, expanding SHALL be rejected with `invalid_state` regardless of Inventory; if the plot is already unlocked, expanding SHALL be rejected with `invalid_state`.

**Validates: Requirements 1.4, 1.5, 1.6, 1.7**

### Property 3: Building Plan creation and stage progression

*For any* Residential_Zone type and valid placement, the created Building_Plan SHALL have a stage count between 1 and 10 inclusive (per Config) with stage 1 active; *for any* active stage, once every required Material's delivered quantity equals its required quantity, the stage's build timer SHALL start with the Config duration; *for any* stage timer that elapses with further stages remaining, the plan SHALL advance to the next stage with every delivered quantity reset to zero; *for any* final-stage timer that elapses, the zone SHALL become complete and its Resident capacity SHALL be added to Population capacity exactly once.

**Validates: Requirements 2.1, 2.4, 2.5, 2.6**

### Property 4: Material delivery is a bounded, validated transfer

*For any* Residential_Zone with an active stage and any Material/quantity: if the quantity is at most the held Inventory quantity and the stage is neither running nor complete, delivering SHALL deduct that quantity from the Inventory and add it to the stage's delivered quantity without exceeding the required quantity; if the quantity exceeds the held Inventory quantity, delivering SHALL be rejected with `insufficient_input`; if the stage's timer is running or the zone is complete, delivering SHALL be rejected with `invalid_state`; in both rejection cases the Inventory and delivered quantities SHALL be unchanged.

**Validates: Requirements 2.3, 2.7**

### Property 5: Residential upgrade gating and continuity

*For any* complete, non-abandoned Residential_Zone below the maximum tier whose City level meets the next tier's unlock level, requesting an upgrade SHALL create a new Building_Plan for the next tier while the zone keeps its existing Resident capacity and tax output until the new plan completes; *for any* zone at the maximum tier, an upgrade request SHALL be rejected with `invalid_state`; *for any* zone below the maximum tier whose City level is below the next tier's unlock level, an upgrade request SHALL be rejected with `locked`; in both rejection cases the City SHALL be unchanged.

**Validates: Requirements 2.8, 2.9**

### Property 6: Residential tax accrual is proportional and associative over settle windows

*For any* complete, non-abandoned Residential_Zone, tier, Resident count, and settle window, the Simoleon tax added SHALL equal `floor(taxPerResidentPerHour * residents * tierMultiplier * hours)` for that window; *for any* city and timestamps t1 < t2 < t3, settling directly to t3 SHALL produce the same accrued tax as settling to t2 and then to t3.

**Validates: Requirements 2.10, 18.3**

### Property 7: Disconnection pauses and reconnection resumes a Building_Plan timer without losing or gaining work

*For any* Residential_Zone with a running stage timer that loses road adjacency, the timer SHALL pause with `connected: false` and the remaining time retained; *for any* zone with `connected: false` and a retained remaining time that regains adjacency to a connected Road_Segment, the timer SHALL resume from exactly the retained remaining time at the next settle step, so that total elapsed running time across a disconnect/reconnect cycle equals the running time had it never disconnected.

**Validates: Requirements 2.12, 2.13**

### Property 8: Factory and craft job lifecycle (start → collect/cancel)

*For any* Raw_Factory or Commercial_Building, selected recipe, and building state: starting a job SHALL succeed and create a running job with the recipe's duration only if the building is complete, has a free slot (queued + running jobs below the slot maximum), and the City level meets the recipe's unlock level — and for Commercial_Building recipes, only if the Inventory holds every input quantity, which SHALL then be deducted; otherwise starting SHALL be rejected with `locked` (level), `invalid_state` (not complete), `slots_full` (no free slot), or `insufficient_input` (Commercial_Building missing inputs) respectively, leaving the building and Inventory unchanged. *For any* finished job, collecting SHALL add its full output to the Inventory and award its Config XP only if the free Storage_Capacity is at least the output quantity; otherwise collecting SHALL be rejected with `storage_full`, leaving the job queued and the Inventory and XP unchanged.

**Validates: Requirements 3.3, 3.4, 3.5, 3.7, 3.8, 3.9, 4.2, 4.3, 4.4, 4.5, 4.7, 4.8**

### Property 9: Job cancellation refunds exactly the configured fraction

*For any* running Raw_Factory job, cancelling SHALL remove it and leave the Inventory unchanged, because Raw_Factory recipes consume no Materials. *For any* running Commercial_Building craft job, cancelling SHALL remove it, refund `floor(inputQuantity * JOBS.cancelRefundFraction)` of each input Material to the Inventory, and award no XP.

**Validates: Requirements 3.10, 4.9**

### Property 10: Factory upgrades apply only to jobs started after the upgrade

*For any* Raw_Factory at a given upgrade level, a job already running when the upgrade is applied SHALL keep its original duration and slot accounting, while a job started after the upgrade SHALL use the upgraded production-time reduction or additional slot count from the Config.

**Validates: Requirements 3.12**

### Property 11: Commercial sales income is gated by in-radius Population

*For any* Commercial_Building and settle window, if the Population within its customer radius is greater than zero, each simulated sale SHALL add Simoleons equal to the Config sale price and write one Ledger entry per settled sale batch; if the Population within its customer radius is zero, the settle window SHALL generate no sale income for that building.

**Validates: Requirements 4.11, 4.12**

### Property 12: Inventory quantities stay within capacity bounds across any action sequence

*For all* sequences of Engine actions applied to any starting City, every Material and Item quantity SHALL remain an integer greater than or equal to 0, the total of Materials and Items SHALL remain less than or equal to Storage_Capacity, and Special_Items SHALL NOT count toward that total.

**Validates: Requirements 5.1, 5.2, 5.8**

### Property 13: Warehouse capacity increases by exactly the configured amount

*For any* Warehouse placement or upgrade, Storage_Capacity SHALL increase by exactly the amount defined in the Config for that Warehouse type and upgrade level, and by no other amount.

**Validates: Requirements 5.3**

### Property 14: Discard is a bounded, validated inventory reduction

*For any* held item and requested discard quantity: if the quantity is an integer between 1 and the held quantity inclusive, discarding SHALL reduce the item's quantity and used Storage_Capacity by exactly that amount; otherwise (quantity below 1, non-integer, or greater than held) discarding SHALL be rejected with `invalid_state` and the Inventory SHALL be unchanged.

**Validates: Requirements 5.5, 5.6**

### Property 15: Service network capacity allocation is deterministic, distance-ordered, and capacity-respecting

*For any* set of complete, operational sewage or garbage buildings and any set of Residential_Zones in their combined range, the Engine SHALL allocate each building's capacity to zones in ascending order of distance from that building, with ties broken by ascending building id, such that no building's allocated total exceeds its Config capacity; *for any* settle step where total demand in range exceeds total supply, every zone that receives no allocation SHALL be marked unserved for that network at that step, and SHALL be marked served again at the first later settle step where supply meets demand.

**Validates: Requirements 6.3, 6.4, 6.5**

### Property 16: Unserved sewage/garbage penalties are applied consistently

*For any* Residential_Zone unserved by the sewage or garbage network at a settle step, its Simoleon tax output and happiness SHALL be reduced by exactly the Config penalty values for that network at that step, and SHALL NOT be reduced when the zone is served.

**Validates: Requirements 6.6**

### Property 17: Service building maintenance deduction and suspension round-trip

*For any* service or utility building and settle window: while the Simoleon balance is at least the building's hourly maintenance cost, the Engine SHALL deduct that cost once per full settled hour and write one Ledger entry per deduction; at any settle step where the balance is below that cost, the Engine SHALL suspend the building's coverage and leave the balance unchanged for it; once the balance again meets the cost, the Engine SHALL resume coverage at the next settle step — so a balance dip and recovery with no other state change restores the building to the same operational state it had before the dip.

**Validates: Requirements 6.10, 6.11, 6.12**

### Property 18: Specialization unlock is a monotonic function of Population

*For any* Population value and any Specialization's unlock threshold, the Specialization SHALL be unlocked if and only if Population is greater than or equal to that threshold.

**Validates: Requirements 7.2**

### Property 19: Specialization building placement gating

*For any* Specialization building placement request: if its Specialization is locked (Population below threshold), placement SHALL be rejected with `locked` and the City unchanged; if the City level is below the building's unlock level, placement SHALL be rejected with `locked` and the City unchanged; if the Player cannot pay the Simoleon cost, placement SHALL be rejected with `unaffordable` and the City unchanged.

**Validates: Requirements 7.3, 7.4, 7.5**

### Property 20: Specialization bonuses apply only when operational and in range

*For any* Specialization building with a happiness or tax-multiplier bonus and a coverage radius greater than 0, the bonus SHALL apply to a Residential_Zone if and only if the building is complete, connected to a road, not suspended, and at least one tile of the zone lies within the radius; a Population-capacity bonus SHALL apply exactly once per such operational building regardless of any zone being in range.

**Validates: Requirements 7.7, 7.8, 7.9**

### Property 21: Same-type specialization bonuses stack additively up to a cap

*For any* set of Specialization buildings of the same bonus type covering one Residential_Zone, the total applied bonus SHALL equal the sum of their individual bonuses, capped at the Config maximum for that type.

**Validates: Requirements 7.10**

### Property 22: Transportation traffic reduction is bounded below by zero

*For any* Road_Segment inside a Transportation Specialization building's radius, its Traffic load SHALL be reduced by the Config reduction fraction and SHALL NOT fall below zero.

**Validates: Requirements 7.11**

### Property 23: Complaint lifecycle tracks unmet needs

*For any* complete, non-abandoned Residential_Zone and settle step, a Complaint of a given type SHALL be created if and only if the corresponding need is unmet and no active Complaint of that type already exists for that zone; an existing Complaint SHALL be removed at the next settle step in which its cause is resolved; across both transitions, the set of active Complaint types for a zone exactly reflects its currently unmet needs.

**Validates: Requirements 8.2, 8.7**

### Property 24: Zero-complaint zones receive the happy-resident tax bonus

*For any* complete, non-abandoned Residential_Zone with zero active Complaints, the Config happy-resident tax multiplier SHALL be applied to that zone's Simoleon taxes; a zone with one or more active Complaints SHALL NOT receive that multiplier.

**Validates: Requirements 8.8**

### Property 25: The Engine retains every Complaint regardless of display cap

*For any* Residential_Zone whose active-Complaint count exceeds the per-zone Opinion_Bubble cap, the Engine SHALL keep every Complaint active and recorded, independent of how many are rendered.

**Validates: Requirements 8.9**

### Property 26: Abandonment and restoration are inverse transitions driven by Complaint duration

*For any* complete Residential_Zone, if it has had at least one Complaint continuously unresolved for longer than the Config grace period, it SHALL be marked abandoned at the next settle step, with Resident count and Simoleon tax output held at 0 while abandoned; once every Complaint of an abandoned zone is resolved, it SHALL be restored to active at the next settle step with Resident count restored to its tier's capacity, clearing the abandoned mark.

**Validates: Requirements 9.1, 9.2, 9.3**

### Property 27: Offline grace-period accrual is capped like other offline settlement

*For any* Residential_Zone with an unresolved Complaint and any offline gap, the Engine SHALL count at most the Config offline limit of that gap toward the grace period, so the zone becomes abandoned on load only if the (capped) counted duration exceeds the grace period.

**Validates: Requirements 9.6**

### Property 28: Population excludes abandoned Residents

*For any* City with any mix of abandoned and active Residential_Zones, the Population total SHALL equal the sum of Resident counts of non-abandoned zones only.

**Validates: Requirements 9.7**

### Property 29: Traffic load is non-negative and congestion is a pure function of load and capacity

*For any* City and Road_Segment, the computed Traffic load SHALL be a non-negative number derived from Population and connected Commercial_Building activity using the Config load factors; the Road_Segment SHALL be marked congested if and only if that load is strictly greater than its Config Traffic capacity (including the boundary case of a City with no Road_Segments, for which no load is computed and no segment is congested).

**Validates: Requirements 10.1, 10.3, 10.4, 10.10**

### Property 30: High-traffic complaints track congestion state

*For any* Road_Segment and complete, edge-adjacent Residential_Zone: when the segment becomes congested, a high-traffic Complaint SHALL be created for the zone if it has none already; when the segment stops being congested, the high-traffic Complaints it caused SHALL be cleared at the next settle step unless another adjacent segment remains congested.

**Validates: Requirements 10.5, 10.6**

### Property 31: Road path planning produces a single connected, non-repeating sequence

*For any* start and end tile, the path produced by the road-path planner SHALL form a single connected sequence from start to end in which every pair of consecutive tiles shares an edge and no tile appears twice.

**Validates: Requirements 11.16**

### Property 32: Road path placement is an atomic, validated transaction

*For any* planned road path and City: if every tile is unoccupied by a non-road building, lies on an unlocked Plot, and the Simoleon balance is at least the path's total cost, placing SHALL place every segment in a single action, deduct the total cost exactly once, and write one Ledger entry; if any tile is occupied, placing SHALL be rejected with `occupied`; if any tile lies on a locked Plot, placing SHALL be rejected with `locked`; if the balance is below the total cost, placing SHALL be rejected with `unaffordable`; in every rejection case no Road_Segments SHALL be placed and the balance SHALL be unchanged.

**Validates: Requirements 11.2, 11.3, 11.4, 11.5**

### Property 33: Road upgrade gating and transition

*For any* Road_Segment below highway whose City level meets the next road type's unlock level and whose Simoleon balance is at least the Config upgrade cost, upgrading SHALL replace it with the next type in the order dirt, street, avenue, highway and deduct the cost; upgrading a highway segment SHALL be rejected with `invalid_state`; upgrading when the City level is below the unlock level SHALL be rejected with `locked`; upgrading when the level requirement is met but the balance is insufficient SHALL be rejected with `unaffordable`; every rejection SHALL leave the Road_Segment and balance unchanged.

**Validates: Requirements 11.7, 11.8, 11.9**

### Property 34: Bulldoze refunds are an exact fraction of cost, floored

*For any* set of Road_Segments removed by a bulldoze drag, each removed segment SHALL add `floor(segmentCost * Config bulldozeRefundFraction)` to the Simoleon balance; *for any* confirmed non-road building bulldoze, the removal SHALL add `floor(buildingCost * Config refundFraction)` to the balance.

**Validates: Requirements 11.10, 11.14**

### Property 35: Connectivity is recomputed correctly after road removal

*For any* City and removed set of Road_Segments, every building that no longer has a path of Road_Segments to the road network SHALL have `connected: false` after the next settle step, and every building that still has such a path SHALL remain `connected: true`.

**Validates: Requirements 11.11**

### Property 36: Currency balances stay within configured bounds

*For all* sequences of Engine actions applied to any starting City, Simoleons and City_Cash SHALL remain non-negative integers no greater than 999,999,999.

**Validates: Requirements 12.1**

### Property 37: Currency awards credit exactly the configured amount, clamped at the cap, with a matching Ledger entry

*For any* award source (level up, objective claim, Achievement tier claim, Event reward claim) and Config amount: if the resulting balance would not exceed 999,999,999, the balance SHALL increase by exactly that amount; if it would exceed the cap, the balance SHALL be set to 999,999,999 and the Ledger entry SHALL record the amount actually credited, not the nominal award.

**Validates: Requirements 12.2, 12.3**

### Property 38: City_Cash speed-up finishes a timer and deducts its exact cost

*For any* active timer and City_Cash balance at least the Config speed-up cost, spending to speed up SHALL deduct that cost, finish the timer immediately, and write one Ledger entry; if the balance is below the cost, the action SHALL be rejected with `unaffordable` and all balances and timers SHALL be unchanged.

**Validates: Requirements 12.5, 12.6**

### Property 39: Special_Item awards are capped at the configured maximum held quantity

*For any* action that awards a Special_Item, the Inventory quantity for that type SHALL increase by the integer awarded amount, capped at the Config maximum held quantity for that type.

**Validates: Requirements 12.8**

### Property 40: Legacy `coins` save migration is correct for both valid and invalid values

*For any* save with a `coins` field and no separate Simoleon balance: if `coins` is a non-negative integer, migration SHALL set Simoleons to that value and City_Cash to the Config starting value, preserving all other City state; if `coins` is negative, non-integer, or missing, migration SHALL set Simoleons to the Config starting value instead and the Game SHALL report that the balance was reset.

**Validates: Requirements 12.11, 12.12**

### Property 41: Trade_Listing creation validates price band, quantity, and slot availability

*For any* Trade_Depot with a free slot and any item/quantity/price: if the quantity is between 1 and the held Inventory quantity and the price is within the `MARKET` price band, creating a listing SHALL move the quantity from the Inventory into the listing and set its expiry using the Config listing duration; if the price is outside the band, creation SHALL be rejected with `invalid_state`; if the quantity is below 1 or exceeds the held quantity, creation SHALL be rejected with `insufficient_input`; if every slot already holds an active listing, creation SHALL be rejected with `slots_full`; every rejection SHALL leave the Inventory and Trade_Depot unchanged.

**Validates: Requirements 13.2, 13.3, 13.4, 13.5**

### Property 42: Simulated listing purchases follow the price-rate curve and conserve accounting

*For any* active Trade_Listing, the simulated purchase rate SHALL be a non-increasing function of price relative to the `MARKET_REFERENCE_PRICES` reference price, and SHALL be zero for any price above the price band's upper limit; *for any* simulated purchase, the listing's unsold quantity SHALL decrease by exactly the purchased quantity and the held proceeds SHALL increase by `floor(saleAmount * (1 - MARKET.sellFeeFraction))`.

**Validates: Requirements 13.6, 13.7**

### Property 43: Proceeds collection and listing cancellation/expiry round-trip correctly

*For any* Trade_Listing with held proceeds, collecting SHALL add them to the Simoleon balance, reset held proceeds to zero, and write one `market_trade` Ledger entry; *for any* active listing cancelled or expired, if Storage_Capacity can hold the unsold quantity, it SHALL be returned to the Inventory and the slot freed while held proceeds remain collectible; if Storage_Capacity cannot hold it, the cancellation SHALL be rejected with `storage_full` (keeping the listing active) or, on expiry, the quantity SHALL move to a return queue until enough capacity frees up to collect it into the Inventory.

**Validates: Requirements 13.8, 13.9, 13.10, 13.11, 13.12**

### Property 44: Global_Trade_HQ offers refresh exactly once per elapsed interval

*For any* Global_Trade_HQ and elapsed time spanning N whole Config refresh intervals since the last refresh, settling SHALL replace the offer list exactly N times, never more and never fewer, regardless of whether the elapsed time is settled in one step or several (consistent with settle's replay invariant).

**Validates: Requirements 13.14**

### Property 45: Global_Trade_HQ offer purchase validates affordability, storage, and offer validity

*For any* Global_Trade_HQ offer purchase: if the Simoleon balance is at least the offer price and Storage_Capacity can hold the item, buying SHALL deduct the price, add the item to the Inventory, mark the offer sold, and write one Ledger entry; if the balance is below the price, buying SHALL be rejected with `unaffordable`; if Storage_Capacity cannot hold the item, buying SHALL be rejected with `storage_full`; if the offer is already sold or no longer in the current offer list, buying SHALL be rejected with `already_settled`; every rejection SHALL leave balances and the Inventory unchanged.

**Validates: Requirements 13.15, 13.16, 13.17, 13.18**

### Property 46: Trade quantity is conserved across every trade operation

*For any* sequence of Trade_Depot and Global_Trade_HQ operations, the sum of an item's units across active listings, the return queue, the Inventory, and units marked sold SHALL equal that sum before the operation, and every Simoleon balance change from a trade operation SHALL correspond to exactly one Ledger entry.

**Validates: Requirements 13.19**

### Property 47: Leveling carries surplus XP and grants each crossed level's reward exactly once

*For any* City level/XP state and any non-negative XP award, the Engine SHALL raise the City level by exactly one for each level threshold the cumulative XP crosses (in ascending order), grant each crossed level's Config reward exactly once, carry any surplus XP past the final crossed threshold, and SHALL NOT raise the level above the Config maximum level even though XP continues to be recorded.

**Validates: Requirements 14.1, 14.2, 14.3**

### Property 48: Objective reroll is gated by the daily limit and resets progress

*For any* daily objective and reroll request: if the Player has not reached the Config daily reroll limit, rerolling SHALL replace that objective with a different objective and reset its progress to zero; if the limit has been reached, rerolling SHALL be rejected with `invalid_state` and the objective SHALL be unchanged.

**Validates: Requirements 14.9, 14.10**

### Property 49: Objective claim is a single-use state transition

*For any* completed objective, claiming it SHALL grant its reward and XP award exactly once and mark it claimed; claiming the same objective again SHALL be rejected with `already_settled` and SHALL leave balances unchanged.

**Validates: Requirements 14.12**

### Property 50: Achievement metrics are monotonic and never decrease

*For any* sequence of actions that count toward an Achievement metric, the metric SHALL increase by the Config amount for each qualifying action and SHALL NOT decrease at any point in the sequence.

**Validates: Requirements 15.3**

### Property 51: Achievement tiers become ready exactly when crossed, including multi-tier jumps

*For any* Achievement metric update, every tier whose threshold the updated metric newly reaches or exceeds SHALL be marked ready to claim in that same update, including when one update crosses more than one threshold.

**Validates: Requirements 15.4**

### Property 52: Achievement tier claim is a validated, single-use state transition

*For any* Achievement tier and claim request: if the tier is ready to claim, claiming SHALL add its reward to balances or Inventory, write a Ledger entry per currency reward, and mark it claimed — unless a Special_Item reward cannot fit in Storage_Capacity, in which case the claim SHALL be rejected with `storage_full` and the tier SHALL remain ready; if the tier is already claimed, claiming SHALL be rejected with `already_settled`; if the metric has not reached the tier's threshold, claiming SHALL be rejected with `invalid_state`; every rejection SHALL leave balances, Inventory, and the Ledger unchanged.

**Validates: Requirements 15.5, 15.6, 15.7, 15.8**

### Property 53: Event lifecycle — single active instance, in-window task progress, claimable reward

*For any* sequence of Event window transitions, at most one Event instance SHALL be active at a time, and a newly opened instance SHALL start every task's progress at zero; *for any* active Event, a Player action matching a task SHALL increment that task's progress by 1 up to its target count only if the action occurred within the Event's window, and the reward SHALL become claimable exactly when every task reaches its target before the window closes.

**Validates: Requirements 16.2, 16.3, 16.4**

### Property 54: Event reward claim is a validated, single-use state transition

*For any* Event reward and claim request: if the reward is claimable, claiming SHALL grant it, write a Ledger entry per currency change, and mark it claimed — unless a Special_Item reward cannot fit in Storage_Capacity, in which case the claim SHALL be rejected with `storage_full` and the reward SHALL remain claimable; if the reward is already claimed or not yet claimable, claiming SHALL be rejected with `already_settled` or `invalid_state` respectively; every rejection SHALL leave balances and Inventory unchanged.

**Validates: Requirements 16.5, 16.6, 16.7**

### Property 55: Event window close expires unfinished tasks and preserves claimable rewards until forfeiture

*For any* Event whose window closes with tasks below target, those tasks SHALL be marked expired with their progress discarded, while a reward that was already claimable SHALL remain available to claim until the next Event starts, at which point an unclaimed reward SHALL be forfeited.

**Validates: Requirements 16.8, 16.9**

### Property 56: Event windows are a deterministic function of template and timestamp

*For any* Event template and timestamp, computing the Event window SHALL yield the same `startsAt`/`endsAt` for every call with identical inputs, independent of any other City state.

**Validates: Requirements 16.12**

### Property 57: Schema migration preserves all City data while upgrading the version

*For any* save whose schema version is lower than the current version, migrating SHALL preserve every building, every Inventory quantity, the City level, and the XP value, while setting the stored schema version to the current version.

**Validates: Requirements 17.3**

### Property 58: Saves from a newer schema version are never loaded or altered

*For any* save whose schema version is higher than the current schema version, the Save_Store SHALL leave the stored save unchanged and SHALL NOT load it.

**Validates: Requirements 17.4**

### Property 59: Corrupt or invalid saves are backed up and replaced with a fresh City

*For any* input that fails to parse as JSON or fails schema validation for its claimed version, the Save_Store SHALL copy the original data to a backup key and start a new City rather than loading the invalid data.

**Validates: Requirements 17.5**

### Property 60: Every serialized City carries an integer schema version

*For any* City produced by the Save_Store, it SHALL include an integer schema version field.

**Validates: Requirements 17.7**

### Property 61: City serialization round-trips

*For any* valid CityState, serializing, then deserializing, then serializing again SHALL produce output equal to the first serialization.

**Validates: Requirements 17.9**

### Property 62: Action functions do not mutate their input City

*For any* Engine action function and any City, request, and timestamp, the City object passed in SHALL be unchanged (by deep structural comparison) after the call returns, regardless of whether the result is a success or a rejection.

**Validates: Requirements 18.1, 18.7**

### Property 63: `settle` is idempotent at a fixed timestamp

*For any* City and timestamp t, `settle(settle(city, t), t)` SHALL produce a City equal to `settle(city, t)` across every persisted field.

**Validates: Requirements 18.2**

### Property 64: `settle` is confluent across intermediate timestamps

*For any* City and timestamps t1 < t2 < t3, settling directly to t3 SHALL produce a City equal to settling to t2 and then to t3, across every persisted field.

**Validates: Requirements 18.3**

### Property 65: Idempotency keys suppress re-application of an action

*For any* Engine action, City, request, and idempotency key already recorded on that City, calling the action again with the same key SHALL return the previously stored `ActionResult` and SHALL leave the City unchanged, without applying the action's effects a second time.

**Validates: Requirements 18.6**

### Property 66: Engine calls are deterministic

*For any* Engine action or `settle` called twice with structurally equal City, request, and timestamp inputs, both calls SHALL return structurally equal `ActionResult` (or settle result) values.

**Validates: Requirements 18.8**

## Property Reflection

The prework and property list above already fold together branches of the same mechanism (success path + every rejection cause) into one parameterized property per acceptance-criteria cluster, rather than one property per sentence of the requirements document. Reviewing the 66 properties for remaining redundancy:

- Properties 62 and 66 (non-mutation, determinism) and Property 65 (idempotency keys) are deliberately kept as three separate properties even though all three are "Engine purity" concerns: 62 checks the *input* is untouched, 66 checks *repeated calls with no key* agree, and 65 checks *repeated calls with a key* short-circuit — these are observably different behaviors (an engine could satisfy 66 while violating 62 by mutating-then-restoring, or satisfy 62/66 while forgetting 65's short-circuit), so collapsing them would lose test coverage.
- Property 15 (allocation ordering) and Property 16 (unserved penalties) are kept separate because 15 is about *which zones* get served and 16 is about *what happens* to the zones that don't — 16 depends on 15's output but tests a different effect (tax/happiness arithmetic vs. allocation order).
- Properties 52 and 54 (Achievement tier claim, Event reward claim) look structurally identical (ready/claimed/not-ready/storage-full state machine) but validate different requirement clusters (15.5–15.8 vs 16.5–16.7) on different pieces of state (`achievements` vs `event`), so they are kept as two properties rather than one generic "claim state machine" property, preserving traceability to their respective requirements.
- No further merges were found: each property above now corresponds to one coherent mechanism with a single "for all" statement, and no property is a strict logical consequence of another property already listed (e.g., Property 12's global inventory-bounds invariant does not make Properties 4, 8, 14, 32, 41 redundant, because those test the *specific per-action* bound-respecting behavior with precise error codes, while Property 12 tests that no sequence of actions ever escapes the bound even through combinations not exercised by any single action's property).

## Error Handling

All rejected actions follow one shape, already established by the existing `PlacementError`/`ActionResult` types: a pure function returns `{ ok: false, error: { code, message } }` and performs no mutation. This spec extends the `PlacementError["code"]` union with no new structural error-handling pattern — only new codes are added where required by the acceptance criteria (all already used elsewhere in the codebase): `unaffordable`, `locked`, `invalid_state`, `insufficient_input`, `slots_full`, `storage_full`, `already_settled`, `occupied`, `not_found`.

- **Validation precedes mutation everywhere.** Every new action (`expandPlot`, `deliverMaterial`, `startFactoryJob`, `startCraftJob`, `createListing`, `buyGlobalOffer`, `claimAchievementTier`, `claimEventReward`, `placeRoadPath`, `upgradeRoad`, `bulldozeBuilding`, …) follows the existing `placeBuilding`/`startProductionJob` pattern: compute a `PlacementError | null` first, return `fail(err(...))` immediately if non-null, and only then build the new state — guaranteeing Property 62 (no mutation on either path) by construction.
- **Idempotency.** Every new action accepts an optional `idempotencyKey` and calls the existing `duplicateAction`/`withIdempotencyKey` helpers exactly as current actions do, satisfying Property 65.
- **Settle-time failures are not errors.** Suspension (unaffordable maintenance), abandonment, complaint creation, and event expiry are state transitions computed inside `settle`, not `ActionResult` rejections — there is no "caller" to reject; `settle` always succeeds and returns the new state plus any `GameEvent`s describing what changed, exactly like the current construction-completion/job-ready events.
- **Storage-full handling is uniform.** A single `tryAddToInventory(state, id, qty)` helper (used by material delivery reversal, factory/craft collection, trade proceeds-to-inventory, achievement/event Special_Item rewards, and Global_Trade_HQ purchases) centralizes the `storage_full` check so every caller gets identical semantics and Property 12's global bound is enforced in one place rather than re-derived per call site.
- **Corrupt/incompatible saves never reach the Engine.** `lib/accounts.ts` validates shape and schema version *before* calling `settle`/`createInitialCity` on loaded data; on failure it writes a timestamped backup key and falls back to `defaultCity`, surfacing a message string the UI displays, matching the existing `isCityState` guard pattern.
- **UI error surfacing.** `game-app.tsx` already has a `showToast` path used for every current `ActionResult` failure; new panels (Trade Depot, Global Trade HQ, Achievements, Events) reuse it so every new error code gets the same 300ms-budget toast behavior as existing ones (Req 19.9), with the error's `message` field carrying the specific missing-requirement text.

## Testing Strategy

### Unit and integration tests (Vitest, `*.test.ts`, run via `vitest run`)

Focused on concrete examples, UI/display requirements not amenable to PBT, and static config-shape checks identified as `example` in the prework:

- **Config shape tests** (one assertion pass per table, not per-property): `PLOTS` non-decreasing cost ordering (Req 1.8); `RESIDENTIAL_TIERS` field completeness (Req 2.11); `FACTORY_RECIPES`/`ITEM_RECIPES` count and field ranges (Req 3.1–3.2, 4.1); `ITEM_RECIPES` outputs cover every `RESIDENTIAL_TIERS` material (Req 4.10); `SERVICE_NETWORKS` completeness (Req 6.1); `SPECIALIZATIONS` shape (Req 7.1, 7.6); `COMPLAINT_TYPES` mapping (Req 8.3); `ROAD_TYPES` capacity ordering dirt < street < avenue ≤ highway (Req 10.2, 11.12); `ACHIEVEMENTS` coverage (Req 15.1–15.2); `EVENT_TEMPLATES` shape (Req 16.1); `OBJECTIVE_TEMPLATES` type coverage (Req 14.11); `STARTING_CITY` capacity covers starting inventory (Req 5.9); every new config table defines `unlockLevel` (Req 14.4) and non-negative XP awards (Req 14.5).
- **New-city example tests**: exactly the 9 central plots unlocked on `createInitialCity` (Req 1.1); `Build_Menu` category mapping covers all seven categories exactly once per building (Req 19.1); Demo_Account fixture contains one example of every listed state kind (Req 17.10); panel-open exclusivity state machine (Req 19.3, logic only) and panel-blocked-without-building gating (Req 19.4).
- **Integration-style tests against a mocked `localStorage`**: write-retry-once-then-error-message on simulated write failure (Req 17.2); migration-throws leaves the original save untouched (Req 17.6).
- **Offline-settle examples**: collecting a factory job after a gap longer than `SIMULATION.settleCapHours` still only accrues the capped amount (Req 3.11); daily objective generation on a new UTC day produces the Config count (Req 14.8).

Unit tests stay close to the examples already in `lib/game/engine.test.ts` (one scenario per test, asserting the resulting `ActionResult`/`CityState` shape) and intentionally stay few in number — the properties below carry the input-space coverage.

### Property-based tests (`fast-check`, new dev dependency)

[fast-check](https://fast-check.dev/) is added as a devDependency (`pnpm add -D fast-check`) since the project already uses `vitest` and TypeScript; `fast-check` integrates directly via `fc.assert(fc.property(...))` inside `*.test.ts` files with no additional runner config.

Rules applied uniformly:
- Every property test runs a minimum of 100 iterations (`fc.assert(fc.property(...), { numRuns: 100 })`, or higher for narrow-boundary properties like idempotency-key suppression).
- Every property test is tagged with a comment immediately above it in the form `// Feature: simcity-buildit-parity, Property N: <title>` referencing this design document.
- Each of the 66 correctness properties above is implemented as exactly one property-based test, generating City states, building/plan/job/listing/event fixtures, and action requests via `fast-check` arbitraries built on top of the existing `createInitialCity` and `BUILDING_BY_ID`/config tables (e.g. an arbitrary City is built by folding a random sequence of arbitrary valid actions over `createInitialCity`, which also directly doubles as the generator for Property 12's and Property 36's action-sequence invariants).
- Properties stated as "for all X and Y" with a conditional (if/then) use `fc.property` with a precondition filter (`fc.pre(...)`) only when necessary to keep the generator targeted; where both branches of a condition are meaningful (e.g. Property 2's affordable vs. unaffordable expansion), the arbitrary generates both branches explicitly (e.g. by picking the Inventory either above or below the required quantity) so a single test covers the full property statement rather than splitting into two tests that each lose half the "for all" quantification.
- Round-trip and determinism properties (61, 63, 64, 65, 66) compare `CityState` objects by deep structural equality (`expect(a).toEqual(b)`), which already catches extraneous mutation since object identity is never asserted, only value equality.

Property tests and unit tests are complementary: unit tests pin down specific documented scenarios (e.g. "a Cottage plan has 3 stages requiring timber and planks"), while property tests flood the input space (random stage counts, random Inventory levels, random timestamps, random action orderings) to catch the edge cases neither the author nor a hand-picked unit test would think to write — in particular the storage/currency bound invariants (Properties 12, 36) and the settle idempotence/confluence properties (63, 64), which are exactly the kind of "holds for all states, not just the ones I tried" guarantee PBT exists for.

### Running the suite

`pnpm test` (already wired to `vitest run` in `package.json`) runs both unit and property tests in one pass and exits non-zero on any failure (Req 18.9), satisfying the existing CI contract without changes to `package.json` beyond the new `fast-check` devDependency.
