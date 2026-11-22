// Mayor's Network — game engine. Pure functions over CityState.
// Everything derives from stored timestamps: settle(city, now) is the only
// place where time passes. Actions are validated, applied atomically, and
// recorded in the ledger.

import {
  BUILDING_BY_ID,
  BUILDINGS,
  GRID,
  HOUR_MS,
  HOUSING_UPGRADES,
  JOBS,
  PROGRESSION,
  RESOURCES,
  SIMULATION,
  STARTING_CITY,
  STARTING_LAYOUT,
  xpNeededForLevel,
  type BuildingDef,
  type Cost,
  type ResourceId,
} from "./config"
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

function makeEntry(kind: LedgerEntry["kind"], resource: ResourceId, delta: number, reason: string, at: number): LedgerEntry {
  return { id: uid("led"), at, kind, resource, delta, reason }
}

function ledger(
  state: CityState,
  kind: LedgerEntry["kind"],
  resource: ResourceId,
  delta: number,
  reason: string,
  idempotencyKey?: string,
): LedgerEntry[] {
  return [...state.ledger, { ...makeEntry(kind, resource, delta, reason, Date.now()), idempotencyKey }].slice(-LEDGER_LIMIT)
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
      if (!def || def.category !== "road") continue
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

function withConnectivity(state: CityState): CityState {
  const connected = computeConnected(state.buildings)
  let changed = false
  const buildings = state.buildings.map((b) => {
    const now = connected.has(b.id)
    if (b.connected === now) return b
    changed = true
    return { ...b, connected: now }
  })
  return changed ? { ...state, buildings } : state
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

/** A building does work only when finished and connected to the road network. */
export function isWorking(b: Building): boolean {
  return b.status === "active" && b.connected
}

export function simulate(city: CityState): CityStats {
  const working = city.buildings.filter(isWorking)
  const defs = working.map((b) => ({ b, def: defFor(b) })).filter((e): e is { b: Building; def: BuildingDef } => Boolean(e.def))

  // Happiness inputs first (they don't depend on population).
  const houses = defs.filter((e) => e.def.category === "housing")
  const services = defs.filter((e) => e.def.service)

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

  const avg = (values: number[]): number => (values.length ? values.reduce((a, c) => a + c, 0) / values.length : 0)

  const serviceBonus = avg(houses.map((e) => serviceBonusFor(e.b, e.def)))
  const pollutionPenalty = avg(houses.map((e) => pollutionFor(e.b, e.def)))

  const powerDemand = defs.reduce((sum, e) => {
    if (e.def.category === "road") return sum
    return sum + (e.def.category === "housing" ? SIMULATION.housePowerDemand : SIMULATION.otherPowerDemand)
  }, 0)
  const powerSupply = defs.reduce((sum, e) => sum + (e.def.powerSupply ?? 0), 0)
  const waterDemand = defs.reduce((sum, e) => {
    if (e.def.category === "road") return sum
    return sum + (e.def.category === "housing" ? SIMULATION.houseWaterDemand : SIMULATION.otherWaterDemand)
  }, 0)
  const waterSupply = defs.reduce((sum, e) => sum + (e.def.waterSupply ?? 0), 0)

  const ratio = (supply: number, demand: number) => (demand <= 0 ? 1 : Math.min(1, supply / demand))
  const powerRatio = ratio(powerSupply, powerDemand)
  const waterRatio = ratio(waterSupply, waterDemand)
  const utilityRatio = Math.min(powerRatio, waterRatio)

  const housingCapacity = houses.reduce((sum, e) => {
    const cap = e.def.housingCapacity ?? 0
    return sum + cap * Math.pow(HOUSING_UPGRADES.capacityMultiplierPerLevel, e.b.level - 1)
  }, 0)

  const jobs = defs.reduce((sum, e) => sum + (e.def.jobs ?? 0), 0)

  // Happiness uses pre-population values; occupancy then derives population.
  const placeholderHappiness = Math.min(
    SIMULATION.happinessMax,
    Math.max(SIMULATION.happinessMin, SIMULATION.happinessBase + serviceBonus - pollutionPenalty),
  )
  const occupancy = SIMULATION.occupancyBase + (1 - SIMULATION.occupancyBase) * (placeholderHappiness / 100)
  const population = Math.round(housingCapacity * occupancy)
  const workforce = population * SIMULATION.workforceFraction
  const employment = workforce <= 0 ? 1 : Math.min(1, jobs / workforce)

  const happiness = Math.round(
    Math.min(
      SIMULATION.happinessMax,
      Math.max(
        SIMULATION.happinessMin,
        SIMULATION.happinessBase +
          serviceBonus -
          SIMULATION.utilityHappinessPenalty * (1 - utilityRatio) -
          SIMULATION.employmentHappinessPenalty * (1 - employment) -
          pollutionPenalty,
      ),
    ),
  )

  const storeCount = defs.filter((e) => e.b.type === "general_store").length
  const taxPerHour =
    population *
    SIMULATION.taxCoinsPerPersonPerHour *
    (SIMULATION.taxHappinessFactorBase + happiness / SIMULATION.taxHappinessFactorDivisor) *
    (1 + SIMULATION.generalStoreTaxBonusPerStore * storeCount)

  return {
    population,
    housingCapacity: Math.round(housingCapacity),
    occupancy: Math.round(occupancy * 100) / 100,
    jobs,
    workforce: Math.round(workforce),
    employment: Math.round(employment * 100) / 100,
    powerDemand,
    powerSupply,
    waterDemand,
    waterSupply,
    utilityRatio: Math.round(utilityRatio * 100) / 100,
    happiness,
    taxPerHour,
    connectedBuildings: working.length,
    totalBuildings: city.buildings.length,
  }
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

function rollObjectives(now: number): Objective[] {
  const pool = [...OBJECTIVE_POOL]
  const picked: Objective[] = []
  for (let i = 0; i < PROGRESSION.dailyObjectiveCount && pool.length; i++) {
    const index = Math.floor(Math.random() * pool.length)
    const spec = pool.splice(index, 1)[0]
    picked.push({
      id: `obj-${utcDate(now)}-${i}`,
      kind: spec.kind,
      target: spec.target,
      description: spec.description,
      progress: 0,
      goal: spec.goal,
      rewardCoins: PROGRESSION.objectiveCoinRewardMin + Math.floor(Math.random() * (PROGRESSION.objectiveCoinRewardMax - PROGRESSION.objectiveCoinRewardMin + 1)),
      rewardXp: PROGRESSION.xpObjectiveMin + Math.floor(Math.random() * (PROGRESSION.xpObjectiveMax - PROGRESSION.xpObjectiveMin + 1)),
      completed: false,
      claimed: false,
    })
  }
  return picked
}

function ensureObjectives(state: CityState, now: number): CityState {
  const date = utcDate(now)
  if (state.objectivesDate === date && state.objectives.length > 0) return state
  return { ...state, objectives: rollObjectives(now), objectivesDate: date, rerollsUsed: 0 }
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
  let leveled = false
  while (xp >= xpNeededForLevel(level)) {
    xp -= xpNeededForLevel(level)
    level += 1
    leveled = true
  }
  if (!leveled) return { state: { ...state, xp }, events }
  const unlocked = BUILDINGS.filter((b) => b.unlockLevel === level && !b.fixed).map((b) => b.id)
  events.push({ type: "level_up", level, unlocked })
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

function payCost(state: CityState, cost: Cost, kind: LedgerEntry["kind"], reason: string, at: number): CityState {
  let coins = state.coins - (cost.coins ?? 0)
  const inventory: Inventory = { ...state.inventory }
  for (const r of RESOURCES) inventory[r] -= cost[r] ?? 0
  let ledgerEntries = ledger(state, kind, "coins", -(cost.coins ?? 0), reason)
  for (const r of RESOURCES) {
    const amount = cost[r] ?? 0
    if (amount > 0) ledgerEntries = [...ledgerEntries, makeEntry(kind, r, -amount, reason, at)].slice(-LEDGER_LIMIT)
  }
  return { ...state, coins, inventory, ledger: ledgerEntries }
}

function grantResources(state: CityState, outputs: Partial<Record<Exclude<ResourceId, "coins">, number>>, kind: LedgerEntry["kind"], reason: string, at: number): { state: CityState; granted: number } {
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
    entries = [...entries, makeEntry(kind, r, take, reason, at)].slice(-LEDGER_LIMIT)
  }
  return { state: { ...state, inventory, ledger: entries }, granted }
}

// ---------------------------------------------------------------------------
// initial city

export function createInitialCity(id: string, now = Date.now()): CityState {
  const buildings: Building[] = []
  const mk = (type: string, x: number, y: number, rotation: Building["rotation"] = 0): Building => ({
    id: uid("b"),
    type,
    x,
    y,
    rotation,
    level: 1,
    status: "active",
    endsAt: null,
    buffer: 0,
    connected: false,
    jobs: [],
  })

  buildings.push(mk(CITY_HALL_ID, STARTING_LAYOUT.cityHall.x, STARTING_LAYOUT.cityHall.y))
  for (const r of STARTING_LAYOUT.road) buildings.push(mk("road", r.x, r.y))
  buildings.push(mk("cottage", STARTING_LAYOUT.cottage.x, STARTING_LAYOUT.cottage.y))
  const farm = STARTING_LAYOUT.farm
  buildings.push(mk("farm", farm.x, farm.y))

  let state: CityState = {
    id,
    level: STARTING_CITY.level,
    xp: 0,
    coins: STARTING_CITY.coins,
    inventory: { timber: STARTING_CITY.resources.timber, stone: STARTING_CITY.resources.stone, planks: STARTING_CITY.resources.planks, bricks: 0, food: 0, metal: 0 },
    warehouseCapacity: STARTING_CITY.warehouseCapacityPerResource,
    buildings,
    pendingTaxes: 0,
    lastSettledAt: now,
    objectives: [],
    objectivesDate: "",
    rerollsUsed: 0,
    ledger: [],
  }
  state = withConnectivity(state)
  state = ensureObjectives(state, now)
  return state
}

// ---------------------------------------------------------------------------
// settle — the only place time passes

export function settle(city: CityState, now: number): { state: CityState; events: GameEvent[] } {
  const events: GameEvent[] = []
  const rawHours = Math.max(0, (now - city.lastSettledAt) / HOUR_MS)
  const hours = Math.min(rawHours, SIMULATION.settleCapHours)

  // 1. finish construction / upgrades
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

  // 2. production buffer accrual (active + connected resource buildings)
  if (hours > 0) {
    buildings = buildings.map((b) => {
      const def = defFor(b)
      if (!def?.produces || b.status !== "active") return b
      const produced = def.produces
      const gained = produced.perHour * hours
      const next = Math.min(produced.bufferSize, b.buffer + gained)
      return next === b.buffer ? b : { ...b, buffer: next }
    })

    // 3. processing jobs become ready
    buildings = buildings.map((b) =>
      b.jobs.some((j) => j.status === "running" && j.endsAt <= now)
        ? { ...b, jobs: b.jobs.map((j) => (j.status === "running" && j.endsAt <= now ? { ...j, status: "ready" as const } : j)) }
        : b,
    )
  }

  let state: CityState = { ...city, buildings, lastSettledAt: Math.max(city.lastSettledAt, now) }
  state = withConnectivity(state)

  // 4. taxes accrue against the settled population/happiness
  if (hours > 0) {
    const stats = simulate(state)
    const accrual = stats.taxPerHour * hours
    const cap = stats.taxPerHour * SIMULATION.pendingTaxesCapHours
    state = { ...state, pendingTaxes: Math.min(cap, state.pendingTaxes + accrual) }
  }

  // 5. daily objectives + population progress
  state = ensureObjectives(state, now)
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

export function validatePlacement(city: CityState, req: PlaceRequest): PlacementError | null {
  const def = BUILDING_BY_ID.get(req.type)
  if (!def) return err("not_found", "Unknown building type.")
  if (def.fixed) return err("locked", `${def.name} is part of your starting city.`)
  if (city.level < def.unlockLevel) return err("locked", `${def.name} unlocks at city level ${def.unlockLevel}.`)

  const rotation = req.rotation ?? 0
  const tiles = footprintTiles(def, req.x, req.y, rotation)
  if (tiles.some((t) => t.x < 0 || t.y < 0 || t.x >= GRID.width || t.y >= GRID.height)) {
    return err("out_of_bounds", "That footprint hangs off the map.")
  }
  const occupied = occupiedTiles(city.buildings)
  if (tiles.some((t) => occupied.has(key(t.x, t.y)))) return err("occupied", "Part of that footprint is already occupied.")
  if (!canAfford(city, def.cost)) return err("unaffordable", "You can't afford that yet.")

  if (def.category !== "road") {
    const connected = computeConnected(city.buildings)
    const networkTiles = new Set<string>()
    for (const b of city.buildings) {
      if (!connected.has(b.id)) continue
      const bd = defFor(b)
      if (!bd) continue
      for (const t of footprintTiles(bd, b.x, b.y, b.rotation)) networkTiles.add(key(t.x, t.y))
    }
    const touchesRoad = tiles.some((t) =>
      [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => networkTiles.has(key(t.x + dx, t.y + dy))),
    )
    if (!touchesRoad) return err("no_road", `${def.name} must touch a road connected to City Hall.`)
  }
  return null
}

export function placeBuilding(city: CityState, req: PlaceRequest, now = Date.now()): ActionResult {
  const problem = validatePlacement(city, req)
  if (problem) return fail(problem)
  const def = BUILDING_BY_ID.get(req.type)!
  const rotation = req.rotation ?? 0

  let state = ensureObjectives(city, now)
  state = payCost(state, def.cost, "construction_cost", `Built ${def.name}`, now)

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
  }
  state = { ...state, buildings: [...state.buildings, building] }
  state = withConnectivity(state)

  const xpGain = (def.cost.coins ?? 0) * PROGRESSION.xpPerCoinSpentOnConstruction
  const { state: xpState, events } = gainXp(state, xpGain)
  state = bumpObjective(xpState, "place_building", 1)
  return { ok: true, state, events }
}

// ---------------------------------------------------------------------------
// demolish / upgrade

export function demolishBuilding(city: CityState, buildingId: string): ActionResult {
  const target = city.buildings.find((b) => b.id === buildingId)
  if (!target) return fail(err("not_found", "Building not found."))
  if (target.type === CITY_HALL_ID) return fail(err("invalid_state", "The City Hall cannot be demolished."))
  let state: CityState = { ...city, buildings: city.buildings.filter((b) => b.id !== buildingId) }
  state = withConnectivity(state)
  return { ok: true, state }
}

export function upgradeBuilding(city: CityState, buildingId: string, now = Date.now()): ActionResult {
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

  let state = payCost(city, cost, "upgrade_cost", `Upgraded ${def.name}`, now)
  state = {
    ...state,
    buildings: state.buildings.map((b) =>
      b.id === buildingId ? { ...b, pendingLevel: targetLevel, endsAt: now + def.buildSeconds * timeScale * 1000 } : b,
    ),
  }
  const { state: xpState, events } = gainXp(state, (cost.coins ?? 0) * PROGRESSION.xpPerCoinSpentOnConstruction)
  state = bumpObjective(xpState, "upgrade_house", 1)
  return { ok: true, state, events }
}

// ---------------------------------------------------------------------------
// taxes / collection

export function collectTaxes(city: CityState, now = Date.now()): ActionResult {
  const amount = city.pendingTaxes
  if (amount <= 0) return fail(err("invalid_state", "No taxes are waiting to be collected."))
  const coins = Math.floor(amount)
  let state: CityState = {
    ...city,
    coins: city.coins + coins,
    pendingTaxes: city.pendingTaxes - coins,
    ledger: [...city.ledger, makeEntry("taxes", "coins", coins, "Collected city taxes", now)].slice(-LEDGER_LIMIT),
  }
  state = bumpObjective(state, "collect_taxes", coins)
  return { ok: true, state }
}

/** Collect a resource building's output buffer, or a processing building's ready jobs. */
export function collectBuildingOutput(city: CityState, buildingId: string, now = Date.now()): ActionResult {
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
      ledger: [...state.ledger, makeEntry("collection", res, take, `Collected ${def.name} output`, now)].slice(-LEDGER_LIMIT),
    }
    collected = take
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
        entries.push(makeEntry("production_output", r, amount, `Collected ${def.name} job`, now))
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
  state = bumpObjective(xpState, "collect_goods", collected)
  for (const [r, amount] of Object.entries(perResource)) {
    if (amount > 0) state = bumpObjective(state, "produce_resource", amount, r)
  }
  return { ok: true, state, events }
}

// ---------------------------------------------------------------------------
// production jobs

export function startProductionJob(city: CityState, buildingId: string, now = Date.now()): ActionResult {
  const target = city.buildings.find((b) => b.id === buildingId)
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
    if (need > 0 && city.inventory[r] < need) return fail(err("insufficient_input", `Not enough ${r}.`))
  }

  const inputs = { ...recipe.inputs }
  const inventory: Inventory = { ...city.inventory }
  for (const r of RESOURCES) inventory[r] -= recipe.inputs[r] ?? 0
  let entries = city.ledger
  for (const r of RESOURCES) {
    const amount = recipe.inputs[r] ?? 0
    if (amount > 0) entries = [...entries, makeEntry("production_input", r, -amount, `Started ${def.name} job`, now)].slice(-LEDGER_LIMIT)
  }
  const job: ProductionJob = {
    id: uid("job"),
    buildingId,
    inputs,
    outputs: { ...recipe.outputs },
    startedAt: now,
    endsAt: now + recipe.durationSeconds * 1000,
    status: "running",
  }
  const state: CityState = {
    ...city,
    inventory,
    ledger: entries,
    buildings: city.buildings.map((b) => (b.id === buildingId ? { ...b, jobs: [...b.jobs, job] } : b)),
  }
  return { ok: true, state }
}

export function cancelProductionJob(city: CityState, jobId: string, now = Date.now()): ActionResult {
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
    entries.push(makeEntry("adjustment", r, take, `Cancelled ${owner.type} job (50% refund)`, now))
  }
  const state: CityState = {
    ...city,
    inventory,
    ledger: [...city.ledger, ...entries].slice(-LEDGER_LIMIT),
    buildings: city.buildings.map((b) => (b.id === owner.id ? { ...b, jobs: b.jobs.filter((j) => j.id !== jobId) } : b)),
  }
  return { ok: true, state }
}

