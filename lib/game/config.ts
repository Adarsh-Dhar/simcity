// Mayor's Network — all balance numbers live here. No magic numbers in logic.

export const GRID = {
  width: 16,
  height: 16,
  // later phases may expand to 24x24
  expandedWidth: 24,
  expandedHeight: 24,
} as const

export const STARTING_CITY = {
  level: 1,
  coins: 1000,
  resources: { timber: 50, stone: 50, planks: 20 },
  warehouseCapacityPerResource: 100,
} as const

// Pre-placed buildings for a new city: City Hall (2x2), a road stub from the
// map edge, 1 Cottage, 1 Farm. Positions are top-left tile coords.
export const STARTING_LAYOUT = {
  cityHall: { x: 7, y: 7 }, // 2x2 footprint
  road: [
    { x: 7, y: 9 },
    { x: 7, y: 10 },
    { x: 7, y: 11 },
    { x: 7, y: 12 }, // stub running to the bottom map edge
  ],
  cottage: { x: 6, y: 7 },
  farm: { x: 9, y: 7 }, // 2x2 footprint
} as const

export type ResourceId = "coins" | "timber" | "stone" | "planks" | "bricks" | "food" | "metal"

export const RESOURCES: readonly Exclude<ResourceId, "coins">[] = [
  "timber",
  "stone",
  "planks",
  "bricks",
  "food",
  "metal",
] as const

export type Cost = Partial<Record<Exclude<ResourceId, "coins">, number>> & { coins?: number }

export type BuildingCategory =
  | "housing"
  | "resource"
  | "processing"
  | "utility"
  | "service"
  | "storage"
  | "road"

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
  // processing (processing category)
  recipe?: {
    inputs: Cost
    outputs: Partial<Record<Exclude<ResourceId, "coins">, number>>
    durationSeconds: number
    jobSlots: number
  }
  // utilities
  powerSupply?: number
  waterSupply?: number
  // housing
  housingCapacity?: number // people at level 1
  upgradeCapacityMultiplier?: number // per level above 1
  // jobs contributed to the city
  jobs?: number
  // service coverage for happiness
  service?: { kind: string; radius: number }
  // pollution emitted (penalizes nearby houses)
  pollution?: number
  // extra warehouse capacity granted per building (storage category)
  storageCapacity?: number
  // pre-placed, not buildable from the catalog (e.g. City Hall)
  fixed?: boolean
}

