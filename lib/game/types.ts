import type {
  BuildingDef,
  Cost,
  ItemId,
  MaterialId,
  NetKind,
  ResourceId,
  ComplaintType,
  SpecialItemId,
} from "./config"
import type { ResidentialDefinitionId } from "./residential.catalogue"

export type { ItemId, MaterialId, SpecialItemId, ResidentialDefinitionId, ComplaintType }

/** Inventory keys currently held in `CityState.inventory`. */
export type InventoryKey = Exclude<ResourceId, "coins">

/** Anything counted against Storage_Capacity. */
export type StorableId = MaterialId | ItemId

// ---- Unlock conditions (shared by buildings, recipes and residential stages) ----

/**
 * Structured unlock requirement. Evaluated by `isUnlockConditionSatisfied`
 * in `lib/game/unlocks.ts`; the same function is used by the placement
 * validator, the build menu and the server action layer.
 */
export type UnlockCondition =
  | { type: "city_level"; level: number }
  | { type: "population"; threshold: number }
  | { type: "airport_built" }
  | { type: "airport_delivery_count"; count: number; destinationId?: string }
  | { type: "region_owned"; regionId: string }
  | { type: "building_completed"; buildingId: string }
  | { type: "event_reward"; rewardId: string }
  | { type: "mayors_pass_reward"; rewardId: string }

/**
 * Account-level state an unlock condition may consult. Reward-based
 * conditions read the ids the account has already claimed; absent lists mean
 * nothing claimed yet.
 */
export interface UnlockAccountState {
  eventRewardIds?: readonly string[]
  mayorsPassRewardIds?: readonly string[]
}

// ---- Building plans (residential construction) ----

export interface BuildingPlanStage {
  /** Required quantity per material for this stage. */
  materials: Partial<Record<StorableId, number>>
  /** Delivered quantity per material so far. */
  delivered: Partial<Record<StorableId, number>>
  durationSeconds: number
  /** Set once every required material is delivered and the timer runs. */
  startedAt: number | null
  endsAt: number | null
  /** Remaining timer milliseconds while paused (disconnected). */
  remainingMs?: number | null
  /** Population capacity once this stage completes (residential zones). */
  populationCapacity?: number
  /** Simoleons charged when this stage's construction timer starts. */
  coinsCost?: number
  /** City level required before this stage can be constructed. */
  unlockLevel?: number
  /** Structured unlock requirement; supersedes `unlockLevel` when present. */
  unlockCondition?: UnlockCondition
  /** Appearance/model id shown once this stage completes. */
  appearanceId?: string
  /** Residential style grouping. */
  styleId?: string
  /**
   * 0-based index of this stage in the residential definition's evolution
   * ladder. Absent on plans written before per-definition stages existed;
   * readers fall back to the stage's position in `plan.stages`.
   */
  stageIndex?: number
}

export interface BuildingPlan {
  /** Residential definition id this plan evolves (ResidentialDefinitionId). */
  tier: ResidentialDefinitionId
  /** 1-based index of the active stage. */
  stage: number
  stages: BuildingPlanStage[]
  /** Epoch ms when the material requirements were last (re)rolled. */
  refreshedAt?: number
  /** Epoch ms after which an unstarted stage's requirements refresh. */
  expiresAt?: number | null
}

export interface Complaint {
  id: string
  type: ComplaintType
  buildingId: string
  createdAt: number
}

// ---- Trade ----

export interface TradeListing {
  id: string
  buildingId: string
  itemId: StorableId
  /** Unsold quantity. */
  qty: number
  /** Price per unit in Simoleons. */
  price: number
  expiresAt: number
  /** Simoleon proceeds held for collection. */
  proceeds: number
  /** Fractional simulated sales carried between settle steps. */
  saleCarry?: number
  /**
   * End of the current advertisement window (epoch ms). Sales only accrue
   * while the listing is advertised; absent on listings written before the
   * advertisement model, which fall back to `expiresAt`.
   */
  advertisedUntil?: number
}

