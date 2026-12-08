// Mayor's Network — game engine. Pure functions over CityState.
// Everything derives from stored timestamps: settle(city, now) is the only
// place where time passes. Actions are validated, applied atomically, and
// recorded in the ledger.

import { seasonalPlacementError } from "./festival"
import { hotSpotPlacementAllowed, hotSpotPlacementError } from "./hotspots"
import {
  BUILDING_BY_ID,
  BUILDINGS,
  BUILD_MARGIN,
  BULLDOZE_REFUND_FRACTION,
  CITY_CASH_REWARDS,
  LEVEL_REWARD,
  MAX_LEVEL,
  OBJECTIVE_TEMPLATES,
  type ObjectiveTemplate,
  CITY_SCHEMA_VERSION,
  CRAFT_SLOTS,
  CURRENCY,
  FACTORY_RECIPES,
  GRID,
  ITEM_IDS,
  ITEM_RECIPES,
  MATERIAL_IDS,
  XP_AWARDS,
  HOUSING_CAPACITY,
  HOUSING_UPGRADES,
  HOUR_MS,
  JOBS,
  PEOPLE_PER_HOUSEHOLD,
  PLOTS,
  PROGRESSION,
  RESOURCES,
  ROAD_TYPES,
  ROAD_TYPE_ORDER,
  SIMULATION,
  SPECIAL_ITEMS,
  STORABLE_IDS,
  STORAGE_EXPANSION,
  SPECIAL_ITEM_IDS,
  SPEEDUP,
  STARTING_CITY,
  STORAGE,
  serviceEntries,
  xpNeededForLevel,
  type BuildingDef,
  type Cost,
  type MaterialId,
  type NetKind,
  type ResourceId,
  type RoadTypeId,
  CURRENCY_LABELS,
} from "./config"
import { COMMERCIAL_BUILDINGS, FACTORY_BUILDINGS, FACTORY_COUNT_BY_LEVEL } from "./supply.catalogue"
import { serviceLevelDataFor, serviceMaxLevel, serviceUpgradeCostAtLevel } from "./serviceLevels.catalogue"
import { economyModifiers } from "./economyModifiers"
import { computeCoverage, isOperational, maintenancePerHourFor, unservedPenalty, zoneServiceDemandUnits, type Coverage } from "./coverage"
import { settleOmegaSlots } from "./omega"
import { removeSkyBridgesAnchoredTo } from "./omegaServices"
import { computeTraffic } from "./traffic"
import { specializationBonusFor, specializationFor, specializationPopulationCapacity, validateSpecializationPlacement } from "./specializations"
import { debitRegionalCurrency } from "./store"
import { applyAbandonment, capOfflineComplaintAge, evaluateNeeds, happyMultiplier, isCompleteZone, reconcileComplaints } from "./complaints"
import {
  RESIDENTIAL_PLAN_TTL_MS,
  RESIDENTIAL_ZONE_MOVE_COOLDOWN_MS,
  residentialDefinition,
  residentialDefinitionForType,
  residentialStage,
  residentialStageCapacity,
  type ResidentialDefinitionId,
} from "./residential.catalogue"
import { bumpAchievement, raiseAchievementMetric } from "./achievements"
import { bumpEventTask, settleEvents } from "./events"
import { applyScheduledDisasters } from "./disasters"
import { settleServiceEvents } from "./serviceEvents"
import { settleEpic } from "./epicProjects"
import { settleTrains } from "./railDispatch"
import { VU_TOWER } from "./tuning"
import { MAXIS_MANOR_BUILDING_ID, MAXIS_MANOR_REQUIRED_BUILDING, MAXIS_MANOR_UNLOCK_LEVEL } from "./maxisManor.catalogue"
import { themedOutputs } from "./themes"
import { GLOBAL_TRADE_HQ_ID, refreshGlobalOffers, settleTrade } from "./trade"
import { adjacentUnlockedPlot, isPlotUnlocked, nextExpansionCost, plotById, touchesLockedPlot } from "./plots"
import { isUnlockConditionSatisfied, unlockConditionReason } from "./unlocks"
import type {
  ActionResult,
  Building,
  BuildingPlan,
  CityState,
  CityStats,
  Currency,
  GameEvent,
  Inventory,
  InventoryKey,
  LedgerEntry,
  LedgerResource,
  SpecialItemId,
  Objective,
  ObjectiveKind,
  PlacementError,
  ProductionJob,
  StorableId,
  TrafficState,
} from "./types"

// ---------------------------------------------------------------------------
// ids / ledger

let idCounter = 0
function uid(prefix: string): string {
  idCounter = (idCounter + 1) % 0xffff
  return `${prefix}-${Date.now().toString(36)}-${idCounter.toString(36)}${Math.floor(Math.random() * 0xffff).toString(36)}`
}

const LEDGER_LIMIT = 300
const IDEMPOTENCY_LIMIT = 500

function makeEntry(
  kind: LedgerEntry["kind"],
  resource: LedgerResource,
  delta: number,
  reason: string,
  at: number,
  idempotencyKey?: string,
): LedgerEntry {
  return { id: uid("led"), at, kind, resource, delta: delta + 0, reason, idempotencyKey }
}

function ledger(
  state: CityState,
  kind: LedgerEntry["kind"],
  resource: LedgerResource,
  delta: number,
  reason: string,
  at: number,
  idempotencyKey?: string,
): LedgerEntry[] {
  return [...state.ledger, makeEntry(kind, resource, delta, reason, at, idempotencyKey)].slice(-LEDGER_LIMIT)
}

function hasIdempotencyKey(state: CityState, key?: string): boolean {
  return Boolean(key && state.idempotencyKeys?.includes(key))
}

export function withIdempotencyKey(state: CityState, key?: string): CityState {
  if (!key) return state
  const keys = [...(state.idempotencyKeys ?? []), key]
  return { ...state, idempotencyKeys: keys.slice(-IDEMPOTENCY_LIMIT) }
}

export function duplicateAction(city: CityState, key?: string): ActionResult | null {
  return hasIdempotencyKey(city, key) ? { ok: true, state: city } : null
}

function fail(error: PlacementError): ActionResult {
  return { ok: false, error }
}

function err(code: PlacementError["code"], message: string): PlacementError {
  return { code, message }
}

function withEntry(state: CityState, entry: LedgerEntry): CityState {
  return { ...state, ledger: [...state.ledger, entry].slice(-LEDGER_LIMIT) }
}

// ---------------------------------------------------------------------------
// currencies (Simoleons / City_Cash)

/**
 * Credit a currency, clamped at CURRENCY.cap. Writes one Ledger entry whose
 * delta is the amount actually credited and whose balance is the new balance.
 */
export function addCurrency(
  city: CityState,
  currency: Currency,
  amount: number,
  reason: string,
  now: number,
  idempotencyKey?: string,
  kind: LedgerEntry["kind"] = "currency_award",
): { state: CityState; entry: LedgerEntry } {
  const award = Number.isFinite(amount) ? Math.max(0, Math.floor(amount)) : 0
  const balance = city[currency]
  const credited = Math.min(award, Math.max(0, CURRENCY.cap - balance))
  const entry: LedgerEntry = { ...makeEntry(kind, currency, credited, reason, now, idempotencyKey), balance: balance + credited }
  return { state: withEntry({ ...city, [currency]: balance + credited }, entry), entry }
}

/**
 * Debit a currency. Rejects with `unaffordable` (no state change, no Ledger
 * entry) when the balance is below the cost.
 */
export function spendCurrency(
  city: CityState,
  currency: Currency,
  cost: number,
  kind: LedgerEntry["kind"],
  reason: string,
  now: number,
  idempotencyKey?: string,
): { ok: true; state: CityState; entry: LedgerEntry } | { ok: false; error: PlacementError } {
  if (!Number.isInteger(cost) || cost < 0) return { ok: false, error: err("invalid_state", "Invalid cost.") }
  if (city[currency] < cost) return { ok: false, error: err("unaffordable", `Not enough ${currency === "cityCash" ? CURRENCY_LABELS.cityCash : CURRENCY_LABELS.simoleons}.`) }
  const balance = city[currency] - cost
  const entry: LedgerEntry = { ...makeEntry(kind, currency, -cost, reason, now, idempotencyKey), balance }
  return { ok: true, state: withEntry({ ...city, [currency]: balance }, entry), entry }
}

/** Award Special_Items, capped at SPECIAL_ITEMS[id].maxHeld. Ledger records the amount credited. */
export function addSpecialItem(
  city: CityState,
  id: SpecialItemId,
  qty: number,
  reason: string,
  now: number,
  idempotencyKey?: string,
): { state: CityState; entry: LedgerEntry } {
  const award = Number.isFinite(qty) ? Math.max(0, Math.floor(qty)) : 0
  const held = city.specialItems[id] ?? 0
  const credited = Math.min(award, Math.max(0, SPECIAL_ITEMS[id].maxHeld - held))
  const entry: LedgerEntry = { ...makeEntry("special_item", id, credited, reason, now, idempotencyKey), balance: held + credited }
  return { state: withEntry({ ...city, specialItems: { ...city.specialItems, [id]: held + credited } }, entry), entry }
}

/** Consume Special_Items; rejects without change when fewer than `qty` are held. */
export function spendSpecialItem(
  city: CityState,
  id: SpecialItemId,
  qty: number,
  reason: string,
  now: number,
  idempotencyKey?: string,
  kind: LedgerEntry["kind"] = "special_item",
): { ok: true; state: CityState; entry: LedgerEntry } | { ok: false; error: PlacementError } {
  if (!Number.isInteger(qty) || qty < 1) return { ok: false, error: err("invalid_state", "Invalid quantity.") }
  const held = city.specialItems[id] ?? 0
  if (held < qty) return { ok: false, error: err("unaffordable", `Not enough ${SPECIAL_ITEMS[id].name}.`) }
  const entry: LedgerEntry = { ...makeEntry(kind, id, -qty, reason, now, idempotencyKey), balance: held - qty }
  return { ok: true, state: withEntry({ ...city, specialItems: { ...city.specialItems, [id]: held - qty } }, entry), entry }
}

// ---------------------------------------------------------------------------
// inventory / storage

/** Units counted against Storage_Capacity (materials + items; never Special_Items). */
export function storageUsed(inventory: Inventory): number {
  let total = 0
  for (const qty of Object.values(inventory)) total += qty ?? 0
  return total
}

/** OMEGA components and research items held; they count against Storage_Capacity (Req 6.11, 6.12). */
export function omegaUnitsHeld(city: Pick<CityState, "omega">): number {
  let total = 0
  for (const qty of Object.values(city.omega?.components ?? {})) total += qty ?? 0
  for (const qty of Object.values(city.omega?.research ?? {})) total += qty ?? 0
  return total
}

/** Storage_Capacity: starting capacity plus every connected, finished storage building. */
export function storageCapacity(
  city: Pick<CityState, "buildings"> & { storageExpansionsUsed?: number; tempStorage?: { amount: number; until: number } },
  now: number = Date.now(),
): number {
  const connected = computeConnected(city.buildings)
  const bonus = city.buildings.reduce((sum, b) => {
    if (b.status !== "active" || !connected.has(b.id)) return sum
    return sum + (defFor(b)?.storageCapacity ?? 0)
  }, 0)
  const boost = city.tempStorage && now < city.tempStorage.until ? city.tempStorage.amount : 0
  return STORAGE.startingCapacity + bonus + Math.max(0, Math.floor(city.storageExpansionsUsed ?? 0)) * STORAGE_EXPANSION.amountPerUse + boost
}

/** Whole units that can still be added before hitting Storage_Capacity. */
export function storageFree(city: CityState, now: number = Date.now()): number {
  return Math.max(0, Math.floor(storageCapacity(city, now) - storageUsed(city.inventory) - omegaUnitsHeld(city)))
}

/**
 * The single `storage_full` enforcement point. All-or-nothing: adds `qty`
 * whole units of `id` to the Inventory, or rejects and leaves it unchanged.
 */
export function tryAddToInventory(
  city: CityState,
  id: InventoryKey | StorableId,
  qty: number,
): { ok: true; state: CityState } | { ok: false; error: PlacementError } {
  if (!Number.isInteger(qty) || qty < 1) return { ok: false, error: err("invalid_state", "Quantity must be a whole number of at least 1.") }
  const known = id in city.inventory || (MATERIAL_IDS as readonly string[]).includes(id) || (ITEM_IDS as readonly string[]).includes(id)
  if (!known) return { ok: false, error: err("not_found", "Unknown item.") }
  if (qty > storageFree(city)) return { ok: false, error: err("storage_full", "Storage is full — make room first.") }
  return { ok: true, state: { ...city, inventory: { ...city.inventory, [id]: (city.inventory[id as InventoryKey] ?? 0) + qty } } }
}

/** True when `extra` more units fit under `capacity` given the (possibly mutable) inventory. */
function fitsStorage(inventory: Inventory, capacity: number, extra: number): boolean {
  return storageUsed(inventory) + extra <= capacity
}

/** Discard 1..held units of a stored item (or Special_Item). */
export function discardItem(city: CityState, itemId: InventoryKey | SpecialItemId, qty: number, now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const isSpecial = (SPECIAL_ITEM_IDS as readonly string[]).includes(itemId)
  const isStored = (STORABLE_IDS as readonly string[]).includes(itemId) || (RESOURCES as readonly string[]).includes(itemId)
  if (!isSpecial && !isStored) return fail(err("not_found", "Unknown item."))
  const held = isSpecial ? city.specialItems[itemId as SpecialItemId] ?? 0 : city.inventory[itemId as InventoryKey]
  if (!Number.isInteger(qty) || qty < 1 || qty > held) {
    return fail(err("invalid_state", "Discard a whole quantity between 1 and the amount you hold."))
  }
  const left = held - qty
  let state: CityState = isSpecial
    ? { ...city, specialItems: { ...city.specialItems, [itemId]: left } }
    : { ...city, inventory: { ...city.inventory, [itemId]: left } }
  state = withEntry(state, { ...makeEntry("discard", itemId, -qty, `Discarded ${itemId}`, now, idempotencyKey), balance: left })
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey) }
}

// ---------------------------------------------------------------------------
// City_Cash speed-ups

/** City_Cash needed to finish a timer with `remainingMs` left (per started hour, at least minCost). */
export function speedupCost(remainingMs: number): number {
  const hours = Math.ceil(Math.max(0, remainingMs) / HOUR_MS)
  return Math.max(SPEEDUP.minCost, hours * SPEEDUP.cityCashPerHour)
}

/** Which timer on a building a City_Cash speed-up targets. */
export type SpeedupTimer = { kind: "building" } | { kind: "plan" } | { kind: "job"; jobId: string }

/** Milliseconds left on a building's timer, or null when that timer is not running (Req 12.5). */
export function timerRemainingMs(b: Building, timer: SpeedupTimer, now: number): number | null {
  if (timer.kind === "building") return b.endsAt !== null && b.endsAt > now ? b.endsAt - now : null
  if (timer.kind === "plan") {
    const stage = b.plan?.stages[b.plan.stage - 1]
    if (!stage || stage.startedAt === null) return null
    const left = stage.endsAt !== null ? stage.endsAt - now : (stage.remainingMs ?? 0)
    return left > 0 ? left : null
  }
  const job = b.jobs.find((j) => j.id === timer.jobId)
  return job && job.status === "running" && job.endsAt > now ? job.endsAt - now : null
}

/** Spend City_Cash to finish a construction/upgrade, Building_Plan stage or production job timer immediately. */
export function spendCityCashSpeedup(city: CityState, buildingId: string, now = Date.now(), idempotencyKey?: string, timer: SpeedupTimer = { kind: "building" }): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const target = city.buildings.find((b) => b.id === buildingId)
  if (!target) return fail(err("not_found", "Building not found."))
  const remaining = timerRemainingMs(target, timer, now)
  if (remaining === null) return fail(err("invalid_state", "There is no running timer to speed up."))
  const spent = spendCurrency(city, "cityCash", speedupCost(remaining), "speedup", `Sped up ${target.type}`, now, idempotencyKey)
  if (!spent.ok) return fail(spent.error)
  const finish = (b: Building): Building => {
    if (timer.kind === "building") return buildingStateAt({ ...b, endsAt: now }, now)
    if (timer.kind === "plan") {
      const plan = b.plan!
      return { ...b, plan: { ...plan, stages: plan.stages.map((s, i) => (i === plan.stage - 1 ? { ...s, endsAt: now, remainingMs: null } : s)) } }
    }
    return {
      ...b,
      jobs: b.jobs.map((j) => (j.id === timer.jobId ? { ...j, status: "ready" as const, endsAt: now, workDone: Math.max(1, j.endsAt - j.startedAt) } : j)),
    }
  }
  let state: CityState = { ...spent.state, buildings: spent.state.buildings.map((b) => (b.id === buildingId ? finish(b) : b)) }
  state = withConnectivity(state)
  const event: GameEvent = timer.kind === "job" ? { type: "job_ready", buildingId } : { type: "construction_complete", buildingId }
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey), events: [event] }
}

