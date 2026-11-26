// Mayor's Network — all balance numbers live here. No magic numbers in logic.

import type { ObjectiveKind } from "./types"

export const GRID = {
  width: 48,
  height: 48,
} as const

/** Cells on each edge reserved as wild terrain — nothing can be built there. */
export const BUILD_MARGIN = 2

export const STARTING_CITY = {
  level: 1,
  coins: 1000,
  resources: { timber: 50, stone: 50, planks: 20 },
  warehouseCapacityPerResource: 100,
} as const

export type ResourceId = "coins" | "timber" | "stone" | "planks" | "bricks" | "food" | "metal" | "goods"

export const RESOURCES: readonly Exclude<ResourceId, "coins">[] = [
  "timber",
  "stone",
  "planks",
  "bricks",
  "food",
  "metal",
  "goods",
] as const

export type Cost = Partial<Record<Exclude<ResourceId, "coins">, number>> & { coins?: number }

export type BuildingCategory =
  | "housing"
  | "resource"
  | "commercial"
  | "industry"
  | "utility"
  | "service"
  | "park"
  | "storage"
  | "road"

/** Utility / service network kinds that coverage is computed for. */
export type NetKind = "power" | "water" | "sewage" | "garbage" | "fire" | "police" | "clinic" | "school" | "transport"

export interface UtilityNeeds {
  /** Units of power demanded (1 unit ≈ 1 household). */
  power?: number
  /** Units of water demanded. */
  water?: number
}

export interface ShopSales {
  /** Resources the shop sells to residents. */
  resources: Exclude<ResourceId, "coins">[]
  /** Coins earned per unit sold. */
  pricePerUnit: number
  /** Max units sold per hour across all resources. */
  maxPerHour: number
  /** Shop radius in grid cells that residents are drawn from. */
  customerRadius: number
  /** Per-person hourly consumption rate per resource. */
  consumptionPerHour: Partial<Record<Exclude<ResourceId, "coins">, number>>
}

export interface BuildingDef {
  id: string
  name: string
  category: BuildingCategory
  width: number
  height: number
  cost: Cost
  buildSeconds: number // 0 = instant (roads)
  unlockLevel: number
  // resource production (resource category)
  produces?: { resource: Exclude<ResourceId, "coins">; perHour: number; bufferSize: number }
  // processing (industry category) — autoRun factories keep working unattended
  recipe?: {
    inputs: Cost
    outputs: Partial<Record<Exclude<ResourceId, "coins">, number>>
    durationSeconds: number
    jobSlots: number
  }
  /** When false the building only runs jobs started manually from the UI. */
  autoRun?: boolean
  // jobs contributed to the city
  jobs?: number
  // retail (commercial category) — sells warehouse stock to residents
  sells?: ShopSales
  // utility / service coverage provision
  provides?: { power?: number; water?: number; range: number }
  needs?: UtilityNeeds
  // service coverage for happiness / municipal services
  service?: { kind: string; radius: number; capacity?: number }
  // pollution emitted (penalizes nearby houses)
  pollution?: number
  // extra warehouse capacity granted per building (storage category)
  storageCapacity?: number
  // fraction added to the city tax rate per connected building (bank, store…)
  taxBonus?: number
  // pre-placed, not buildable from the catalog
  fixed?: boolean
}