export interface TradeOffer {
  id: string
  itemId: StorableId | SpecialItemId
  qty: number
  price: number
  sold: boolean
  /** Set when a simulated offer was retired by the Marketplace conversion; nothing is refunded. */
  expired?: boolean
}

// ---- Achievements / events / traffic ----

export interface AchievementProgress {
  id: string
  metric: number
  /** Tier indexes (0-based) already claimed. */
  claimedTiers: number[]
}

export interface EventTaskProgress {
  id: string
  progress: number
  target: number
  expired?: boolean
}

export interface EventInstance {
  templateId: string
  startsAt: number
  endsAt: number
  tasks: EventTaskProgress[]
  claimed: boolean
  claimable: boolean
}

export interface TrafficState {
  /** Traffic load keyed by road segment (building) id. */
  load: Record<string, number>
  congested: Record<string, boolean>
}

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
  /** Residential building plan; present while building/upgrading. */
  plan?: BuildingPlan
  /** Current residents (housing only). */
  residents?: number
  abandoned?: boolean
  complaints?: Complaint[]
  /** Selected FactoryRecipe/ItemRecipe id (factory / commercial buildings). */
  activeRecipeId?: string
  /** Community City: Reddit user id (t2_...) of the player who placed this building or road piece. */
  ownerId?: string
  /** Community City: display name of the owner at build time. */
  ownerName?: string
  /** Community City: epoch ms the piece was placed. */
  builtAt?: number
  /** Community City: other players (user ids) who upgraded or funded this building. Capped at 10. */
  contributors?: string[]
  /** True while a service building's maintenance is unpaid. */
  suspended?: boolean
  factoryUpgradeLevel?: number
  /** Extra production slots purchased for a commercial craft shop (SimCash). */
  craftSlotPurchases?: number
  /** Fractional crafted units sold but not yet settled into a whole sale batch (commercial crafters). */
  salesCarry?: number
  /** Residential definition id of a zone (set when placed or migrated). */
  tier?: ResidentialDefinitionId
  /** Completed evolution stage of a residential zone (0 = as placed). */
  evolutionStage?: number
  /** Epoch ms of the last successful move (residential move cooldown). */
  lastMovedAt?: number
  /** Set once a residential zone has been converted into an Epic Building. */
  epic?: BuildingEpic
  /** Disaster damage (Req 28.6); present while the building is in the repair state. */
  damage?: BuildingDamage
}

/** Repair state of a building damaged by a Disaster. */
export interface BuildingDamage {
  /** Id of the Disaster event that caused it. */
  disasterId: string
  /** Repair cost in Simoleons, before any service-network discount. */
  repairCost: number
  /** Vu_Disaster only: the building exactly as it was before the disaster (Req 9.11). */
  snapshot?: Building
  /** Vu_Disaster only: Recovery_Loop actions listed for this building (Req 9.10). */
  recoveryActions?: { id: string; materialId: string; quantity: number }[]
  /** Vu_Disaster only: ids of Recovery_Loop actions already completed. */
  completedActionIds?: string[]
  /** Vu_Disaster only: Simoleons credited once when the loop completes. */
  recoveryRewardSimoleons?: number
}

export type JobStatus = "running" | "ready"

export interface ProductionJob {
  id: string
  buildingId: string
  /** FactoryRecipe/ItemRecipe that produced this job. */
  recipeId?: string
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
  /** Community City: member who started this job. Absent on personal cities and engine-spawned jobs. */
  startedByPlayerId?: string
  startedByUsername?: string
}

export type Inventory = Record<Exclude<ResourceId, "coins">, number> & Partial<Record<StorableId, number>>