// ---------------------------------------------------------------------------
// geometry / connectivity

export function defFor(building: Building): BuildingDef | undefined {
  return BUILDING_BY_ID.get(building.type)
}

/** Effective footprint in tiles, accounting for rotation (1|3 swaps w/h). */
export function footprintTiles(def: BuildingDef, x: number, y: number, rotation: Building["rotation"]): { x: number; y: number }[] {
  const swap = rotation === 1 || rotation === 3
  const w = swap ? def.height : def.width
  const h = swap ? def.width : def.height
  const tiles: { x: number; y: number }[] = []
  for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) tiles.push({ x: x + dx, y: y + dy })
  return tiles
}

function key(x: number, y: number): string {
  return `${x}:${y}`
}

/**
 * 8-way neighbor offsets. Buildings are chunky sprites on a tile grid, so
 * edge OR corner contact counts as "touching" — otherwise diagonally painted
 * road runs look connected but fail the network check.
 */
const TOUCH_DELTAS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
] as const

/** True when a tile is inside the buildable area (excludes the wild border). */
export function inBuildable(x: number, y: number): boolean {
  return x >= BUILD_MARGIN && y >= BUILD_MARGIN && x < GRID.width - BUILD_MARGIN && y < GRID.height - BUILD_MARGIN
}

function footprintInBounds(tiles: { x: number; y: number }[]): boolean {
  return tiles.every((t) => inBuildable(t.x, t.y))
}

/** Tiles occupied by a building's footprint. */
export function occupiedTiles(buildings: Building[]): Map<string, Building> {
  const map = new Map<string, Building>()
  for (const b of buildings) {
    const def = defFor(b)
    if (!def) continue
    for (const t of footprintTiles(def, b.x, b.y, b.rotation)) map.set(key(t.x, t.y), b)
  }
  return map
}

const CITY_HALL_ID = "city_hall"

/**
 * Road network flood fill seeded from the City Hall footprint.
 * Returns the set of building ids that are "connected": City Hall, roads that
 * touch the network, and non-road buildings adjacent to a network tile.
 */
export function computeConnected(buildings: Building[]): Set<string> {
  const network = new Set<string>() // "x:y" tiles in the road/civic network
  const connected = new Set<string>()

  const hall = buildings.find((b) => b.type === CITY_HALL_ID)
  const hallTiles: { x: number; y: number }[] = []
  if (hall) {
    const def = defFor(hall)
    if (def) {
      connected.add(hall.id)
      for (const t of footprintTiles(def, hall.x, hall.y, hall.rotation)) {
        network.add(key(t.x, t.y))
        hallTiles.push(t)
      }
    }
  }

  // Flood fill: roads adjacent to the network join it.
  let grew = true
  while (grew) {
    grew = false
    for (const b of buildings) {
      if (connected.has(b.id)) continue
      const def = defFor(b)
      if (!def || def.category !== "road" || b.status !== "active") continue
      const touches = footprintTiles(def, b.x, b.y, b.rotation).some((t) =>
        TOUCH_DELTAS.some(([dx, dy]) => network.has(key(t.x + dx, t.y + dy)) || network.has(key(t.x, t.y))),
      )
      if (touches) {
        connected.add(b.id)
        for (const t of footprintTiles(def, b.x, b.y, b.rotation)) {
          network.add(key(t.x, t.y))
          grew = true
        }
      }
    }
  }

  // The City Hall seeds the network so roads can connect to it, but its own
  // tiles are not road — buildings must touch an actual road segment.
  for (const t of hallTiles) network.delete(key(t.x, t.y))

  // Non-road buildings are connected when their footprint touches the network.
  for (const b of buildings) {
    if (connected.has(b.id)) continue
    const def = defFor(b)
    if (!def || def.category === "road") continue
    const touches = footprintTiles(def, b.x, b.y, b.rotation).some((t) =>
      TOUCH_DELTAS.some(([dx, dy]) => network.has(key(t.x + dx, t.y + dy))),
    )
    if (touches) connected.add(b.id)
  }

  return connected
}

function withConnectivityBuildings(buildings: Building[]): Building[] {
  const connected = computeConnected(buildings)
  return buildings.map((b) => ({ ...b, connected: connected.has(b.id) }))
}

function withConnectivity(state: CityState): CityState {
  const buildings = withConnectivityBuildings(state.buildings)
  return buildings.some((b, i) => b.connected !== state.buildings[i]?.connected) ? { ...state, buildings } : state
}

// ---------------------------------------------------------------------------
// residential zones (Building Plans)

/** Residential definition whose placed building type is `type`, if any. */
export function residentialDefinitionIdForType(type: string): ResidentialDefinitionId | undefined {
  return residentialDefinitionForType(type)?.id
}

/** True for zones driven by Building Plans (as opposed to legacy timer-built houses). */
export function isTierZone(b: Building): boolean {
  return b.plan !== undefined || b.residents !== undefined
}

function zoneTier(b: Building): ResidentialDefinitionId | undefined {
  if (b.tier !== undefined) return residentialDefinition(b.tier) ? b.tier : undefined
  return residentialDefinitionIdForType(b.type)
}

/** Simoleons per hour (unrounded) a complete, non-abandoned zone currently yields. */
export function zoneTaxPerHour(b: Building): number {
  if (b.abandoned || b.damage) return 0
  const residents = b.residents ?? 0
  const tier = zoneTier(b)
  if (residents <= 0 || !tier) return 0
  const def = residentialDefinition(tier)!
  return def.taxPerResidentPerHour * residents * def.taxMultiplier
}

/**
 * Build the plan stages for a zone upgrade: every evolution stage after
 * `fromStage` (the last completed stage), each stamped with its absolute
 * `stageIndex` in the definition's ladder.
 */
function createBuildingPlan(defId: ResidentialDefinitionId, fromStage: number, now = Date.now()): BuildingPlan {
  const zoneDef = residentialDefinition(defId)!
  return {
    tier: defId,
    stage: 1,
    refreshedAt: now,
    expiresAt: RESIDENTIAL_PLAN_TTL_MS == null ? null : now + RESIDENTIAL_PLAN_TTL_MS,
    stages: zoneDef.stages.slice(fromStage + 1).map((s) => ({
      materials: { ...s.materials },
      delivered: {},
      durationSeconds: s.constructionSeconds,
      startedAt: null,
      endsAt: null,
      remainingMs: null,
      populationCapacity: s.populationCapacity,
      coinsCost: s.simoleonCost,
      unlockLevel: s.unlockLevel,
      unlockCondition: s.unlockCondition,
      appearanceId: s.appearanceId,
      styleId: s.regionalStyleId,
      stageIndex: s.stage,
    })),
  }
}

function stageFull(stage: BuildingPlan["stages"][number]): boolean {
  return (Object.entries(stage.materials) as [StorableId, number][]).every(([m, need]) => (stage.delivered[m] ?? 0) >= need)
}

/**
 * Deliver Materials from the Inventory to the active stage of a zone's
 * Building Plan. Delivery is clamped to what the stage still needs; only the
 * transferred quantity leaves the Inventory. The stage timer starts separately
 * via `startPlanStage` once every required Material is delivered.
 */
export function deliverMaterial(city: CityState, buildingId: string, material: StorableId, qty: number, now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const base = withConnectivity(city)
  const target = base.buildings.find((b) => b.id === buildingId)
  if (!target) return fail(err("not_found", "Building not found."))
  const plan = target.plan
  if (!plan) return fail(err("invalid_state", "That zone has no active Building Plan."))
  const stage = plan.stages[plan.stage - 1]
  if (!stage) return fail(err("invalid_state", "That zone has no active Building Plan."))
  if (stage.startedAt !== null) return fail(err("invalid_state", "This stage is already under construction."))
  if (!Number.isInteger(qty) || qty < 1) return fail(err("invalid_state", "Deliver a whole quantity of at least 1."))
  if (stage.unlockCondition) {
    if (!isUnlockConditionSatisfied(undefined, city, stage.unlockCondition, now)) {
      return fail(err("locked", `This stage is locked — ${unlockConditionReason(undefined, city, stage.unlockCondition, now) ?? "requirement not met"}.`))
    }
  } else if (stage.unlockLevel !== undefined && city.level < stage.unlockLevel) {
    return fail(err("locked", `This stage unlocks at city level ${stage.unlockLevel}.`))
  }
  const required = stage.materials[material] ?? 0
  if (required <= 0) return fail(err("invalid_state", "This stage doesn't need that material."))
  const delivered = stage.delivered[material] ?? 0
  if (delivered >= required) return fail(err("invalid_state", "That material is already fully delivered."))
  const held = base.inventory[material] ?? 0
  if (qty > held) return fail(err("insufficient_input", `Not enough ${material}.`))

  const transfer = Math.min(qty, required - delivered)
  const nextStage = { ...stage, delivered: { ...stage.delivered, [material]: delivered + transfer } }
  const nextPlan: BuildingPlan = { ...plan, stages: plan.stages.map((s, i) => (i === plan.stage - 1 ? nextStage : s)) }
  let state: CityState = {
    ...base,
    inventory: { ...base.inventory, [material]: held - transfer },
    buildings: base.buildings.map((b) => (b.id === buildingId ? { ...b, plan: nextPlan } : b)),
  }
  state = withEntry(state, makeEntry("production_input", material, -transfer, `Delivered ${material} to ${target.type}`, now, idempotencyKey))
  state = bumpObjective(state, "deliver_material", transfer)
  state = bumpEventTask(state, "deliver_material", now, transfer)
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey) }
}

/**
 * Start construction on the active stage of a zone's Building Plan. Requires
 * every required Material to be delivered already; charges the stage's
 * `coinsCost` (if any) and begins the stage timer.
 */
export function startPlanStage(city: CityState, buildingId: string, now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const base = withConnectivity(city)
  const target = base.buildings.find((b) => b.id === buildingId)
  if (!target) return fail(err("not_found", "Building not found."))
  const plan = target.plan
  if (!plan) return fail(err("invalid_state", "That zone has no active Building Plan."))
  const stage = plan.stages[plan.stage - 1]
  if (!stage) return fail(err("invalid_state", "That zone has no active Building Plan."))
  if (stage.startedAt !== null) return fail(err("invalid_state", "This stage is already under construction."))
  if (!stageFull(stage)) return fail(err("insufficient_input", "Deliver every required material first."))
  if (stage.unlockCondition) {
    if (!isUnlockConditionSatisfied(undefined, city, stage.unlockCondition, now)) {
      return fail(err("locked", `This stage is locked — ${unlockConditionReason(undefined, city, stage.unlockCondition, now) ?? "requirement not met"}.`))
    }
  } else if (stage.unlockLevel !== undefined && city.level < stage.unlockLevel) {
    return fail(err("locked", `This stage unlocks at city level ${stage.unlockLevel}.`))
  }
  const coinsCost = stage.coinsCost ?? 0
  if (coinsCost > 0 && !canAfford(city, { coins: coinsCost })) {
    return fail(err("unaffordable", `This stage needs ${coinsCost} Simoleons to start construction.`))
  }
  const durationMs = stage.durationSeconds * 1000
  const nextStage = target.connected
    ? { ...stage, startedAt: now, endsAt: now + durationMs, remainingMs: null }
    : { ...stage, startedAt: now, endsAt: null, remainingMs: durationMs }
  const nextPlan: BuildingPlan = { ...plan, stages: plan.stages.map((s, i) => (i === plan.stage - 1 ? nextStage : s)) }
  let state: CityState = {
    ...base,
    buildings: base.buildings.map((b) => (b.id === buildingId ? { ...b, plan: nextPlan } : b)),
  }
  if (coinsCost > 0) {
    state = payCost(state, { coins: coinsCost }, "construction_cost", `Started ${target.type} stage ${plan.stage} construction`, now, idempotencyKey)
  }
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey) }
}

/**
 * Start an upgrade of a complete residential zone: attaches a
 * Building Plan for the next tier. The zone keeps its current Resident
 * capacity, tier and tax output until the new plan completes. Abandoned zones
 * may be upgraded too — the plan runs while the zone is empty and residents
 * return through the usual complaint resolution once services are restored.
 */
export function requestResidentialUpgrade(city: CityState, buildingId: string, now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const target = city.buildings.find((b) => b.id === buildingId)
  if (!target) return fail(err("not_found", "Building not found."))
  const defId = zoneTier(target)
  if (!defId || !isTierZone(target)) return fail(err("invalid_state", "That building is not a residential zone."))
  if (target.epic) return fail(err("invalid_state", "Epic Buildings are already fully upgraded."))
  if (target.plan || target.status !== "active" || target.residents === undefined) {
    return fail(err("invalid_state", "Finish the current Building Plan before upgrading."))
  }
  const zoneDef = residentialDefinition(defId)!
  const nextStage = Math.max(0, Math.floor(target.evolutionStage ?? 0)) + 1
  const nextDef = zoneDef.stages[nextStage]
  if (!nextDef) return fail(err("invalid_state", "This zone is already at the highest stage."))
  if (nextDef.unlockCondition) {
    if (!isUnlockConditionSatisfied(undefined, city, nextDef.unlockCondition, now)) {
      return fail(err("locked", `${zoneDef.name} stage ${nextStage + 1} is locked — ${unlockConditionReason(undefined, city, nextDef.unlockCondition, now) ?? "requirement not met"}.`))
    }
  } else if (city.level < nextDef.unlockLevel) {
    return fail(err("locked", `${zoneDef.name} stage ${nextStage + 1} unlocks at city level ${nextDef.unlockLevel}.`))
  }

  const state: CityState = {
    ...city,
    buildings: city.buildings.map((b) => (b.id === buildingId ? { ...b, tier: defId, plan: createBuildingPlan(defId, nextStage - 1, now) } : b)),
  }
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey) }
}

/**
 * Advance one zone through [segStart, segEnd] with constant connectivity.
 * Returns the updated zone and the unrounded Simoleon tax earned in the segment.
 */
function stepZone(zone: Building, connected: boolean, segStart: number, segEnd: number, taxMultiplier = 1): { zone: Building; tax: number; completed: boolean } {
  let z: Building = { ...zone, connected }
  let cursor = segStart
  let tax = 0
  let completed = false
  const earn = (until: number) => {
    const hours = (until - cursor) / HOUR_MS
    if (hours > 0) tax += zoneTaxPerHour(z) * taxMultiplier * hours
  }

  for (let guard = 0; guard < 64; guard++) {
    const plan = z.plan
    if (!plan) {
      earn(segEnd)
      break
    }
    let stage = plan.stages[plan.stage - 1]
    if (!stage) break
    const setStage = (next: typeof stage) => {
      stage = next
      z = { ...z, plan: { ...plan, stages: plan.stages.map((s, i) => (i === plan.stage - 1 ? next : s)) } }
    }

    // Resume a paused timer from its retained remaining time.
    if (stage.startedAt !== null && stage.endsAt === null && connected) {
      setStage({ ...stage, endsAt: cursor + Math.max(0, stage.remainingMs ?? 0), remainingMs: null })
    }
    // The timer only runs after an explicit startPlanStage action; a fully
    // delivered but unstarted stage simply waits here.
    if (stage.endsAt === null) {
      earn(segEnd)
      break
    }
    if (stage.endsAt > cursor) {
      if (!connected) {
        // Pause: retain the remaining time instead of an absolute end.
        setStage({ ...stage, endsAt: null, remainingMs: stage.endsAt - cursor })
        earn(segEnd)
        break
      }
      if (stage.endsAt > segEnd) {
        earn(segEnd)
        break
      }
    }

    // The stage timer elapsed at `finishedAt`.
    const finishedAt = Math.max(stage.endsAt, cursor)
    earn(finishedAt)
    cursor = finishedAt
    // Population grows to the completed stage's capacity; an upgrade plan never
    // reduces residents below what the zone already housed. `stageIndex` is the
    // absolute index in the definition's evolution ladder; plans written before
    // per-definition stages fall back to their position in `plan.stages`.
    const completedStage = plan.stages[plan.stage - 1]
    const completedIndex = completedStage?.stageIndex ?? plan.stage - 1
    const stageCapacity =
      completedStage?.populationCapacity ??
      residentialStage(plan.tier, completedIndex)?.populationCapacity ??
      residentialDefinition(plan.tier)?.stages.at(-1)?.populationCapacity ??
      0
    const grownResidents = Math.max(z.residents ?? 0, stageCapacity)
    const lastStageIndex = plan.stages[plan.stages.length - 1]?.stageIndex ?? plan.stages.length - 1
    const finalCapacity = residentialDefinition(plan.tier)?.stages.at(-1)?.populationCapacity ?? stageCapacity
    if (plan.stage < plan.stages.length) {
      z = {
        ...z,
        residents: grownResidents,
        evolutionStage: completedIndex,
        plan: {
          ...plan,
          stage: plan.stage + 1,
          stages: plan.stages.map((s, i) => (i === plan.stage ? { ...s, delivered: {}, startedAt: null, endsAt: null, remainingMs: null } : s)),
        },
      }
    } else {
      const { plan: _done, ...rest } = z
      z = {
        ...rest,
        status: "active",
        endsAt: null,
        tier: plan.tier,
        residents: Math.max(grownResidents, finalCapacity),
        evolutionStage: lastStageIndex,
      }
      completed = true
    }
  }
  return { zone: z, tax, completed }
}