export const BUILDINGS: readonly BuildingDef[] = [
  // ---- roads (2 cells wide, snap to even coordinates) ----
  {
    id: "dirt_road",
    name: "Dirt Road",
    category: "road",
    width: 2,
    height: 2,
    cost: { coins: 5 },
    buildSeconds: 0,
    unlockLevel: 1,
  },
  {
    id: "street",
    name: "Street",
    category: "road",
    width: 2,
    height: 2,
    cost: { coins: 10 },
    buildSeconds: 0,
    unlockLevel: 1,
  },
  {
    id: "roundabout",
    name: "Roundabout",
    category: "road",
    width: 4,
    height: 4,
    cost: { coins: 80 },
    buildSeconds: 0,
    unlockLevel: 4,
  },
  {
    id: "avenue",
    name: "Avenue",
    category: "road",
    width: 2,
    height: 2,
    cost: { coins: 30 },
    buildSeconds: 0,
    unlockLevel: 6,
  },
  {
    id: "highway",
    name: "Highway",
    category: "road",
    width: 2,
    height: 2,
    cost: { coins: 80 },
    buildSeconds: 0,
    unlockLevel: 14,
  },
  // ---- housing ----
  {
    id: "cottage",
    name: "Cottage",
    category: "housing",
    width: 2,
    height: 2,
    cost: { coins: 100 },
    buildSeconds: 60,
    unlockLevel: 1,
    needs: { power: 1, water: 1 },
  },
  {
    id: "small_house",
    name: "Small House",
    category: "housing",
    width: 2,
    height: 2,
    cost: { coins: 250, planks: 10 },
    buildSeconds: 180,
    unlockLevel: 2,
    needs: { power: 2, water: 2 },
  },
  {
    id: "townhouse",
    name: "Townhouse Row",
    category: "housing",
    width: 4,
    height: 2,
    cost: { coins: 600, planks: 20, bricks: 10 },
    buildSeconds: 600,
    unlockLevel: 4,
    needs: { power: 4, water: 4 },
  },
  {
    id: "apartment_block",
    name: "Apartment Block",
    category: "housing",
    width: 4,
    height: 4,
    cost: { coins: 1500, bricks: 30, metal: 20 },
    buildSeconds: 1800,
    unlockLevel: 6,
    needs: { power: 10, water: 10 },
  },
  {
    id: "highrise",
    name: "Highrise",
    category: "housing",
    width: 4,
    height: 4,
    cost: { coins: 3500, bricks: 60, metal: 40 },
    buildSeconds: 3600,
    unlockLevel: 9,
    needs: { power: 22, water: 22 },
  },
  // ---- resources ----
  {
    id: "farm",
    name: "Farm",
    category: "resource",
    width: 4,
    height: 4,
    cost: { coins: 150 },
    buildSeconds: 120,
    unlockLevel: 1,
    produces: { resource: "food", perHour: 12, bufferSize: 24 },
    needs: { water: 1 },
    jobs: 4,
  },
  {
    id: "forestry_camp",
    name: "Forestry Camp",
    category: "resource",
    width: 4,
    height: 4,
    cost: { coins: 200 },
    buildSeconds: 180,
    unlockLevel: 1,
    produces: { resource: "timber", perHour: 10, bufferSize: 20 },
    jobs: 5,
  },
  {
    id: "quarry",
    name: "Quarry",
    category: "resource",
    width: 4,
    height: 4,
    cost: { coins: 400, planks: 20 },
    buildSeconds: 300,
    unlockLevel: 3,
    produces: { resource: "stone", perHour: 8, bufferSize: 16 },
    needs: { power: 1 },
    jobs: 5,
  },
  {
    id: "iron_mine",
    name: "Iron Mine",
    category: "resource",
    width: 4,
    height: 4,
    cost: { coins: 800, planks: 30 },
    buildSeconds: 420,
    unlockLevel: 5,
    produces: { resource: "metal", perHour: 6, bufferSize: 12 },
    needs: { power: 1 },
    jobs: 6,
  },
  // ---- raw factories (selectable recipes, see FACTORY_RECIPES) ----
  ...(
    [
      ["metal_factory", "Metal Factory", 1, 300],
      ["wood_factory", "Wood Factory", 1, 300],
      ["plastic_factory", "Plastic Factory", 3, 600],
      ["seed_factory", "Seed Factory", 4, 800],
      ["mineral_factory", "Mineral Factory", 6, 1200],
      ["chemical_factory", "Chemical Factory", 9, 2000],
    ] as const
  ).map(
    ([id, name, unlockLevel, coins]): BuildingDef => ({
      id,
      name,
      category: "industry",
      width: 4,
      height: 4,
      cost: { coins },
      buildSeconds: 60,
      unlockLevel,
      jobs: 4,
    }),
  ),
  // ---- industry (auto-run factories) ----
  {
    id: "lumber_mill",
    name: "Lumber Mill",
    category: "industry",
    width: 4,
    height: 4,
    cost: { coins: 500 },
    buildSeconds: 480,
    unlockLevel: 3,
    recipe: {
      inputs: { timber: 6 },
      outputs: { planks: 5 },
      durationSeconds: 1200,
      jobSlots: 2,
    },
    autoRun: true,
    jobs: 6,
  },
  {
    id: "brickworks",
    name: "Brickworks",
    category: "industry",
    width: 4,
    height: 4,
    cost: { coins: 800, planks: 20 },
    buildSeconds: 720,
    unlockLevel: 5,
    recipe: {
      inputs: { stone: 6 },
      outputs: { bricks: 5 },
      durationSeconds: 1800,
      jobSlots: 2,
    },
    autoRun: true,
    jobs: 8,
  },
  {
    id: "factory",
    name: "Goods Factory",
    category: "industry",
    width: 6,
    height: 4,
    cost: { coins: 1500, planks: 40, metal: 20 },
    buildSeconds: 900,
    unlockLevel: 7,
    recipe: {
      inputs: { planks: 4, metal: 2 },
      outputs: { goods: 8 },
      durationSeconds: 1200,
      jobSlots: 2,
    },
    autoRun: true,
    jobs: 10,
  },
  // ---- commercial ----
  {
    id: "general_store",
    name: "General Store",
    category: "commercial",
    width: 2,
    height: 2,
    cost: { coins: 300 },
    buildSeconds: 240,
    unlockLevel: 2,
    jobs: 6,
    taxBonus: 0.02,
    sells: {
      resources: ["goods"],
      pricePerUnit: 3,
      maxPerHour: 6,
      customerRadius: 8,
      consumptionPerHour: { goods: 0.03 },
    },
  },
  {
    id: "grocery",
    name: "Grocery",
    category: "commercial",
    width: 4,
    height: 2,
    cost: { coins: 500, planks: 10 },
    buildSeconds: 300,
    unlockLevel: 3,
    jobs: 6,
    sells: {
      resources: ["food"],
      pricePerUnit: 2,
      maxPerHour: 10,
      customerRadius: 8,
      consumptionPerHour: { food: 0.05 },
    },
  },
  {
    id: "cafe",
    name: "Café",
    category: "commercial",
    width: 2,
    height: 2,
    cost: { coins: 400 },
    buildSeconds: 240,
    unlockLevel: 4,
    jobs: 4,
    service: { kind: "cafe", radius: 5 },
  },
  {
    id: "market_square",
    name: "Market Square",
    category: "commercial",
    width: 4,
    height: 4,
    cost: { coins: 1100, planks: 20 },
    buildSeconds: 480,
    unlockLevel: 5,
    jobs: 8,
    sells: {
      resources: ["goods", "food"],
      pricePerUnit: 3,
      maxPerHour: 12,
      customerRadius: 10,
      consumptionPerHour: { goods: 0.03, food: 0.05 },
    },
  },
  {
    id: "bank",
    name: "Bank",
    category: "commercial",
    width: 4,
    height: 2,
    cost: { coins: 1200, bricks: 20 },
    buildSeconds: 600,
    unlockLevel: 8,
    jobs: 8,
    taxBonus: 0.1,
  },
  {
    id: "mall",
    name: "Mall",
    category: "commercial",
    width: 6,
    height: 4,
    cost: { coins: 3000, bricks: 50, metal: 30 },
    buildSeconds: 1200,
    unlockLevel: 11,
    jobs: 20,
    sells: {
      resources: ["goods"],
      pricePerUnit: 4,
      maxPerHour: 40,
      customerRadius: 14,
      consumptionPerHour: { goods: 0.03 },
    },
  },
  // ---- crafting shops (selectable recipes, see ITEM_RECIPES) ----
  ...(
    [
      ["hardware_store", "Hardware Store", 1, 400, 120],
      ["farmers_market", "Farmers Market", 4, 700, 180],
      ["fashion_store", "Fashion Store", 6, 1000, 240],
      // added content (Req 25)
      ["bakery", "Bakery", 11, 1800, 300],
      ["electronics_store", "Electronics Store", 13, 3000, 420],
      ["furniture_store", "Furniture Store", 15, 4000, 480],
    ] as const
  ).map(
    ([id, name, unlockLevel, coins, buildSeconds]): BuildingDef => ({
      id,
      name,
      category: "commercial",
      width: 2,
      height: 2,
      cost: { coins },
      buildSeconds,
      unlockLevel,
      jobs: 4,
    }),
  ),
  // ---- trade ----
  {
    id: "trade_depot",
    name: "Trade Depot",
    category: "commercial",
    width: 4,
    height: 2,
    cost: { coins: 1500 },
    buildSeconds: 300,
    unlockLevel: 3,
    jobs: 6,
  },
  {
    id: "global_trade_hq",
    name: "Global Trade HQ",
    category: "commercial",
    width: 4,
    height: 4,
    cost: { coins: 4000 },
    buildSeconds: 900,
    unlockLevel: 5,
    jobs: 10,
  },
  // ---- cargo (Req 24.1) ----
  {
    id: "cargo_dock",
    name: "Cargo Dock",
    category: "commercial",
    width: 4,
    height: 2,
    cost: { coins: 2500 },
    buildSeconds: 600,
    unlockLevel: 8,
    jobs: 6,
  },
  // ---- utilities ----
  {
    id: "wind_turbine",
    name: "Wind Turbine",
    category: "utility",
    width: 2,
    height: 2,
    cost: { coins: 400 },
    buildSeconds: 180,
    unlockLevel: 2,
    provides: { power: 6, range: 12 },
    jobs: 1,
  },
  {
    id: "power_plant",
    name: "Coal Plant",
    category: "utility",
    width: 4,
    height: 4,
    cost: { coins: 1000 },
    buildSeconds: 600,
    unlockLevel: 2,
    provides: { power: 40, range: 18 },
    pollution: 2,
    jobs: 4,
  },
  {
    id: "solar_farm",
    name: "Solar Farm",
    category: "utility",
    width: 4,
    height: 4,
    cost: { coins: 1200, planks: 20 },
    buildSeconds: 600,
    unlockLevel: 6,
    provides: { power: 16, range: 16 },
    jobs: 2,
  },
  {
    id: "water_tower",
    name: "Water Tower",
    category: "utility",
    width: 2,
    height: 2,
    cost: { coins: 500 },
    buildSeconds: 300,
    unlockLevel: 2,
    provides: { water: 12, range: 12 },
  },
  {
    id: "water_pump",
    name: "Pump Station",
    category: "utility",
    width: 4,
    height: 2,
    cost: { coins: 900, planks: 20 },
    buildSeconds: 420,
    unlockLevel: 5,
    provides: { water: 30, range: 20 },
    needs: { power: 1 },
    jobs: 4,
  },
  {
    id: "sewage_outlet",
    name: "Sewage Outlet",
    category: "utility",
    width: 2,
    height: 2,
    cost: { coins: 600 },
    buildSeconds: 300,
    unlockLevel: 3,
    service: { kind: "sewage", radius: 14, capacity: 40 },
    pollution: 1,
    jobs: 2,
  },
  {
    id: "sewage_plant",
    name: "Sewage Treatment Plant",
    category: "utility",
    width: 4,
    height: 4,
    cost: { coins: 2000 },
    buildSeconds: 900,
    unlockLevel: 9,
    service: { kind: "sewage", radius: 22, capacity: 160 },
    jobs: 6,
  },
  {
    id: "garbage_dump",
    name: "Garbage Dump",
    category: "utility",
    width: 2,
    height: 2,
    cost: { coins: 700 },
    buildSeconds: 300,
    unlockLevel: 3,
    service: { kind: "garbage", radius: 14, capacity: 40 },
    pollution: 1,
    jobs: 2,
  },
  {
    id: "recycling_center",
    name: "Recycling Center",
    category: "utility",
    width: 4,
    height: 4,
    cost: { coins: 2200 },
    buildSeconds: 900,
    unlockLevel: 10,
    service: { kind: "garbage", radius: 22, capacity: 160 },
    jobs: 6,
  },
  // ---- services ----
  {
    id: "bus_stop",
    name: "Bus Stop",
    category: "service",
    width: 2,
    height: 2,
    cost: { coins: 500 },
    buildSeconds: 180,
    unlockLevel: 4,
    service: { kind: "transport", radius: 10, capacity: 30 },
    jobs: 2,
  },
  {
    id: "train_station",
    name: "Train Station",
    category: "service",
    width: 4,
    height: 2,
    cost: { coins: 3000 },
    buildSeconds: 1200,
    unlockLevel: 12,
    service: { kind: "transport", radius: 22, capacity: 150 },
    jobs: 10,
  },
  {
    id: "fire_station",
    name: "Fire Station",
    category: "service",
    width: 4,
    height: 2,
    cost: { coins: 900 },
    buildSeconds: 600,
    unlockLevel: 5,
    service: { kind: "fire", radius: 14, capacity: 30 },
    jobs: 8,
  },
  {
    id: "police_station",
    name: "Police Station",
    category: "service",
    width: 4,
    height: 2,
    cost: { coins: 1200, bricks: 10 },
    buildSeconds: 600,
    unlockLevel: 6,
    service: { kind: "police", radius: 14, capacity: 30 },
    jobs: 8,
  },
  {
    id: "clinic",
    name: "Clinic",
    category: "service",
    width: 4,
    height: 4,
    cost: { coins: 1000, bricks: 20 },
    buildSeconds: 600,
    unlockLevel: 7,
    service: { kind: "clinic", radius: 16, capacity: 40 },
    jobs: 8,
  },
  {
    id: "school",
    name: "School",
    category: "service",
    width: 4,
    height: 4,
    cost: { coins: 1500, bricks: 30, planks: 10 },
    buildSeconds: 900,
    unlockLevel: 8,
    service: { kind: "school", radius: 16, capacity: 40 },
    jobs: 10,
  },
  {
    id: "city_hall",
    name: "City Hall",
    category: "service",
    width: 4,
    height: 4,
    cost: {},
    buildSeconds: 0,
    unlockLevel: 1,
    jobs: 8,
    provides: { power: 8, water: 8, range: 12 },
  },
  // ---- parks ----
  {
    id: "park",
    name: "Pocket Park",
    category: "park",
    width: 2,
    height: 2,
    cost: { coins: 200 },
    buildSeconds: 120,
    unlockLevel: 2,
    service: { kind: "park", radius: 6 },
  },
  {
    id: "playground",
    name: "Playground",
    category: "park",
    width: 4,
    height: 2,
    cost: { coins: 350 },
    buildSeconds: 180,
    unlockLevel: 3,
    service: { kind: "playground", radius: 8 },
  },
  {
    id: "plaza",
    name: "Plaza with Fountain",
    category: "park",
    width: 4,
    height: 4,
    cost: { coins: 1100, planks: 20 },
    buildSeconds: 480,
    unlockLevel: 5,
    service: { kind: "plaza", radius: 10 },
  },
  {
    id: "sports_field",
    name: "Sports Field",
    category: "park",
    width: 6,
    height: 4,
    cost: { coins: 1400, planks: 30 },
    buildSeconds: 600,
    unlockLevel: 6,
    service: { kind: "sports", radius: 12 },
  },
  {
    id: "lake_park",
    name: "Lake Park",
    category: "park",
    width: 6,
    height: 6,
    cost: { coins: 2500, planks: 40 },
    buildSeconds: 900,
    unlockLevel: 9,
    service: { kind: "lake", radius: 14 },
  },
  // ---- storage ----
  {
    id: "warehouse",
    name: "Warehouse",
    category: "storage",
    width: 4,
    height: 4,
    cost: { coins: 600, planks: 30 },
    buildSeconds: 480,
    unlockLevel: 3,
    storageCapacity: 100, // +100 storage per resource per Warehouse
  },
  // ---- specialization buildings (bonuses live in SPECIALIZATIONS) ----
  { id: "spec_flower_garden", name: "Flower Garden", category: "park", width: 2, height: 2, cost: { coins: 300 }, buildSeconds: 120, unlockLevel: 2 },
  { id: "spec_fountain_park", name: "Fountain Park", category: "park", width: 2, height: 2, cost: { coins: 1200 }, buildSeconds: 480, unlockLevel: 6 },
  { id: "spec_library", name: "Library", category: "park", width: 2, height: 2, cost: { coins: 2000 }, buildSeconds: 900, unlockLevel: 8 },
  { id: "spec_university", name: "University", category: "park", width: 2, height: 2, cost: { coins: 6000 }, buildSeconds: 3600, unlockLevel: 14 },
  { id: "spec_cinema", name: "Cinema", category: "park", width: 2, height: 2, cost: { coins: 3000 }, buildSeconds: 1200, unlockLevel: 10 },
  { id: "spec_stadium", name: "Stadium", category: "park", width: 2, height: 2, cost: { coins: 12000 }, buildSeconds: 5400, unlockLevel: 18 },
  { id: "spec_casino", name: "Casino", category: "park", width: 2, height: 2, cost: { coins: 20000 }, buildSeconds: 7200, unlockLevel: 20 },
  { id: "spec_statue", name: "Grand Statue", category: "park", width: 2, height: 2, cost: { coins: 8000 }, buildSeconds: 3600, unlockLevel: 12 },
  { id: "spec_monument", name: "Monument", category: "park", width: 2, height: 2, cost: { coins: 30000 }, buildSeconds: 10800, unlockLevel: 22 },
  { id: "spec_bus_depot", name: "Bus Depot", category: "park", width: 2, height: 2, cost: { coins: 2500 }, buildSeconds: 900, unlockLevel: 9 },
  { id: "spec_subway", name: "Subway Station", category: "park", width: 2, height: 2, cost: { coins: 9000 }, buildSeconds: 3600, unlockLevel: 16 },
] as const