/** Currencies tracked by the Ledger, alongside inventory resources and special items. */
export type Currency = "simoleons" | "cityCash"
export type LedgerResource = ResourceId | Currency | SpecialItemId | StorableId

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
    | "sale"
    | "adjustment"
    | "currency_award"
    | "speedup"
    | "discard"
    | "special_item"
    | "maintenance"
    | "store_purchase"
    | "regional_exchange"
    | "keyed_reward"
    | "pass_claim"
  resource: LedgerResource
  /** Signed delta (the amount actually credited/debited). */
  delta: number
  /** Resulting balance, recorded for currency and special-item entries. */
  balance?: number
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
  | "deliver_material"
  | "craft_item"
  | "complete_trade"
  | "unlock_plot"
  | "complete_deal"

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
  /** Soft currency (non-negative integer-valued, capped at CURRENCY.cap). */
  simoleons: number
  /** Secondary, in-game-only currency (capped at CURRENCY.cap). */
  cityCash: number
  inventory: Inventory
  /** Storage cap applied to every resource (warehouse buildings add to it). */
  warehouseCapacity: number
  buildings: Building[]
  /** Coins earned from taxes, awaiting collection at City Hall. */
  pendingTaxes: number
  /** Fractional residential tax (below 1 Simoleon) carried between settle steps. */
  taxCarry?: number
  /** Milliseconds of settled time not yet charged as a full maintenance hour. */
  maintenanceCarryMs?: number
  lastSettledAt: number
  objectives: Objective[]
  /** YYYY-MM-DD (UTC) the objectives were generated for. */
  objectivesDate: string
  rerollsUsed: number
  /** Chosen economic focus (specialization); see lib/game/economy.catalogue.ts. */
  economicFocus?: import("./economy.catalogue").EconomicFocusId
  /** When the focus was last chosen, for the change cooldown. */
  focusChangedAt?: number
  /** Technology tree: completed ids plus at most one running research. */
  tech?: { done: string[]; active: { id: string; endsAt: number } | null }
  /** Municipal exchange volume traded on this UTC date. */
  municipalDaily?: { date: string; volume: number }
  ledger: LedgerEntry[]
  /** Recently applied action keys; retries return the already-mutated state. */
  idempotencyKeys?: string[]

  // ---- SimCity BuildIt parity fields ----
  schemaVersion: number
  /** Special items; excluded from storage capacity. */
  specialItems: Record<SpecialItemId, number>
  unlockedPlots: string[]
  tradeListings: TradeListing[]
  /** Unsold quantities waiting for storage space, per item id. */
  tradeReturnQueue: Record<string, number>
  /** Extra Trade Depot listing slots purchased per depot building id (SimCash). */
  depotSlotPurchases?: Record<string, number>
  globalOffers: TradeOffer[]
  globalOffersRefreshedAt: number
  achievements: Record<string, AchievementProgress>
  event: EventInstance | null
  lastEventEndedAt: number
  /** Cached sum of non-abandoned residents. */
  population: number

  // ---- Mayor's Network Online, Requirement 24 (optional; absent means none) ----
  cargoShipments?: CargoShipment[]
  /** Export HQ shipment state per Export HQ building id (Regional Satellite_Cities). */
  exportHq?: Record<string, ExportHqState>
  citizenDeals?: CitizenDeal[]
  /** Generation time slot the current `citizenDeals` belong to. */
  citizenDealsSlot?: number
  /** Total Citizen_Deals completed. */
  citizenDealsCompleted?: number

  // ---- Mayor's Network Online, Requirement 28 (optional; absent means disabled / none) ----
  /** City setting: Disasters are scheduled only when true. */
  disastersEnabled?: boolean
  /** Last Disaster time slot already processed by settle. */
  lastDisasterSlot?: number

  // ---- Mayor's Network Online, Requirement 26 (set only on a Satellite_City) ----
  /** Owning Account id; present only on a Satellite_City. */
  satelliteOf?: string
  /** Themed_Region id whose production changes apply to this Satellite_City. */
  satelliteTheme?: string
  /** Regional_Currency balances keyed by Themed_Region id (Req 10.1, 17.6); absent means none earned. */
  regionalCurrency?: Record<string, number>

  // ---- Buildit parity completion, Req 7.9 (optional; absent means no City_Wars damage) ----
  /** City_Wars damage per building id (1..100); removed when repaired. */
  damagedBuildings?: Record<string, number>
  /** Owned City_Wars Disaster_Cards by card id (Req 8.2, 8.3); absent means none. */
  disasterCards?: Record<string, number>

  // ---- Buildit parity completion, Req 16.5-16.6 (optional; absent means 0) ----
  /** Storage_Expansion_Items used on this City; each adds STORAGE_EXPANSION.amountPerUse capacity. */
  storageExpansionsUsed?: number
  /** Temporary Premium_Plus storage boost; removed by settle once `until` passes (gap-closure Req 12.4-12.7). */
  tempStorage?: { amount: number; until: number }

  // ---- Buildit parity gap closure, M8 lighting (optional; absent means cycle, running) ----
  /** Time-of-day setting of this city (gap-closure Req 13.4). */
  timeOfDay?: { mode: "cycle" | "sunrise" | "noon" | "sunset" | "midnight"; paused: boolean; pausedAt?: number }
  /** Architect's Shop items owned, by item id (gap-closure Req 14.9); absent means none. */
  architectItems?: Record<string, number>
  /** Architect_Shop offers bought in rotation `rotation`; cleared in effect when the rotation index changes (rebuild Req 16.9). */
  architectPurchases?: { rotation: number; itemIds: string[] }
  // ---- Buildit parity gap closure, M2 Trains (optional; absent means no trains) ----
  /** Trains and pending Rail_Currency per Rail_Line id. */
  rail?: RailState
  /** Collected Rail_Currency balance; absent means 0. */
  railCurrency?: number
  /** Total uncollected Rail_Currency across all Rail_Lines; absent means 0. */
  railPendingCurrency?: number

  // ---- Buildit parity gap closure, M3 Vu Tower (optional; absent means no Vu_Points, level 1) ----
  /** Vu_Points, tower level and last launch time. */
  vu?: VuState

  // ---- Buildit parity gap closure, M4 Future District (optional; absent means 0) ----
  /** Neo Credits: used only inside a Future_District; absent means 0. */
  neoCredits?: number

  // ---- Mechanics parity rebuild (all optional; absent means defaults) ----
  /** Set once the region-rename migration has run (Req 2.4). */
  regionMigratedAt?: number
  /** Delivery_Tasks per Rail_Line id. */
  deliverySlots?: Readonly<Record<string, DeliveryTask[]>>
  massTransit?: {
    rankProgress: number
    rank: number
    railTokens: number
    passProgress: number
    passClaims: readonly number[]
  }
  /** Set once the train migration has run (Req 3.10). */
  railMigratedAt?: number
  /** Owned Train_Cars by car id (Train_Shop inventory); absent means none. */
  trainCarInventory?: Readonly<Record<string, number>>
  omega?: {
    buildings: Readonly<Record<string, { level: number }>>
    neoSimoleons: number
    neoBankAccrual: number
    skyBridges: readonly SkyBridge[]
    drones: readonly EmergencyDroneState[]
    /** OMEGA components held (count against Storage_Capacity); absent means none. */
    components?: Readonly<Record<string, number>>
    /** OMEGA research items held (count against Storage_Capacity); absent means none. */
    research?: Readonly<Record<string, number>>
    /** Timed OMEGA_Lab and OMEGA_Research_Center production slots in use. */
    slots?: readonly OmegaSlot[]
    /** Amount collected per NeoBank idempotency key, so a replay returns the original amount (Req 7.9). */
    neoBankCollections?: Readonly<Record<string, number>>
  }
  /** Set once the OMEGA/Future District migration has run (Req 6.9). */
  omegaMigratedAt?: number
  /** OMEGA advisor bubbles of the current generation slot (Update 83 sale rules). */
  omegaAdvisorOffers?: import("./omegaAdvisors").OmegaAdvisorOffer[]
  /** Generation slot the current `omegaAdvisorOffers` belong to. */
  omegaAdvisorSlot?: number
  festival?: {
    tokens: number
    /** Cumulative Festival_Tokens earned this season; reward tiers compare against it (Req 13.5). Absent means 0. */
    earned?: number
    /** Level of each placed seasonal building, by building id. */
    buildingLevels: Readonly<Record<string, number>>
    claimedTiers: readonly number[]
  }
  vip?: { monthlyPoints: number; monthKey: string; claimedThisMonth: readonly number[]; lastRolloverMonth?: string }
  /** Set once the VIP monthly migration has run (Req 14.10). */
  vipMigratedAt?: number
  /** Set once the OMEGA II research re-timing has run (audit-remediation Req 5.4). */
  omegaResearchMigratedAt?: number
  /** Set once invalid Time_Settings were clamped to the nearest preset hour (audit-remediation Req 12.3). */
  timeOfDayMigratedAt?: number
  /** Set once recipe buildings stored with autoRun were switched to manual production. */
  manualProductionMigratedAt?: number
  /** Set once legacy housing buildings were converted to residential definitions (Milestone 2). */
  residentialZonesMigratedAt?: number
  timeControlUnlocked?: boolean
  /** Region id -> hour 0.00-23.99. */
  regionTimeSettings?: Readonly<Record<string, number>>

  // ---- Buildit parity audit remediation (all optional; absent means default/locked/not built) ----
  /** Service_Events raised for buildings lacking coverage (Req 6.1). */
  serviceEvents?: ServiceEventState[]
  /** Airport build and plane state (Req 15.14, 15.15). */
  airport?: AirportState
  /** Epic_Project progress by project id (Req 16.11). Legacy material-project model; superseded by `epic`. */
  epicProjects?: Readonly<Record<string, EpicProjectProgress>>
  /** Epic Projects state: hat selection, the single active project and cooldown (Epic Projects rebuild). */
  epic?: EpicCityState
  /** Maxis_Manor state (Req 17.9). */
  maxisManor?: MaxisManorState
}