// ---------------------------------------------------------------------------
// simulation snapshot

function buildingCenter(b: Building, def: BuildingDef): { x: number; y: number } {
  const swap = b.rotation === 1 || b.rotation === 3
  const w = swap ? def.height : def.width
  const h = swap ? def.width : def.height
  return { x: b.x + (w - 1) / 2, y: b.y + (h - 1) / 2 }
}

function distance(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

/** A building is "working" when finished and connected to the road network. */
export function isWorking(b: Building): boolean {
  return b.status === "active" && b.connected && !b.damage
}

export { computeCoverage, isOperational }
export type { Coverage }

/** Housing capacity in people at the building's current effective level. */
export function houseCapacity(b: Building, def: BuildingDef): number {
  const base = HOUSING_CAPACITY[def.id] ?? 0
  return base * Math.pow(HOUSING_UPGRADES.capacityMultiplierPerLevel, b.level - 1)
}

/** Municipal service kinds are coverage nets, not happiness bonuses. */
const MUNICIPAL_KINDS = new Set(["fire", "police", "clinic", "school", "sewage", "garbage", "transport", "control"])

function simulateBuildings(buildings: Building[]): CityStats {
  const connected = withConnectivityBuildings(buildings)
  const cov = computeCoverage(connected)
  const working = connected.filter(isWorking)
  const defs = working.map((b) => ({ b, def: defFor(b) })).filter((e): e is { b: Building; def: BuildingDef } => Boolean(e.def))

  const houses = defs.filter((e) => e.def.category === "housing" && !isTierZone(e.b))
  // Zone residents count whenever the zone is standing, not only while it is
  // "working" (connected, undamaged, active): a damaged or disconnected zone
  // still houses its people until complaints drive them out (abandoned). This
  // matches the population `settle` caches on the city and every other
  // population consumer (leaderboards, unlock gates, visit banner).
  const zoneResidents = buildings.reduce(
    (sum, b) => (defFor(b)?.category === "housing" && isTierZone(b) && !b.abandoned ? sum + (b.residents ?? 0) : sum),
    0,
  )
  // Housing capacity includes each zone's current evolution-stage capacity;
  // legacy houses are accounted for per-house below.
  const zoneCapacity = buildings.reduce((sum, b) => {
    if (!isTierZone(b)) return sum
    const defId = zoneTier(b)
    return defId ? sum + residentialStageCapacity(defId, b.evolutionStage ?? 0) : sum
  }, 0)
  // Parks / cafés / plazas give happiness; fire/police/clinic/school are coverage nets.
  const services = defs.flatMap((e) =>
    serviceEntries(e.def)
      .filter((svc) => !MUNICIPAL_KINDS.has(svc.kind))
      .map((svc) => ({ b: e.b, def: e.def, svc })),
  )

  const serviceBonusFor = (b: Building, def: BuildingDef): number => {
    const c = buildingCenter(b, def)
    let bonus = 0
    const kinds = new Set<string>()
    for (const s of services) {
      if (kinds.has(s.svc.kind)) continue
      if (distance(c, buildingCenter(s.b, s.def)) <= s.svc.radius) {
        kinds.add(s.svc.kind)
        bonus += SIMULATION.serviceHappinessPerType
      }
    }
    return Math.min(bonus, SIMULATION.serviceHappinessMax)
  }

  const pollutionFor = (b: Building, def: BuildingDef): number => {
    const f = footprintTiles(def, b.x, b.y, b.rotation)
    let penalty = 0
    for (const p of defs) {
      if (!p.def.pollution) continue
      // EA 公害範囲: per-building dirty-area rectangle centred on the
      // polluter footprint. Unsourced rectangles fall back to an
      // engineering-estimate default (max footprint side + 4 tiles).
      const pf = footprintTiles(p.def, p.b.x, p.b.y, p.b.rotation)
      const pcx = pf.reduce((s, t) => s + t.x + 0.5, 0) / pf.length
      const pcy = pf.reduce((s, t) => s + t.y + 0.5, 0) / pf.length
      const dirty = p.def.dirtyArea ?? {
        width: Math.max(p.def.width, p.def.height) + 4,
        height: Math.max(p.def.width, p.def.height) + 4,
      }
      const x0 = pcx - dirty.width / 2, x1 = pcx + dirty.width / 2
      const y0 = pcy - dirty.height / 2, y1 = pcy + dirty.height / 2
      if (!f.some((t) => t.x + 1 > x0 && t.x < x1 && t.y + 1 > y0 && t.y < y1)) continue
      penalty += p.def.pollution * SIMULATION.pollutionPenaltyPerPointNearHouse
    }
    return penalty
  }

  interface HouseRow {
    b: Building
    def: BuildingDef
    capacity: number
    happiness: number
    utilitiesServed: boolean
    occupancy: number
    population: number
    /** Tax multiplier from unserved sewage/garbage. */
    taxMultiplier: number
  }

  const housingDemandUnits = (b: Building, def: BuildingDef): number => {
    const zoneUnits = zoneServiceDemandUnits(b)
    return zoneUnits > 0 ? zoneUnits : Math.ceil(houseCapacity(b, def) / PEOPLE_PER_HOUSEHOLD)
  }
  const powerDemand = defs.reduce((sum, e) => {
    if (e.def.category === "road" || e.def.category === "park") return sum
    if (e.def.category === "housing") {
      return sum + housingDemandUnits(e.b, e.def)
    }
    return sum + (e.def.needs?.power ?? 0)
  }, 0)
  const waterDemand = defs.reduce((sum, e) => {
    if (e.def.category === "road" || e.def.category === "park") return sum
    if (e.def.category === "housing") {
      return sum + housingDemandUnits(e.b, e.def)
    }
    return sum + (e.def.needs?.water ?? 0)
  }, 0)
  const powerSupply = defs.reduce((sum, e) => sum + (e.def.provides?.power ?? 0), 0)
  const waterSupply = defs.reduce((sum, e) => sum + (e.def.provides?.water ?? 0), 0)

  const jobs = defs.reduce((sum, e) => sum + (e.def.jobs ?? 0), 0)

  // Pass 1: per-house happiness without the employment penalty (which needs
  // the population we're about to compute).
  const houseRows: HouseRow[] = houses.map((e) => {
    const capacity = houseCapacity(e.b, e.def)
    const serviceBonus = serviceBonusFor(e.b, e.def)
    const pollutionPenalty = pollutionFor(e.b, e.def)
    const noPolice = !cov.served.police.has(e.b.id)
    const penalty = unservedPenalty(cov, e.b.id)
    const happiness = Math.min(
      SIMULATION.happinessMax,
      Math.max(
        SIMULATION.happinessMin,
        SIMULATION.happinessBase +
          serviceBonus +
          specializationBonusFor(e.b, connected, "happiness") -
          pollutionPenalty -
          (noPolice ? SIMULATION.noPoliceHappinessPenalty : 0) -
          penalty.happiness,
      ),
    )
    return { b: e.b, def: e.def, capacity, happiness, utilitiesServed: true, occupancy: 0, population: 0, taxMultiplier: penalty.taxMultiplier * (1 + specializationBonusFor(e.b, connected, "taxMultiplier")) }
  })

  const prePop = houseRows.reduce((sum, h) => {
    const occ = SIMULATION.occupancyBase + (1 - SIMULATION.occupancyBase) * (h.happiness / 100)
    return sum + h.capacity * occ
  }, 0)
  const workforce = prePop * SIMULATION.workforceFraction
  const employment = workforce <= 0 ? 1 : Math.min(1, jobs / workforce)
  const employmentPenalty = SIMULATION.employmentHappinessPenalty * (1 - employment)

  // Pass 2: final per-house occupancy. Houses without power or water hold only
  // a quarter occupancy and their residents pay no taxes.
  let population = 0
  let taxPopulation = 0
  let happinessSum = 0
  let capacitySum = 0
  for (const h of houseRows) {
    const powered = cov.served.power.has(h.b.id)
    const watered = cov.served.water.has(h.b.id)
    const served = powered && watered
    const happiness = Math.max(SIMULATION.happinessMin, h.happiness - employmentPenalty)
    const occ = served
      ? SIMULATION.occupancyBase + (1 - SIMULATION.occupancyBase) * (happiness / 100)
      : SIMULATION.unservedOccupancy
    const pop = h.capacity * occ
    h.utilitiesServed = served
    h.occupancy = occ
    h.population = pop
    h.happiness = happiness
    population += pop
    if (served) taxPopulation += pop * h.taxMultiplier
    happinessSum += happiness * h.capacity
    capacitySum += h.capacity
  }

  const happiness = capacitySum > 0 ? Math.round(happinessSum / capacitySum) : SIMULATION.happinessBase
  const taxBonus = defs.reduce((sum, e) => sum + (e.def.taxBonus ?? 0), 0)
  const taxPerHour =
    taxPopulation *
    SIMULATION.taxCoinsPerPersonPerHour *
    (SIMULATION.taxHappinessFactorBase + happiness / SIMULATION.taxHappinessFactorDivisor) *
    (1 + taxBonus)

  const ratio = (served: number, demand: number) => (demand <= 0 ? 1 : Math.min(1, served / demand))
  const powerServedUnits = [...cov.served.power].reduce((sum, id) => {
    const e = defs.find((x) => x.b.id === id)
    if (!e) return sum
    return sum + (e.def.category === "housing" ? housingDemandUnits(e.b, e.def) : e.def.needs?.power ?? 0)
  }, 0)
  const waterServedUnits = [...cov.served.water].reduce((sum, id) => {
    const e = defs.find((x) => x.b.id === id)
    if (!e) return sum
    return sum + (e.def.category === "housing" ? housingDemandUnits(e.b, e.def) : e.def.needs?.water ?? 0)
  }, 0)
  const powerRatio = ratio(powerServedUnits, powerDemand)
  const waterRatio = ratio(waterServedUnits, waterDemand)

  const coverageSummary = {} as Record<NetKind, { served: number; total: number }>
  for (const k of Object.keys(cov.served) as NetKind[]) {
    const total = cov.served[k].size + cov.unserved[k].length
    coverageSummary[k] = { served: cov.served[k].size, total }
  }

  return {
    population: Math.round(population + zoneResidents),
    housingCapacity: Math.round(houseRows.reduce((sum, h) => sum + h.capacity, 0) + specializationPopulationCapacity(connected) + zoneCapacity),
    occupancy: population > 0 ? Math.round((population / Math.max(1, houseRows.reduce((s, h) => s + h.capacity, 0))) * 100) / 100 : 0,
    jobs,
    workforce: Math.round(workforce),
    employment: Math.round(employment * 100) / 100,
    powerDemand,
    powerSupply,
    waterDemand,
    waterSupply,
    powerRatio: Math.round(powerRatio * 100) / 100,
    waterRatio: Math.round(waterRatio * 100) / 100,
    utilityRatio: Math.round(Math.min(powerRatio, waterRatio) * 100) / 100,
    happiness,
    taxPerHour,
    connectedBuildings: connected.filter((b) => b.connected).length,
    totalBuildings: connected.length,
    coverage: coverageSummary,
    unservedHouses: houseRows.filter((h) => !h.utilitiesServed).length,
  }
}

export function simulate(city: CityState): CityStats {
  return simulateBuildings(city.buildings)
}

// ---------------------------------------------------------------------------
// commercial crafting (Req 4)

/** Start a craft job: deducts the recipe inputs from the Inventory. */
export function startCraftJob(city: CityState, buildingId: string, recipeId: string, now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const target = city.buildings.find((b) => b.id === buildingId)
  if (!target) return fail(err("not_found", "Building not found."))
  const cdef = ITEM_RECIPES[target.type]
  if (!cdef) return fail(err("invalid_recipe", "That building doesn't craft items."))
  if (cdef.retired) return fail(err("invalid_state", `${cdef.name} is no longer in production.`))
  const recipe = cdef.recipes.find((r) => r.id === recipeId)
  if (!recipe) return fail(err("invalid_recipe", "Unknown recipe."))
  if (target.status !== "active") return fail(err("invalid_state", "That shop isn't finished yet."))
  if (city.level < recipe.unlockLevel) return fail(err("locked", `That recipe unlocks at city level ${recipe.unlockLevel}.`))
  if ((recipe.requiredShopLevel ?? 1) > target.level) {
    return fail(err("locked", `That recipe needs a higher-star ${cdef.name}.`))
  }
  // Star upgrades raise the slot count and shorten the craft time of jobs
  // started afterwards; already-running jobs keep their stored endsAt.
  const craftStats = craftProductionStats(target)
  // Running and uncollected (ready) jobs both occupy a slot.
  if (target.jobs.length >= craftStats.slots) return fail(err("slots_full", "All job slots are busy."))

  const inputs = Object.entries(recipe.inputs) as [MaterialId, number][]
  const missingInputs: Partial<Record<string, number>> = {}
  for (const [id, qty] of inputs) {
    const short = qty - (city.inventory[id as InventoryKey] ?? 0)
    if (qty > 0 && short > 0) missingInputs[id] = short
  }
  if (Object.keys(missingInputs).length > 0) return fail({ ...err("insufficient_input", "Not enough materials for that recipe."), missingInputs })

  const recipeOutputs = themedOutputs(city, recipe.outputs ?? { [recipe.output]: recipe.outputQty })
  if (recipe.outputs) {
    // Multi-output (added) recipes must fit once the inputs have been consumed (Req 25.8).
    const consumed = inputs.reduce((n, [, q]) => n + Math.max(0, q), 0)
    const produced = Object.values(recipeOutputs).reduce((n, q) => n + Math.max(0, q ?? 0), 0)
    if (produced > storageFree(city) + consumed) return fail(err("storage_full", "Storage is full — make room first."))
  }

  let state: CityState = city
  const jobInputs: Cost = {}
  for (const [id, qty] of inputs) {
    if (qty <= 0) continue
    state = {
      ...state,
      inventory: { ...state.inventory, [id]: (state.inventory[id as InventoryKey] ?? 0) - qty },
      ledger: ledger(state, "production_input", id, -qty, `Started ${cdef.name} craft`, now, idempotencyKey),
    }
    ;(jobInputs as Record<string, number>)[id] = qty
  }
  const job: ProductionJob = {
    id: uid("job"),
    buildingId,
    recipeId: recipe.id,
    inputs: jobInputs,
    outputs: recipeOutputs,
    startedAt: now,
    endsAt: now + Math.max(1, Math.round(recipe.durationSeconds * (1 - Math.min(0.9, craftStats.timeReduction + economyModifiers(city, now).craftTime)))) * 1000,
    status: "running",
    workDone: 0,
  }
  state = {
    ...state,
    buildings: state.buildings.map((b) => (b.id === buildingId ? { ...b, activeRecipeId: recipe.id, jobs: [...b.jobs, job] } : b)),
  }
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey) }
}

/**
 * Production stats a commercial shop's star level grants to new craft jobs:
 * the highest purchased upgrade tier supplies `productionSlotCount` and
 * `productionTimeReduction` (community reference, unverified). Level 1 is
 * unstarred; upgrades[0] takes the shop to level 2, so tier index is
 * `level - 2`.
 */
export function craftProductionStats(b: Building): { slots: number; timeReduction: number } {
  const cdef = ITEM_RECIPES[b.type]
  if (!cdef) return { slots: 0, timeReduction: 0 }
  const cb = COMMERCIAL_BUILDINGS.find((c) => c.id === b.type)
  const tier = cb && b.level >= 2 ? cb.upgrades[Math.min(b.level - 2, cb.upgrades.length - 1)] : undefined
  return {
    // Purchased slots (SimCash) stack on the star-tier/base count, capped at
    // the catalogue maximum of CRAFT_SLOTS.maxSlots.
    slots: Math.min(CRAFT_SLOTS.maxSlots, Math.max(1, (tier?.productionSlotCount ?? cdef.slots) + (b.craftSlotPurchases ?? 0))),
    timeReduction: Math.min(0.9, Math.max(0, tier?.productionTimeReduction ?? 0)),
  }
}

/**
 * Buys one additional production slot for a commercial craft shop
 * (CRAFT_SLOTS.simCashPerSlot SimCash; prices are an unsourced placeholder
 * pending in-game captures).
 */