// Housing capacity lives here (people at level 1) — kept out of the table above
// for readability; looked up by id in engine via HOUSING_CAPACITY.
export const HOUSING_CAPACITY: Record<string, number> = {
  cottage: 4,
  small_house: 8,
  townhouse: 16,
  apartment_block: 40,
  highrise: 90,
}

export const BUILDING_BY_ID: ReadonlyMap<string, BuildingDef> = new Map(
  BUILDINGS.map((b) => [b.id, b]),
)

export const HOUSING_UPGRADES = {
  maxLevel: 3,
  capacityMultiplierPerLevel: 1.5, // +50% per level
  // cost/time scale per target level, applied to base building cost
  costScale: [0, 0, 0.5, 1.0] as const, // index = target level; L1→2 costs 50% of base, L2→3 costs 100%
  timeScale: [0, 0, 0.5, 1.0] as const,
} as const

/** People per household — used to turn housing capacity into utility demand. */
export const PEOPLE_PER_HOUSEHOLD = 4

// Population / utilities / jobs / happiness / taxes (§7)
export const SIMULATION = {
  occupancyBase: 0.5, // occupancy = base + (1-base) * happiness/100
  unservedOccupancy: 0.25, // houses without power or water hold only this occupancy
  workforceFraction: 0.6, // workforce = population * 0.6
  serviceHappinessPerType: 5,
  serviceHappinessMax: 20,
  employmentHappinessPenalty: 10, // × (1 - employment)
  noPoliceHappinessPenalty: 5, // houses outside police coverage
  happinessBase: 50,
  happinessMin: 0,
  happinessMax: 100,
  taxCoinsPerPersonPerHour: 1,
  taxHappinessFactorBase: 0.5, // × (0.5 + happiness/200)
  taxHappinessFactorDivisor: 200,
  pendingTaxesCapHours: 24,
  settleCapHours: 24, // offline progress caps: taxes, buffers, production accrual
  pollutionPenaltyPerPointNearHouse: 1, // happiness points per pollution within radius
  pollutionRadius: 6,
  /** Houses need a clinic or school in coverage to use levels above this. */
  serviceLevelCap: 2,
} as const

// XP / levels / objectives (§8)
export const PROGRESSION = {
  xpPerCoinSpentOnConstruction: 0.1, // building cost ÷ 10
  xpPerUnitCollected: 1,
  xpObjectiveMin: 50,
  xpObjectiveMax: 150,
  objectiveCoinRewardMin: 50,
  objectiveCoinRewardMax: 200,
  dailyObjectiveCount: 3,
  freeRerollsPerDay: 1,
  levelXpBase: 100,
  levelXpExponent: 1.5, // xp_needed = 100 * level^1.5
} as const

export function xpNeededForLevel(level: number): number {
  return Math.floor(PROGRESSION.levelXpBase * Math.pow(level, PROGRESSION.levelXpExponent))
}

// Production jobs (§6)
export const JOBS = {
  cancelRefundFraction: 0.5,
} as const

// Marketplace — Release 2 (§9), config now so the schema supports it later
export const MARKET = {
  sellFeeFraction: 0.05,
  priceBandFraction: 0.5, // ±50% of reference price
  defaultListingHours: 24,
  contractMaxHours: 72,
  regionMinCities: 100,
  regionMaxCities: 200,
  municipalExchangeSpread: 0.1, // buys ~10% under / sells ~10% over reference
} as const

export const MARKET_REFERENCE_PRICES: Record<Exclude<ResourceId, "coins">, number> = {
  timber: 4,
  stone: 3,
  planks: 6,
  bricks: 8,
  food: 2,
  metal: 12,
  goods: 5,
} as const

export const DAY_MS = 24 * 60 * 60 * 1000
export const HOUR_MS = 60 * 60 * 1000

// =====================================================================
// SimCity BuildIt parity tables (spec: simcity-buildit-parity)
// Every entry carries an `unlockLevel` (or a Population threshold for
// Specializations). Pure data — no logic beyond table generation.
// =====================================================================

// ---- ids ----

/** Raw materials produced by Raw_Factories. */
export type MaterialId = "metal" | "wood" | "plastic" | "seeds" | "minerals" | "chemicals"
export const MATERIAL_IDS: readonly MaterialId[] = ["metal", "wood", "plastic", "seeds", "minerals", "chemicals"] as const

/** Crafted items produced by Commercial_Buildings (construction + consumer goods). */
export type ItemId =
  | "planks"
  | "bricks"
  | "cement"
  | "glass"
  | "tools"
  | "vegetables"
  | "flour_bag"
  | "cap"
  | "shoes"
  | "bread"
  | "circuit"
  | "phone"
  | "chair"
  | "sofa"
  | "furniture_set"
export const ITEM_IDS: readonly ItemId[] = [
  "planks",
  "bricks",
  "cement",
  "glass",
  "tools",
  "vegetables",
  "flour_bag",
  "cap",
  "shoes",
  "bread",
  "circuit",
  "phone",
  "chair",
  "sofa",
  "furniture_set",
] as const

export type SpecialItemId = "shovel" | "plot_marker" | "key" | "blueprint"
export const SPECIAL_ITEM_IDS: readonly SpecialItemId[] = ["shovel", "plot_marker", "key", "blueprint"] as const

export type ServiceNetworkId =
  | "power"
  | "water"
  | "sewage"
  | "garbage"
  | "fire"
  | "police"
  | "health"
  | "education"
  | "transport"
export const SERVICE_NETWORK_IDS: readonly ServiceNetworkId[] = [
  "power",
  "water",
  "sewage",
  "garbage",
  "fire",
  "police",
  "health",
  "education",
  "transport",
] as const