export const BUILDINGS: readonly BuildingDef[] = [
  {
    id: "road",
    name: "Road",
    category: "road",
    width: 1,
    height: 1,
    cost: { coins: 10 },
    buildSeconds: 0,
    unlockLevel: 1,
  },
  {
    id: "cottage",
    name: "Cottage",
    category: "housing",
    width: 1,
    height: 1,
    cost: { coins: 100 },
    buildSeconds: 60,
    unlockLevel: 1,
    housingCapacity: 4,
  },
  {
    id: "small_house",
    name: "Small House",
    category: "housing",
    width: 1,
    height: 1,
    cost: { coins: 250, planks: 10 },
    buildSeconds: 180,
    unlockLevel: 2,
    housingCapacity: 8,
  },
  {
    id: "townhouse",
    name: "Townhouse",
    category: "housing",
    width: 2,
    height: 1,
    cost: { coins: 600, planks: 20, bricks: 10 },
    buildSeconds: 600,
    unlockLevel: 4,
    housingCapacity: 16,
  },
  {
    id: "apartment_block",
    name: "Apartment Block",
    category: "housing",
    width: 2,
    height: 2,
    cost: { coins: 1500, bricks: 30, metal: 20 },
    buildSeconds: 1800,
    unlockLevel: 6,
    housingCapacity: 40,
  },
  {
    id: "farm",
    name: "Farm",
    category: "resource",
    width: 2,
    height: 2,
    cost: { coins: 150 },
    buildSeconds: 120,
    unlockLevel: 1,
    produces: { resource: "food", perHour: 12, bufferSize: 24 },
    jobs: 4,
  },
  {
    id: "forestry_camp",
    name: "Forestry Camp",
    category: "resource",
    width: 2,
    height: 2,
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
    width: 2,
    height: 2,
    cost: { coins: 400, planks: 20 },
    buildSeconds: 300,
    unlockLevel: 3,
    produces: { resource: "stone", perHour: 8, bufferSize: 16 },
    jobs: 5,
  },
  {
    id: "lumber_mill",
    name: "Lumber Mill",
    category: "processing",
    width: 2,
    height: 2,
    cost: { coins: 500 },
    buildSeconds: 480,
    unlockLevel: 4,
    recipe: {
      inputs: { timber: 6 },
      outputs: { planks: 5 },
      durationSeconds: 1200,
      jobSlots: 2,
    },
    jobs: 6,
  },
  {
    id: "brickworks",
    name: "Brickworks",
    category: "processing",
    width: 2,
    height: 2,
    cost: { coins: 800, planks: 20 },
    buildSeconds: 720,
    unlockLevel: 6,
    recipe: {
      inputs: { stone: 6 },
      outputs: { bricks: 5 },
      durationSeconds: 1800,
      jobSlots: 2,
    },
    jobs: 8,
  },
  {
    id: "general_store",
    name: "General Store",
    category: "utility",
    width: 1,
    height: 1,
    cost: { coins: 300 },
    buildSeconds: 240,
    unlockLevel: 2,
    jobs: 6,
    // small tax bonus — exact amount applied in tax calc
  },
  {
    id: "power_plant",
    name: "Power Plant",
    category: "utility",
    width: 2,
    height: 2,
    cost: { coins: 1000 },
    buildSeconds: 600,
    unlockLevel: 2,
    powerSupply: 50,
    pollution: 2,
  },
  {
    id: "water_tower",
    name: "Water Tower",
    category: "utility",
    width: 1,
    height: 1,
    cost: { coins: 500 },
    buildSeconds: 300,
    unlockLevel: 2,
    waterSupply: 50,
  },
  {
    id: "park",
    name: "Park",
    category: "service",
    width: 1,
    height: 1,
    cost: { coins: 200 },
    buildSeconds: 120,
    unlockLevel: 2,
    service: { kind: "park", radius: 3 },
  },
  {
    id: "fire_station",
    name: "Fire Station",
    category: "service",
    width: 2,
    height: 2,
    cost: { coins: 900 },
    buildSeconds: 600,
    unlockLevel: 7,
    service: { kind: "fire", radius: 5 },
    jobs: 8,
  },
  {
    id: "clinic",
    name: "Clinic",
    category: "service",
    width: 2,
    height: 2,
    cost: { coins: 1000 },
    buildSeconds: 600,
    unlockLevel: 7,
    service: { kind: "clinic", radius: 5 },
    jobs: 8,
  },
  {
    id: "warehouse",
    name: "Warehouse",
    category: "storage",
    width: 2,
    height: 2,
    cost: { coins: 600, planks: 30 },
    buildSeconds: 480,
    unlockLevel: 3,
    storageCapacity: 100, // +100 storage per resource per Warehouse
  },
  {
    id: "city_hall",
    name: "City Hall",
    category: "service",
    width: 2,
    height: 2,
    cost: {},
    buildSeconds: 0,
    unlockLevel: 1,
    fixed: true,
    jobs: 8,
  },
] as const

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

// Population / utilities / jobs / happiness / taxes (§7)
export const SIMULATION = {
  occupancyBase: 0.5, // occupancy = base + (1-base) * happiness/100
  workforceFraction: 0.6, // workforce = population * 0.6
  housePowerDemand: 2,
  otherPowerDemand: 5,
  houseWaterDemand: 1,
  otherWaterDemand: 3,
  serviceHappinessPerType: 5,
  serviceHappinessMax: 20,
  utilityHappinessPenalty: 20, // × (1 - utility_ratio)
  employmentHappinessPenalty: 10, // × (1 - employment)
  happinessBase: 50,
  happinessMin: 0,
  happinessMax: 100,
  taxCoinsPerPersonPerHour: 1,
  taxHappinessFactorBase: 0.5, // × (0.5 + happiness/200)
  taxHappinessFactorDivisor: 200,
  generalStoreTaxBonusPerStore: 0.02, // small tax bonus per finished General Store
  pendingTaxesCapHours: 24,
  settleCapHours: 24, // offline progress caps: taxes, buffers, production accrual
  pollutionPenaltyPerPointNearHouse: 1, // happiness points per pollution within radius
  pollutionRadius: 3,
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

export const DAY_MS = 24 * 60 * 60 * 1000
export const HOUR_MS = 60 * 60 * 1000