export function purchaseCraftSlot(city: CityState, buildingId: string, now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const target = city.buildings.find((b) => b.id === buildingId)
  if (!target) return fail(err("not_found", "Building not found."))
  const cdef = ITEM_RECIPES[target.type]
  if (!cdef) return fail(err("invalid_state", "That building doesn't craft items."))
  if (cdef.retired) return fail(err("invalid_state", `${cdef.name} is no longer in production.`))
  if (target.status !== "active") return fail(err("under_construction", "The shop is still under construction."))
  const stats = craftProductionStats(target)
  if (stats.slots >= CRAFT_SLOTS.maxSlots) return fail(err("limit_reached", `A shop holds at most ${CRAFT_SLOTS.maxSlots} production slots.`))
  const spent = spendCurrency(city, "cityCash", CRAFT_SLOTS.simCashPerSlot, "speedup", `Expanded ${cdef.name} production slots`, now, idempotencyKey)
  if (!spent.ok) return { ok: false, error: spent.error }
  const state: CityState = {
    ...spent.state,
    buildings: spent.state.buildings.map((b) =>
      b.id === buildingId ? { ...b, craftSlotPurchases: (b.craftSlotPurchases ?? 0) + 1 } : b,
    ),
  }
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey) }
}

/** Move a finished craft job's output into the Inventory and award job-collection XP. */
export function collectCraftJob(city: CityState, buildingId: string, jobId: string, now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const owner = city.buildings.find((b) => b.id === buildingId)
  if (!owner) return fail(err("not_found", "Building not found."))
  if (!ITEM_RECIPES[owner.type]) return fail(err("invalid_recipe", "That building doesn't craft items."))
  const job = owner.jobs.find((j) => j.id === jobId)
  if (!job) return fail(err("not_found", "Job not found."))
  if (job.status !== "ready") return fail(err("invalid_state", "That job isn't finished yet."))

  const outputs = Object.entries(job.outputs) as [StorableId, number][]
  const total = outputs.reduce((sum, [, n]) => sum + Math.max(0, n), 0)
  if (total > storageFree(city)) return fail(err("storage_full", "Storage is full — make room first."))
  let state = city
  for (const [id, qty] of outputs) {
    if (qty <= 0) continue
    const added = tryAddToInventory(state, id, qty)
    if (!added.ok) return fail(added.error)
    state = withEntry(added.state, makeEntry("production_output", id, qty, `Collected ${owner.type} craft`, now, idempotencyKey))
  }
  state = {
    ...state,
    buildings: state.buildings.map((b) => (b.id === buildingId ? { ...b, jobs: b.jobs.filter((j) => j.id !== jobId) } : b)),
  }
  const { state: xpState, events } = gainXp(state, XP_AWARDS.jobCollect, now)
  state = xpState
  for (const [id, qty] of outputs) if (qty > 0) state = bumpObjective(state, "produce_resource", qty, id)
  state = bumpObjective(state, "craft_item", total)
  state = bumpAchievement(state, "items_crafted", total)
  state = bumpEventTask(state, "craft_item", now, total)
  state = bumpEventTask(state, "collect_job", now)
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey), events }
}

/** Cancel a running craft job: refunds floor(input * cancelRefundFraction) of each input, no XP. */
export function cancelCraftJob(city: CityState, buildingId: string, jobId: string, now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const owner = city.buildings.find((b) => b.id === buildingId)
  if (!owner) return fail(err("not_found", "Building not found."))
  if (!ITEM_RECIPES[owner.type]) return fail(err("invalid_recipe", "That building doesn't craft items."))
  const job = owner.jobs.find((j) => j.id === jobId)
  if (!job) return fail(err("not_found", "Job not found."))
  if (job.status !== "running") return fail(err("invalid_state", "That job is already finished — collect it instead."))

  let state: CityState = city
  for (const [id, qty] of Object.entries(job.inputs) as [string, number][]) {
    const refund = Math.floor(qty * JOBS.cancelRefundFraction)
    if (refund <= 0) continue
    // The refund is never larger than what the start deducted, so it always fits.
    const added = tryAddToInventory(state, id as InventoryKey, refund)
    if (!added.ok) continue
    state = withEntry(added.state, makeEntry("adjustment", id as InventoryKey, refund, `Cancelled ${owner.type} craft (refund)`, now, idempotencyKey))
  }
  state = {
    ...state,
    buildings: state.buildings.map((b) => (b.id === buildingId ? { ...b, jobs: b.jobs.filter((j) => j.id !== jobId) } : b)),
  }
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey) }
}

// ---------------------------------------------------------------------------
// objectives

function utcDate(now: number): string {
  return new Date(now).toISOString().slice(0, 10)
}