export type SpecializationId = "parks" | "education" | "entertainment" | "gambling" | "landmarks" | "transportation"
export type ResidentialTierId = "low" | "medium" | "high"
export const RESIDENTIAL_TIER_ORDER: readonly ResidentialTierId[] = ["low", "medium", "high"] as const
export type RoadTypeId = "dirt" | "street" | "avenue" | "highway"
export const ROAD_TYPE_ORDER: readonly RoadTypeId[] = ["dirt", "street", "avenue", "highway"] as const

export type ComplaintType =
  | "no_power"
  | "no_water"
  | "no_sewage"
  | "no_garbage"
  | "no_fire"
  | "no_police"
  | "no_health"
  | "no_education"
  | "no_park"
  | "high_traffic"
  | "pollution"

// ---- currencies, levels, storage ----

export const CURRENCY = {
  /** Maximum balance of Simoleons and City_Cash. */
  cap: 999_999_999,
  startingSimoleons: STARTING_CITY.coins,
  startingCityCash: 25,
} as const

export const MAX_LEVEL = 60

/** XP awards (non-negative integers). */
export const XP_AWARDS = {
  buildingComplete: 10,
  jobCollect: 5,
  objectiveClaim: 50,
} as const

/** Rewards granted once per level gained / per claim source. */
export const LEVEL_REWARD = { simoleons: 100, cityCash: 1 } as const
export const CITY_CASH_REWARDS = {
  levelUp: 1,
  objective: 1,
  achievementTier: 2,
  event: 5,
} as const

/** City_Cash cost to finish a running timer early, per started hour of remaining time. */
export const SPEEDUP = { cityCashPerHour: 1, minCost: 1 } as const

export const STORAGE = {
  /** Starting Storage_Capacity (total units of materials + items). */
  startingCapacity: 200,
  startingMaterials: { metal: 10, wood: 10 } as Partial<Record<MaterialId | ItemId, number>>,
  warehouseCapacityByLevel: [100, 150, 220, 320] as const, // index = upgrade level
} as const

/** Seconds of offline time that count toward settling jobs / abandonment. */
export const OFFLINE_LIMIT_SECONDS = SIMULATION.settleCapHours * 3600

// ---- plots ----

export const PLOT_SIZE = 8
export const PLOT_GRID = { width: 6, height: 6 } as const

export interface PlotDef {
  id: string
  gx: number
  gy: number
  /** Special items needed to unlock; empty for the starting plots. */
  expansionCost: Partial<Record<SpecialItemId, number>>
  /** 0 for starting plots; 1.. = rank in the expansion order. */
  rank: number
  startsUnlocked: boolean
  unlockLevel: number
}

function buildPlots(): PlotDef[] {
  const cx0 = Math.floor((PLOT_GRID.width - 3) / 2)
  const cy0 = Math.floor((PLOT_GRID.height - 3) / 2)
  const raw: { gx: number; gy: number; ring: number }[] = []
  for (let gy = 0; gy < PLOT_GRID.height; gy++) {
    for (let gx = 0; gx < PLOT_GRID.width; gx++) {
      const dx = Math.max(0, cx0 - gx, gx - (cx0 + 2))
      const dy = Math.max(0, cy0 - gy, gy - (cy0 + 2))
      raw.push({ gx, gy, ring: Math.max(dx, dy) })
    }
  }
  raw.sort((a, b) => a.ring - b.ring || a.gy - b.gy || a.gx - b.gx)
  let rank = 0
  return raw.map(({ gx, gy, ring }) => {
    const start = ring === 0
    if (!start) rank++
    return {
      id: `plot-${gx}-${gy}`,
      gx,
      gy,
      rank: start ? 0 : rank,
      startsUnlocked: start,
      // Cost grows strictly with rank (total units strictly increasing).
      expansionCost: start ? {} : { shovel: rank, plot_marker: Math.floor(rank / 3) + 1 },
      unlockLevel: start ? 1 : 1 + Math.ceil(rank / 2),
    }
  })
}

export const PLOTS: readonly PlotDef[] = buildPlots()

// ---- residential tiers (building plans) ----

export interface ResidentialStageDef {
  materials: Partial<Record<MaterialId | ItemId, number>>
  durationSeconds: number
}

export interface ResidentialTierDef {
  id: ResidentialTierId
  name: string
  /** Building definition used for this tier's zones. */
  buildingId: string
  unlockLevel: number
  stages: readonly ResidentialStageDef[]
  residentCapacity: number
  taxPerResidentPerHour: number
  taxMultiplier: number
}

export const RESIDENTIAL_TIERS: Record<ResidentialTierId, ResidentialTierDef> = {
  low: {
    id: "low",
    name: "Low density",
    buildingId: "cottage",
    unlockLevel: 1,
    stages: [
      { materials: { planks: 2, tools: 1 }, durationSeconds: 60 },
      { materials: { bricks: 2, cement: 1 }, durationSeconds: 120 },
      { materials: { glass: 1, planks: 2 }, durationSeconds: 240 },
    ],
    residentCapacity: 8,
    taxPerResidentPerHour: 1,
    taxMultiplier: 1,
  },
  medium: {
    id: "medium",
    name: "Medium density",
    buildingId: "townhouse",
    unlockLevel: 8,
    stages: [
      { materials: { planks: 4, bricks: 3 }, durationSeconds: 300 },
      { materials: { cement: 3, tools: 2 }, durationSeconds: 600 },
      { materials: { glass: 3, bricks: 4 }, durationSeconds: 1200 },
      { materials: { cement: 4, planks: 4, tools: 2 }, durationSeconds: 1800 },
      { materials: { glass: 4, tools: 3 }, durationSeconds: 2700 },
    ],
    residentCapacity: 24,
    taxPerResidentPerHour: 1.5,
    taxMultiplier: 1.25,
  },
  high: {
    id: "high",
    name: "High density",
    buildingId: "apartment_block",
    unlockLevel: 16,
    stages: [
      { materials: { cement: 6, bricks: 6 }, durationSeconds: 900 },
      { materials: { planks: 6, tools: 4 }, durationSeconds: 1800 },
      { materials: { glass: 6, cement: 6 }, durationSeconds: 3600 },
      { materials: { bricks: 8, tools: 5 }, durationSeconds: 5400 },
      { materials: { glass: 8, cement: 8 }, durationSeconds: 7200 },
      { materials: { planks: 8, glass: 6, tools: 6 }, durationSeconds: 10800 },
      { materials: { cement: 10, glass: 10, tools: 8 }, durationSeconds: 14400 },
    ],
    residentCapacity: 60,
    taxPerResidentPerHour: 2,
    taxMultiplier: 1.5,
  },
}

// ---- raw factories ----

export interface FactoryRecipe {
  id: string
  output: MaterialId
  outputQty: number
  durationSeconds: number
  unlockLevel: number
}

export interface FactoryUpgradeLevel {
  level: number
  /** Fractional production-time reduction (0..1) for jobs started afterwards. */
  timeReduction: number
  extraSlots: number
  unlockLevel: number
}

export interface FactoryDef {
  buildingId: string
  name: string
  slots: number
  recipes: readonly FactoryRecipe[]
  upgrades: readonly FactoryUpgradeLevel[]
}

function rawFactory(buildingId: string, name: string, output: MaterialId, baseUnlock: number): FactoryDef {
  return {
    buildingId,
    name,
    slots: 3,
    recipes: [
      { id: `${output}_small`, output, outputQty: 1, durationSeconds: 60, unlockLevel: baseUnlock },
      { id: `${output}_medium`, output, outputQty: 3, durationSeconds: 300, unlockLevel: baseUnlock + 2 },
      { id: `${output}_large`, output, outputQty: 8, durationSeconds: 1200, unlockLevel: baseUnlock + 5 },
    ],
    upgrades: [
      { level: 1, timeReduction: 0.1, extraSlots: 0, unlockLevel: baseUnlock + 3 },
      { level: 2, timeReduction: 0.2, extraSlots: 1, unlockLevel: baseUnlock + 8 },
    ],
  }
}

export const FACTORY_RECIPES: Record<string, FactoryDef> = {
  metal_factory: rawFactory("metal_factory", "Metal Factory", "metal", 1),
  wood_factory: rawFactory("wood_factory", "Wood Factory", "wood", 1),
  plastic_factory: rawFactory("plastic_factory", "Plastic Factory", "plastic", 3),
  seed_factory: rawFactory("seed_factory", "Seed Factory", "seeds", 4),
  mineral_factory: rawFactory("mineral_factory", "Mineral Factory", "minerals", 6),
  chemical_factory: rawFactory("chemical_factory", "Chemical Factory", "chemicals", 9),
}

// ---- commercial crafting ----

export interface ItemRecipe {
  id: string
  inputs: Partial<Record<MaterialId | ItemId, number>>
  output: ItemId
  outputQty: number
  /** Full output map for multi-output recipes (Req 25.2); defaults to `{ [output]: outputQty }`. */
  outputs?: Partial<Record<ItemId, number>>
  durationSeconds: number
  unlockLevel: number
}

export interface CommercialCraftDef {
  buildingId: string
  name: string
  slots: number
  recipes: readonly ItemRecipe[]
}