export interface ServiceEventState {
  id: string
  kind: "fire" | "crime" | "health"
  buildingId: string
  startedAt: number
  handledAt?: number
  droneId?: string
}

export interface AirportState {
  built: boolean
  buildEndsAt?: number
  planes: Readonly<
    Record<string, { destinationId?: string; busyUntil?: number; rewardClaimable?: boolean }>
  >
  /** Completed cargo deliveries per Airline_Destination id; absent means none. */
  deliveriesCompleted?: Record<string, number>
}

export interface EpicProjectProgress {
  /** Legacy material-project stage index; superseded by the `epic` project model. */
  stage: number
  /** Delivered quantity per material id. */
  progress: Record<string, number>
  startedAt: number
  completedAt?: number
  claimedAt?: number
}

// ---- Epic Projects (residential-zone conversion model) ----

/** One Epic Task offered by a Specialization building during a project. */
export interface EpicTask {
  id: string
  /** Building id of the Specialization building offering the task. */
  buildingId: string
  specializationId: string
  itemId: StorableId
  quantity: number
  points: number
  completedAt?: number
}

/** The single active Epic Project (at most one per city). */
export interface EpicProjectState {
  /** Residential zone building id the project converts. */
  buildingId: string
  /** Epic-capable Specialization chosen for the project. */
  specializationId: string
  startedAt: number
  /** Project deadline; reaching the Cheetah tier finishes it early. */
  endsAt: number
  /** Cumulative Epic Points earned. */
  points: number
  /** Highest tier reached: 0 = none, 1 = Turtle, 2 = Llama, 3 = Cheetah. */
  tier: number
  /** Set when the timer ended or the Cheetah tier was reached; Upgrade is then allowed. */
  finishedAt?: number
  upgradedAt?: number
  tasks: EpicTask[]
}

