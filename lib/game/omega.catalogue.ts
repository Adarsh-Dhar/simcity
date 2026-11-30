// OMEGA catalogue (buildit-mechanics-parity-rebuild Req 6): residential upgrade levels,
// OMEGA_Lab and OMEGA_Research_Center production data.
//
// Sourced: the 7,000 Simoleon Lab production cost, the 30 minute to 8 hour Lab range,
// the 4 Research Center slots, the 1 h / 3 h / 8 h Research Center processing times and the 6 tiers. Everything else is an unsourced placeholder;
// see docs/parity-sources.md ("OMEGA catalogue").

/** OMEGA residential building ids (the main-city OMEGA line). */
export const OMEGA_RESIDENTIAL_TYPES = ["omega_pod", "omega_loft", "omega_spire"] as const
export const OMEGA_LAB_TYPE = "omega_lab"
/** Maximum OMEGA Labs per city (EA OMEGA guide; official_help). Counted per city, including under-construction Labs. */
export const OMEGA_MAX_LABS_PER_CITY = 6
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

/**
 * The ten named OMEGA research items (EA OMEGA guide, official_help; ids from
 * pack omega/omega_item_names.csv). Replaces the fictional OMEGA Item I-III.
 * Legacy `omega_item_1..3` ids in old saves remain valid inventory keys but are
 * no longer produced.
 */
export const OMEGA_RESEARCH_ITEMS: readonly OmegaItemDef[] = [
  { id: "robopet", name: "Robopet", tier: 1 },
  { id: "antigravity_boots", name: "Antigravity Boots", tier: 1 },
  { id: "ultrawave_oven", name: "Ultrawave Oven", tier: 2 },
  { id: "jet_pack", name: "Jet Pack", tier: 2 },
  { id: "hoverboard", name: "Hoverboard", tier: 2 },
  { id: "solar_panels", name: "Solar Panels", tier: 3 },
  { id: "cryofusion_chamber", name: "Cryofusion Chamber", tier: 3 },
  { id: "holoprojector", name: "Holoprojector", tier: 3 },
  { id: "telepod", name: "Telepod", tier: 3 },
  { id: "four_d_printer", name: "4D Printer", tier: 3 },
]

/** Ids of research items that research can produce. */
export const OMEGA_RESEARCH_ITEM_IDS: readonly string[] = OMEGA_RESEARCH_ITEMS.map((i) => i.id)

/**
 * Container tier (1-3) of a held research item id. Named items carry their own
 * tier; legacy `omega_item_N` ids map to tier N so items stored by old saves
 * still satisfy tier-based upgrade requirements. Unknown ids return null.
 */
export function omegaResearchItemTier(id: string): number | null {
  const named = OMEGA_RESEARCH_ITEMS.find((i) => i.id === id)
  if (named) return named.tier
  const legacy = /^omega_item_([123])$/.exec(id)
  return legacy ? Number(legacy[1]) : null
}

/** Pseudo item ids used in upgrade requirement reports for "any research item of tier N". */
export const OMEGA_RESEARCH_TIER_ITEM_IDS: Readonly<Record<1 | 2 | 3, string>> = {
  1: "research_tier_1",
  2: "research_tier_2",
  3: "research_tier_3",
}

/**
 * Research output weights. The real distribution is unpublished — every weight
 * is null (unresolved) until in-game captures establish it. `selectOmegaResearchItem`
 * falls back to a uniform draw explicitly marked as an approximation for testing.
 */
export interface OmegaResearchWeight {
  itemId: string
  weight: number | null
  provenance: "unresolved_capture_required"
}
export const OMEGA_RESEARCH_WEIGHTS: readonly OmegaResearchWeight[] = OMEGA_RESEARCH_ITEM_IDS.map((itemId) => ({
  itemId,
  weight: null,
  provenance: "unresolved_capture_required" as const,
}))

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
 * Research Center: component consumed -> processing duration. The output is a
 * RANDOM named OMEGA item (EA OMEGA guide: "collect a random OMEGA item and
 * other rewards"); probabilities and bonus rewards are unpublished, so the
 * output is chosen by `selectOmegaResearchItem` at slot start (uniform
 * approximation until captures). Durations are sourced: OMEGA I 1 hour,
 * OMEGA II 3 hours, OMEGA III 8 hours.
 */
export const OMEGA_RESEARCH_RECIPES: Readonly<Record<string, { durationSeconds: number }>> = {
  omega_material_1: { durationSeconds: 3_600 },
  omega_material_2: { durationSeconds: 10_800 },
  omega_material_3: { durationSeconds: 28_800 },
}

/** True once every research weight has been measured in-game; until then draws are uniform approximations. */
export function omegaResearchWeightsKnown(): boolean {
  return OMEGA_RESEARCH_WEIGHTS.every((w) => w.weight != null)
}

/**
 * Deterministic weighted research output for a slot seed (FNV-1a hash). `weights`
 * maps item id -> relative weight; while any weight is null the draw falls back
 * to uniform and callers should flag the result `approximate`.
 */
export function selectOmegaResearchItem(seed: string, weights?: Readonly<Record<string, number | null>>): string {
  const entries = weights
    ? Object.keys(weights).map((id) => ({ id, weight: weights[id] ?? null }))
    : OMEGA_RESEARCH_ITEM_IDS.map((id) => ({ id, weight: null as number | null }))
  const known = entries.every((e) => e.weight != null)
  const w = entries.map((e) => (known ? (e.weight as number) : 1))
  const total = w.reduce((a, b) => a + b, 0)
  let h = 0x811c9dc5
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  let r = ((h >>> 0) / 0x100000000) * total
  for (let i = 0; i < entries.length; i++) {
    r -= w[i]
    if (r < 0) return entries[i].id
  }
  return entries[entries.length - 1].id
}

export interface OmegaUpgradeLevelDef {
  /** Target level reached by this upgrade (2 to OMEGA_MAX_LEVEL). */
  level: number
  simoleonCost: number
  components: Readonly<Record<string, number>>
  /**
   * Research items required by container tier: any named OMEGA item (or legacy
   * `omega_item_N`) of that tier counts toward the quantity. The real per-level
   * item requirements are unpublished, so these keep the previous tier shape.
   */
  researchTiers: Readonly<Partial<Record<1 | 2 | 3, number>>>
}

/** Highest OMEGA residential level (the wiki lists 6 tiers). */
export const OMEGA_MAX_LEVEL = 6

/** Upgrade requirements for each level above 1. Level 1 is the placement cost. */
export const OMEGA_UPGRADE_LEVELS: readonly OmegaUpgradeLevelDef[] = [
  { level: 2, simoleonCost: 10_000, components: {}, researchTiers: { 1: 2 } },
  { level: 3, simoleonCost: 20_000, components: {}, researchTiers: { 1: 4 } },
  { level: 4, simoleonCost: 40_000, components: { omega_material_1: 1 }, researchTiers: { 1: 4, 2: 2 } },
  { level: 5, simoleonCost: 80_000, components: { omega_material_2: 1 }, researchTiers: { 2: 4, 3: 2 } },
  { level: 6, simoleonCost: 160_000, components: { omega_material_3: 1 }, researchTiers: { 2: 4, 3: 4 } },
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