export const ITEM_RECIPES: Record<string, CommercialCraftDef> = {
  hardware_store: {
    buildingId: "hardware_store",
    name: "Hardware Store",
    slots: 4,
    recipes: [
      { id: "craft_planks", inputs: { wood: 2 }, output: "planks", outputQty: 1, durationSeconds: 60, unlockLevel: 1 },
      { id: "craft_tools", inputs: { metal: 1, wood: 1 }, output: "tools", outputQty: 1, durationSeconds: 120, unlockLevel: 1 },
      { id: "craft_bricks", inputs: { minerals: 2 }, output: "bricks", outputQty: 1, durationSeconds: 180, unlockLevel: 2 },
      { id: "craft_cement", inputs: { minerals: 1, chemicals: 1 }, output: "cement", outputQty: 1, durationSeconds: 240, unlockLevel: 3 },
      { id: "craft_glass", inputs: { minerals: 1, plastic: 1 }, output: "glass", outputQty: 1, durationSeconds: 300, unlockLevel: 4 },
    ],
  },
  farmers_market: {
    buildingId: "farmers_market",
    name: "Farmers Market",
    slots: 3,
    recipes: [
      { id: "craft_vegetables", inputs: { seeds: 2 }, output: "vegetables", outputQty: 1, durationSeconds: 120, unlockLevel: 4 },
      { id: "craft_flour_bag", inputs: { seeds: 3 }, output: "flour_bag", outputQty: 1, durationSeconds: 240, unlockLevel: 5 },
    ],
  },
  fashion_store: {
    buildingId: "fashion_store",
    name: "Fashion Store",
    slots: 3,
    recipes: [
      { id: "craft_cap", inputs: { plastic: 1, metal: 1 }, output: "cap", outputQty: 1, durationSeconds: 180, unlockLevel: 6 },
      { id: "craft_shoes", inputs: { plastic: 2, chemicals: 1 }, output: "shoes", outputQty: 1, durationSeconds: 300, unlockLevel: 8 },
    ],
  },
  // ---- added content (Req 25) ----
  bakery: {
    buildingId: "bakery",
    name: "Bakery",
    slots: 3,
    recipes: [
      { id: "craft_bread", inputs: { flour_bag: 1, vegetables: 1 }, output: "bread", outputQty: 2, durationSeconds: 300, unlockLevel: 11 },
    ],
  },
  electronics_store: {
    buildingId: "electronics_store",
    name: "Electronics Store",
    slots: 3,
    recipes: [
      { id: "craft_circuit", inputs: { metal: 1, plastic: 1 }, output: "circuit", outputQty: 1, durationSeconds: 300, unlockLevel: 13 },
      { id: "craft_phone", inputs: { circuit: 1, glass: 1, plastic: 1 }, output: "phone", outputQty: 1, durationSeconds: 900, unlockLevel: 14 },
    ],
  },
  furniture_store: {
    buildingId: "furniture_store",
    name: "Furniture Store",
    slots: 3,
    recipes: [
      { id: "craft_chair", inputs: { wood: 2, tools: 1 }, output: "chair", outputQty: 1, durationSeconds: 300, unlockLevel: 15 },
      { id: "craft_sofa", inputs: { wood: 3, plastic: 1, tools: 1 }, output: "sofa", outputQty: 1, durationSeconds: 600, unlockLevel: 16 },
      {
        id: "craft_furniture_set",
        inputs: { chair: 2, sofa: 1 },
        output: "furniture_set",
        outputQty: 1,
        outputs: { furniture_set: 1, chair: 1 },
        durationSeconds: 1800,
        unlockLevel: 17,
      },
    ],
  },
}

/** Items added by Requirement 25, with their unlock level and whether they can sit in storage. */
export interface AddedItemDef {
  id: ItemId
  unlockLevel: number
  storable: boolean
}

export const ADDED_ITEMS: readonly AddedItemDef[] = [
  { id: "bread", unlockLevel: 11, storable: true },
  { id: "circuit", unlockLevel: 13, storable: true },
  { id: "phone", unlockLevel: 14, storable: true },
  { id: "chair", unlockLevel: 15, storable: true },
  { id: "sofa", unlockLevel: 16, storable: true },
  { id: "furniture_set", unlockLevel: 17, storable: true },
]

/** Buildings added by Requirement 25 (their definitions live in BUILDINGS). */
export const ADDED_BUILDING_IDS: readonly string[] = ["bakery", "electronics_store", "furniture_store"]

/** Simoleons earned per crafted item sold to residents. */
export const ITEM_SALE_PRICES: Record<ItemId, number> = {
  planks: 6,
  bricks: 8,
  cement: 10,
  glass: 12,
  tools: 14,
  vegetables: 9,
  flour_bag: 12,
  cap: 16,
  shoes: 22,
  bread: 14,
  circuit: 20,
  phone: 60,
  chair: 30,
  sofa: 45,
  furniture_set: 110,
}

/** Reference trade prices for materials and items (price band center). */
export const TRADE_REFERENCE_PRICES: Record<MaterialId | ItemId, number> = {
  metal: 10,
  wood: 8,
  plastic: 12,
  seeds: 6,
  minerals: 9,
  chemicals: 15,
  ...ITEM_SALE_PRICES,
}

export const CRAFTING = {
  /** Sales batch size settled per ledger entry. */
  saleBatchUnits: 5,
  /** Sales per hour per resident inside the customer radius. */
  salesPerResidentPerHour: 0.05,
  customerRadius: 10,
} as const

// ---- service networks ----

export interface ServiceBuildingSpec {
  /** BuildingDef id (existing or planned). */
  id: string
  name: string
  cost: number
  unlockLevel: number
  maintenancePerHour: number
  capacity: number
  /** Provision range in tiles. */
  range: number
  buildSeconds: number
}

export interface ServiceNetworkDef {
  id: ServiceNetworkId
  name: string
  /** Capacity units demanded per resident (sewage/garbage). */
  demandPerResident: number
  buildings: readonly ServiceBuildingSpec[]
}

export const SERVICE_NETWORKS: Record<ServiceNetworkId, ServiceNetworkDef> = {
  power: {
    id: "power",
    name: "Power",
    demandPerResident: 0.25,
    buildings: [
      { id: "wind_turbine", name: "Wind Turbine", cost: 400, unlockLevel: 2, maintenancePerHour: 4, capacity: 6, range: 12, buildSeconds: 180 },
      { id: "power_plant", name: "Coal Plant", cost: 1000, unlockLevel: 2, maintenancePerHour: 15, capacity: 40, range: 18, buildSeconds: 600 },
      { id: "solar_farm", name: "Solar Farm", cost: 1200, unlockLevel: 6, maintenancePerHour: 10, capacity: 16, range: 16, buildSeconds: 600 },
    ],
  },
  water: {
    id: "water",
    name: "Water",
    demandPerResident: 0.25,
    buildings: [
      { id: "water_tower", name: "Water Tower", cost: 500, unlockLevel: 2, maintenancePerHour: 5, capacity: 12, range: 12, buildSeconds: 300 },
      { id: "water_pump", name: "Pump Station", cost: 900, unlockLevel: 5, maintenancePerHour: 12, capacity: 30, range: 20, buildSeconds: 420 },
    ],
  },
  sewage: {
    id: "sewage",
    name: "Sewage",
    demandPerResident: 0.25,
    buildings: [
      { id: "sewage_outlet", name: "Sewage Outlet", cost: 600, unlockLevel: 3, maintenancePerHour: 6, capacity: 40, range: 14, buildSeconds: 300 },
      { id: "sewage_plant", name: "Sewage Treatment Plant", cost: 2000, unlockLevel: 9, maintenancePerHour: 20, capacity: 160, range: 22, buildSeconds: 900 },
    ],
  },
  garbage: {
    id: "garbage",
    name: "Garbage",
    demandPerResident: 0.25,
    buildings: [
      { id: "garbage_dump", name: "Garbage Dump", cost: 700, unlockLevel: 3, maintenancePerHour: 6, capacity: 40, range: 14, buildSeconds: 300 },
      { id: "recycling_center", name: "Recycling Center", cost: 2200, unlockLevel: 10, maintenancePerHour: 22, capacity: 160, range: 22, buildSeconds: 900 },
    ],
  },
  fire: {
    id: "fire",
    name: "Fire",
    demandPerResident: 0,
    buildings: [
      { id: "fire_station", name: "Fire Station", cost: 900, unlockLevel: 5, maintenancePerHour: 10, capacity: 30, range: 14, buildSeconds: 600 },
    ],
  },
  police: {
    id: "police",
    name: "Police",
    demandPerResident: 0,
    buildings: [
      { id: "police_station", name: "Police Station", cost: 1200, unlockLevel: 6, maintenancePerHour: 12, capacity: 30, range: 14, buildSeconds: 600 },
    ],
  },
  health: {
    id: "health",
    name: "Health",
    demandPerResident: 0,
    buildings: [
      { id: "clinic", name: "Clinic", cost: 1000, unlockLevel: 7, maintenancePerHour: 12, capacity: 40, range: 16, buildSeconds: 600 },
    ],
  },
  education: {
    id: "education",
    name: "Education",
    demandPerResident: 0,
    buildings: [
      { id: "school", name: "School", cost: 1500, unlockLevel: 8, maintenancePerHour: 15, capacity: 40, range: 16, buildSeconds: 900 },
    ],
  },
  transport: {
    id: "transport",
    name: "Transport",
    demandPerResident: 0,
    buildings: [
      { id: "bus_stop", name: "Bus Stop", cost: 500, unlockLevel: 4, maintenancePerHour: 5, capacity: 30, range: 10, buildSeconds: 180 },
      { id: "train_station", name: "Train Station", cost: 3000, unlockLevel: 12, maintenancePerHour: 25, capacity: 150, range: 22, buildSeconds: 1200 },
    ],
  },
}