/** Where the winged helmet currently points and how often it was moved. */
export interface EpicSelection {
  buildingId: string
  specializationId: string
  /** Hat relocations paid for during this selection window (resets after a project). */
  moves: number
}

export interface EpicCityState {
  project?: EpicProjectState
  /** Epoch ms before which no new project may start. */
  cooldownUntil?: number
  /** Projects started per Specialization id (drives the rising start cost). */
  specializationStarts?: Record<string, number>
  selection?: EpicSelection
}

/** Epic Building state stored on the converted residential zone. */
export interface BuildingEpic {
  /** Tier reached: 0 = none, 1 = Turtle, 2 = Llama, 3 = Cheetah. */
  tier: number
  specializationId: string
  /** Last epoch ms a Speed-Up Token Part was generated. */
  lastTokenAt: number
  /** Collected-but-uncollected Speed-Up Token Parts waiting on the building, by tier id. */
  pendingParts: Partial<Record<string, number>>
}

export interface MaxisManorState {
  /** 0 = not built. */
  level: number
  unlockedAt?: number
}

/** Ordered front-to-rear car assembly of one train. */
export interface TrainConfig {
  trainId: string
  carIds: readonly string[]
}

export interface DeliveryRequirement {
  itemId: string
  quantity: number
}

export interface DeliveryTask {
  slotIndex: number
  requirements: readonly DeliveryRequirement[]
  timeLimitMs: number
  reward: number
  expiresAt: number
  seed: string
}

