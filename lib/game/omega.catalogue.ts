// OMEGA catalogue (buildit-mechanics-parity-rebuild Req 6): residential upgrade levels,
// OMEGA_Lab and OMEGA_Research_Center production data.
//
// Sourced: the 7,000 Simoleon Lab production cost, the 30 minute to 8 hour Lab range,
// the 4 Research Center slots, the 1 h / 3 h / 8 h Research Center processing times and the 6 tiers. Everything else is an unsourced placeholder;
// see docs/parity-sources.md ("OMEGA catalogue").

/** OMEGA residential building ids (the main-city OMEGA line). */
export const OMEGA_RESIDENTIAL_TYPES = ["omega_pod", "omega_loft", "omega_spire"] as const
export const OMEGA_LAB_TYPE = "omega_lab"
export const OMEGA_RESEARCH_CENTER_TYPE = "omega_research_center"
export const NEO_MALL_TYPE = "neomall"
export const NEO_BANK_TYPE = "neobank"
export const NEO_STORAGE_TYPE = "neostorage"
export const OMEGA_BUILDING_TYPES: readonly string[] = [
  ...OMEGA_RESIDENTIAL_TYPES,
  OMEGA_LAB_TYPE,
  OMEGA_RESEARCH_CENTER_TYPE,
  NEO_MALL_TYPE,
  NEO_BANK_TYPE,
  NEO_STORAGE_TYPE,
]

/** NeoSimoleons credited per Simoleon of reference price when the NeoMall sells a good (whole units, minimum 1 per unit). */
export const NEO_MALL_PRICE_FACTOR = 1
/** Highest NeoBank accrual; credits above it are discarded (Req 7.5). */
export const NEO_BANK_CAPACITY = 50_000
/** Storage_Capacity added by each finished, connected NeoStorage (Req 7.8). */
export const NEO_STORAGE_CAPACITY = 500
/** NeoBank collection idempotency keys remembered for replay. */
export const NEO_BANK_KEY_LIMIT = 50

export interface OmegaItemDef {
  id: string
  name: string
  /** Container size tier 1 (small) to 3 (large). */
  tier: 1 | 2 | 3
}

/** OMEGA components made by the OMEGA_Lab (the wiki's "OMEGA Material" containers). */
export const OMEGA_COMPONENTS: readonly OmegaItemDef[] = [
  { id: "omega_material_1", name: "OMEGA Material I", tier: 1 },
  { id: "omega_material_2", name: "OMEGA Material II", tier: 2 },
  { id: "omega_material_3", name: "OMEGA Material III", tier: 3 },
]

/** Research items made by the OMEGA_Research_Center from one component each. */
export const OMEGA_RESEARCH_ITEMS: readonly OmegaItemDef[] = [
  { id: "omega_item_1", name: "OMEGA Item I", tier: 1 },
  { id: "omega_item_2", name: "OMEGA Item II", tier: 2 },
  { id: "omega_item_3", name: "OMEGA Item III", tier: 3 },
]

/** Simoleons charged to start one Lab production. */
export const OMEGA_LAB_PRODUCTION_COST = 7_000
/** Production slots per OMEGA_Lab; each runs one component at a time. */
export const OMEGA_LAB_SLOTS = 1
/** Production slots per OMEGA_Research_Center; each runs one research item at a time. */
export const OMEGA_RESEARCH_SLOTS = 4

/** Lab duration in seconds per component id (range 30 minutes to 8 hours). */
export const OMEGA_LAB_DURATION_SECONDS: Readonly<Record<string, number>> = {
  omega_material_1: 3_600,
  omega_material_2: 14_400,
  omega_material_3: 28_800,
}

/**
 * Research Center: component consumed -> research item produced, with duration in seconds.
 * Durations are sourced: OMEGA I 1 hour, OMEGA II 3 hours, OMEGA III 8 hours
 * (https://simcity-buildit.fandom.com/wiki/OMEGA_Items and .../OMEGA_Research_Center). The output ids are unsourced.
 */
export const OMEGA_RESEARCH_RECIPES: Readonly<Record<string, { outputId: string; durationSeconds: number }>> = {
  omega_material_1: { outputId: "omega_item_1", durationSeconds: 3_600 },
  omega_material_2: { outputId: "omega_item_2", durationSeconds: 10_800 },
  omega_material_3: { outputId: "omega_item_3", durationSeconds: 28_800 },
}

export interface OmegaUpgradeLevelDef {
  /** Target level reached by this upgrade (2 to OMEGA_MAX_LEVEL). */
  level: number
  simoleonCost: number
  components: Readonly<Record<string, number>>
  research: Readonly<Record<string, number>>
}

/** Highest OMEGA residential level (the wiki lists 6 tiers). */
export const OMEGA_MAX_LEVEL = 6

/** Upgrade requirements for each level above 1. Level 1 is the placement cost. */
export const OMEGA_UPGRADE_LEVELS: readonly OmegaUpgradeLevelDef[] = [
  { level: 2, simoleonCost: 10_000, components: {}, research: { omega_item_1: 2 } },
  { level: 3, simoleonCost: 20_000, components: {}, research: { omega_item_1: 4 } },
  { level: 4, simoleonCost: 40_000, components: { omega_material_1: 1 }, research: { omega_item_1: 4, omega_item_2: 2 } },
  { level: 5, simoleonCost: 80_000, components: { omega_material_2: 1 }, research: { omega_item_2: 4, omega_item_3: 2 } },
  { level: 6, simoleonCost: 160_000, components: { omega_material_3: 1 }, research: { omega_item_2: 4, omega_item_3: 4 } },
]

// ---------------------------------------------------------------------------
// Emergency drones and Sky Bridges (Req 8). All values are unsourced placeholders;
// see docs/parity-sources.md ("Emergency drones and Sky Bridges").

/** Lowest OMEGA level at which a building can anchor a Sky_Bridge (Req 8.3, 8.4). */
export const SKY_BRIDGE_QUALIFYING_LEVEL = 3
/** Longest Sky_Bridge span, in tiles between building centres (Req 8.5). */
export const SKY_BRIDGE_MAX_SPAN = 12
/** Simoleons charged to build one Sky_Bridge (Req 8.3). */
export const SKY_BRIDGE_COST = 20_000
/** Simoleons refunded when a Sky_Bridge is removed by demolishing an anchor; 0 means none (Req 8.6). */
export const SKY_BRIDGE_REFUND = 0

/** Emergency_Drones in the fleet per active OMEGA building, up to the cap (Req 8.1). */
export const DRONES_PER_OMEGA_BUILDING = 1
export const DRONE_FLEET_MAX = 8
/** Seconds a dispatched drone takes to resolve an event; the event is always resolved successfully (Req 8.1). */
export const DRONE_RESPONSE_SECONDS = 30