/** Penalties while a zone is unserved by a network. */
export const SERVICE_PENALTIES: Partial<Record<ServiceNetworkId, { taxMultiplier: number; happiness: number }>> = {
  sewage: { taxMultiplier: 0.8, happiness: 5 },
  garbage: { taxMultiplier: 0.85, happiness: 4 },
}

// ---- specializations ----

export type SpecializationBonusType = "happiness" | "taxMultiplier" | "populationCapacity"

export interface SpecializationBuildingDef {
  id: string
  name: string
  unlockLevel: number
  cost: number
  buildSeconds: number
  bonusType: SpecializationBonusType
  bonusValue: number
  /** Coverage radius in tiles (0-24). */
  radius: number
  /** Transportation only: fraction (0-1) removed from traffic load in radius. */
  trafficReduction?: number
}

export interface SpecializationDef {
  id: SpecializationId
  name: string
  /** Population needed to unlock (0 allowed per 14.4, 1+ per 7.1). */
  unlockPopulation: number
  buildings: readonly SpecializationBuildingDef[]
}

export const SPECIALIZATIONS: Record<SpecializationId, SpecializationDef> = {
  parks: {
    id: "parks",
    name: "Parks",
    unlockPopulation: 1,
    buildings: [
      { id: "spec_flower_garden", name: "Flower Garden", unlockLevel: 2, cost: 300, buildSeconds: 120, bonusType: "happiness", bonusValue: 2, radius: 6 },
      { id: "spec_fountain_park", name: "Fountain Park", unlockLevel: 6, cost: 1200, buildSeconds: 480, bonusType: "happiness", bonusValue: 5, radius: 10 },
    ],
  },
  education: {
    id: "education",
    name: "Education",
    unlockPopulation: 500,
    buildings: [
      { id: "spec_library", name: "Library", unlockLevel: 8, cost: 2000, buildSeconds: 900, bonusType: "happiness", bonusValue: 4, radius: 12 },
      { id: "spec_university", name: "University", unlockLevel: 14, cost: 6000, buildSeconds: 3600, bonusType: "taxMultiplier", bonusValue: 0.05, radius: 16 },
    ],
  },
  entertainment: {
    id: "entertainment",
    name: "Entertainment",
    unlockPopulation: 2000,
    buildings: [
      { id: "spec_cinema", name: "Cinema", unlockLevel: 10, cost: 3000, buildSeconds: 1200, bonusType: "happiness", bonusValue: 6, radius: 14 },
      { id: "spec_stadium", name: "Stadium", unlockLevel: 18, cost: 12000, buildSeconds: 5400, bonusType: "populationCapacity", bonusValue: 200, radius: 0 },
    ],
  },
  gambling: {
    id: "gambling",
    name: "Gambling",
    unlockPopulation: 5000,
    buildings: [
      { id: "spec_casino", name: "Casino", unlockLevel: 20, cost: 20000, buildSeconds: 7200, bonusType: "taxMultiplier", bonusValue: 0.1, radius: 20 },
    ],
  },
  landmarks: {
    id: "landmarks",
    name: "Landmarks",
    unlockPopulation: 3000,
    buildings: [
      { id: "spec_statue", name: "Grand Statue", unlockLevel: 12, cost: 8000, buildSeconds: 3600, bonusType: "happiness", bonusValue: 8, radius: 18 },
      { id: "spec_monument", name: "Monument", unlockLevel: 22, cost: 30000, buildSeconds: 10800, bonusType: "populationCapacity", bonusValue: 500, radius: 0 },
    ],
  },
  transportation: {
    id: "transportation",
    name: "Transportation",
    unlockPopulation: 1000,
    buildings: [
      { id: "spec_bus_depot", name: "Bus Depot", unlockLevel: 9, cost: 2500, buildSeconds: 900, bonusType: "happiness", bonusValue: 2, radius: 14, trafficReduction: 0.2 },
      { id: "spec_subway", name: "Subway Station", unlockLevel: 16, cost: 9000, buildSeconds: 3600, bonusType: "happiness", bonusValue: 3, radius: 18, trafficReduction: 0.4 },
    ],
  },
}

/** Maximum total additive bonus per bonus type per zone. */
export const SPECIALIZATION_CAPS: Record<SpecializationBonusType, number> = {
  happiness: 20,
  taxMultiplier: 0.5,
  populationCapacity: 5000,
}

// ---- landmarks (mayors-network-online Req 28.1) ----

/**
 * A Landmark is a Specialization building in the `landmarks` Specialization, so
 * its bonus follows the same radius, stacking and SPECIALIZATION_CAPS rules.
 */
export interface LandmarkDef extends SpecializationBuildingDef {
  /** Population needed before the Landmark can be built. */
  unlockPopulation: number
}

export const LANDMARKS: readonly LandmarkDef[] = SPECIALIZATIONS.landmarks.buildings.map((b) => ({
  ...b,
  unlockPopulation: SPECIALIZATIONS.landmarks.unlockPopulation,
}))

// ---- complaints / abandonment ----

export interface ComplaintTypeDef {
  /** Building category (or specialization) whose buildings fix this need. */
  fixCategory: BuildingCategory | SpecializationId
  icon: string
  message: string
}

export const COMPLAINT_TYPES: Record<ComplaintType, ComplaintTypeDef> = {
  no_power: { fixCategory: "utility", icon: "⚡", message: "We have no power." },
  no_water: { fixCategory: "utility", icon: "💧", message: "We have no water." },
  no_sewage: { fixCategory: "utility", icon: "🚽", message: "We need sewage service." },
  no_garbage: { fixCategory: "utility", icon: "🗑️", message: "Garbage is piling up." },
  no_fire: { fixCategory: "service", icon: "🔥", message: "We need fire coverage." },
  no_police: { fixCategory: "service", icon: "🚓", message: "We need police coverage." },
  no_health: { fixCategory: "service", icon: "🏥", message: "We need health coverage." },
  no_education: { fixCategory: "service", icon: "🎓", message: "We need education coverage." },
  no_park: { fixCategory: "park", icon: "🌳", message: "We want a park nearby." },
  high_traffic: { fixCategory: "road", icon: "🚗", message: "Traffic is too heavy." },
  pollution: { fixCategory: "park", icon: "🏭", message: "The air is polluted." },
}

export const COMPLAINT_SETTINGS = {
  /** Max Opinion_Bubbles rendered per zone. */
  displayCap: 3,
  /** Tax multiplier for zones with zero complaints. */
  happyResidentTaxMultiplier: 1.1,
} as const

export const ABANDONMENT = {
  /** Seconds a complaint may stay unresolved before abandonment. */
  gracePeriodSeconds: 6 * 3600,
  offlineLimitSeconds: OFFLINE_LIMIT_SECONDS,
} as const

// ---- traffic and roads ----

export const TRAFFIC = {
  loadPerResident: 0.1,
  loadPerCommercialActivity: 2,
} as const

export interface RoadTypeDef {
  id: RoadTypeId
  name: string
  /** BuildingDef id of this road piece. */
  buildingId: string
  cost: number
  /** Cost to upgrade from the previous type to this one. */
  upgradeCost: number
  trafficCapacity: number
  unlockLevel: number
  /** Fraction (0..1) of cost refunded on bulldoze. */
  bulldozeRefundFraction: number
}

export const ROAD_TYPES: Record<RoadTypeId, RoadTypeDef> = {
  dirt: { id: "dirt", name: "Dirt Road", buildingId: "dirt_road", cost: 5, upgradeCost: 0, trafficCapacity: 10, unlockLevel: 1, bulldozeRefundFraction: 0.5 },
  street: { id: "street", name: "Street", buildingId: "street", cost: 10, upgradeCost: 10, trafficCapacity: 30, unlockLevel: 1, bulldozeRefundFraction: 0.5 },
  avenue: { id: "avenue", name: "Avenue", buildingId: "avenue", cost: 30, upgradeCost: 30, trafficCapacity: 80, unlockLevel: 6, bulldozeRefundFraction: 0.5 },
  highway: { id: "highway", name: "Highway", buildingId: "highway", cost: 80, upgradeCost: 80, trafficCapacity: 200, unlockLevel: 14, bulldozeRefundFraction: 0.5 },
}

/** Refund fraction when bulldozing a non-road building. */
export const BULLDOZE_REFUND_FRACTION = 0.5

// ---- special items ----

export interface SpecialItemDef {
  id: SpecialItemId
  name: string
  maxHeld: number
  /** Where the item can be earned. */
  sources: readonly ("level_up" | "objective" | "achievement" | "event" | "global_trade")[]
  /** Global Trade HQ price in Simoleons, if sold there. */
  tradePrice?: number
  unlockLevel: number
}