export interface SkyBridge {
  id: string
  fromBuildingId: string
  toBuildingId: string
  /** Server_Time at which the bridge was built. */
  createdAt?: number
}

export interface EmergencyDroneState {
  id: string
  /** Idle when absent or not after the current time (Req 8.1). */
  busyUntil?: number
  /** Event the drone is serving while dispatched (rendered until it resolves, Req 8.7). */
  targetEventId?: string
  /** Tile of that event, for rendering. */
  targetTile?: { x: number; y: number }
  dispatchedAt?: number
}

export interface TrainState {
  id: string
  lineId: string
  level: number
  /** Car assembly; absent on trains created before the rebuild (migrated later). */
  config?: TrainConfig
  /** Server_Time at which a dispatched train returns. */
  awayUntil?: number
}

/** A pure save-migration step; returns the migrated city or a typed failure. */
export type MigrationStep = (city: CityState) => CityState | MigrationFailure

export interface MigrationFailure {
  ok: false
  error: string
  reason: string
}

export interface VuState {
  points: number
  level: number
  lastLaunchAt?: number
  /** Last launch time per Vu disaster id (Req 9.3 per-disaster cooldown). */
  cooldowns?: Record<string, number>
}

export interface RailState {
  lines: Record<string, { trains: TrainState[]; pendingRailCurrency: number }>
}

export interface ShipmentReward {
  simoleons: number
  cityCash?: number
  xp?: number
}

export interface CargoShipment {
  id: string
  /** Position 0..5; one shipment per position. */
  index: number
  items: Partial<Record<StorableId, number>>
  reward: ShipmentReward
  createdAt: number
  /** Server_Time after which it can no longer be fulfilled. */
  expiresAt: number
  /** Server_Time at which this position is regenerated. */
  replaceAt: number
  fulfilledAt?: number
}

// ---- Export HQ (regional 3x3 shipment system) ----

export interface ExportHqCell {
  /** Item id the truck requires for this slot. */
  goodId: StorableId
  quantity: number
  loaded: boolean
}

export interface ExportHqRow {
  cells: ExportHqCell[]
  /** Regional_Currency paid when every cell of the row is loaded. */
  reward: number
  completed: boolean
}

export interface ExportHqTruck {
  arrivedAt: number
  /** Server_Time the truck leaves; cells cannot be loaded at or after this. */
  departsAt: number
  /** Server_Time the next truck arrives and a new shipment is generated. */
  nextArrivalAt: number
}

export interface ExportHqShipment {
  id: string
  /** Monotonic shipment counter per Export HQ building. */
  index: number
  truck: ExportHqTruck
  rows: ExportHqRow[]
  /** Regional_Currency bonus paid when every row completes. */
  fullBonus: number
  bonusPaid: boolean
  /** Rewards are community-reference approximations pending in-game captures. */
  provenance: "community_reference_unverified"
}

