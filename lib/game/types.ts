import type { BuildingDef, Cost, NetKind, ResourceId } from "./config"

// All timestamps are epoch milliseconds. The server stores timestamps, never
// running processes — settle(city, now) derives everything.

export type Rotation = 0 | 1 | 2 | 3

export type BuildingStatus = "under_construction" | "active"

export interface Building {
  id: string
  /** BuildingDef id from config ("road", "cottage", "farm", ...). */
  type: string
  /** Top-left tile of the footprint, before rotation is applied. */
  x: number
  y: number
  rotation: Rotation
  /** Housing upgrade level 1-3 for houses; 1 for everything else. */
  level: number
  /** Target level while an upgrade timer runs; undefined when not upgrading. */
  pendingLevel?: number
  status: BuildingStatus
  /** When construction/upgrade finishes. null once complete. */
  endsAt: number | null
  /** Resource output buffer (resource-category buildings only). */
  buffer: number
  /** Whether the footprint touches the road network connected to City Hall. */
  connected: boolean
  /** Processing jobs for this building (industry category only). */
  jobs: ProductionJob[]
  /** When false, recipe jobs only run when started manually. Default true. */
  autoRun?: boolean
}

export type JobStatus = "running" | "ready"

export interface ProductionJob {
  id: string
  buildingId: string
  /** Inputs deducted at start (snapshot of the recipe inputs). */
  inputs: Cost
  /** Outputs to grant on collection. */
  outputs: Partial<Record<Exclude<ResourceId, "coins">, number>>
  startedAt: number
  /** Nominal finish at full utility. `workDone` is the authoritative progress. */
  endsAt: number
  status: JobStatus
  /** Full-speed milliseconds of work completed so far. */
  workDone?: number
}

export type Inventory = Record<Exclude<ResourceId, "coins">, number>

export interface LedgerEntry {
  id: string
  at: number
  kind:
    | "construction_cost"
    | "upgrade_cost"
    | "production_input"
    | "production_output"
    | "collection"
    | "taxes"
    | "objective_reward"
    | "market_trade"
    | "adjustment"
  resource: ResourceId
  /** Signed delta. Coins use the same field. */
  delta: number
  reason: string
  /** Idempotency key — a retried action must not double-apply. */
  idempotencyKey?: string
}

export type ObjectiveKind =
  | "produce_resource"
  | "collect_taxes"
  | "collect_goods"
  | "upgrade_house"
  | "place_building"
  | "reach_population"

export interface Objective {
  id: string
  kind: ObjectiveKind
  /** e.g. resource id for produce_resource, else a label. */
  target: string
  description: string
  progress: number
  goal: number
  rewardCoins: number
  rewardXp: number
  completed: boolean
  claimed: boolean
}

export interface CityState {
  id: string
  level: number
  xp: number
  coins: number
  inventory: Inventory
  /** Storage cap applied to every resource (warehouse buildings add to it). */
  warehouseCapacity: number
  buildings: Building[]
  /** Coins earned from taxes, awaiting collection at City Hall. */
  pendingTaxes: number
  lastSettledAt: number
  objectives: Objective[]
  /** YYYY-MM-DD (UTC) the objectives were generated for. */
  objectivesDate: string
  rerollsUsed: number
  ledger: LedgerEntry[]
  /** Recently applied action keys; retries return the already-mutated state. */
  idempotencyKeys?: string[]
}

// ---- Placement / validation ----

export interface PlacementError {
  code:
    | "out_of_bounds"
    | "occupied"
    | "locked"
    | "unaffordable"
    | "no_road"
    | "under_construction"
    | "no_power"
    | "no_water"
    | "invalid_recipe"
    | "slots_full"
    | "insufficient_input"
    | "storage_full"
    | "not_found"
    | "already_settled"
    | "limit_reached"
    | "invalid_state"
  message: string
}

export type ActionResult =
  | { ok: true; state: CityState; events?: GameEvent[] }
  | { ok: false; error: PlacementError }

export interface GameEvent {
  type:
    | "construction_complete"
    | "job_ready"
    | "level_up"
    | "objective_complete"
    | "unlocks"
  buildingId?: string
  jobId?: string
  objectiveId?: string
  level?: number
  unlocked?: string[]
}

// ---- Derived simulation snapshot (computed by settle/simulate) ----

export interface CityStats {
  population: number
  housingCapacity: number
  occupancy: number
  jobs: number
  workforce: number
  employment: number
  powerDemand: number
  powerSupply: number
  waterDemand: number
  waterSupply: number
  powerRatio: number
  waterRatio: number
  utilityRatio: number
  happiness: number
  taxPerHour: number
  connectedBuildings: number
  totalBuildings: number
  /** served/total consumer counts per coverage network */
  coverage: Record<NetKind, { served: number; total: number }>
  /** Houses without both power and water. */
  unservedHouses: number
}

// ---- Marketplace / region / rankings (schema for the server-backed release) ----

export type MarketResource = Exclude<ResourceId, "coins">
export type MarketOrderSide = "buy" | "sell"
export type MarketListingStatus = "active" | "filled" | "expired" | "cancelled"
export type MarketOrderStatus = "open" | "filled" | "cancelled" | "expired"

export interface MarketPrice {
  resource: MarketResource
  referenceCoins: number
  lowCoins: number
  highCoins: number
  municipalBuyCoins: number
  municipalSellCoins: number
  lastPriceCoins: number
  volume24h: number
  updatedAt: number
}

export interface MarketListing {
  id: string
  cityId: string
  resource: MarketResource
  quantity: number
  pricePerUnitCoins: number
  listedAt: number
  expiresAt: number
  status: MarketListingStatus
  idempotencyKey?: string
}

export interface MarketOrder {
  id: string
  cityId: string
  side: MarketOrderSide
  resource: MarketResource
  quantity: number
  filledQuantity: number
  pricePerUnitCoins: number
  placedAt: number
  expiresAt: number
  status: MarketOrderStatus
  idempotencyKey?: string
}

export interface MarketTrade {
  id: string
  at: number
  buyerCityId: string
  sellerCityId: string
  resource: MarketResource
  quantity: number
  pricePerUnitCoins: number
  feeCoins: number
  listingId?: string
  orderId?: string
  idempotencyKey?: string
}

export interface MarketState {
  prices: MarketPrice[]
  listings: MarketListing[]
  orders: MarketOrder[]
  trades: MarketTrade[]
}

export type RegionProjectStatus = "planned" | "active" | "complete"

export interface RegionProject {
  id: string
  name: string
  description: string
  goalCities: number
  progress: number
  contributorCityIds: string[]
  startsAt: number
  endsAt: number
  status: RegionProjectStatus
}

export interface Region {
  id: string
  name: string
  cityCount: number
  minCities: number
  maxCities: number
  projects: RegionProject[]
}

export type RankingKind = "level" | "population" | "happiness" | "economy"

export interface RankingEntry {
  cityId: string
  cityName: string
  level: number
  population: number
  happiness: number
  taxPerHour: number
  score: number
  updatedAt: number
}

export interface RankingBoard {
  id: RankingKind
  name: string
  entries: RankingEntry[]
  generatedAt: number
}

// Re-export for convenience
export type { BuildingDef, Cost }