function hashSeed(input: string): number {
  let hash = 2166136261
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function objectiveFromTemplate(spec: ObjectiveTemplate, id: string, random: () => number): Objective {
  return {
    id,
    kind: spec.kind,
    target: spec.target,
    description: spec.description,
    progress: 0,
    goal: spec.goal,
    rewardCoins: PROGRESSION.objectiveCoinRewardMin + Math.floor(random() * (PROGRESSION.objectiveCoinRewardMax - PROGRESSION.objectiveCoinRewardMin + 1)),
    rewardXp: PROGRESSION.xpObjectiveMin + Math.floor(random() * (PROGRESSION.xpObjectiveMax - PROGRESSION.xpObjectiveMin + 1)),
    completed: false,
    claimed: false,
  }
}

/** Templates available at a City level, falling back to all when too few are unlocked. */
function objectivePool(level: number): ObjectiveTemplate[] {
  const unlocked = OBJECTIVE_TEMPLATES.filter((t) => t.unlockLevel <= level)
  return unlocked.length >= PROGRESSION.dailyObjectiveCount ? [...unlocked] : [...OBJECTIVE_TEMPLATES]
}

function rollObjectives(now: number, seed: string, level: number = STARTING_CITY.level): Objective[] {
  const random = mulberry32(hashSeed(seed))
  const pool = objectivePool(level)
  const picked: Objective[] = []
  const date = utcDate(now)
  for (let i = 0; i < PROGRESSION.dailyObjectiveCount && pool.length; i++) {
    const index = Math.floor(random() * pool.length)
    const spec = pool.splice(index, 1)[0]
    picked.push(objectiveFromTemplate(spec, `obj-${date}-${i}`, random))
  }
  return picked
}

function ensureObjectives(state: CityState, now: number): CityState {
  const date = utcDate(now)
  if (state.objectivesDate === date && state.objectives.length > 0) return state
  return { ...state, objectives: rollObjectives(now, `${state.id}:${date}:daily`, state.level), objectivesDate: date, rerollsUsed: 0 }
}

export function bumpObjective(state: CityState, kind: ObjectiveKind, amount: number, target?: string): CityState {
  let changed = false
  const objectives = state.objectives.map((o) => {
    if (o.claimed || o.kind !== kind) return o
    if (kind === "produce_resource" && o.target !== target) return o
    const progress = o.progress + amount
    const completed = progress >= o.goal
    if (progress === o.progress && completed === o.completed) return o
    changed = true
    return { ...o, progress, completed }
  })
  return changed ? { ...state, objectives } : state
}

// ---------------------------------------------------------------------------
// xp / levels

export function gainXp(state: CityState, amount: number, now: number): { state: CityState; events: GameEvent[] } {
  if (amount <= 0) return { state, events: [] }
  let { xp, level } = state
  xp += amount
  const events: GameEvent[] = []
  // At MAX_LEVEL XP is still recorded but the level never rises.
  while (level < MAX_LEVEL && xp >= xpNeededForLevel(level)) {
    xp -= xpNeededForLevel(level)
    level += 1
    const unlocked = BUILDINGS.filter((b) => b.unlockLevel === level && !b.fixed).map((b) => b.id)
    events.push({ type: "level_up", level, unlocked })
  }
  if (!events.length) return { state: { ...state, xp }, events }
  let next: CityState = { ...state, xp, level }
  for (const e of events) {
    const reason = `Reached level ${e.level}`
    next = addCurrency(next, "simoleons", LEVEL_REWARD.simoleons, reason, now).state
    next = addCurrency(next, "cityCash", LEVEL_REWARD.cityCash, reason, now).state
  }
  return { state: next, events }
}

// ---------------------------------------------------------------------------
// cost helpers

function canAfford(state: CityState, cost: Cost): boolean {
  if ((cost.coins ?? 0) > state.simoleons) return false
  for (const r of RESOURCES) {
    const need = cost[r] ?? 0
    if (need > 0 && state.inventory[r] < need) return false
  }
  return true
}

function payCost(state: CityState, cost: Cost, kind: LedgerEntry["kind"], reason: string, at: number, idempotencyKey?: string): CityState {
  const simoleons = state.simoleons - (cost.coins ?? 0)
  const inventory: Inventory = { ...state.inventory }
  for (const r of RESOURCES) inventory[r] -= cost[r] ?? 0
  let ledgerEntries = [...state.ledger, { ...makeEntry(kind, "simoleons", -(cost.coins ?? 0), reason, at, idempotencyKey), balance: simoleons }].slice(-LEDGER_LIMIT)
  for (const r of RESOURCES) {
    const amount = cost[r] ?? 0
    if (amount > 0) ledgerEntries = [...ledgerEntries, makeEntry(kind, r, -amount, reason, at, idempotencyKey)].slice(-LEDGER_LIMIT)
  }
  return { ...state, simoleons, inventory, ledger: ledgerEntries }
}

function grantResources(state: CityState, outputs: Partial<Record<Exclude<ResourceId, "coins">, number>>, kind: LedgerEntry["kind"], reason: string, at: number, idempotencyKey?: string): { state: CityState; granted: number } {
  let next = state
  let granted = 0
  for (const r of RESOURCES) {
    const amount = Math.floor(outputs[r] ?? 0)
    const take = Math.min(amount, storageFree(next))
    if (take <= 0) continue
    const added = tryAddToInventory(next, r, take)
    if (!added.ok) continue
    next = withEntry(added.state, makeEntry(kind, r, take, reason, at, idempotencyKey))
    granted += take
  }
  return { state: next, granted }
}

// ---------------------------------------------------------------------------
// initial city

export function createInitialCity(id: string, now = Date.now()): CityState {
  // Blank canvas except for the City Hall, pre-placed in the middle of the grid.
  const hallDef = BUILDING_BY_ID.get(CITY_HALL_ID)!
  const hall: Building = {
    id: uid("b"),
    type: CITY_HALL_ID,
    x: Math.floor((GRID.width - hallDef.width) / 2),
    y: Math.floor((GRID.height - hallDef.height) / 2),
    rotation: 0,
    level: 1,
    status: "active",
    endsAt: null,
    buffer: 0,
    connected: false,
    jobs: [],
  }
  const buildings: Building[] = [hall]

  let state: CityState = {
    id,
    level: STARTING_CITY.level,
    xp: 0,
    simoleons: CURRENCY.startingSimoleons,
    cityCash: CURRENCY.startingCityCash,
    inventory: { timber: STARTING_CITY.resources.timber, stone: STARTING_CITY.resources.stone, planks: STARTING_CITY.resources.planks, bricks: 0, food: 0, metal: 0, goods: 0 },
    warehouseCapacity: STORAGE.startingCapacity,
    buildings,
    pendingTaxes: 0,
    lastSettledAt: now,
    objectives: [],
    objectivesDate: "",
    rerollsUsed: 0,
    ledger: [],
    idempotencyKeys: [],
    schemaVersion: CITY_SCHEMA_VERSION,
    specialItems: Object.fromEntries(SPECIAL_ITEM_IDS.map((id) => [id, 0])) as Record<SpecialItemId, number>,
    unlockedPlots: PLOTS.filter((p) => p.startsUnlocked).map((p) => p.id),
    tradeListings: [],
    tradeReturnQueue: {},
    globalOffers: [],
    globalOffersRefreshedAt: 0,
    achievements: {},
    event: null,
    lastEventEndedAt: 0,
    population: 0,
    // New cities start on manual production, so the one-time auto-run migration
    // must not later reinterpret a deliberate auto-run choice as a legacy default.
    manualProductionMigratedAt: now,
  }
  state = withConnectivity(state)
  state = ensureObjectives(state, now)
  return state
}

// ---------------------------------------------------------------------------
// settle — the only place time passes

function buildingStateAt(building: Building, at: number): Building {
  if (building.plan) return building
  if (building.pendingLevel !== undefined && building.endsAt !== null && building.endsAt <= at) {
    const { pendingLevel, ...rest } = building
    return { ...rest, level: pendingLevel, endsAt: null }
  }
  if (building.status === "under_construction" && building.endsAt === null) return { ...building, status: "active" }
  if (building.status === "under_construction" && building.endsAt !== null && building.endsAt <= at) {
    return { ...building, status: "active", endsAt: null }
  }
  return building
}

function connectedBuildingsAt(buildings: Building[], at: number): Building[] {
  return withConnectivityBuildings(buildings.map((b) => buildingStateAt(b, at)))
}

// ---------------------------------------------------------------------------
// settle helpers — warehouse, shop sales, factory auto-run

/** Coin buffer cap for shops (resource buffers use produces.bufferSize). */
const SHOP_BUFFER_CAP = 2000

/** Max event-loop iterations per building per segment (safety bound). */
const MAX_JOB_EVENTS = 500

function warehouseCapFor(buildings: Building[]): number {
  let cap: number = STORAGE.startingCapacity
  for (const b of buildings) {
    if (b.status !== "active" || !b.connected) continue
    cap += defFor(b)?.storageCapacity ?? 0
  }
  return cap
}

function buildingCenterOf(b: Building, def: BuildingDef): { x: number; y: number } {
  return buildingCenter(b, def)
}

/** Residents (people) living in houses within `radius` cells of `center`. */
function residentsNear(
  center: { x: number; y: number },
  radius: number,
  buildings: Building[],
  occupancy: number,
): number {
  let people = 0
  for (const b of buildings) {
    const def = defFor(b)
    if (!def || def.category !== "housing" || !isWorking(b)) continue
    if (distance(center, buildingCenterOf(b, def)) > radius) continue
    // Plan-driven zones house a concrete resident count; legacy houses use capacity × occupancy.
    people += isTierZone(b) ? (b.abandoned ? 0 : (b.residents ?? 0)) : houseCapacity(b, def) * occupancy
  }
  return people
}

/**
 * Shops sell warehouse stock to residents living nearby. Demand is
 * per-capita consumption × residents in range, capped by maxPerHour and by
 * whatever the warehouse actually holds. Proceeds accumulate in the shop's
 * coin buffer for manual collection.
 */
function settleShopSales(
  b: Building,
  def: BuildingDef,
  segmentBuildings: Building[],
  occupancy: number,
  hours: number,
  inventory: Inventory,
  bufferDelta: Map<string, number>,
  soldTotals: Partial<Record<Exclude<ResourceId, "coins">, number>>,
): void {
  const sells = def.sells
  if (!sells) return
  const customers = residentsNear(buildingCenterOf(b, def), sells.customerRadius, segmentBuildings, occupancy)
  if (customers <= 0) return

  const wants = sells.resources.map((r) => ({
    r,
    want: customers * (sells.consumptionPerHour[r] ?? 0) * hours,
  }))
  const totalWant = wants.reduce((s, w) => s + w.want, 0)
  if (totalWant <= 0) return
  const scale = Math.min(1, (sells.maxPerHour * hours) / totalWant)

  let coins = 0
  for (const { r, want } of wants) {
    const amount = Math.min(want * scale, Math.max(0, inventory[r]))
    if (amount <= 0) continue
    inventory[r] -= amount
    coins += amount * sells.pricePerUnit
    soldTotals[r] = (soldTotals[r] ?? 0) + amount
  }
  if (coins > 0) bufferDelta.set(b.id, (bufferDelta.get(b.id) ?? 0) + coins)
}

function canAffordInputs(inventory: Inventory, inputs: Cost): boolean {
  for (const r of RESOURCES) {
    if ((inputs[r] ?? 0) > inventory[r]) return false
  }
  return true
}

function deductInputs(inventory: Inventory, inputs: Cost, entries: LedgerEntry[], at: number, def: BuildingDef): void {
  for (const r of RESOURCES) {
    const amount = inputs[r] ?? 0
    if (amount <= 0) continue
    inventory[r] -= amount
    entries.push(makeEntry("production_input", r, -amount, `Auto-ran ${def.name} job`, at))
  }
}

/**
 * Deliver a finished job's outputs straight into the warehouse.
 * All-or-nothing per job: if any output won't fit, the job stalls as "ready".
 */
function deliverOutputs(
  job: ProductionJob,
  def: BuildingDef,
  inventory: Inventory,
  warehouseCap: number,
  entries: LedgerEntry[],
  at: number,
  deliveredTotals: Partial<Record<Exclude<ResourceId, "coins">, number>>,
): boolean {
  const total = (Object.values(job.outputs) as number[]).reduce((sum, n) => sum + Math.max(0, n), 0)
  if (!fitsStorage(inventory, warehouseCap, total)) return false
  for (const [r, amount] of Object.entries(job.outputs) as [Exclude<ResourceId, "coins">, number][]) {
    if (amount <= 0) continue
    inventory[r] += amount
    deliveredTotals[r] = (deliveredTotals[r] ?? 0) + amount
    entries.push(makeEntry("production_output", r, amount, `Auto-delivered ${def.name} output`, at))
  }
  return true
}

/**
 * Advance one recipe building through a settle segment. Auto-run factories
 * deliver outputs to the warehouse and immediately restart when inputs are
 * available; manual buildings just accrue work (marked ready by the caller).
 */
function advanceBuildingJobs(
  b: Building,
  def: BuildingDef,
  segmentStart: number,
  segmentEnd: number,
  inventory: Inventory,
  warehouseCap: number,
  entries: LedgerEntry[],
  jobWork: Map<string, { work: number; durationMs: number }>,
  jobsByBuilding: Map<string, ProductionJob[]>,
  deliveredTotals: Partial<Record<Exclude<ResourceId, "coins">, number>>,
  satelliteTheme?: string,
): void {
  const recipe = def.recipe
  if (!recipe) return
  const autoRun = b.autoRun ?? def.autoRun ?? false
  const jobs = jobsByBuilding.get(b.id)
  if (!jobs) return
  const durationMs = recipe.durationSeconds * 1000

  if (!autoRun) {
    // Manual mode: accrue work at full speed for the whole segment.
    for (const job of jobs) {
      if (job.status !== "running") continue
      const progress = jobWork.get(job.id)
      if (!progress) continue
      const left = Math.max(0, progress.durationMs - progress.work)
      progress.work += Math.min(left, segmentEnd - segmentStart)
    }
    return
  }

  // Retry delivery for jobs that stalled on a full warehouse.
  for (let i = jobs.length - 1; i >= 0; i--) {
    const job = jobs[i]
    if (job.status !== "ready") continue
    if (deliverOutputs(job, def, inventory, warehouseCap, entries, segmentStart, deliveredTotals)) {
      jobs.splice(i, 1)
      jobWork.delete(job.id)
    }
  }

  // Event loop: refill slots, complete jobs at their finish time, deliver.
  let cursor = segmentStart
  for (let guard = 0; guard < MAX_JOB_EVENTS; guard++) {
    // Refill free slots while inputs are in the warehouse.
    for (;;) {
      const runningCount = jobs.filter((j) => j.status === "running").length
      if (runningCount >= recipe.jobSlots || !canAffordInputs(inventory, recipe.inputs)) break
      deductInputs(inventory, recipe.inputs, entries, cursor, def)
      const job: ProductionJob = {
        id: uid("job"),
        buildingId: b.id,
        inputs: { ...recipe.inputs },
        outputs: themedOutputs({ satelliteTheme }, { ...recipe.outputs }),
        startedAt: cursor,
        endsAt: cursor + durationMs,
        status: "running",
        workDone: 0,
      }
      jobs.push(job)
      jobWork.set(job.id, { work: 0, durationMs })
    }

    const running = jobs.filter((j) => j.status === "running")
    if (!running.length) break

    let earliest = Infinity
    for (const job of running) {
      const p = jobWork.get(job.id)
      if (!p) continue
      earliest = Math.min(earliest, cursor + Math.max(0, p.durationMs - p.work))
    }
    if (earliest === Infinity) break

    if (earliest > segmentEnd) {
      const dt = segmentEnd - cursor
      for (const job of running) {
        const p = jobWork.get(job.id)
        if (p) p.work += dt
      }
      cursor = segmentEnd
      break
    }

    const dt = earliest - cursor
    for (const job of running) {
      const p = jobWork.get(job.id)
      if (p) p.work += dt
    }
    cursor = earliest

    // Complete every job whose work is done at this instant.
    for (let i = jobs.length - 1; i >= 0; i--) {
      const job = jobs[i]
      if (job.status !== "running") continue
      const p = jobWork.get(job.id)
      if (!p || p.work < p.durationMs) continue
      jobWork.delete(job.id)
      if (deliverOutputs(job, def, inventory, warehouseCap, entries, cursor, deliveredTotals)) {
        jobs.splice(i, 1)
      } else {
        jobs[i] = { ...job, status: "ready" as const, workDone: p.durationMs }
      }
    }
  }
}

function objectiveCompletionEvents(before: CityState, after: CityState): GameEvent[] {
  const prior = new Map(before.objectives.map((o) => [o.id, o.completed]))
  return after.objectives
    .filter((o) => o.completed && !o.claimed && prior.get(o.id) === false)
    .map((o) => ({ type: "objective_complete" as const, objectiveId: o.id }))
}

/**
 * Suspend (or resume) every complete maintained building according to whether
 * the Simoleon balance covers its hourly maintenance cost (Req 6.11, 6.12).
 */
function syncSuspension(buildings: Building[], balance: number): Building[] {
  let changed = false
  const next = buildings.map((b) => {
    const cost = maintenancePerHourFor(b.type)
    if (cost <= 0 || b.status !== "active") return b
    const shouldSuspend = balance < cost
    if (shouldSuspend && !b.suspended) { changed = true; return { ...b, suspended: true } }
    if (!shouldSuspend && b.suspended) { changed = true; return { ...b, suspended: false } }
    return b
  })
  return changed ? next : buildings
}

/**
 * Deduct hourly maintenance for every connected, complete service/utility
 * building (one Ledger entry per deduction). A building whose cost exceeds the
 * balance is suspended and charged nothing (Req 6.10, 6.11).
 */
function settleMaintenance(state: CityState, prev: CityState, now: number, windowMs: number): CityState {
  if (windowMs <= 0) return state
  const total = (prev.maintenanceCarryMs ?? 0) + windowMs
  const fullHours = Math.floor(total / HOUR_MS)
  let next: CityState = { ...state, maintenanceCarryMs: total - fullHours * HOUR_MS }
  const prevById = new Map(prev.buildings.map((b) => [b.id, b]))
  const maintained = next.buildings
    .filter((b) => b.status === "active" && b.connected && maintenancePerHourFor(b.type) > 0)
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  const suspended = new Set<string>()
  const paidHours = (b: Building): number => {
    const before = prevById.get(b.id)
    if (before?.status === "under_construction" && before.endsAt !== null) {
      return Math.max(0, Math.min(fullHours, Math.floor((now - before.endsAt) / HOUR_MS)))
    }
    return fullHours
  }
  const maintenanceCut = economyModifiers(prev, now).maintenance
  const hoursFor = new Map(maintained.map((b) => [b.id, paidHours(b)]))
  for (let hour = 1; hour <= fullHours; hour++) {
    for (const b of maintained) {
      if (suspended.has(b.id) || hour <= fullHours - (hoursFor.get(b.id) ?? 0)) continue
      const cost = Math.max(1, Math.round(maintenancePerHourFor(b.type) * (1 - maintenanceCut)))
      const spent = spendCurrency(next, "simoleons", cost, "maintenance", `${defFor(b)?.name ?? b.type} maintenance`, now)
      if (spent.ok) next = spent.state
      else suspended.add(b.id)
    }
  }
  const balance = next.simoleons
  const flagged = next.buildings.map((b) => {
    const cost = maintenancePerHourFor(b.type)
    if (cost <= 0 || b.status !== "active") return b
    const shouldSuspend = suspended.has(b.id) || balance < cost
    if (shouldSuspend && !b.suspended) return { ...b, suspended: true }
    if (!shouldSuspend && b.suspended) return { ...b, suspended: false }
    return b
  })
  return { ...next, buildings: flagged }
}

export function settle(city: CityState, now: number): { state: CityState; events: GameEvent[]; traffic: TrafficState } {
  const events: GameEvent[] = []
  const capMs = SIMULATION.settleCapHours * HOUR_MS
  const settleStart = Math.max(city.lastSettledAt, now - capMs)
  const windowMs = Math.max(0, now - settleStart)
  const eco = economyModifiers(city, now)

  // 1. finish construction / upgrades that are due by `now`.
  let buildings = city.buildings.map((b) => {
    if (b.endsAt === null || b.endsAt > now) return b
    if (b.pendingLevel !== undefined) {
      events.push({ type: "construction_complete", buildingId: b.id })
      const { pendingLevel, ...rest } = b
      return { ...rest, level: pendingLevel, endsAt: null }
    }
    if (b.status === "under_construction") {
      events.push({ type: "construction_complete", buildingId: b.id })
      return { ...b, status: "active" as const, endsAt: null }
    }
    return { ...b, endsAt: null }
  })

  buildings = syncSuspension(buildings, city.simoleons)
  const simBuildings = syncSuspension(city.buildings, city.simoleons)

  const bufferDelta = new Map<string, number>()
  const deliveredTotals: Partial<Record<Exclude<ResourceId, "coins">, number>> = {}
  const soldTotals: Partial<Record<Exclude<ResourceId, "coins">, number>> = {}
  // (The resident-sales accumulator was removed with the supply-data
  // correction: commercial outputs sell via Depot/GTHQ/deals/shipments.)
  let taxAccrual = 0
  let inventory: Inventory = { ...city.inventory }
  const ledgerEntries: LedgerEntry[] = []

  // Job simulation state, keyed by job id. Job objects themselves are only
  // replaced (never mutated) so the input city stays untouched.
  const jobWork = new Map<string, { work: number; durationMs: number }>()
  const jobsByBuilding = new Map<string, ProductionJob[]>()
  for (const b of city.buildings) {
    jobsByBuilding.set(b.id, [...b.jobs])
    const def = defFor(b)
    // Raw_Factory and craft jobs carry their own (upgrade-adjusted) duration.
    const isFactory = FACTORY_RECIPES[b.type] !== undefined || ITEM_RECIPES[b.type] !== undefined
    if (!def?.recipe && !isFactory) continue
    for (const job of b.jobs) {
      if (job.status !== "running") continue
      // Raw_Factory jobs carry their own (upgrade-adjusted) duration.
      const durationMs = isFactory ? Math.max(1, job.endsAt - job.startedAt) : def!.recipe!.durationSeconds * 1000
      let work = job.workDone
      if (work === undefined) {
        const total = Math.max(1, job.endsAt - job.startedAt || durationMs)
        const beforeWindow = Math.min(Math.max(0, settleStart - job.startedAt), total)
        work = durationMs * Math.min(1, beforeWindow / total)
      }
      jobWork.set(job.id, { work, durationMs })
    }
  }

  // Residential zones driven by Building Plans advance in their own pass.
  const zones = new Map<string, Building>()
  // Only the part of the offline gap within the abandonment limit counts toward the grace period (Req 9.6).
  const offlineGapMs = Math.max(0, now - city.lastSettledAt)
  for (const b of city.buildings) if (isTierZone(b)) zones.set(b.id, capOfflineComplaintAge(b, offlineGapMs))
  let zoneTaxRaw = 0
  // Latest per-segment traffic snapshot (derived, not persisted; Req 10.1).
  let traffic: TrafficState = { load: {}, congested: {} }
  /** Segment buildings with the live zone state (abandonment, residents) laid over them. */
  const overlayZones = (list: Building[]): Building[] =>
    zones.size === 0
      ? list
      : list.map((b) => {
          const z = zones.get(b.id)
          return z ? { ...b, residents: z.residents, abandoned: z.abandoned } : b
        })
  const stepZones = (segmentBuildings: Building[], segStart: number, segEnd: number, cov: Coverage, segTraffic: TrafficState) => {
    const connectedIds = new Set(segmentBuildings.filter((x) => x.connected).map((x) => x.id))
    for (const [id, zone] of zones) {
      const connected = connectedIds.has(id)
      // Needs are evaluated once per settle step, against the segment's coverage and traffic.
      let current: Building = { ...zone, connected }
      if (connected && isCompleteZone(current)) {
        current = reconcileComplaints(current, evaluateNeeds(current, cov, segTraffic, segmentBuildings), segStart)
      }
      const taxMultiplier =
        unservedPenalty(cov, id).taxMultiplier * happyMultiplier(current) * (1 + specializationBonusFor(current, segmentBuildings, "taxMultiplier"))
      const step = stepZone(current, connected, segStart, segEnd, taxMultiplier)
      const next = connected ? applyAbandonment(step.zone, segEnd) : step.zone
      zones.set(id, next)
      zoneTaxRaw += step.tax
      if (step.completed) events.push({ type: "construction_complete", buildingId: id })
    }
  }
  if (windowMs <= 0 && zones.size > 0) {
    const segmentBuildings = overlayZones(connectedBuildingsAt(simBuildings, now))
    const segTraffic = computeTraffic(segmentBuildings, simulateBuildings(segmentBuildings).population)
    stepZones(segmentBuildings, now, now, computeCoverage(segmentBuildings), segTraffic)
  }

  if (windowMs > 0) {
    const boundaries = new Set<number>([settleStart, now])
    for (const b of city.buildings) {
      if (b.endsAt !== null && b.endsAt > settleStart && b.endsAt < now) boundaries.add(b.endsAt)
    }
    const times = [...boundaries].sort((a, b) => a - b)

    for (let i = 0; i < times.length - 1; i++) {
      const segmentStart = times[i]
      const segmentEnd = times[i + 1]
      if (segmentEnd <= segmentStart) continue
      const hours = (segmentEnd - segmentStart) / HOUR_MS
      const segmentBuildings = overlayZones(connectedBuildingsAt(simBuildings, segmentStart))
      const cov = computeCoverage(segmentBuildings)
      const stats = simulateBuildings(segmentBuildings)
      traffic = computeTraffic(segmentBuildings, stats.population)
      taxAccrual += stats.taxPerHour * hours
      stepZones(segmentBuildings, segmentStart, segmentEnd, cov, traffic)
      const warehouseCap = Math.max(0, warehouseCapFor(segmentBuildings) - omegaUnitsHeld(city))

      for (const b of segmentBuildings) {
        const def = defFor(b)
        if (!def) continue
        if (!isOperational(b, def, cov)) continue

        if (def.produces) {
          bufferDelta.set(b.id, (bufferDelta.get(b.id) ?? 0) + def.produces.perHour * hours)
        }
        if (def.sells) {
          settleShopSales(b, def, segmentBuildings, stats.occupancy, hours, inventory, bufferDelta, soldTotals)
        }
        // NOTE (supply-data correction): the invented radius-based resident
        // sale accrual for crafted items was removed. Commercial outputs are
        // collected into City Storage and sold through Trade Depot listings,
        // Global Trade HQ offers, Citizen Deal bubbles and cargo shipments.
        if (FACTORY_RECIPES[b.type] || ITEM_RECIPES[b.type]) {
          // Raw_Factory and craft jobs need no inputs: they accrue work and wait in the output queue.
          for (const job of jobsByBuilding.get(b.id) ?? []) {
            if (job.status !== "running") continue
            const progress = jobWork.get(job.id)
            if (!progress) continue
            const elapsed = Math.max(0, segmentEnd - Math.max(segmentStart, job.startedAt))
            progress.work += Math.min(Math.max(0, progress.durationMs - progress.work), elapsed)
          }
        } else if (def.recipe) {
          advanceBuildingJobs(b, def, segmentStart, segmentEnd, inventory, warehouseCap, ledgerEntries, jobWork, jobsByBuilding, deliveredTotals, city.satelliteTheme)
        }
      }
    }
  }

  buildings = buildings.map((b) => {
    const gain = bufferDelta.get(b.id)
    const def = defFor(b)
    const jobs = jobsByBuilding.get(b.id)
    let next = b
    if (gain && (def?.produces || def?.sells)) {
      const cap = def.produces?.bufferSize ?? SHOP_BUFFER_CAP
      next = { ...next, buffer: Math.min(cap, next.buffer + gain) }
    }
    if (jobs) next = { ...next, jobs }
    return next
  })

  // Write accrued work back onto still-running jobs; finished manual jobs
  // become "ready". Auto-run buildings already delivered what they could.
  buildings = buildings.map((b) => {
    const jobs = jobsByBuilding.get(b.id)
    if (!jobs?.length) return b
    let changed = false
    const nextJobs = jobs.map((job) => {
      if (job.status !== "running") return job
      const progress = jobWork.get(job.id)
      if (!progress) return job
      const work = Math.min(progress.durationMs, progress.work)
      if (work >= progress.durationMs) {
        changed = true
        events.push({ type: "job_ready", buildingId: b.id })
        return { ...job, status: "ready" as const, workDone: progress.durationMs }
      }
      if (job.workDone === work) return job
      changed = true
      return { ...job, workDone: work }
    })
    return changed || nextJobs.some((j, idx) => j !== jobs[idx]) ? { ...b, jobs: nextJobs } : b
  })

  // Residential plan expiry / material re-roll is disabled while
  // RESIDENTIAL_PLAN_TTL_MS is null (unverified); no refresh block runs until
  // a measured TTL and reroll rule are captured in-game.
  void RESIDENTIAL_PLAN_TTL_MS

  if (zones.size > 0) {
    buildings = buildings.map((b) => {
      const z = zones.get(b.id)
      if (!z) return b
      const { plan: _plan, abandoned: _abandoned, complaints: _complaints, ...rest } = b
      return {
        ...rest,
        status: z.status,
        endsAt: z.endsAt,
        residents: z.residents,
        tier: z.tier,
        evolutionStage: z.evolutionStage,
        ...(z.plan ? { plan: z.plan } : {}),
        ...(z.abandoned ? { abandoned: true } : {}),
        ...(z.complaints ? { complaints: z.complaints } : {}),
      }
    })
  }

  let state: CityState = {
    ...city,
    buildings,
    inventory,
    ledger: [...city.ledger, ...ledgerEntries].slice(-LEDGER_LIMIT),
    lastSettledAt: Math.max(city.lastSettledAt, now),
  }
  // Temp_Storage expires at `until` (gap-closure Req 12.7).
  if (state.tempStorage && now >= state.tempStorage.until) {
    const { tempStorage: _expired, ...rest } = state
    state = rest as CityState
  }
  state = withConnectivity(state)
  // Persist the Meteorology Center unlock once one stands finished, so a center placed before
  // the flag existed — or one whose placement predates this rule — still unlocks time control
  // permanently, even after the building is stored or demolished (Req 15.3).
  if (!state.timeControlUnlocked && buildings.some((b) => b.type === "meteorology_center" && b.status === "active")) {
    state = { ...state, timeControlUnlocked: true }
  }
  state = settleOmegaSlots(state, now)
  state = settleMaintenance(state, city, now, windowMs)
  state = settleTrade(state, settleStart, now)
  state = applyScheduledDisasters(state, now)
  state = settleServiceEvents(state, now)
  state = settleEpic(state, now)

  if (windowMs > 0) {
    const stats = simulate(state)
    const residentialRate = state.buildings.reduce((sum, b) => sum + zoneTaxPerHour(b), 0)
    const taxMult = 1 + eco.tax
    const cap = (stats.taxPerHour + residentialRate) * SIMULATION.pendingTaxesCapHours * taxMult
    // Residential tax is whole Simoleons; the fractional part carries to the next settle.
    const exact = (city.taxCarry ?? 0) + zoneTaxRaw * taxMult
    const whole = Math.floor(exact)
    state = { ...state, taxCarry: exact - whole, pendingTaxes: Math.min(cap, state.pendingTaxes + taxAccrual * taxMult + whole) }
  }

  state = ensureObjectives(state, now)
  state = settleEvents(state, now)
  // Factory auto-deliveries and shop sales count toward collection objectives.
  for (const [r, amount] of Object.entries(deliveredTotals)) {
    if (amount > 0) state = bumpObjective(state, "produce_resource", amount, r)
  }
  for (const [r, amount] of Object.entries(soldTotals)) {
    if (amount <= 0) continue
    state = bumpObjective(state, "produce_resource", amount, r)
    if (r === "goods") state = bumpObjective(state, "collect_goods", amount)
  }
  const stats = simulate(state)
  // `simulate` already counts residents of every non-abandoned zone (Req 9.7, 9.8),
  // so the cached population is simply the simulated one.
  state = { ...state, population: stats.population }
  state = raiseAchievementMetric(state, "population", state.population)
  state = {
    ...state,
    objectives: state.objectives.map((o) => {
      if (o.kind !== "reach_population" || o.claimed) return o
      const progress = Math.min(stats.population, o.goal)
      const completed = progress >= o.goal
      return progress === o.progress && completed === o.completed ? o : { ...o, progress, completed }
    }),
  }
  events.push(...objectiveCompletionEvents(city, state))

  return { state, events, traffic }
}

// ---------------------------------------------------------------------------
// placement validator + action

export interface PlaceRequest {
  type: string
  x: number
  y: number
  rotation?: Building["rotation"]
}

/** Roads are 2 cells wide — snap placement to even coordinates. */
export function snapRequest(req: PlaceRequest): PlaceRequest {
  const def = BUILDING_BY_ID.get(req.type)
  if (!def || def.category !== "road") return req
  const even = (n: number) => n - (((n % 2) + 2) % 2)
  return { ...req, x: even(req.x), y: even(req.y) }
}

export function validatePlacement(
  city: CityState,
  req: PlaceRequest,
  /** Design_Challenge buildings granted to the account. When given, ungranted designReward buildings are rejected (Req 14.5, 14.6). */
  grantedDesignBuildings?: ReadonlySet<string>,
  /** Clock used for the Festival_Season window of seasonal buildings (Req 13.12). */
  now: number = Date.now(),
): PlacementError | null {
  req = snapRequest(req)
  const def = BUILDING_BY_ID.get(req.type)
  if (!def) return err("not_found", "Unknown building type.")
  if (def.fixed) return err("locked", `${def.name} is part of your starting city.`)
  if (def.seasonal) {
    const seasonProblem = seasonalPlacementError(def, now)
    if (seasonProblem) return seasonProblem
  }
  if (def.designReward && grantedDesignBuildings && !grantedDesignBuildings.has(def.id)) {
    return err("locked", `${def.name} has not been unlocked from the Design Challenge reward track.`)
  }
  if (req.type === CITY_HALL_ID && city.buildings.some((b) => b.type === CITY_HALL_ID)) {
    return err("occupied", "Your city already has a City Hall.")
  }
  // Vu Tower (gap-closure Req 7.4, 7.5): population gate, then one per city.
  if (def.unlockPopulation !== undefined && city.population < def.unlockPopulation) {
    return err(
      "locked",
      `${def.name} unlocks at population ${def.unlockPopulation} (current ${Math.floor(city.population)}).`,
    )
  }
  if (req.type === VU_TOWER.buildingId && city.buildings.some((b) => b.type === VU_TOWER.buildingId)) {
    return err("occupied", "Your city already has a Vu Tower.")
  }
  if (
    def.maxPerCity !== undefined &&
    city.buildings.filter((b) => b.type === def.id).length >= def.maxPerCity
  ) {
    return err("occupied", `Your city already has the maximum number of ${def.name} (${def.maxPerCity}).`)
  }
  // Tiered factory rules (supply-data pack): a Capital City hosts only
  // capital factories and a Satellite_City only its own region's factories,
  // and FACTORY_COUNT_BY_LEVEL caps how many a city may hold. Shared by the
  // client placement preview and the server action path.
  const factorySpec = FACTORY_BUILDINGS.find((f) => f.id === def.id)
  if (factorySpec) {
    const cityRegion = city.satelliteTheme ?? "capital"
    if (factorySpec.regionId !== cityRegion) {
      return err("locked", `${def.name} is not available in this city.`)
    }
    const band = [...FACTORY_COUNT_BY_LEVEL].reverse().find((b) => city.level >= b.cityLevel)
    const maxFactories = band?.maxFactories ?? FACTORY_COUNT_BY_LEVEL[0].maxFactories
    const regionFactoryIds = new Set(FACTORY_BUILDINGS.filter((f) => f.regionId === cityRegion).map((f) => f.id))
    const placed = city.buildings.filter((b) => regionFactoryIds.has(b.type)).length
    if (placed >= maxFactories) {
      return err("occupied", `Your city already has the maximum number of factories (${maxFactories}).`)
    }
  }
  // Manor: one placeable building per Manor bought with SimCash, and only once the Manor is
  // unlocked (level + completed Vu Tower — the same gate performMaxisManorAction applies).
  if (req.type === MAXIS_MANOR_BUILDING_ID) {
    const owned = city.maxisManor?.level ?? 0
    const placed = city.buildings.filter((b) => b.type === MAXIS_MANOR_BUILDING_ID).length
    if (placed >= owned) {
      return err("locked", "Buy a Manor with SimCash before placing it.")
    }
    const manorUnlocked =
      city.level >= MAXIS_MANOR_UNLOCK_LEVEL &&
      city.buildings.some((b) => b.type === MAXIS_MANOR_REQUIRED_BUILDING && b.status === "active")
    if (!manorUnlocked) {
      return err("locked", `Manor is locked. Requires level ${MAXIS_MANOR_UNLOCK_LEVEL} and a completed Vu Tower.`)
    }
  }
  const specProblem = validateSpecializationPlacement(city, def.id)
  if (specProblem) return specProblem
  if (city.level < def.unlockLevel) return err("locked", `${def.name} unlocks at city level ${def.unlockLevel}.`)
  // Structured unlock requirement (Airport deliveries, region ownership,
  // completed buildings, event/Pass rewards). Account-scoped conditions are
  // evaluated without the account record here; the server layer re-checks
  // them with the account when it dispatches the action.
  if (def.unlockCondition && !isUnlockConditionSatisfied(undefined, city, def.unlockCondition, now)) {
    return err("locked", `${def.name} is locked — ${unlockConditionReason(undefined, city, def.unlockCondition, now) ?? "requirement not met"}.`)
  }

  const rotation = req.rotation ?? 0
  const tiles = footprintTiles(def, req.x, req.y, rotation)
  if (!footprintInBounds(tiles)) {
    return err("out_of_bounds", "That footprint hangs off the buildable area.")
  }
  if (touchesLockedPlot(city, tiles)) return err("locked", "That land is locked — expand to a new plot first.")
  const occupied = occupiedTiles(city.buildings)
  if (tiles.some((t) => occupied.has(key(t.x, t.y)))) return err("occupied", "Part of that footprint is already occupied.")
  if (!canAfford(city, def.cost)) return err("unaffordable", "You can't afford that yet.")

  // The City Hall seeds the network itself, so it doesn't need to touch a road.
  if (def.category !== "road" && def.id !== CITY_HALL_ID) {
    const networkTiles = roadNetworkTiles(city.buildings)
    const touchesRoad = tiles.some((t) =>
      TOUCH_DELTAS.some(([dx, dy]) => networkTiles.has(key(t.x + dx, t.y + dy))),
    )
    if (!touchesRoad) {
      const hasHall = city.buildings.some((b) => b.type === CITY_HALL_ID)
      return err("no_road", hasHall ? `${def.name} must touch a road connected to City Hall.` : "Place your City Hall first — it anchors the road network.")
    }
  }

  const providesUtility = (def.provides?.power ?? 0) > 0 || (def.provides?.water ?? 0) > 0
  if (def.category !== "road" && !providesUtility) {
    const stats = simulateBuildings(withConnectivityBuildings(city.buildings))
    if (stats.powerDemand > 0 && stats.powerSupply <= 0) return err("no_power", `${def.name} needs power — build a Power Plant first.`)
    if (stats.waterDemand > 0 && stats.waterSupply <= 0) return err("no_water", `${def.name} needs water — build a Water Tower first.`)
  }
  return null
}

export function placeBuilding(
  city: CityState,
  req: PlaceRequest,
  now = Date.now(),
  idempotencyKey?: string,
  grantedDesignBuildings?: ReadonlySet<string>,
): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  req = snapRequest(req)
  const problem = validatePlacement(city, req, grantedDesignBuildings, now)
  if (problem) return fail(problem)
  // Req 16.2: Hot_Spot placement rule. The main city is the Capital City, so no Region id is passed.
  if (!hotSpotPlacementAllowed(req.type, undefined)) return fail(hotSpotPlacementError())
  const def = BUILDING_BY_ID.get(req.type)!
  const rotation = req.rotation ?? 0

  let state = ensureObjectives(city, now)
  // Hot_Spots are bought with the native region's Regional_Currency, not Simoleons.
  const specDef = specializationFor(req.type)?.def
  if (specDef?.hotSpot && specDef.nativeRegion && specDef.regionalCost !== undefined) {
    const debited = debitRegionalCurrency(state, specDef.nativeRegion, specDef.regionalCost)
    if (!debited.ok) return fail(debited.error)
    state = debited.state
  } else {
    state = payCost(state, def.cost, "construction_cost", `Built ${def.name}`, now, idempotencyKey)
  }

  const residentialDefId = def.category === "housing" ? residentialDefinitionIdForType(def.id) : undefined
  const residentialDef = residentialDefId ? residentialDefinition(residentialDefId) : undefined
  const building: Building = residentialDef
    ? {
        // Residential zones are free and usable as placed: the base Evolution
        // Stage (index 0) houses `stages[0].populationCapacity` residents. Later
        // stages are requested one at a time through requestResidentialUpgrade.
        id: uid("b"),
        type: def.id,
        x: req.x,
        y: req.y,
        rotation,
        level: 1,
        status: "active",
        endsAt: null,
        buffer: 0,
        connected: false,
        jobs: [],
        residents: residentialDef.stages[0]?.populationCapacity ?? 0,
        tier: residentialDefId,
        evolutionStage: 0,
      }
    : {
        id: uid("b"),
        type: def.id,
        x: req.x,
        y: req.y,
        rotation,
        level: 1,
        status: def.buildSeconds > 0 ? "under_construction" : "active",
        endsAt: def.buildSeconds > 0 ? now + def.buildSeconds * 1000 : null,
        buffer: 0,
        connected: false,
        jobs: [],
        autoRun: def.autoRun,
      }
  state = { ...state, buildings: [...state.buildings, building] }
  state = withConnectivity(state)
  if (def.id === GLOBAL_TRADE_HQ_ID) state = refreshGlobalOffers(state, now)
  // Meteorology Center (Req 15.3): placing it unlocks time control permanently — the center can
  // be stored afterwards and the unlock persists. Road connection is not required.
  if (def.id === "meteorology_center") state = { ...state, timeControlUnlocked: true }

  state = bumpObjective(state, "place_building", 1)
  state = bumpAchievement(state, def.category === "road" ? "roads_built" : "buildings_placed", 1)
  state = bumpEventTask(state, "place_building", now)
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey), events: [] }
}