export const SPECIAL_ITEMS: Record<SpecialItemId, SpecialItemDef> = {
  shovel: { id: "shovel", name: "Shovel", maxHeld: 99, sources: ["level_up", "achievement", "event", "global_trade"], tradePrice: 800, unlockLevel: 1 },
  plot_marker: { id: "plot_marker", name: "Plot Marker", maxHeld: 99, sources: ["objective", "achievement", "event", "global_trade"], tradePrice: 600, unlockLevel: 1 },
  key: { id: "key", name: "Key", maxHeld: 20, sources: ["objective", "event"], unlockLevel: 5 },
  blueprint: { id: "blueprint", name: "Blueprint", maxHeld: 20, sources: ["achievement", "event"], unlockLevel: 8 },
}

// ---- achievements ----

export type AchievementMetric =
  | "population"
  | "buildings_placed"
  | "items_crafted"
  | "trades_completed"
  | "roads_built"
  | "plots_unlocked"
  | "citizen_deals"

export interface AchievementReward {
  simoleons?: number
  cityCash?: number
  xp?: number
  specialItems?: Partial<Record<SpecialItemId, number>>
}

export interface AchievementDef {
  id: string
  name: string
  metric: AchievementMetric
  /** 1-5 strictly increasing integer thresholds. */
  tiers: readonly number[]
  /** One reward per tier. */
  rewards: readonly AchievementReward[]
  unlockLevel: number
}

export const ACHIEVEMENTS: readonly AchievementDef[] = [
  {
    id: "ach_population",
    name: "Growing City",
    metric: "population",
    tiers: [100, 500, 2000, 10000],
    rewards: [{ simoleons: 500 }, { simoleons: 1500, cityCash: 2 }, { cityCash: 5, xp: 200 }, { cityCash: 10, specialItems: { shovel: 2 } }],
    unlockLevel: 1,
  },
  {
    id: "ach_builder",
    name: "Master Builder",
    metric: "buildings_placed",
    tiers: [10, 50, 150],
    rewards: [{ simoleons: 400 }, { simoleons: 1500, xp: 100 }, { cityCash: 5, specialItems: { plot_marker: 2 } }],
    unlockLevel: 1,
  },
  {
    id: "ach_crafter",
    name: "Crafty Mayor",
    metric: "items_crafted",
    tiers: [20, 100, 500],
    rewards: [{ simoleons: 500 }, { simoleons: 1500, cityCash: 2 }, { cityCash: 5, specialItems: { blueprint: 1 } }],
    unlockLevel: 1,
  },
  {
    id: "ach_trader",
    name: "Savvy Trader",
    metric: "trades_completed",
    tiers: [5, 25, 100],
    rewards: [{ simoleons: 400 }, { simoleons: 1200, cityCash: 2 }, { cityCash: 4, specialItems: { key: 1 } }],
    unlockLevel: 1,
  },
  {
    id: "ach_roads",
    name: "Road Warrior",
    metric: "roads_built",
    tiers: [20, 100, 400],
    rewards: [{ simoleons: 300 }, { simoleons: 1000, xp: 80 }, { cityCash: 4 }],
    unlockLevel: 1,
  },
  {
    id: "ach_land",
    name: "Land Baron",
    metric: "plots_unlocked",
    tiers: [1, 5, 15],
    rewards: [{ simoleons: 500 }, { cityCash: 3, specialItems: { shovel: 1 } }, { cityCash: 8, specialItems: { shovel: 3 } }],
    unlockLevel: 1,
  },
  {
    id: "ach_citizen",
    name: "Helping Hand",
    metric: "citizen_deals",
    tiers: [5, 25, 100],
    rewards: [{ simoleons: 400 }, { simoleons: 1200, cityCash: 2 }, { cityCash: 5, xp: 150 }],
    unlockLevel: 1,
  },
]

/** Metric increase per qualifying action. */
export const ACHIEVEMENT_ACTION_AMOUNTS: Record<AchievementMetric, number> = {
  population: 1,
  buildings_placed: 1,
  items_crafted: 1,
  trades_completed: 1,
  roads_built: 1,
  plots_unlocked: 1,
  citizen_deals: 1,
}

// ---- cargo shipments and citizen deals (Req 24) ----

export const CARGO_DOCK_ID = "cargo_dock"

export const SHIPMENTS = {
  /** Active Cargo_Shipments kept while a Cargo dock is built: 1 to maxActive (Req 24.1). */
  minActive: 1,
  maxActive: 6,
  /** Player level per extra shipment slot. */
  levelsPerSlot: 4,
  /** Generation time slot length. */
  slotMs: 30 * 60_000,
  /** Lifetime of a shipment from creation (Server_Time expiry). */
  expiryMs: 4 * HOUR_MS,
  /** Delay before a fulfilled or expired shipment is replaced (Req 24.2, 24.5). */
  replacementMs: 10 * 60_000,
  minItems: 1,
  maxItems: 5,
  /** Per-item quantity is 1 to `baseMaxQty + floor(level / levelsPerQty)`, at most `maxQtyCap`. */
  baseMaxQty: 2,
  levelsPerQty: 3,
  maxQtyCap: 20,
  /** Simoleon reward as a multiple of the items' reference trade value. */
  rewardMultiplier: 1.4,
  /** Chance of an extra City_Cash reward and its range. */
  cityCashChance: 0.25,
  cityCashRange: [1, 3] as readonly [number, number],
} as const

export const CITIZEN_DEALS = {
  /** Deals offered per generation slot. */
  perSlot: 3,
  slotMs: 24 * HOUR_MS,
  minItems: 1,
  maxItems: 3,
  baseMaxQty: 1,
  levelsPerQty: 4,
  maxQtyCap: 10,
  rewardMultiplier: 1.25,
  /** XP per reference-value unit. */
  xpPerValue: 0.2,
} as const

// ---- events ----

export interface EventTaskTemplate {
  id: string
  description: string
  /** Player action kind that advances this task. */
  action: "place_building" | "craft_item" | "deliver_material" | "complete_trade" | "collect_job"
  /** Integer 1..100000. */
  target: number
}

export interface EventTemplate {
  id: string
  name: string
  /** 1..336 hours. */
  durationHours: number
  /** Window repeats every `periodHours` (UTC), starting at EVENT_EPOCH_MS + offsetHours. */
  periodHours: number
  offsetHours: number
  /** 1..10 tasks. */
  tasks: readonly EventTaskTemplate[]
  reward: { simoleons?: number; cityCash?: number; specialItems?: Partial<Record<SpecialItemId, number>> }
  unlockLevel: number
}

/** Fixed UTC epoch for deriving event windows (2024-01-01T00:00:00Z). */
export const EVENT_EPOCH_MS = Date.UTC(2024, 0, 1)

export const EVENT_TEMPLATES: readonly EventTemplate[] = [
  {
    id: "weekend_builders",
    name: "Weekend Builders",
    durationHours: 48,
    periodHours: 168,
    offsetHours: 120, // Saturday 00:00 UTC (epoch is a Monday)
    tasks: [
      { id: "place", description: "Place buildings", action: "place_building", target: 10 },
      { id: "deliver", description: "Deliver materials", action: "deliver_material", target: 15 },
    ],
    reward: { simoleons: 2000, cityCash: 5, specialItems: { shovel: 1 } },
    unlockLevel: 1,
  },
  {
    id: "trade_festival",
    name: "Trade Festival",
    durationHours: 72,
    periodHours: 336,
    offsetHours: 24,
    tasks: [
      { id: "craft", description: "Craft items", action: "craft_item", target: 25 },
      { id: "trade", description: "Complete trades", action: "complete_trade", target: 10 },
    ],
    reward: { simoleons: 3000, cityCash: 8, specialItems: { plot_marker: 2 } },
    unlockLevel: 3,
  },
]

// ---- objectives (extended) ----

export interface ObjectiveTemplate {
  kind: ObjectiveKind
  target: string
  description: string
  goal: number
  unlockLevel: number
}

export const OBJECTIVE_TEMPLATES: readonly ObjectiveTemplate[] = [
  ...(["timber", "food", "stone", "planks", "bricks", "metal"] as const).map(
    (r): ObjectiveTemplate => ({ kind: "produce_resource", target: r, description: `Collect 30 ${r}`, goal: 30, unlockLevel: 1 }),
  ),
  { kind: "collect_taxes", target: "taxes", description: "Collect 400 coins in taxes", goal: 400, unlockLevel: 1 },
  { kind: "collect_goods", target: "goods", description: "Collect 40 units of goods", goal: 40, unlockLevel: 1 },
  { kind: "upgrade_house", target: "house", description: "Upgrade a house", goal: 1, unlockLevel: 1 },
  { kind: "place_building", target: "building", description: "Place 3 buildings", goal: 3, unlockLevel: 1 },
  { kind: "reach_population", target: "population", description: "Reach 25 residents", goal: 25, unlockLevel: 1 },
  { kind: "deliver_material", target: "material", description: "Deliver 10 materials to a building plan", goal: 10, unlockLevel: 1 },
  { kind: "craft_item", target: "item", description: "Craft 5 items", goal: 5, unlockLevel: 2 },
  { kind: "complete_trade", target: "trade", description: "Sell 3 items in the Trade Depot", goal: 3, unlockLevel: 4 },
  { kind: "unlock_plot", target: "plot", description: "Unlock a plot of land", goal: 1, unlockLevel: 3 },
]

