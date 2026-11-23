// Mayor's Network — game engine. Pure functions over CityState.
// Everything derives from stored timestamps: settle(city, now) is the only
// place where time passes. Actions are validated, applied atomically, and
// recorded in the ledger.

import {
  BUILDING_BY_ID,
  BUILDINGS,
  GRID,
  HOUSING_CAPACITY,
  HOUSING_UPGRADES,
  HOUR_MS,
  JOBS,
  PEOPLE_PER_HOUSEHOLD,
  PROGRESSION,
  RESOURCES,
  SIMULATION,
  STARTING_CITY,
  xpNeededForLevel,
  type BuildingDef,
  type Cost,
  type NetKind,
  type ResourceId,
} from "./config"
import { computeCoverage, isOperational, type Coverage } from "./coverage"
import type {
  ActionResult,
  Building,
  CityState,
  CityStats,
  GameEvent,
  Inventory,
  LedgerEntry,
  Objective,
  ObjectiveKind,
  PlacementError,
  ProductionJob,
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
  resource: ResourceId,
  delta: number,
  reason: string,
  at: number,
  idempotencyKey?: string,
): LedgerEntry {
  return { id: uid("led"), at, kind, resource, delta, reason, idempotencyKey }
}

function ledger(
  state: CityState,
  kind: LedgerEntry["kind"],
  resource: ResourceId,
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

function withIdempotencyKey(state: CityState, key?: string): CityState {
  if (!key) return state
  const keys = [...(state.idempotencyKeys ?? []), key]
  return { ...state, idempotencyKeys: keys.slice(-IDEMPOTENCY_LIMIT) }
}

function duplicateAction(city: CityState, key?: string): ActionResult | null {
  return hasIdempotencyKey(city, key) ? { ok: true, state: city } : null
}

function fail(error: PlacementError): ActionResult {
  return { ok: false, error }
}

function err(code: PlacementError["code"], message: string): PlacementError {
  return { code, message }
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
  if (hall) {
    const def = defFor(hall)
    if (def) {
      connected.add(hall.id)
      for (const t of footprintTiles(def, hall.x, hall.y, hall.rotation)) network.add(key(t.x, t.y))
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
        [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => network.has(key(t.x + dx, t.y + dy)) || network.has(key(t.x, t.y))),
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

  // Non-road buildings are connected when their footprint touches the network.
  for (const b of buildings) {
    if (connected.has(b.id)) continue
    const def = defFor(b)
    if (!def || def.category === "road") continue
    const touches = footprintTiles(def, b.x, b.y, b.rotation).some((t) =>
      [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => network.has(key(t.x + dx, t.y + dy))),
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
  return b.status === "active" && b.connected
}

export { computeCoverage, isOperational }
export type { Coverage }

/** Housing capacity in people at the building's current effective level. */
export function houseCapacity(b: Building, def: BuildingDef): number {
  const base = HOUSING_CAPACITY[def.id] ?? 0
  return base * Math.pow(HOUSING_UPGRADES.capacityMultiplierPerLevel, b.level - 1)
}

/** Municipal service kinds are coverage nets, not happiness bonuses. */
const MUNICIPAL_KINDS = new Set(["fire", "police", "clinic", "school"])

function simulateBuildings(buildings: Building[]): CityStats {
  const connected = withConnectivityBuildings(buildings)
  const cov = computeCoverage(connected)
  const working = connected.filter(isWorking)
  const defs = working.map((b) => ({ b, def: defFor(b) })).filter((e): e is { b: Building; def: BuildingDef } => Boolean(e.def))

  const houses = defs.filter((e) => e.def.category === "housing")
  // Parks / cafés / plazas give happiness; fire/police/clinic/school are coverage nets.
  const services = defs.filter((e) => e.def.service && !MUNICIPAL_KINDS.has(e.def.service.kind))

  const serviceBonusFor = (b: Building, def: BuildingDef): number => {
    const c = buildingCenter(b, def)
    let bonus = 0
    const kinds = new Set<string>()
    for (const s of services) {
      if (!s.def.service || kinds.has(s.def.service.kind)) continue
      if (distance(c, buildingCenter(s.b, s.def)) <= s.def.service.radius) {
        kinds.add(s.def.service.kind)
        bonus += SIMULATION.serviceHappinessPerType
      }
    }
    return Math.min(bonus, SIMULATION.serviceHappinessMax)
  }

  const pollutionFor = (b: Building, def: BuildingDef): number => {
    const c = buildingCenter(b, def)
    let penalty = 0
    for (const p of defs) {
      if (!p.def.pollution) continue
      if (distance(c, buildingCenter(p.b, p.def)) <= SIMULATION.pollutionRadius) {
        penalty += p.def.pollution * SIMULATION.pollutionPenaltyPerPointNearHouse
      }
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
  }

  const powerDemand = defs.reduce((sum, e) => {
    if (e.def.category === "road" || e.def.category === "park") return sum
    if (e.def.category === "housing") {
      return sum + Math.ceil(houseCapacity(e.b, e.def) / PEOPLE_PER_HOUSEHOLD)
    }
    return sum + (e.def.needs?.power ?? 0)
  }, 0)
  const waterDemand = defs.reduce((sum, e) => {
    if (e.def.category === "road" || e.def.category === "park") return sum
    if (e.def.category === "housing") {
      return sum + Math.ceil(houseCapacity(e.b, e.def) / PEOPLE_PER_HOUSEHOLD)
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
    const happiness = Math.min(
      SIMULATION.happinessMax,
      Math.max(
        SIMULATION.happinessMin,
        SIMULATION.happinessBase +
          serviceBonus -
          pollutionPenalty -
          (noPolice ? SIMULATION.noPoliceHappinessPenalty : 0),
      ),
    )
    return { b: e.b, def: e.def, capacity, happiness, utilitiesServed: true, occupancy: 0, population: 0 }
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
    if (served) taxPopulation += pop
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
    return sum + (e.def.category === "housing" ? Math.ceil(houseCapacity(e.b, e.def) / PEOPLE_PER_HOUSEHOLD) : e.def.needs?.power ?? 0)
  }, 0)
  const waterServedUnits = [...cov.served.water].reduce((sum, id) => {
    const e = defs.find((x) => x.b.id === id)
    if (!e) return sum
    return sum + (e.def.category === "housing" ? Math.ceil(houseCapacity(e.b, e.def) / PEOPLE_PER_HOUSEHOLD) : e.def.needs?.water ?? 0)
  }, 0)
  const powerRatio = ratio(powerServedUnits, powerDemand)
  const waterRatio = ratio(waterServedUnits, waterDemand)

  const coverageSummary = {} as Record<NetKind, { served: number; total: number }>
  for (const k of Object.keys(cov.served) as NetKind[]) {
    const total = cov.served[k].size + cov.unserved[k].length
    coverageSummary[k] = { served: cov.served[k].size, total }
  }

  return {
    population: Math.round(population),
    housingCapacity: Math.round(houseRows.reduce((sum, h) => sum + h.capacity, 0)),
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
// objectives

const OBJECTIVE_POOL: { kind: ObjectiveKind; target: string; description: string; goal: number }[] = [
  { kind: "produce_resource", target: "timber", description: "Collect 30 timber", goal: 30 },
  { kind: "produce_resource", target: "food", description: "Collect 30 food", goal: 30 },
  { kind: "produce_resource", target: "stone", description: "Collect 30 stone", goal: 30 },
  { kind: "produce_resource", target: "planks", description: "Collect 30 planks", goal: 30 },
  { kind: "produce_resource", target: "bricks", description: "Collect 30 bricks", goal: 30 },
  { kind: "produce_resource", target: "metal", description: "Collect 30 metal", goal: 30 },
  { kind: "collect_taxes", target: "taxes", description: "Collect 400 coins in taxes", goal: 400 },
  { kind: "collect_goods", target: "goods", description: "Collect 40 units of goods", goal: 40 },
  { kind: "upgrade_house", target: "house", description: "Upgrade a house", goal: 1 },
  { kind: "place_building", target: "building", description: "Place 3 buildings", goal: 3 },
  { kind: "reach_population", target: "population", description: "Reach 25 residents", goal: 25 },
]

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

function rollObjectives(now: number, seed: string): Objective[] {
  const random = mulberry32(hashSeed(seed))
  const pool = [...OBJECTIVE_POOL]
  const picked: Objective[] = []
  const date = utcDate(now)
  for (let i = 0; i < PROGRESSION.dailyObjectiveCount && pool.length; i++) {
    const index = Math.floor(random() * pool.length)
    const spec = pool.splice(index, 1)[0]
    picked.push({
      id: `obj-${date}-${i}`,
      kind: spec.kind,
      target: spec.target,
      description: spec.description,
      progress: 0,
      goal: spec.goal,
      rewardCoins: PROGRESSION.objectiveCoinRewardMin + Math.floor(random() * (PROGRESSION.objectiveCoinRewardMax - PROGRESSION.objectiveCoinRewardMin + 1)),
      rewardXp: PROGRESSION.xpObjectiveMin + Math.floor(random() * (PROGRESSION.xpObjectiveMax - PROGRESSION.xpObjectiveMin + 1)),
      completed: false,
      claimed: false,
    })
  }
  return picked
}

function ensureObjectives(state: CityState, now: number): CityState {
  const date = utcDate(now)
  if (state.objectivesDate === date && state.objectives.length > 0) return state
  return { ...state, objectives: rollObjectives(now, `${state.id}:${date}:daily`), objectivesDate: date, rerollsUsed: 0 }
}

function bumpObjective(state: CityState, kind: ObjectiveKind, amount: number, target?: string): CityState {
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

function gainXp(state: CityState, amount: number): { state: CityState; events: GameEvent[] } {
  if (amount <= 0) return { state, events: [] }
  let { xp, level } = state
  xp += amount
  const events: GameEvent[] = []
  while (xp >= xpNeededForLevel(level)) {
    xp -= xpNeededForLevel(level)
    level += 1
    const unlocked = BUILDINGS.filter((b) => b.unlockLevel === level && !b.fixed).map((b) => b.id)
    events.push({ type: "level_up", level, unlocked })
  }
  if (!events.length) return { state: { ...state, xp }, events }
  return { state: { ...state, xp, level }, events }
}

// ---------------------------------------------------------------------------
// cost helpers

function canAfford(state: CityState, cost: Cost): boolean {
  if ((cost.coins ?? 0) > state.coins) return false
  for (const r of RESOURCES) {
    const need = cost[r] ?? 0
    if (need > 0 && state.inventory[r] < need) return false
  }
  return true
}

function payCost(state: CityState, cost: Cost, kind: LedgerEntry["kind"], reason: string, at: number, idempotencyKey?: string): CityState {
  let coins = state.coins - (cost.coins ?? 0)
  const inventory: Inventory = { ...state.inventory }
  for (const r of RESOURCES) inventory[r] -= cost[r] ?? 0
  let ledgerEntries = ledger(state, kind, "coins", -(cost.coins ?? 0), reason, at, idempotencyKey)
  for (const r of RESOURCES) {
    const amount = cost[r] ?? 0
    if (amount > 0) ledgerEntries = [...ledgerEntries, makeEntry(kind, r, -amount, reason, at, idempotencyKey)].slice(-LEDGER_LIMIT)
  }
  return { ...state, coins, inventory, ledger: ledgerEntries }
}

function grantResources(state: CityState, outputs: Partial<Record<Exclude<ResourceId, "coins">, number>>, kind: LedgerEntry["kind"], reason: string, at: number, idempotencyKey?: string): { state: CityState; granted: number } {
  const inventory: Inventory = { ...state.inventory }
  let granted = 0
  let entries = state.ledger
  for (const r of RESOURCES) {
    const amount = outputs[r] ?? 0
    if (amount <= 0) continue
    const space = Math.max(0, effectiveWarehouseCapacity(state) - inventory[r])
    const take = Math.min(amount, space)
    if (take <= 0) continue
    inventory[r] += take
    granted += take
    entries = [...entries, makeEntry(kind, r, take, reason, at, idempotencyKey)].slice(-LEDGER_LIMIT)
  }
  return { state: { ...state, inventory, ledger: entries }, granted }
}

// ---------------------------------------------------------------------------
// initial city

export function createInitialCity(id: string, now = Date.now()): CityState {
  // Blank canvas — the player founds the city by placing the City Hall first.
  const buildings: Building[] = []

  let state: CityState = {
    id,
    level: STARTING_CITY.level,
    xp: 0,
    coins: STARTING_CITY.coins,
    inventory: { timber: STARTING_CITY.resources.timber, stone: STARTING_CITY.resources.stone, planks: STARTING_CITY.resources.planks, bricks: 0, food: 0, metal: 0, goods: 0 },
    warehouseCapacity: STARTING_CITY.warehouseCapacityPerResource,
    buildings,
    pendingTaxes: 0,
    lastSettledAt: now,
    objectives: [],
    objectivesDate: "",
    rerollsUsed: 0,
    ledger: [],
    idempotencyKeys: [],
  }
  state = withConnectivity(state)
  state = ensureObjectives(state, now)
  return state
}

// ---------------------------------------------------------------------------
// settle — the only place time passes

function buildingStateAt(building: Building, at: number): Building {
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
  let cap = STARTING_CITY.warehouseCapacityPerResource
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
    people += houseCapacity(b, def) * occupancy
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
  for (const [r, amount] of Object.entries(job.outputs) as [Exclude<ResourceId, "coins">, number][]) {
    if (amount > 0 && inventory[r] + amount > warehouseCap) return false
  }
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
): void {
  const recipe = def.recipe
  if (!recipe) return
  const autoRun = b.autoRun ?? def.autoRun ?? true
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
        outputs: { ...recipe.outputs },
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

export function settle(city: CityState, now: number): { state: CityState; events: GameEvent[] } {
  const events: GameEvent[] = []
  const capMs = SIMULATION.settleCapHours * HOUR_MS
  const settleStart = Math.max(city.lastSettledAt, now - capMs)
  const windowMs = Math.max(0, now - settleStart)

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

  const bufferDelta = new Map<string, number>()
  const deliveredTotals: Partial<Record<Exclude<ResourceId, "coins">, number>> = {}
  const soldTotals: Partial<Record<Exclude<ResourceId, "coins">, number>> = {}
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
    if (!def?.recipe) continue
    const durationMs = def.recipe.durationSeconds * 1000
    for (const job of b.jobs) {
      if (job.status !== "running") continue
      let work = job.workDone
      if (work === undefined) {
        const total = Math.max(1, job.endsAt - job.startedAt || durationMs)
        const beforeWindow = Math.min(Math.max(0, settleStart - job.startedAt), total)
        work = durationMs * Math.min(1, beforeWindow / total)
      }
      jobWork.set(job.id, { work, durationMs })
    }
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
      const segmentBuildings = connectedBuildingsAt(city.buildings, segmentStart)
      const cov = computeCoverage(segmentBuildings)
      const stats = simulateBuildings(segmentBuildings)
      taxAccrual += stats.taxPerHour * hours
      const warehouseCap = warehouseCapFor(segmentBuildings)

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
        if (def.recipe) {
          advanceBuildingJobs(b, def, segmentStart, segmentEnd, inventory, warehouseCap, ledgerEntries, jobWork, jobsByBuilding, deliveredTotals)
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

  let state: CityState = {
    ...city,
    buildings,
    inventory,
    ledger: [...city.ledger, ...ledgerEntries].slice(-LEDGER_LIMIT),
    lastSettledAt: Math.max(city.lastSettledAt, now),
  }
  state = withConnectivity(state)

  if (windowMs > 0) {
    const stats = simulate(state)
    const cap = stats.taxPerHour * SIMULATION.pendingTaxesCapHours
    state = { ...state, pendingTaxes: Math.min(cap, state.pendingTaxes + taxAccrual) }
  }

  state = ensureObjectives(state, now)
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

  return { state, events }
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

export function validatePlacement(city: CityState, req: PlaceRequest): PlacementError | null {
  req = snapRequest(req)
  const def = BUILDING_BY_ID.get(req.type)
  if (!def) return err("not_found", "Unknown building type.")
  if (def.fixed) return err("locked", `${def.name} is part of your starting city.`)
  if (req.type === CITY_HALL_ID && city.buildings.some((b) => b.type === CITY_HALL_ID)) {
    return err("occupied", "Your city already has a City Hall.")
  }
  if (city.level < def.unlockLevel) return err("locked", `${def.name} unlocks at city level ${def.unlockLevel}.`)

  const rotation = req.rotation ?? 0
  const tiles = footprintTiles(def, req.x, req.y, rotation)
  if (tiles.some((t) => t.x < 0 || t.y < 0 || t.x >= GRID.width || t.y >= GRID.height)) {
    return err("out_of_bounds", "That footprint hangs off the map.")
  }
  const occupied = occupiedTiles(city.buildings)
  if (tiles.some((t) => occupied.has(key(t.x, t.y)))) return err("occupied", "Part of that footprint is already occupied.")
  if (!canAfford(city, def.cost)) return err("unaffordable", "You can't afford that yet.")

  // The City Hall seeds the network itself, so it doesn't need to touch a road.
  if (def.category !== "road" && def.id !== CITY_HALL_ID) {
    const connected = computeConnected(city.buildings)
    const networkTiles = new Set<string>()
    for (const b of city.buildings) {
      if (!connected.has(b.id)) continue
      const bd = defFor(b)
      if (!bd || (bd.category !== "road" && b.type !== CITY_HALL_ID)) continue
      for (const t of footprintTiles(bd, b.x, b.y, b.rotation)) networkTiles.add(key(t.x, t.y))
    }
    const touchesRoad = tiles.some((t) =>
      [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => networkTiles.has(key(t.x + dx, t.y + dy))),
    )
    if (!touchesRoad) return err("no_road", `${def.name} must touch a road connected to City Hall.`)
  }

  const providesUtility = (def.provides?.power ?? 0) > 0 || (def.provides?.water ?? 0) > 0
  if (def.category !== "road" && !providesUtility) {
    const stats = simulateBuildings(withConnectivityBuildings(city.buildings))
    if (stats.powerDemand > 0 && stats.powerSupply <= 0) return err("no_power", `${def.name} needs power — build a Power Plant first.`)
    if (stats.waterDemand > 0 && stats.waterSupply <= 0) return err("no_water", `${def.name} needs water — build a Water Tower first.`)
  }
  return null
}

export function placeBuilding(city: CityState, req: PlaceRequest, now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  req = snapRequest(req)
  const problem = validatePlacement(city, req)
  if (problem) return fail(problem)
  const def = BUILDING_BY_ID.get(req.type)!
  const rotation = req.rotation ?? 0

  let state = ensureObjectives(city, now)
  state = payCost(state, def.cost, "construction_cost", `Built ${def.name}`, now, idempotencyKey)

  const building: Building = {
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

  const xpGain = (def.cost.coins ?? 0) * PROGRESSION.xpPerCoinSpentOnConstruction
  const { state: xpState, events } = gainXp(state, xpGain)
  state = bumpObjective(xpState, "place_building", 1)
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey), events }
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
  state = withConnectivity(state)
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey) }
}

export interface MoveRequest {
  buildingId: string
  x: number
  y: number
  rotation?: Building["rotation"]
}

function roadNetworkTiles(buildings: Building[], excludeId?: string): Set<string> {
  const connected = computeConnected(buildings.filter((b) => b.id !== excludeId))
  const networkTiles = new Set<string>()
  for (const b of buildings) {
    if (b.id === excludeId || !connected.has(b.id)) continue
    const bd = defFor(b)
    if (!bd || (bd.category !== "road" && b.type !== CITY_HALL_ID)) continue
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
  if (tiles.some((t) => t.x < 0 || t.y < 0 || t.x >= GRID.width || t.y >= GRID.height)) {
    return err("out_of_bounds", "That footprint hangs off the map.")
  }
  const occupied = occupiedTiles(city.buildings.filter((b) => b.id !== target.id))
  if (tiles.some((t) => occupied.has(key(t.x, t.y)))) return err("occupied", "Part of that footprint is already occupied.")

  if (def.category !== "road") {
    const networkTiles = roadNetworkTiles(city.buildings, target.id)
    const touchesRoad = tiles.some((t) =>
      [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => networkTiles.has(key(t.x + dx, t.y + dy))),
    )
    if (!touchesRoad) return err("no_road", `${def.name} must touch a road connected to City Hall.`)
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
  let state: CityState = {
    ...city,
    buildings: city.buildings.map((b) => (b.id === buildingId ? { ...b, x, y, rotation: rotation ?? b.rotation } : b)),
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
  if (!def || def.category !== "housing") return fail(err("invalid_state", "Only houses can be upgraded."))
  if (target.status !== "active") return fail(err("under_construction", "That building isn't finished yet."))
  if (target.pendingLevel !== undefined) return fail(err("under_construction", "An upgrade is already in progress."))
  if (target.level >= HOUSING_UPGRADES.maxLevel) return fail(err("limit_reached", "That house is at maximum level."))

  const targetLevel = target.level + 1
  const scale = HOUSING_UPGRADES.costScale[targetLevel] ?? 1
  const timeScale = HOUSING_UPGRADES.timeScale[targetLevel] ?? 1
  const cost: Cost = {}
  for (const [k, v] of Object.entries(def.cost)) {
    if (v === undefined) continue
    ;(cost as Record<string, number>)[k] = Math.ceil(v * scale)
  }
  if (!canAfford(city, cost)) return fail(err("unaffordable", "You can't afford that upgrade."))

  let state = payCost(city, cost, "upgrade_cost", `Upgraded ${def.name}`, now, idempotencyKey)
  state = {
    ...state,
    buildings: state.buildings.map((b) =>
      b.id === buildingId ? { ...b, pendingLevel: targetLevel, endsAt: now + def.buildSeconds * timeScale * 1000 } : b,
    ),
  }
  const { state: xpState, events } = gainXp(state, (cost.coins ?? 0) * PROGRESSION.xpPerCoinSpentOnConstruction)
  state = bumpObjective(xpState, "upgrade_house", 1)
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey), events }
}

// ---------------------------------------------------------------------------
// taxes / collection

export function collectTaxes(city: CityState, now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const amount = city.pendingTaxes
  if (amount <= 0) return fail(err("invalid_state", "No taxes are waiting to be collected."))
  const coins = Math.floor(amount)
  let state: CityState = {
    ...city,
    coins: city.coins + coins,
    pendingTaxes: city.pendingTaxes - coins,
    ledger: [...city.ledger, makeEntry("taxes", "coins", coins, "Collected city taxes", now, idempotencyKey)].slice(-LEDGER_LIMIT),
  }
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
    const space = Math.max(0, effectiveWarehouseCapacity(state) - state.inventory[res])
    const take = Math.min(amount, space)
    if (take <= 0) return fail(err("storage_full", "Warehouse is full for that resource."))
    perResource[res] = (perResource[res] ?? 0) + take
    const inventory = { ...state.inventory, [res]: state.inventory[res] + take }
    state = {
      ...state,
      inventory,
      buildings: state.buildings.map((b) => (b.id === buildingId ? { ...b, buffer: b.buffer - take } : b)),
      ledger: [...state.ledger, makeEntry("collection", res, take, `Collected ${def.name} output`, now, idempotencyKey)].slice(-LEDGER_LIMIT),
    }
    collected = take
  } else if (def.sells) {
    // Shop buffer holds coins earned from sales.
    const amount = Math.floor(target.buffer)
    if (amount <= 0) return fail(err("invalid_state", "No sales to collect yet."))
    state = {
      ...state,
      coins: state.coins + amount,
      buildings: state.buildings.map((b) => (b.id === buildingId ? { ...b, buffer: b.buffer - amount } : b)),
      ledger: [...state.ledger, makeEntry("collection", "coins", amount, `Collected ${def.name} sales`, now, idempotencyKey)].slice(-LEDGER_LIMIT),
    }
    collected = amount
  } else if (def.recipe) {
    const ready = target.jobs.filter((j) => j.status === "ready")
    if (!ready.length) return fail(err("invalid_state", "No finished jobs to collect."))
    // Grant fully or not at all per job so partial outputs never strand inputs.
    const grantable = ready.every((job) =>
      (Object.entries(job.outputs) as [Exclude<ResourceId, "coins">, number][]).every(([r, amount]) => state.inventory[r] + amount <= effectiveWarehouseCapacity(state)),
    )
    if (!grantable) return fail(err("storage_full", "Warehouse is full — make room first."))
    let inventory: Inventory = { ...state.inventory }
    const entries: LedgerEntry[] = []
    for (const job of ready) {
      for (const [r, amount] of Object.entries(job.outputs) as [Exclude<ResourceId, "coins">, number][]) {
        inventory[r] += amount
        perResource[r] = (perResource[r] ?? 0) + amount
      }
      collected += Object.values(job.outputs).reduce((a, c) => a + c, 0)
      for (const [r, amount] of Object.entries(job.outputs) as [Exclude<ResourceId, "coins">, number][]) {
        entries.push(makeEntry("production_output", r, amount, `Collected ${def.name} job`, now, idempotencyKey))
      }
    }
    state = {
      ...state,
      inventory,
      buildings: state.buildings.map((b) => (b.id === buildingId ? { ...b, jobs: b.jobs.filter((j) => j.status !== "ready") } : b)),
      ledger: [...state.ledger, ...entries].slice(-LEDGER_LIMIT),
    }
  } else {
    return fail(err("invalid_recipe", "That building produces nothing."))
  }

  const { state: xpState, events } = gainXp(state, collected * PROGRESSION.xpPerUnitCollected)
  state = def.sells ? xpState : bumpObjective(xpState, "collect_goods", collected)
  for (const [r, amount] of Object.entries(perResource)) {
    if (amount > 0 && r !== "coins") state = bumpObjective(state, "produce_resource", amount, r)
  }
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey), events }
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
    outputs: { ...recipe.outputs },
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

  const inventory: Inventory = { ...city.inventory }
  const entries: LedgerEntry[] = []
  for (const r of RESOURCES) {
    const refund = Math.floor((job.inputs[r] ?? 0) * JOBS.cancelRefundFraction)
    if (refund <= 0) continue
    const space = Math.max(0, effectiveWarehouseCapacity(city) - inventory[r])
    const take = Math.min(refund, space)
    if (take <= 0) continue
    inventory[r] += take
    entries.push(makeEntry("adjustment", r, take, `Cancelled ${owner.type} job (50% refund)`, now, idempotencyKey))
  }
  const state: CityState = {
    ...city,
    inventory,
    ledger: [...city.ledger, ...entries].slice(-LEDGER_LIMIT),
    buildings: city.buildings.map((b) => (b.id === owner.id ? { ...b, jobs: b.jobs.filter((j) => j.id !== jobId) } : b)),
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
  if (objective.claimed) return fail(err("invalid_state", "Reward already claimed."))

  let state: CityState = {
    ...city,
    coins: city.coins + objective.rewardCoins,
    objectives: city.objectives.map((o) => (o.id === objectiveId ? { ...o, claimed: true } : o)),
    ledger: [...city.ledger, makeEntry("objective_reward", "coins", objective.rewardCoins, `Objective: ${objective.description}`, now, idempotencyKey)].slice(-LEDGER_LIMIT),
  }
  const { state: xpState, events } = gainXp(state, objective.rewardXp)
  state = xpState
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey), events }
}

export function rerollObjectives(city: CityState, now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const date = utcDate(now)
  const state = ensureObjectives(city, now)
  if (state.rerollsUsed >= PROGRESSION.freeRerollsPerDay) return fail(err("limit_reached", "No rerolls left today."))
  const kept = state.objectives.filter((o) => o.claimed)
  const fresh = rollObjectives(now, `${state.id}:${date}:reroll:${state.rerollsUsed}`).map((o, i) => ({ ...o, id: `obj-${date}-r${state.rerollsUsed}-${i}` }))
  return { ok: true, state: withIdempotencyKey({ ...state, objectives: [...kept, ...fresh], rerollsUsed: state.rerollsUsed + 1 }, idempotencyKey) }
}

// ---------------------------------------------------------------------------
// warehouse capacity (derived, not stored)

export function effectiveWarehouseCapacity(city: CityState): number {
  const connected = computeConnected(city.buildings)
  const bonus = city.buildings.reduce((sum, b) => {
    if (b.status !== "active" || !connected.has(b.id)) return sum
    const def = defFor(b)
    return sum + (def?.storageCapacity ?? 0)
  }, 0)
  return STARTING_CITY.warehouseCapacityPerResource + bonus
}