// ---------------------------------------------------------------------------
// plot expansion (Req 1)

export function expandPlot(city: CityState, plotId: string, now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  if (!plotById(plotId)) return fail(err("not_found", "Unknown plot."))
  if (isPlotUnlocked(city, plotId)) return fail(err("invalid_state", "That plot is already unlocked."))
  if (!adjacentUnlockedPlot(city, plotId)) return fail(err("invalid_state", "Expand a plot that shares an edge with your unlocked land."))

  const cost = nextExpansionCost(city)
  const missing: Partial<Record<SpecialItemId, number>> = {}
  for (const id of SPECIAL_ITEM_IDS) {
    const need = cost[id] ?? 0
    const short = need - (city.specialItems[id] ?? 0)
    if (need > 0 && short > 0) missing[id] = short
  }
  if (Object.keys(missing).length > 0) {
    return fail({ ...err("unaffordable", "You don't have the items needed to expand."), missing })
  }

  let state = ensureObjectives(city, now)
  const specialItems = { ...state.specialItems }
  let entries = state.ledger
  for (const id of SPECIAL_ITEM_IDS) {
    const need = cost[id] ?? 0
    if (need <= 0) continue
    specialItems[id] = (specialItems[id] ?? 0) - need
    entries = [...entries, { ...makeEntry("special_item", id, -need, `Expanded ${plotId}`, now, idempotencyKey), balance: specialItems[id] }].slice(-LEDGER_LIMIT)
  }
  state = { ...state, specialItems, ledger: entries, unlockedPlots: [...state.unlockedPlots, plotId] }
  state = bumpObjective(state, "unlock_plot", 1)
  state = bumpAchievement(state, "plots_unlocked", 1)
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey) }
}

// ---------------------------------------------------------------------------
// demolish / move / upgrade

export function demolishBuilding(city: CityState, buildingId: string, now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const target = city.buildings.find((b) => b.id === buildingId)
  if (!target) return fail(err("not_found", "Building not found."))
  if (target.type === CITY_HALL_ID) return fail(err("invalid_state", "The City Hall cannot be demolished."))
  let state: CityState = { ...city, buildings: city.buildings.filter((b) => b.id !== buildingId) }
  state = removeSkyBridgesAnchoredTo(state, buildingId, now).city
  state = withConnectivity(state)
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey) }
}

// ---------------------------------------------------------------------------
// roads: draw / upgrade / bulldoze (Req 11)

export interface RoadTile {
  x: number
  y: number
}

export interface RoadPathPlan {
  tiles: RoadTile[]
  /** Parallel to `tiles`: true when the tile is out of bounds, occupied by a non-road building, or on a locked plot. */
  blocked: boolean[]
  totalCost: number
}

const evenCoord = (n: number) => n - (((n % 2) + 2) % 2)

function roadTypeOf(b: Building): RoadTypeId | null {
  return ROAD_TYPE_ORDER.find((id) => ROAD_TYPES[id].buildingId === b.type) ?? null
}