// ---- trade ----

export const TRADE = {
  /** Trade_Listing slots per Trade_Depot (1..10). */
  depotSlots: 4,
  listingDurationHours: 24,
  /** Fraction of listing price band relative to reference (reuses MARKET.priceBandFraction). */
  priceBandFraction: MARKET.priceBandFraction,
  /** Max units a single listing can sell per hour at the reference price. */
  baseSalesPerHour: 4,
  /** Global_Trade_HQ */
  hq: {
    offerCount: 6,
    refreshIntervalMinutes: 60,
    unlockLevel: 5,
  },
  depotUnlockLevel: 3,
} as const

/** Version of the serialized CityState shape (written into every city). */
export const CITY_SCHEMA_VERSION = 5

// ---- Config validation (Req 25.1-25.4) ----

/** Maximum recipe steps allowed between raw materials and any added recipe's output. */
export const MAX_RECIPE_CHAIN = 10

export interface ConfigContent {
  buildings: readonly BuildingDef[]
  addedBuildingIds: readonly string[]
  addedItems: readonly AddedItemDef[]
  rawMaterials: readonly string[]
  /** Items that exist outside ADDED_ITEMS and are always storable. */
  baseItems: readonly string[]
  craftDefs: Record<string, CommercialCraftDef>
  maxLevel: number
}

export function currentConfigContent(): ConfigContent {
  return {
    buildings: BUILDINGS,
    addedBuildingIds: ADDED_BUILDING_IDS,
    addedItems: ADDED_ITEMS,
    rawMaterials: MATERIAL_IDS,
    baseItems: ITEM_IDS.filter((id) => !ADDED_ITEMS.some((a) => a.id === id)),
    craftDefs: ITEM_RECIPES,
    maxLevel: MAX_LEVEL,
  }
}

const isInt = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n)

/** Returns a list of human-readable problems; empty means the Config is valid. */
export function validateConfigContent(c: ConfigContent): string[] {
  const errors: string[] = []
  const inLevel = (n: unknown) => isInt(n) && n >= 1 && n <= c.maxLevel

  for (const id of c.addedBuildingIds) {
    const b = c.buildings.find((x) => x.id === id)
    if (!b) {
      errors.push(`building ${id}: not defined`)
      continue
    }
    if (!inLevel(b.unlockLevel)) errors.push(`building ${id}: unlockLevel must be an integer 1..${c.maxLevel}`)
    const coins = b.cost.coins ?? 0
    if (!isInt(coins) || coins <= 0) errors.push(`building ${id}: cost must be an integer > 0`)
    for (const [dim, v] of [["width", b.width], ["height", b.height]] as const) {
      if (!isInt(v) || v < 1 || v > 6) errors.push(`building ${id}: ${dim} must be an integer 1..6`)
    }
    if (typeof b.category !== "string" || !b.category) errors.push(`building ${id}: exactly one category required`)
  }

  const ids = new Set<string>(c.baseItems)
  for (const item of c.addedItems) {
    if (ids.has(item.id)) errors.push(`item ${item.id}: duplicate identifier`)
    ids.add(item.id)
    if (!inLevel(item.unlockLevel)) errors.push(`item ${item.id}: unlockLevel must be an integer 1..${c.maxLevel}`)
  }
  const storable = new Set<string>([...c.rawMaterials, ...c.baseItems])
  for (const item of c.addedItems) if (item.storable) storable.add(item.id)

  const recipes: { buildingId: string; recipe: ItemRecipe; outputs: Record<string, number> }[] = []
  for (const def of Object.values(c.craftDefs)) {
    for (const recipe of def.recipes) {
      const outputs = (recipe.outputs ?? { [recipe.output]: recipe.outputQty }) as Record<string, number>
      recipes.push({ buildingId: def.buildingId, recipe, outputs })
    }
  }
  const added = new Set(c.addedBuildingIds)
  const addedItemIds = new Set(c.addedItems.map((i) => i.id as string))

  for (const { buildingId, recipe, outputs } of recipes) {
    const inputs = recipe.inputs as Record<string, number>
    const touchesAdded =
      added.has(buildingId) || Object.keys(inputs).some((i) => addedItemIds.has(i)) || Object.keys(outputs).some((o) => addedItemIds.has(o))
    if (!touchesAdded) continue
    const inKeys = Object.keys(inputs)
    const outKeys = Object.keys(outputs)
    if (inKeys.length < 1 || inKeys.length > 5) errors.push(`recipe ${recipe.id}: needs 1..5 distinct inputs`)
    if (outKeys.length < 1 || outKeys.length > 3) errors.push(`recipe ${recipe.id}: needs 1..3 distinct outputs`)
    for (const [k, q] of [...Object.entries(inputs), ...Object.entries(outputs)]) {
      if (!isInt(q) || q <= 0) errors.push(`recipe ${recipe.id}: quantity of ${k} must be a positive integer`)
    }
    if (!isInt(recipe.durationSeconds) || recipe.durationSeconds < 1 || recipe.durationSeconds > 86_400) {
      errors.push(`recipe ${recipe.id}: duration must be 1..86400 seconds`)
    }
    if (!c.buildings.some((b) => b.id === buildingId)) errors.push(`recipe ${recipe.id}: producing building ${buildingId} is not defined`)
    for (const k of [...inKeys, ...outKeys]) {
      if (!storable.has(k)) errors.push(`recipe ${recipe.id}: item ${k} is not storable`)
    }
  }

  // Reachability: depth[item] = fewest recipe steps from raw materials.
  const depth = new Map<string, number>(c.rawMaterials.map((m) => [m, 0]))
  for (let pass = 0; pass <= recipes.length; pass++) {
    let changed = false
    for (const { recipe, outputs } of recipes) {
      const ds = Object.keys(recipe.inputs).map((i) => depth.get(i))
      if (ds.some((d) => d === undefined)) continue
      const d = Math.max(0, ...(ds as number[])) + 1
      for (const o of Object.keys(outputs)) {
        if (d < (depth.get(o) ?? Infinity)) {
          depth.set(o, d)
          changed = true
        }
      }
    }
    if (!changed) break
  }
  for (const { buildingId, recipe, outputs } of recipes) {
    if (!added.has(buildingId) && !Object.keys(outputs).some((o) => addedItemIds.has(o))) continue
    for (const o of Object.keys(outputs)) {
      const d = depth.get(o)
      if (d === undefined || d > MAX_RECIPE_CHAIN) {
        errors.push(`recipe ${recipe.id}: output ${o} is unreachable from raw materials within ${MAX_RECIPE_CHAIN} recipe steps`)
      }
    }
  }
  return errors
}

/** Throws when the Config is invalid, so an invalid Config can never be loaded. */
export function assertConfigValid(c: ConfigContent = currentConfigContent()): void {
  const errors = validateConfigContent(c)
  if (errors.length > 0) throw new Error(`Invalid Config:\n${errors.join("\n")}`)
}

assertConfigValid()

// ---- satellite cities and themed regions (Req 26) ----

/** Player level at which an Account may found its one Satellite_City (Req 26.1, 26.2). */
export const SATELLITE_UNLOCK_LEVEL = 10

export interface ThemedRegionDef {
  id: string
  name: string
  /**
   * Multiplier on a job's output quantity per item id (Req 26.5). Applied to
   * production runs of the Satellite_City only; results are rounded down but
   * never below 1 for an output that was produced.
   */
  outputMultipliers: Readonly<Record<string, number>>
}

export const THEMED_REGIONS: readonly ThemedRegionDef[] = [
  { id: "industrial", name: "Industrial Coast", outputMultipliers: { metal: 2, minerals: 2, bricks: 2, cement: 2 } },
  { id: "forest", name: "Forest Valley", outputMultipliers: { wood: 2, planks: 2, seeds: 2, timber: 2 } },
  { id: "tech", name: "Tech Highlands", outputMultipliers: { plastic: 2, chemicals: 2, circuit: 2, phone: 2, glass: 2 } },
] as const

// ---- disasters and repair (mayors-network-online Req 28.4-28.12) ----

export const DISASTERS = {
  /** Schedule time slot length; one Disaster is rolled per slot. */
  slotMs: 6 * HOUR_MS,
  /** Chance that a slot holds a Disaster. */
  chancePerSlot: 0.2,
  /** Most slots a single settle looks back over. */
  maxCatchUpSlots: 8,
  /** Inclusive Disaster radius range in tiles. */
  radiusRange: [3, 8] as readonly [number, number],
  /** Repair cost as a fraction of a building's coin cost (min 1 Simoleon) unless overridden. */
  repairCostFraction: 0.25,
  /** Per-building repair cost overrides in Simoleons (integer, at least 1). */
  repairCostOverrides: {} as Readonly<Record<string, number>>,
  /** Service_Network kinds whose coverage discounts repair. */
  discountNetworks: ["fire", "police"] as readonly NetKind[],
  /** Fraction (0 to 1) taken off the repair cost when a discount network covers the building. */
  serviceRepairDiscount: 0.5,
} as const