// ---------------------------------------------------------------------------
// objectives

export function claimObjective(city: CityState, objectiveId: string, now = Date.now()): ActionResult {
  const objective = city.objectives.find((o) => o.id === objectiveId)
  if (!objective) return fail(err("not_found", "Objective not found."))
  if (!objective.completed) return fail(err("invalid_state", "That objective isn't complete yet."))
  if (objective.claimed) return fail(err("invalid_state", "Reward already claimed."))

  let state: CityState = {
    ...city,
    coins: city.coins + objective.rewardCoins,
    objectives: city.objectives.map((o) => (o.id === objectiveId ? { ...o, claimed: true } : o)),
    ledger: [...city.ledger, makeEntry("objective_reward", "coins", objective.rewardCoins, `Objective: ${objective.description}`, now)].slice(-LEDGER_LIMIT),
  }
  const { state: xpState, events } = gainXp(state, objective.rewardXp)
  state = xpState
  return { ok: true, state, events }
}

export function rerollObjectives(city: CityState, now = Date.now()): ActionResult {
  const date = utcDate(now)
  const state = ensureObjectives(city, now)
  if (state.rerollsUsed >= PROGRESSION.freeRerollsPerDay) return fail(err("limit_reached", "No rerolls left today."))
  const kept = state.objectives.filter((o) => o.claimed)
  const fresh = rollObjectives(now).map((o, i) => ({ ...o, id: `obj-${date}-r${state.rerollsUsed}-${i}` }))
  return { ok: true, state: { ...state, objectives: [...kept, ...fresh], rerollsUsed: state.rerollsUsed + 1 } }
}

// ---------------------------------------------------------------------------
// warehouse capacity (derived, not stored)

export function effectiveWarehouseCapacity(city: CityState): number {
  const bonus = city.buildings.reduce((sum, b) => {
    if (!isWorking(b)) return sum
    const def = defFor(b)
    return sum + (def?.storageCapacity ?? 0)
  }, 0)
  return STARTING_CITY.warehouseCapacityPerResource + bonus
}