/** Road building on a (snapped) road tile, if any. */
function roadAt(occupied: Map<string, Building>, t: RoadTile): Building | undefined {
  const b = occupied.get(key(t.x, t.y))
  return b && defFor(b)?.category === "road" ? b : undefined
}

/**
 * Pure preview of a dragged road: a Manhattan path (horizontal leg, then
 * vertical leg) of 2x2 road pieces from start to end, snapped to even
 * coordinates. Tiles that already hold a road are reused at no cost.
 */
export function planRoadPath(city: CityState, start: RoadTile, end: RoadTile, roadType: RoadTypeId = "dirt"): RoadPathPlan {
  const sx = evenCoord(start.x)
  const sy = evenCoord(start.y)
  const ex = evenCoord(end.x)
  const ey = evenCoord(end.y)
  const tiles: RoadTile[] = []
  const stepX = ex >= sx ? 2 : -2
  for (let x = sx; x !== ex; x += stepX) tiles.push({ x, y: sy })
  const stepY = ey >= sy ? 2 : -2
  for (let y = sy; y !== ey; y += stepY) tiles.push({ x: ex, y })
  tiles.push({ x: ex, y: ey })

  const occupied = occupiedTiles(city.buildings)
  const blocked = tiles.map((t) => tileBlocked(city, occupied, t))
  const fresh = tiles.filter((t) => !roadAt(occupied, t)).length
  return { tiles, blocked, totalCost: fresh * ROAD_TYPES[roadType].cost }
}

function tileBlocked(city: CityState, occupied: Map<string, Building>, t: RoadTile): boolean {
  const cells = [t, { x: t.x + 1, y: t.y }, { x: t.x, y: t.y + 1 }, { x: t.x + 1, y: t.y + 1 }]
  if (!footprintInBounds(cells) || touchesLockedPlot(city, cells)) return true
  return cells.some((c) => {
    const b = occupied.get(key(c.x, c.y))
    return b !== undefined && defFor(b)?.category !== "road"
  })
}

/** Atomic: places every missing piece of the path for one Ledger entry, or nothing. */
export function placeRoadPath(city: CityState, tiles: RoadTile[], now = Date.now(), idempotencyKey?: string, roadType: RoadTypeId = "dirt"): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const road = ROAD_TYPES[roadType]
  if (!road) return fail(err("not_found", "Unknown road type."))
  const def = BUILDING_BY_ID.get(road.buildingId)
  if (!def) return fail(err("not_found", "Unknown road type."))
  if (tiles.length === 0) return fail(err("invalid_state", "Draw a road path first."))
  const seen = new Set<string>()
  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i]
    if (!Number.isInteger(t.x) || !Number.isInteger(t.y) || evenCoord(t.x) !== t.x || evenCoord(t.y) !== t.y || seen.has(key(t.x, t.y))) {
      return fail(err("invalid_state", "That road path is not valid."))
    }
    seen.add(key(t.x, t.y))
    const prev = tiles[i - 1]
    if (prev && Math.abs(prev.x - t.x) + Math.abs(prev.y - t.y) !== 2) return fail(err("invalid_state", "Road pieces must form one connected line."))
  }
  if (city.level < road.unlockLevel) return fail(err("locked", `${road.name} unlocks at city level ${road.unlockLevel}.`))

  const occupied = occupiedTiles(city.buildings)
  const cellsOf = (t: RoadTile) => [t, { x: t.x + 1, y: t.y }, { x: t.x, y: t.y + 1 }, { x: t.x + 1, y: t.y + 1 }]
  if (tiles.some((t) => !footprintInBounds(cellsOf(t)))) return fail(err("out_of_bounds", "That road hangs off the buildable area."))
  if (tiles.some((t) => cellsOf(t).some((c) => { const b = occupied.get(key(c.x, c.y)); return b !== undefined && defFor(b)?.category !== "road" }))) {
    return fail(err("occupied", "Part of that road path is already occupied."))
  }
  if (tiles.some((t) => touchesLockedPlot(city, cellsOf(t)))) return fail(err("locked", "That land is locked — expand to a new plot first."))

  const fresh = tiles.filter((t) => !roadAt(occupied, t))
  const total = fresh.length * road.cost
  let state = city
  if (total > 0) {
    const spent = spendCurrency(city, "simoleons", total, "construction_cost", `Built ${fresh.length} ${road.name} piece(s)`, now, idempotencyKey)
    if (!spent.ok) {
      const missing = total - city.simoleons
      return fail(err("unaffordable", `You need ${missing} more Simoleons for that road.`))
    }
    state = spent.state
  }
  const added: Building[] = fresh.map((t) => ({
    id: uid("b"),
    type: def.id,
    x: t.x,
    y: t.y,
    rotation: 0,
    level: 1,
    status: "active",
    endsAt: null,
    buffer: 0,
    connected: false,
    jobs: [],
    autoRun: def.autoRun,
  }))
  state = withConnectivity({ ...state, buildings: [...state.buildings, ...added] })
  state = bumpAchievement(state, "roads_built", added.length)
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey) }
}

/** Replace a road piece with the next road type (dirt → street → avenue → highway). */
export function upgradeRoad(city: CityState, segmentId: string, now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const target = city.buildings.find((b) => b.id === segmentId)
  if (!target) return fail(err("not_found", "Road not found."))
  const current = roadTypeOf(target)
  if (!current) return fail(err("invalid_state", "That can't be upgraded as a road."))
  const next = ROAD_TYPE_ORDER[ROAD_TYPE_ORDER.indexOf(current) + 1]
  if (!next) return fail(err("invalid_state", "That road is already a highway."))
  const nextDef = ROAD_TYPES[next]
  if (city.level < nextDef.unlockLevel) return fail(err("locked", `${nextDef.name} unlocks at city level ${nextDef.unlockLevel}.`))
  const spent = spendCurrency(city, "simoleons", nextDef.upgradeCost, "upgrade_cost", `Upgraded road to ${nextDef.name}`, now, idempotencyKey)
  if (!spent.ok) return fail(spent.error)
  const state = withConnectivity({
    ...spent.state,
    buildings: spent.state.buildings.map((b) => (b.id === segmentId ? { ...b, type: nextDef.buildingId } : b)),
  })
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey) }
}

function roadRefund(b: Building): number {
  const type = roadTypeOf(b)
  if (type) return Math.floor(ROAD_TYPES[type].bulldozeRefundFraction * ROAD_TYPES[type].cost)
  return Math.floor(BULLDOZE_REFUND_FRACTION * (defFor(b)?.cost.coins ?? 0))
}

/** Remove every road piece under the path and refund each at its floored fraction. */
export function bulldozeRoadPath(city: CityState, tiles: RoadTile[], now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const occupied = occupiedTiles(city.buildings)
  const hit = new Map<string, Building>()
  for (const t of tiles) {
    for (const c of [t, { x: t.x + 1, y: t.y }, { x: t.x, y: t.y + 1 }, { x: t.x + 1, y: t.y + 1 }]) {
      const b = occupied.get(key(c.x, c.y))
      if (b && defFor(b)?.category === "road") hit.set(b.id, b)
    }
  }
  if (hit.size === 0) return fail(err("not_found", "There is no road under that path."))
  const refund = [...hit.values()].reduce((sum, b) => sum + roadRefund(b), 0)
  let state: CityState = { ...city, buildings: city.buildings.filter((b) => !hit.has(b.id)) }
  state = addCurrency(state, "simoleons", refund, `Bulldozed ${hit.size} road piece(s)`, now, idempotencyKey, "adjustment").state
  state = withConnectivity(state)
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey) }
}

/** Remove a non-road building and refund floor(BULLDOZE_REFUND_FRACTION * cost). Confirmation is a UI concern. */
export function bulldozeBuilding(city: CityState, buildingId: string, now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const target = city.buildings.find((b) => b.id === buildingId)
  if (!target) return fail(err("not_found", "Building not found."))
  const def = defFor(target)
  if (!def) return fail(err("not_found", "Unknown building type."))
  if (def.category === "road") return fail(err("invalid_state", "Use the road bulldozer for roads."))
  if (target.type === CITY_HALL_ID) return fail(err("invalid_state", "The City Hall cannot be demolished."))
  const refund = Math.floor(BULLDOZE_REFUND_FRACTION * (def.cost.coins ?? 0))
  let state: CityState = { ...city, buildings: city.buildings.filter((b) => b.id !== buildingId) }
  state = addCurrency(state, "simoleons", refund, `Bulldozed ${def.name}`, now, idempotencyKey, "adjustment").state
  state = removeSkyBridgesAnchoredTo(state, buildingId, now).city
  state = withConnectivity(state)
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey) }
}

export interface MoveRequest {
  buildingId: string
  x: number
  y: number
  rotation?: Building["rotation"]
}

/**
 * Every tile that could be part of a legal footprint for `type` at `rotation`,
 * considering only positional rules: buildable bounds, occupancy, and
 * road-network adjacency (required for everything except roads and the City
 * Hall). City-wide rules (level, cost, utility coverage) are ignored —
 * validatePlacement has the final say. Returns [] for roads, the City Hall,
 * fixed/unknown types: "anywhere" isn't a useful highlight for those.
 */
export function validPlacementTiles(city: CityState, type: string, rotation: Building["rotation"] = 0): { x: number; y: number }[] {
  const def = BUILDING_BY_ID.get(type)
  if (!def || def.fixed || def.category === "road" || def.id === CITY_HALL_ID) return []
  const occupied = occupiedTiles(city.buildings)
  const networkTiles = roadNetworkTiles(city.buildings)
  const out = new Map<string, { x: number; y: number }>()
  for (let y = BUILD_MARGIN; y < GRID.height - BUILD_MARGIN; y++) {
    for (let x = BUILD_MARGIN; x < GRID.width - BUILD_MARGIN; x++) {
      const tiles = footprintTiles(def, x, y, rotation)
      if (!footprintInBounds(tiles)) continue
      if (tiles.some((t) => occupied.has(key(t.x, t.y)))) continue
      const touchesRoad = tiles.some((t) =>
        TOUCH_DELTAS.some(([dx, dy]) => networkTiles.has(key(t.x + dx, t.y + dy))),
      )
      if (!touchesRoad) continue
      for (const t of tiles) out.set(key(t.x, t.y), t)
    }
  }
  return [...out.values()]
}

function roadNetworkTiles(buildings: Building[], excludeId?: string): Set<string> {
  const connected = computeConnected(buildings.filter((b) => b.id !== excludeId))
  const networkTiles = new Set<string>()
  for (const b of buildings) {
    if (b.id === excludeId || !connected.has(b.id)) continue
    const bd = defFor(b)
    if (!bd || bd.category !== "road") continue
    for (const t of footprintTiles(bd, b.x, b.y, b.rotation)) networkTiles.add(key(t.x, t.y))
  }
  return networkTiles
}

export function validateMove(city: CityState, req: MoveRequest): PlacementError | null {
  const target = city.buildings.find((b) => b.id === req.buildingId)
  if (!target) return err("not_found", "Building not found.")
  const def = defFor(target)
  if (!def) return err("not_found", "Unknown building type.")
  if (target.type === CITY_HALL_ID) return err("invalid_state", "The City Hall cannot be moved.")
  if (def.category === "road") {
    const even = (n: number) => n - (((n % 2) + 2) % 2)
    req = { ...req, x: even(req.x), y: even(req.y) }
  }

  const rotation = req.rotation ?? target.rotation
  const tiles = footprintTiles(def, req.x, req.y, rotation)
  if (!footprintInBounds(tiles)) {
    return err("out_of_bounds", "That footprint hangs off the buildable area.")
  }
  if (touchesLockedPlot(city, tiles)) return err("locked", "That land is locked — expand to a new plot first.")
  const occupied = occupiedTiles(city.buildings.filter((b) => b.id !== target.id))
  if (tiles.some((t) => occupied.has(key(t.x, t.y)))) return err("occupied", "Part of that footprint is already occupied.")

  if (def.category !== "road") {
    const networkTiles = roadNetworkTiles(city.buildings, target.id)
    const touchesRoad = tiles.some((t) =>
      TOUCH_DELTAS.some(([dx, dy]) => networkTiles.has(key(t.x + dx, t.y + dy))),
    )
    if (!touchesRoad) {
      const hasHall = city.buildings.some((b) => b.type === CITY_HALL_ID)
      return err("no_road", hasHall ? `${def.name} must touch a road connected to City Hall.` : "Place your City Hall first — it anchors the road network.")
    }
  }
  return null
}

export function moveBuilding(city: CityState, buildingId: string, x: number, y: number, rotation?: Building["rotation"], now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const targetDef = city.buildings.find((b) => b.id === buildingId)
  if (targetDef && defFor(targetDef)?.category === "road") {
    const even = (n: number) => n - (((n % 2) + 2) % 2)
    x = even(x)
    y = even(y)
  }
  const problem = validateMove(city, { buildingId, x, y, rotation })
  if (problem) return fail(problem)
  if (!targetDef) return fail(err("not_found", "Building not found."))
  if (
    isTierZone(targetDef) &&
    RESIDENTIAL_ZONE_MOVE_COOLDOWN_MS != null &&
    targetDef.lastMovedAt != null &&
    now - targetDef.lastMovedAt < RESIDENTIAL_ZONE_MOVE_COOLDOWN_MS
  ) {
    return fail(err("invalid_state", "That residence was moved recently. Try again later."))
  }
  const zoneMove = isTierZone(targetDef)
  let state: CityState = {
    ...city,
    buildings: city.buildings.map((b) =>
      b.id === buildingId ? { ...b, x, y, rotation: rotation ?? b.rotation, ...(zoneMove ? { lastMovedAt: now } : {}) } : b,
    ),
  }
  state = withConnectivity(state)
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey) }
}

export function upgradeBuilding(city: CityState, buildingId: string, now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const target = city.buildings.find((b) => b.id === buildingId)
  if (!target) return fail(err("not_found", "Building not found."))
  const def = defFor(target)
  if (!def) return fail(err("not_found", "Building not found."))
  const isHousing = def.category === "housing"
  if (isHousing && isTierZone(target)) {
    return fail(err("invalid_state", "Residential zones upgrade through their Building Plan — use Request upgrade."))
  }
  const commercialDef = !isHousing ? COMMERCIAL_BUILDINGS.find((cb) => cb.id === target.type) : undefined
  // Services 2.0: buildings with a level ladder (serviceLevels.catalogue) can
  // be upgraded like houses/shops. Upgrade costs are unpublished — a null
  // cost blocks the upgrade rather than guessing a price.
  const serviceLevels = !isHousing && !commercialDef ? serviceLevelDataFor(target.type) : undefined
  if (!isHousing && !commercialDef && !serviceLevels) {
    return fail(err("invalid_state", "Only houses, shops and service buildings can be upgraded."))
  }
  if (target.status !== "active") return fail(err("under_construction", "That building isn't finished yet."))
  if (target.pendingLevel !== undefined) return fail(err("under_construction", "An upgrade is already in progress."))

  let cost: Cost
  let timeScale = 1
  if (isHousing) {
    if (target.level >= HOUSING_UPGRADES.maxLevel) return fail(err("limit_reached", "That house is at maximum level."))
    const scale = HOUSING_UPGRADES.costScale[target.level + 1] ?? 1
    timeScale = HOUSING_UPGRADES.timeScale[target.level + 1] ?? 1
    cost = {}
    for (const [k, v] of Object.entries(def.cost)) {
      if (v === undefined) continue
      ;(cost as Record<string, number>)[k] = Math.ceil(v * scale)
    }
  } else if (commercialDef) {
    // Shop star upgrade (supply-data pack): three sourced tiers; a null price
    // or unlock level means the source did not publish it — the tier stays
    // blocked rather than guessing a value.
    const tier = commercialDef!.upgrades[target.level - 1]
    if (!tier) return fail(err("limit_reached", "That shop is at maximum star level."))
    if (tier.price === null || tier.unlockLevel === null) {
      return fail(err("invalid_state", "That shop upgrade tier is not yet verified."))
    }
    if (city.level < tier.unlockLevel) return fail(err("locked", `That upgrade unlocks at city level ${tier.unlockLevel}.`))
    cost = { coins: tier.price }
  } else {
    // Service building upgrade (Services 2.0). Max level and per-level cost
    // come from serviceLevels.catalogue; unpublished costs stay blocked.
    const maxLevel = serviceMaxLevel(target.type)
    if (maxLevel !== null && target.level >= maxLevel) {
      return fail(err("limit_reached", "That service building is at maximum upgrade level."))
    }
    const upgradeCost = serviceUpgradeCostAtLevel(target.type, target.level + 1)
    if (upgradeCost === null) {
      return fail(err("invalid_state", "That service upgrade tier is not yet verified."))
    }
    cost = { coins: upgradeCost }
  }
  if (!canAfford(city, cost)) return fail(err("unaffordable", "You can't afford that upgrade."))

  const targetLevel = target.level + 1
  let state = payCost(city, cost, "upgrade_cost", `Upgraded ${def.name}`, now, idempotencyKey)
  state = {
    ...state,
    buildings: state.buildings.map((b) =>
      b.id === buildingId ? { ...b, pendingLevel: targetLevel, endsAt: now + def.buildSeconds * timeScale * 1000 } : b,
    ),
  }
  state = bumpObjective(state, "upgrade_house", 1)
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey), events: [] }
}