export interface ExportHqState {
  shipment: ExportHqShipment | null
  /** End of the current open window (community reference: 24 h per cycle). */
  openUntil?: number
  /** Start of the next open window, 1-4 days after the previous one closes. */
  nextOpenAt?: number
}

export interface CitizenDeal {
  id: string
  index: number
  slot: number
  items: Partial<Record<StorableId, number>>
  reward: ShipmentReward
  expiresAt: number
  completed?: boolean
  // ---- offer-instance fields (data_claude/2 schema alignment) ----
  /** Primary offered item (first key of `items`); kept for the per-offer record. */
  itemId?: StorableId
  /** Total units offered across `items`. */
  quantity?: number
  /** Currency the offer pays in. Defaults to "simoleons" for legacy deals. */
  currency?: "simoleons" | "neosimoleons" | "regional_simoleons"
  /** Exact total amount offered (offer instances carry their own amount — there is no per-item unit price). */
  offeredAmount?: number
  /** Regional currency id when currency is "regional_simoleons". */
  regionalCurrencyId?: string | null
  /** Offer lifecycle status; "pending" deals can be accepted or declined. */
  status?: "pending" | "accepted" | "declined" | "kept_for_later" | "expired"
  createdAt?: number
  acceptedAt?: number | null
  declinedAt?: number | null
  /** Provenance of the generation rule; "unverified" until measured in-game. */
  generationProvenance?: "unverified" | "measured_model" | "in_game_observation" | "test_fixture"
  /** Id of the development reward fixture that priced this offer, when simulated. */
  rewardFixtureId?: string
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
    | "expired"
    | "insufficient_funds"
    | "no_rail"
    | "task_unavailable"
    | "coverage_required"
    | "season_ended"
    | "max_level"
    | "not_reached"
    | "already_claimed"
    | "rule_violation"
  message: string
  /** For `unaffordable` Expansion: each missing Special_Item and its missing quantity. */
  missing?: Partial<Record<SpecialItemId, number>>
  /** For `insufficient_input` craft starts: each missing Material and its missing quantity. */
  missingInputs?: Partial<Record<string, number>>
  /** Numeric error details, e.g. Vu `requiredLevel`/`currentLevel`, `remainingSeconds`, `shortfall`. */
  details?: Record<string, number>
}

/** One running (or blocked) production slot of an OMEGA_Lab or OMEGA_Research_Center. */
export interface OmegaSlot {
  id: string
  buildingId: string
  kind: "lab" | "research"
  /** Slot index within its building. */
  index: number
  /** Component id (lab) or research item id (research center) the slot yields. */
  outputId: string
  startedAt: number
  endsAt: number
  /** True when finished but storage was full; the item waits in the slot (Req 6.12). */
  blocked?: boolean
  /** True while the research weights are unmeasured, so the UI can mark the draw approximate. */
  approximate?: boolean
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

/** A player-driven Buy_Order or Sell_Listing (mayors-network-online, Req 13-14). */
export interface MarketOrder {
  id: string
  accountId: string
  cityId: string
  regionId: string
  itemId: StorableId
  side: MarketOrderSide
  quantity: number
  filledQuantity: number
  /** Limit price per unit in Simoleons. For buys this is also the escrowed unit price. */
  unitPrice: number
  status: MarketOrderStatus
  /** Server time in ms; used for time priority. */
  createdAt: number
  expiresAt: number
}

/** One fill between a buy order and a sell order, executed at the resting order's price. */
export interface TradeExecution {
  id: string
  buyOrderId: string
  sellOrderId: string
  buyerAccountId: string
  sellerAccountId: string
  regionId: string
  itemId: StorableId
  quantity: number
  /** Execution unit price (the resting order's price). */
  unitPrice: number
  /** Sell fee deducted from the seller's proceeds, rounded down. */
  fee: number
  /** Simoleons credited to the seller: unitPrice * quantity - fee. */
  sellerProceeds: number
  /** Simoleons returned to the buyer: (buy unit price - unitPrice) * quantity. */
  buyerRefund: number
  executedAt: number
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
