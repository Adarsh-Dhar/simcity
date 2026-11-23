// Mayor's Network — all balance numbers live here. No magic numbers in logic.

export const GRID = {
  width: 32,
  height: 32,
} as const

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
export type NetKind = "power" | "water" | "fire" | "police" | "clinic" | "school"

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
    width: 4,
    height: 4,
    cost: { coins: 30 },
    buildSeconds: 0,
    unlockLevel: 6,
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
  // ---- services ----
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