// ---------------------------------------------------------------------------
// taxes / collection

export function collectTaxes(city: CityState, now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const amount = city.pendingTaxes
  if (amount <= 0) return fail(err("invalid_state", "No taxes are waiting to be collected."))
  const credit = addCurrency(city, "simoleons", Math.floor(amount), "Collected city taxes", now, idempotencyKey, "taxes")
  const coins = credit.entry.delta
  let state: CityState = { ...credit.state, pendingTaxes: city.pendingTaxes - coins }
  state = bumpObjective(state, "collect_taxes", coins)
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey) }
}

/** Collect a resource building's output buffer, or a processing building's ready jobs. */
export function collectBuildingOutput(city: CityState, buildingId: string, now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const target = city.buildings.find((b) => b.id === buildingId)
  if (!target) return fail(err("not_found", "Building not found."))
  const def = defFor(target)
  if (!def) return fail(err("not_found", "Unknown building type."))

  let state = city
  let collected = 0
  const perResource: Partial<Record<ResourceId, number>> = {}

  if (def.produces) {
    const amount = Math.floor(target.buffer)
    if (amount <= 0) return fail(err("invalid_state", "The output buffer is empty."))
    const res = def.produces.resource
    const take = Math.min(amount, storageFree(state))
    const added = tryAddToInventory(state, res, take)
    if (!added.ok) return fail(added.error)
    perResource[res] = (perResource[res] ?? 0) + take
    state = withEntry(
      {
        ...added.state,
        buildings: added.state.buildings.map((b) => (b.id === buildingId ? { ...b, buffer: b.buffer - take } : b)),
      },
      makeEntry("collection", res, take, `Collected ${def.name} output`, now, idempotencyKey),
    )
    collected = take
  } else if (def.sells) {
    // Shop buffer holds coins earned from sales.
    const amount = Math.floor(target.buffer)
    if (amount <= 0) return fail(err("invalid_state", "No sales to collect yet."))
    const credit = addCurrency(state, "simoleons", amount, `Collected ${def.name} sales`, now, idempotencyKey, "collection")
    state = {
      ...credit.state,
      buildings: credit.state.buildings.map((b) => (b.id === buildingId ? { ...b, buffer: b.buffer - credit.entry.delta } : b)),
    }
    collected = credit.entry.delta
  } else if (def.recipe) {
    const ready = target.jobs.filter((j) => j.status === "ready")
    if (!ready.length) return fail(err("invalid_state", "No finished jobs to collect."))
    // Grant fully or not at all per job so partial outputs never strand inputs.
    const totalOut = ready.reduce((sum, job) => sum + (Object.values(job.outputs) as number[]).reduce((a, c) => a + c, 0), 0)
    if (totalOut > storageFree(state)) return fail(err("storage_full", "Warehouse is full — make room first."))
    let working = state
    const entries: LedgerEntry[] = []
    for (const job of ready) {
      for (const [r, amount] of Object.entries(job.outputs) as [Exclude<ResourceId, "coins">, number][]) {
        if (amount <= 0) continue
        const added = tryAddToInventory(working, r, amount)
        if (!added.ok) return fail(added.error)
        working = added.state
        perResource[r] = (perResource[r] ?? 0) + amount
      }
      collected += Object.values(job.outputs).reduce((a, c) => a + c, 0)
      for (const [r, amount] of Object.entries(job.outputs) as [Exclude<ResourceId, "coins">, number][]) {
        entries.push(makeEntry("production_output", r, amount, `Collected ${def.name} job`, now, idempotencyKey))
      }
    }
    state = {
      ...working,
      buildings: working.buildings.map((b) => (b.id === buildingId ? { ...b, jobs: b.jobs.filter((j) => j.status !== "ready") } : b)),
      ledger: [...state.ledger, ...entries].slice(-LEDGER_LIMIT),
    }
  } else {
    return fail(err("invalid_recipe", "That building produces nothing."))
  }

  state = def.sells ? state : bumpObjective(state, "collect_goods", collected)
  for (const [r, amount] of Object.entries(perResource)) {
    if (amount > 0 && r !== "coins") state = bumpObjective(state, "produce_resource", amount, r)
  }
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey), events: [] }
}

// ---------------------------------------------------------------------------
// production jobs

export function startProductionJob(city: CityState, buildingId: string, now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const base = withConnectivity(city)
  const target = base.buildings.find((b) => b.id === buildingId)
  if (!target) return fail(err("not_found", "Building not found."))
  const def = defFor(target)
  const recipe = def?.recipe
  if (!def || !recipe) return fail(err("invalid_recipe", "That building has no recipe."))
  if (target.status !== "active") return fail(err("under_construction", "That building isn't finished yet."))
  if (!target.connected) return fail(err("no_road", "That building isn't connected to the road network."))
  const running = target.jobs.filter((j) => j.status === "running").length
  if (running >= recipe.jobSlots) return fail(err("slots_full", "All job slots are busy."))
  for (const r of RESOURCES) {
    const need = recipe.inputs[r] ?? 0
    if (need > 0 && base.inventory[r] < need) return fail(err("insufficient_input", `Not enough ${r}.`))
  }

  const cov = computeCoverage(base.buildings)
  if (def.needs?.power && !cov.served.power.has(buildingId)) return fail(err("no_power", "That building has no power coverage."))
  if (def.needs?.water && !cov.served.water.has(buildingId)) return fail(err("no_water", "That building has no water coverage."))

  const inputs = { ...recipe.inputs }
  const inventory: Inventory = { ...base.inventory }
  for (const r of RESOURCES) inventory[r] -= recipe.inputs[r] ?? 0
  let entries = base.ledger
  for (const r of RESOURCES) {
    const amount = recipe.inputs[r] ?? 0
    if (amount > 0) entries = [...entries, makeEntry("production_input", r, -amount, `Started ${def.name} job`, now, idempotencyKey)].slice(-LEDGER_LIMIT)
  }
  const durationMs = recipe.durationSeconds * 1000
  const job: ProductionJob = {
    id: uid("job"),
    buildingId,
    inputs,
    outputs: themedOutputs(city, { ...recipe.outputs }),
    startedAt: now,
    endsAt: now + durationMs,
    status: "running",
    workDone: 0,
  }
  const state: CityState = {
    ...base,
    inventory,
    ledger: entries,
    buildings: base.buildings.map((b) => (b.id === buildingId ? { ...b, jobs: [...b.jobs, job] } : b)),
  }
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey) }
}

/** Toggle whether a recipe building auto-starts jobs and auto-delivers output. */
export function setBuildingAutoRun(city: CityState, buildingId: string, autoRun: boolean, now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const target = city.buildings.find((b) => b.id === buildingId)
  if (!target) return fail(err("not_found", "Building not found."))
  const def = defFor(target)
  if (!def?.recipe) return fail(err("invalid_recipe", "That building has no recipe."))
  const state: CityState = {
    ...city,
    buildings: city.buildings.map((b) => (b.id === buildingId ? { ...b, autoRun } : b)),
  }
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey) }
}

export function cancelProductionJob(city: CityState, jobId: string, now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const owner = city.buildings.find((b) => b.jobs.some((j) => j.id === jobId))
  const job = owner?.jobs.find((j) => j.id === jobId)
  if (!owner || !job) return fail(err("not_found", "Job not found."))
  if (job.status !== "running") return fail(err("invalid_state", "That job is already finished — collect it instead."))

  let refunded = city
  const entries: LedgerEntry[] = []
  for (const r of RESOURCES) {
    const refund = Math.floor((job.inputs[r] ?? 0) * JOBS.cancelRefundFraction)
    if (refund <= 0) continue
    const take = Math.min(refund, storageFree(refunded))
    const added = tryAddToInventory(refunded, r, take)
    if (!added.ok) continue
    refunded = added.state
    entries.push(makeEntry("adjustment", r, take, `Cancelled ${owner.type} job (50% refund)`, now, idempotencyKey))
  }
  const state: CityState = {
    ...refunded,
    ledger: [...city.ledger, ...entries].slice(-LEDGER_LIMIT),
    buildings: city.buildings.map((b) => (b.id === owner.id ? { ...b, jobs: b.jobs.filter((j) => j.id !== jobId) } : b)),
  }
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey) }
}

// ---------------------------------------------------------------------------
// raw factory jobs (Req 3)

/** Upgrade tier of a Raw_Factory, clamped to the configured levels (0 = not upgraded). */
function factoryUpgrade(b: Building, upgrades: (typeof FACTORY_RECIPES)[string]["upgrades"]) {
  const level = Math.max(0, Math.min(Math.floor(b.factoryUpgradeLevel ?? 0), upgrades.length))
  return upgrades.find((u) => u.level === level)
}

/** Production slots of a Raw_Factory at its current upgrade level. */
export function factorySlots(b: Building): number {
  const fdef = FACTORY_RECIPES[b.type]
  if (!fdef) return 0
  return fdef.slots + (factoryUpgrade(b, fdef.upgrades)?.extraSlots ?? 0)
}

/** Start a no-cost production job from a Factory_Recipe. Upgrades apply to jobs started afterwards. */
export function startFactoryJob(city: CityState, buildingId: string, recipeId: string, now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const target = city.buildings.find((b) => b.id === buildingId)
  if (!target) return fail(err("not_found", "Building not found."))
  const fdef = FACTORY_RECIPES[target.type]
  if (!fdef) return fail(err("invalid_recipe", "That building is not a raw factory."))
  const recipe = fdef.recipes.find((r) => r.id === recipeId)
  if (!recipe) return fail(err("invalid_recipe", "Unknown recipe."))
  if (target.status !== "active") return fail(err("invalid_state", "That factory isn't finished yet."))
  if (city.level < recipe.unlockLevel) return fail(err("locked", `That recipe unlocks at city level ${recipe.unlockLevel}.`))
  const running = target.jobs.filter((j) => j.status === "running").length
  if (running >= factorySlots(target)) return fail(err("slots_full", "All job slots are busy."))

  const mods = economyModifiers(city, now)
  const reduction = Math.min(0.9, (factoryUpgrade(target, fdef.upgrades)?.timeReduction ?? 0) + mods.craftTime + (mods.speed[recipe.output] ?? 0))
  const durationMs = Math.max(1000, Math.round(recipe.durationSeconds * (1 - reduction)) * 1000)
  const job: ProductionJob = {
    id: uid("job"),
    buildingId,
    recipeId: recipe.id,
    inputs: {},
    outputs: themedOutputs(city, { [recipe.output]: recipe.outputQty }),
    startedAt: now,
    endsAt: now + durationMs,
    status: "running",
    workDone: 0,
  }
  const state: CityState = {
    ...city,
    buildings: city.buildings.map((b) => (b.id === buildingId ? { ...b, activeRecipeId: recipe.id, jobs: [...b.jobs, job] } : b)),
  }
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey) }
}

/** Move a finished job's output into the Inventory and award job-collection XP. */
export function collectFactoryJob(city: CityState, buildingId: string, jobId: string, now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const owner = city.buildings.find((b) => b.id === buildingId)
  if (!owner) return fail(err("not_found", "Building not found."))
  if (!FACTORY_RECIPES[owner.type]) return fail(err("invalid_recipe", "That building is not a raw factory."))
  const job = owner.jobs.find((j) => j.id === jobId)
  if (!job) return fail(err("not_found", "Job not found."))
  if (job.status !== "ready") return fail(err("invalid_state", "That job isn't finished yet."))

  const outputs = Object.entries(job.outputs) as [StorableId, number][]
  const total = outputs.reduce((sum, [, n]) => sum + Math.max(0, n), 0)
  if (total > storageFree(city)) return fail(err("storage_full", "Storage is full — make room first."))
  let state = city
  for (const [id, qty] of outputs) {
    if (qty <= 0) continue
    const added = tryAddToInventory(state, id, qty)
    if (!added.ok) return fail(added.error)
    state = withEntry(added.state, makeEntry("production_output", id, qty, `Collected ${owner.type} job`, now, idempotencyKey))
  }
  state = {
    ...state,
    buildings: state.buildings.map((b) => (b.id === buildingId ? { ...b, jobs: b.jobs.filter((j) => j.id !== jobId) } : b)),
  }
  const { state: xpState, events } = gainXp(state, XP_AWARDS.jobCollect, now)
  state = xpState
  for (const [id, qty] of outputs) if (qty > 0) state = bumpObjective(state, "produce_resource", qty, id)
  state = bumpEventTask(state, "collect_job", now)
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey), events }
}

/** Cancel a running job. Raw_Factory recipes consume nothing, so there is nothing to refund. */
export function cancelFactoryJob(city: CityState, buildingId: string, jobId: string, now = Date.now(), idempotencyKey?: string): ActionResult {
  void now
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const owner = city.buildings.find((b) => b.id === buildingId)
  if (!owner) return fail(err("not_found", "Building not found."))
  if (!FACTORY_RECIPES[owner.type]) return fail(err("invalid_recipe", "That building is not a raw factory."))
  const job = owner.jobs.find((j) => j.id === jobId)
  if (!job) return fail(err("not_found", "Job not found."))
  if (job.status !== "running") return fail(err("invalid_state", "That job is already finished — collect it instead."))
  const state: CityState = {
    ...city,
    buildings: city.buildings.map((b) => (b.id === buildingId ? { ...b, jobs: b.jobs.filter((j) => j.id !== jobId) } : b)),
  }
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey) }
}

// ---------------------------------------------------------------------------
// objectives

export function claimObjective(city: CityState, objectiveId: string, now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const objective = city.objectives.find((o) => o.id === objectiveId)
  if (!objective) return fail(err("not_found", "Objective not found."))
  if (!objective.completed) return fail(err("invalid_state", "That objective isn't complete yet."))
  if (objective.claimed) return fail(err("already_settled", "Reward already claimed."))

  const reason = `Objective: ${objective.description}`
  let state: CityState = {
    ...city,
    objectives: city.objectives.map((o) => (o.id === objectiveId ? { ...o, claimed: true } : o)),
  }
  state = addCurrency(state, "simoleons", objective.rewardCoins, reason, now, idempotencyKey, "objective_reward").state
  state = addCurrency(state, "cityCash", CITY_CASH_REWARDS.objective, reason, now, idempotencyKey, "objective_reward").state
  const { state: xpState, events } = gainXp(state, objective.rewardXp, now)
  state = xpState
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey), events }
}

/**
 * Reroll daily objectives. With `objectiveId`, only that objective is replaced
 * by a different template (progress reset to 0); without it every unclaimed
 * objective is replaced. Rejected with `invalid_state` once the daily limit is used.
 */
export function rerollObjectives(city: CityState, now = Date.now(), idempotencyKey?: string, objectiveId?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const date = utcDate(now)
  const state = ensureObjectives(city, now)
  if (state.rerollsUsed >= PROGRESSION.freeRerollsPerDay) return fail(err("invalid_state", "No rerolls left today."))
  const seed = `${state.id}:${date}:reroll:${state.rerollsUsed}`
  const random = mulberry32(hashSeed(seed))
  const targets = state.objectives.filter((o) => !o.claimed && (objectiveId === undefined || o.id === objectiveId))
  if (objectiveId !== undefined && targets.length === 0) {
    const known = state.objectives.some((o) => o.id === objectiveId)
    return fail(known ? err("already_settled", "That objective was already claimed.") : err("not_found", "Objective not found."))
  }
  const replaced = new Map<string, Objective>()
  const taken = new Set(state.objectives.map((o) => `${o.kind}:${o.target}`))
  for (const old of targets) {
    const pool = objectivePool(state.level).filter((t) => !taken.has(`${t.kind}:${t.target}`))
    const candidates = pool.length ? pool : objectivePool(state.level).filter((t) => `${t.kind}:${t.target}` !== `${old.kind}:${old.target}`)
    if (!candidates.length) continue
    const spec = candidates[Math.floor(random() * candidates.length)]
    taken.add(`${spec.kind}:${spec.target}`)
    replaced.set(old.id, objectiveFromTemplate(spec, `obj-${date}-r${state.rerollsUsed}-${old.id}`, random))
  }
  const objectives = state.objectives.map((o) => replaced.get(o.id) ?? o)
  return { ok: true, state: withIdempotencyKey({ ...state, objectives, rerollsUsed: state.rerollsUsed + 1 }, idempotencyKey) }
}
