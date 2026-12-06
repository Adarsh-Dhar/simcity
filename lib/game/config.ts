// Mayor's Network — all balance numbers live here. No magic numbers in logic.

import { REWARD_TRACK } from "./designChallenges"
import { FESTIVAL_SEASONAL_BUILDINGS } from "./festival.catalogue"
import { HOT_SPOT_MAX_LEVEL, HOT_SPOT_NATIVE_REGIONS, HOT_SPOT_ROSTER } from "./hotspots.catalogue"
import { NEO_STORAGE_CAPACITY } from "./omega.catalogue"
import type { ObjectiveKind, UnlockCondition } from "./types"
import { RESIDENTIAL_DEFINITIONS } from "./residential.catalogue"
import { COMMERCIAL_BUILDINGS, COMMERCIAL_RECIPES, FACTORY_BUILDINGS, RAW_MATERIAL_JOBS, STANDARD_RAW_MATERIAL_IDS, tradeDepotMaxPrice } from "./supply.catalogue"
import { OFFICIAL_REGIONS } from "./regions.catalogue"
import { FIRST_REGION_CAPITAL_LEVEL, MAYORS_PASS, STREETCARS, VU_TOWER } from "./tuning"

export const GRID = {
  width: 48,
  height: 48,
} as const

/** Cells on each edge reserved as wild terrain — nothing can be built there. */
export const BUILD_MARGIN = 2

export const STARTING_CITY = {
  level: 1,
  coins: 1000,
  resources: { timber: 0, stone: 0, planks: 0 },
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
export type NetKind = "power" | "water" | "sewage" | "garbage" | "fire" | "police" | "clinic" | "school" | "transport" | "control"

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
  /** Population needed before the building can be placed (Vu Tower, gap-closure Req 7.3). */
  unlockPopulation?: number
  /** Maximum number of this building a single city may hold. */
  maxPerCity?: number
  /** True for a definition kept so saves still load; it is not offered for new placement. */
  retired?: boolean
  // resource production (resource category)
  produces?: { resource: Exclude<ResourceId, "coins">; perHour: number; bufferSize: number }
  // processing (industry category) — autoRun factories keep working unattended
  recipe?: {
    inputs: Cost
    outputs: Partial<Record<Exclude<ResourceId, "coins">, number>>
    durationSeconds: number
    jobSlots: number
  }
  /** When false (the default) the building only runs jobs started manually and finished jobs wait to be collected. */
  autoRun?: boolean
  // jobs contributed to the city
  jobs?: number
  // retail (commercial category) — sells warehouse stock to residents
  sells?: ShopSales
  // utility / service coverage provision
  provides?: { power?: number; water?: number; range: number }
  needs?: UtilityNeeds
  // service coverage for happiness / municipal services
  service?: ServiceEntry
  /** Extra services a single building provides at once (Manor: fire, police, clinic). */
  services?: ServiceEntry[]
  // pollution emitted (penalizes houses inside the dirty area)
  pollution?: number
  /**
   * Pollution footprint in tiles, centred on the building (EA "公害範囲").
   * Houses whose footprint intersects this rectangle take the pollution
   * penalty. When absent, engine.ts derives an engineering-estimate default.
   */
  dirtyArea?: { width: number; height: number }
  // extra warehouse capacity granted per building (storage category)
  storageCapacity?: number
  // fraction added to the city tax rate per connected building (bank, store…)
  taxBonus?: number
  // pre-placed, not buildable from the catalog
  fixed?: boolean
  /** Design_Challenge reward (deco_* / bp_*): listed in the Build_Menu only once granted (Req 14.9). */
  designReward?: boolean
  /** Festival of Lights building: listed and placeable only while the Festival_Season is active (Req 13.1, 13.7). */
  seasonal?: boolean
  /**
   * Structured unlock requirement (city level, Airport progress, region
   * ownership, completed building, event or Mayor's Pass reward). Evaluated by
   * `isUnlockConditionSatisfied` in the placement validator and the build menu.
   */
  unlockCondition?: UnlockCondition
}

export interface ServiceEntry {
  kind: string
  radius: number
  capacity?: number
  /**
   * Area-service coverage rectangle in tiles, centred on the provider
   * footprint (EA "対応範囲", e.g. Small Fire Station 6x8). When present it
   * replaces `radius` for coverage tests.
   */
  coverageWidth?: number
  coverageHeight?: number
}

/** All service entries a definition provides: `service` plus every `services` entry. */
export function serviceEntries(def: BuildingDef): ServiceEntry[] {
  return [...(def.service ? [def.service] : []), ...(def.services ?? [])]
}

/** The service entry of a definition for a given kind, from `service` or `services`. */
export function serviceOf(def: BuildingDef, kind: string): ServiceEntry | undefined {
  if (def.service?.kind === kind) return def.service
  return def.services?.find((s) => s.kind === kind)
}

// ---- Worship categories (buildit-parity-completion Req 11.2) ----

export type WorshipCategoryId = "dawn" | "lotus" | "star" | "stone" | "tide" | "grove" | "ember"

export const WORSHIP_CATEGORIES: readonly { id: WorshipCategoryId; name: string; icon: string }[] = [
  { id: "dawn", name: "Dawn Sanctuary", icon: "🌅" },
  { id: "lotus", name: "Lotus Temple", icon: "🪷" },
  { id: "star", name: "Starlight Chapel", icon: "🌟" },
  { id: "stone", name: "Standing Stones", icon: "🗿" },
  { id: "tide", name: "Tidewater Shrine", icon: "🌊" },
  { id: "grove", name: "Elder Grove", icon: "🌳" },
  { id: "ember", name: "Ember Hall", icon: "🕯️" },
] as const

/** Specialization building rows added by buildit-parity-completion (spec id + def). */
function sb(
  spec: SpecializationId,
  id: string,
  name: string,
  unlockLevel: number,
  cost: number,
  buildSeconds: number,
  bonusType: SpecializationBonusType,
  bonusValue: number,
  radius: number,
  extra: {
    trafficReduction?: number
    worshipCategory?: WorshipCategoryId
    icon?: string
    nativeRegion?: string
    maxLevel?: number
    retired?: boolean
    width?: number
    height?: number
    /** Hot_Spots only: purchase and upgrades use the native region's Regional_Currency, not Simoleons. */
    hotSpot?: boolean
    /** Hot_Spots only: initial purchase cost in the native region's Regional_Currency. */
    regionalCost?: number
  } = {},
): { spec: SpecializationId; def: SpecializationBuildingDef } {
  return { spec, def: { id, name, unlockLevel, cost, buildSeconds, bonusType, bonusValue, radius, ...extra } }
}

const wc = (id: WorshipCategoryId) => WORSHIP_CATEGORIES.find((c) => c.id === id)!.icon

const EXTRA_SPEC_ROWS = [
  // parks
  sb("parks", "spec_playground", "Playground", 3, 500, 180, "happiness", 2, 7),
  sb("parks", "spec_city_square", "City Square", 7, 1800, 600, "happiness", 4, 9),
  sb("parks", "spec_botanic_garden", "Botanic Garden", 11, 3500, 1200, "happiness", 5, 11),
  sb("parks", "spec_zen_park", "Zen Park", 15, 6000, 2400, "happiness", 7, 12),
  // education
  sb("education", "spec_primary_academy", "Primary Academy", 9, 2200, 900, "happiness", 3, 10),
  sb("education", "spec_art_school", "Art School", 12, 3800, 1800, "happiness", 4, 12),
  sb("education", "spec_science_museum", "Science Museum", 15, 5500, 2700, "taxMultiplier", 0.04, 14),
  sb("education", "spec_research_lab", "Research Lab", 19, 9000, 4500, "taxMultiplier", 0.06, 16),
  // entertainment
  sb("entertainment", "spec_arcade", "Arcade", 11, 2600, 900, "happiness", 3, 10),
  sb("entertainment", "spec_theater", "Theater", 13, 4500, 1800, "happiness", 5, 13),
  sb("entertainment", "spec_amusement_park", "Amusement Park", 17, 9000, 3600, "taxMultiplier", 0.06, 16),
  sb("entertainment", "spec_concert_hall", "Concert Hall", 20, 15000, 6000, "populationCapacity", 250, 0),
  // gambling
  sb("gambling", "spec_lottery_kiosk", "Lottery Kiosk", 18, 6000, 1800, "taxMultiplier", 0.02, 10),
  sb("gambling", "spec_card_club", "Card Club", 19, 10000, 3600, "taxMultiplier", 0.04, 14),
  sb("gambling", "spec_racetrack", "Racetrack", 21, 18000, 5400, "taxMultiplier", 0.06, 18),
  sb("gambling", "spec_slot_hall", "Slot Hall", 22, 24000, 7200, "taxMultiplier", 0.08, 18),
  sb("gambling", "spec_grand_casino", "Grand Casino", 24, 40000, 10800, "taxMultiplier", 0.12, 22),
  // landmarks
  sb("landmarks", "spec_clock_tower", "Clock Tower", 11, 5000, 2400, "happiness", 5, 14),
  sb("landmarks", "spec_obelisk", "Obelisk", 15, 12000, 5400, "happiness", 6, 16),
  sb("landmarks", "spec_grand_arch", "Grand Arch", 20, 22000, 8100, "populationCapacity", 350, 0),
  sb("landmarks", "spec_sky_tower", "Sky Tower", 24, 40000, 12600, "populationCapacity", 600, 0),
  // transportation
  sb("transportation", "spec_taxi_stand", "Taxi Stand", 8, 1500, 600, "happiness", 1, 10, { trafficReduction: 0.1 }),
  sb("transportation", "spec_tram_stop", "Tram Stop", 12, 4000, 1800, "happiness", 2, 14, { trafficReduction: 0.25 }),
  sb("transportation", "spec_rail_station", "Rail Station", 18, 14000, 5400, "happiness", 3, 20, { trafficReduction: 0.45 }),
  sb("transportation", "spec_air_terminal", "Air Terminal", 23, 28000, 9000, "taxMultiplier", 0.08, 22, { trafficReduction: 0.3 }),
  // worship: 7 categories x 2 buildings (small shrine, grand temple)
  ...WORSHIP_CATEGORIES.flatMap((c, i) => [
    sb("worship", `spec_${c.id}_shrine`, `${c.name} Shrine`, 6 + i, 1500 + i * 200, 600, "happiness", 2 + (i % 3), 8, { worshipCategory: c.id, icon: wc(c.id) }),
    sb("worship", `spec_${c.id}_temple`, `Grand ${c.name}`, 12 + i, 6000 + i * 500, 2400, "happiness", 5 + (i % 3), 13, { worshipCategory: c.id, icon: wc(c.id) }),
  ]),
  // hot spots: the 20-entry community roster (buildit-supplemental-2026-11-30,
  // community_reference_user_observations). Each entry sits under its real
  // specialization (education/transportation/entertainment/gambling) for
  // unlock gating; purchase and upgrades charge the native region's
  // Regional_Currency (`regionalCost`), never Simoleons. `level` bonus scales
  // via hotSpotBonusFactor.
  ...HOT_SPOT_ROSTER.map((h) =>
    sb(h.specialization, h.id, h.name, 1, 0, 1200, "taxMultiplier", 0.02, 10, {
      icon: "🔥",
      nativeRegion: h.nativeRegion,
      maxLevel: HOT_SPOT_MAX_LEVEL,
      width: h.width,
      height: h.height,
      hotSpot: true,
      regionalCost: h.initialCostRegional,
    }),
  ),
  // retired fictional placeholders kept so existing saves still load.
  sb("hot_spots", "spec_hot_forest_cafe", "Canopy Cafe", 10, 3000, 1200, "taxMultiplier", 0.03, 10, { icon: "🍃", nativeRegion: "green_valley", maxLevel: HOT_SPOT_MAX_LEVEL, retired: true }),
  sb("hot_spots", "spec_hot_desert_bazaar", "Mesa Bazaar", 13, 5000, 1800, "taxMultiplier", 0.05, 12, { icon: "🏜️", nativeRegion: "cactus_canyon", maxLevel: HOT_SPOT_MAX_LEVEL, retired: true }),
  sb("hot_spots", "spec_hot_industrial_pier", "Harbor Pier Market", 16, 8000, 3000, "happiness", 5, 12, { icon: "⚓", nativeRegion: "limestone_cliffs", maxLevel: HOT_SPOT_MAX_LEVEL, retired: true }),
  sb("hot_spots", "spec_hot_tundra_lodge", "Aurora Lodge", 19, 12000, 4500, "happiness", 7, 13, { icon: "🏔️", nativeRegion: "frosty_fjords", maxLevel: HOT_SPOT_MAX_LEVEL, retired: true }),
  sb("hot_spots", "spec_hot_island_resort", "Lagoon Resort", 22, 18000, 6000, "populationCapacity", 450, 0, { icon: "🌴", nativeRegion: "sunny_isles", maxLevel: HOT_SPOT_MAX_LEVEL, retired: true }),
  // retired (Req 10.14): kept so saves still load and keep working; not offered for new placement.
  sb("hot_spots", "spec_food_court", "Food Court", 10, 3000, 1200, "taxMultiplier", 0.03, 10, { icon: "🍜", retired: true }),
  sb("hot_spots", "spec_night_market", "Night Market", 14, 5000, 1800, "taxMultiplier", 0.05, 12, { icon: "🏮", retired: true }),
  sb("hot_spots", "spec_beach_club", "Beach Club", 13, 4500, 1800, "happiness", 4, 11, { icon: "🏖️", retired: true }),
  sb("hot_spots", "spec_rooftop_lounge", "Rooftop Lounge", 17, 8000, 3000, "happiness", 6, 13, { icon: "🍸", retired: true }),
  sb("hot_spots", "spec_tech_hub", "Tech Hub", 19, 12000, 4500, "populationCapacity", 300, 0, { icon: "💡", retired: true }),
  sb("hot_spots", "spec_skyline_lofts", "Skyline Lofts", 21, 18000, 6000, "populationCapacity", 450, 0, { icon: "🏙️", retired: true }),
] as const

const EXTRA_SPEC_BUILDINGS: readonly BuildingDef[] = EXTRA_SPEC_ROWS.map(({ def }) => {
  const fp = def as { width?: number; height?: number }
  return {
  id: def.id,
  name: def.name,
  category: "park" as const,
  width: fp.width ?? 2,
  height: fp.height ?? 2,
  cost: { coins: def.cost },
  buildSeconds: def.buildSeconds,
  unlockLevel: def.unlockLevel,
  ...(def.retired ? { retired: true } : {}),
  }
})

/** Footprint, cost and happiness radius for each Design_Challenge reward building. */
const DESIGN_REWARD_STATS: Record<string, { w: number; h: number; coins: number; secs: number; radius?: number }> = {
  deco_mosaic_bench: { w: 2, h: 2, coins: 200, secs: 60 },
  deco_wind_chimes: { w: 2, h: 2, coins: 350, secs: 90 },
  deco_koi_pond: { w: 2, h: 2, coins: 600, secs: 150 },
  bp_lantern_arch: { w: 2, h: 2, coins: 500, secs: 120, radius: 6 },
  bp_terrace_garden: { w: 4, h: 4, coins: 1500, secs: 360, radius: 9 },
  bp_glass_pavilion: { w: 4, h: 4, coins: 3000, secs: 600, radius: 12 },
}

/** deco_* decorative buildings and bp_* Blueprint designs granted by the Design_Challenge reward track. */
const DESIGN_REWARD_BUILDINGS: readonly BuildingDef[] = REWARD_TRACK.map((r) => {
  const id = r.kind === "blueprint" ? r.designId : r.buildingId
  const s = DESIGN_REWARD_STATS[id]
  return {
    id,
    name: r.name.replace(/^Blueprint: /, ""),
    category: "park" as const,
    width: s.w,
    height: s.h,
    cost: { coins: s.coins },
    buildSeconds: s.secs,
    unlockLevel: 1,
    designReward: true,
    ...(s.radius ? { service: { kind: "plaza", radius: s.radius } } : {}),
  }
})

// ---- catalogue growth (buildit-parity-completion Req 18) ----

/** Raw_Factory rows: [building id, name, raw material, unlock level, cost in Simoleons]. */
const NEW_FACTORY_ROWS: readonly (readonly [string, string, NewMaterialId, number, number])[] = [
  ["clay_factory", "Clay Factory", "clay", 3, 500],
  ["sand_factory", "Sand Factory", "sand", 5, 600],
  ["cotton_factory", "Cotton Factory", "cotton", 7, 800],
  ["copper_factory", "Copper Factory", "copper", 8, 1000],
  ["rubber_factory", "Rubber Factory", "rubber", 10, 1300],
  ["grain_factory", "Grain Factory", "grain", 12, 1600],
  ["sugar_factory", "Sugar Factory", "sugar", 14, 1900],
  ["salt_factory", "Salt Factory", "salt", 16, 2200],
  ["resin_factory", "Resin Factory", "resin", 18, 2600],
  ["silica_factory", "Silica Factory", "silica", 20, 3000],
  ["fiber_factory", "Fiber Factory", "fiber", 22, 3400],
  ["dye_factory", "Dye Factory", "dye", 24, 3800],
]

/** One crafting recipe row: [output item, inputs, output quantity, seconds, unlock level]. */
type NewRecipeRow = readonly [NewItemId, Partial<Record<MaterialId | ItemId, number>>, number, number, number]

interface NewShopRow {
  id: string
  name: string
  unlockLevel: number
  coins: number
  buildSeconds: number
  slots: number
  recipes: readonly NewRecipeRow[]
}

/** Commercial crafting shop rows with their recipes (see ITEM_RECIPES). */
const NEW_SHOP_ROWS: readonly NewShopRow[] = [
  { id: "pottery_studio", name: "Pottery Studio", unlockLevel: 8, coins: 1200, buildSeconds: 240, slots: 3, recipes: [
    ["pottery", { clay: 2 }, 1, 120, 8],
    ["ceramic_tiles", { clay: 2, minerals: 1 }, 2, 240, 10],
  ] },
  { id: "glassworks", name: "Glassworks", unlockLevel: 9, coins: 1500, buildSeconds: 270, slots: 3, recipes: [
    ["bottles", { sand: 2 }, 2, 150, 9],
    ["lenses", { silica: 1, glass: 1 }, 1, 300, 22],
  ] },
  { id: "textile_shop", name: "Textile Shop", unlockLevel: 10, coins: 1800, buildSeconds: 300, slots: 3, recipes: [
    ["fabric", { cotton: 2 }, 1, 180, 10],
    ["rope", { fiber: 2 }, 1, 150, 23],
  ] },
  { id: "wire_shop", name: "Wire Works", unlockLevel: 11, coins: 2000, buildSeconds: 300, slots: 3, recipes: [
    ["copper_wire", { copper: 1 }, 2, 150, 11],
    ["cable", { copper_wire: 2, rubber: 1 }, 1, 300, 12],
  ] },
  { id: "tire_shop", name: "Tire Shop", unlockLevel: 12, coins: 2200, buildSeconds: 330, slots: 3, recipes: [
    ["tires", { rubber: 2, metal: 1 }, 1, 300, 12],
  ] },
  { id: "tailor", name: "Tailor", unlockLevel: 13, coins: 2500, buildSeconds: 360, slots: 3, recipes: [
    ["shirt", { fabric: 2 }, 1, 300, 13],
    ["jacket", { fabric: 2, plastic: 1, dye: 1 }, 1, 600, 25],
  ] },
  { id: "pasta_house", name: "Pasta House", unlockLevel: 14, coins: 2600, buildSeconds: 360, slots: 3, recipes: [
    ["pasta", { grain: 2 }, 1, 240, 14],
  ] },
  { id: "garden_center", name: "Garden Center", unlockLevel: 15, coins: 2800, buildSeconds: 390, slots: 3, recipes: [
    ["fertilizer", { chemicals: 1, seeds: 1 }, 2, 240, 15],
    ["flower_pot", { pottery: 1, seeds: 1 }, 1, 240, 15],
  ] },
  { id: "candy_shop", name: "Candy Shop", unlockLevel: 16, coins: 3000, buildSeconds: 390, slots: 3, recipes: [
    ["candy", { sugar: 2 }, 2, 180, 16],
  ] },
  { id: "soap_shop", name: "Soap Shop", unlockLevel: 17, coins: 3200, buildSeconds: 420, slots: 3, recipes: [
    ["soap", { salt: 1, chemicals: 1 }, 2, 240, 17],
  ] },
  { id: "deli", name: "Deli", unlockLevel: 18, coins: 3400, buildSeconds: 420, slots: 3, recipes: [
    ["jam", { sugar: 1, vegetables: 1 }, 1, 240, 18],
    ["soup", { vegetables: 2, salt: 1 }, 1, 300, 18],
  ] },
  { id: "sports_store", name: "Sports Store", unlockLevel: 19, coins: 3600, buildSeconds: 450, slots: 3, recipes: [
    ["ball", { rubber: 1, fabric: 1 }, 1, 300, 19],
  ] },
  { id: "appliance_store", name: "Appliance Store", unlockLevel: 21, coins: 4000, buildSeconds: 480, slots: 3, recipes: [
    ["toaster", { metal: 2, cable: 1 }, 1, 480, 21],
  ] },
  { id: "lighting_store", name: "Lighting Store", unlockLevel: 22, coins: 4300, buildSeconds: 510, slots: 3, recipes: [
    ["lamp", { glass: 1, cable: 1 }, 1, 360, 22],
  ] },
  { id: "pharmacy", name: "Pharmacy", unlockLevel: 23, coins: 4600, buildSeconds: 540, slots: 3, recipes: [
    ["varnish", { resin: 2, chemicals: 1 }, 1, 300, 20],
    ["medicine", { chemicals: 2, sugar: 1 }, 1, 420, 23],
  ] },
  { id: "bookshop", name: "Bookshop", unlockLevel: 24, coins: 5000, buildSeconds: 540, slots: 3, recipes: [
    ["paper", { fiber: 2 }, 2, 240, 24],
    ["book", { paper: 3, dye: 1 }, 1, 420, 26],
  ] },
  { id: "paint_shop", name: "Paint Shop", unlockLevel: 26, coins: 5500, buildSeconds: 570, slots: 3, recipes: [
    ["paint", { dye: 1, resin: 1 }, 1, 300, 26],
  ] },
  { id: "toy_store", name: "Toy Store", unlockLevel: 27, coins: 6000, buildSeconds: 600, slots: 3, recipes: [
    ["toy_blocks", { wood: 1, paint: 1 }, 1, 300, 27],
    ["toy_car", { plastic: 2, tires: 1 }, 1, 420, 27],
  ] },
  { id: "jewelry_store", name: "Jewelry Store", unlockLevel: 28, coins: 6500, buildSeconds: 630, slots: 3, recipes: [
    ["necklace", { copper: 1, glass: 1 }, 1, 420, 28],
  ] },
  { id: "tool_depot", name: "Tool Depot", unlockLevel: 30, coins: 7000, buildSeconds: 660, slots: 3, recipes: [
    ["drill", { tools: 1, circuit: 1 }, 1, 480, 30],
  ] },
]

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
  // Residential buildings are placed for free and evolve through per-type
  // stage ladders defined in residential.catalogue.ts. The original game has
  // no paid houses with upgrade levels; the five legacy house defs below are
  // retired so old saves still resolve but they are never offered for placement.
  {
    id: "residential_zone",
    name: "Residential Zone",
    category: "housing",
    width: 2,
    height: 2,
    cost: {},
    buildSeconds: 0,
    unlockLevel: 1,
  },
  {
    // Cozy Homes: event-limited in the original; offered at level 1 here
    // pending an event hook. Low demand, max population 1,836.
    id: "cozy_homes",
    name: "Cozy Homes",
    category: "housing",
    width: 2,
    height: 2,
    cost: {},
    buildSeconds: 0,
    unlockLevel: 1,
  },
  {
    id: "old_town_house",
    name: "Old Town House",
    category: "housing",
    width: 2,
    height: 2,
    cost: {},
    buildSeconds: 0,
    unlockLevel: 6,
  },
  {
    id: "latin_america_zone",
    name: "Latin America Zone",
    category: "housing",
    width: 2,
    height: 2,
    cost: {},
    buildSeconds: 0,
    unlockLevel: 6,
  },
  {
    id: "kyoto_house",
    name: "Kyoto House",
    category: "housing",
    width: 2,
    height: 2,
    cost: {},
    buildSeconds: 0,
    unlockLevel: 6,
  },
  {
    id: "florentine_zone",
    name: "Florentine Zone",
    category: "housing",
    width: 2,
    height: 2,
    cost: {},
    buildSeconds: 0,
    unlockLevel: 6,
  },
  {
    id: "art_nouveau_zone",
    name: "Art Nouveau Zone",
    category: "housing",
    width: 2,
    height: 2,
    cost: {},
    buildSeconds: 0,
    unlockLevel: 6,
  },
  // ---- gated residential types (buildit-parity Milestone 2) ----
  // Airport-, NeoMall- and region-gated residential zones. Placement is gated
  // by `unlockCondition`, evaluated by `isUnlockConditionSatisfied`; each
  // mirrors its ResidentialDefinition in residential.catalogue.ts. Regional
  // zones are placeable only inside their own Satellite_City.
  ...(
    [
      "parisian_zone",
      "london_town_zone",
      "tokyo_town_zone",
      "omega_zone",
      "green_valley_zone",
      "cactus_canyon_zone",
      "sunny_isles_zone",
      "frosty_fjords_zone",
      "limestone_cliffs_zone",
    ] as const
  ).map(
    (id): BuildingDef => {
      const d = RESIDENTIAL_DEFINITIONS[id]
      return {
        id,
        name: d.name,
        category: "housing",
        width: 2,
        height: 2,
        cost: {},
        buildSeconds: 0,
        unlockLevel: d.unlockLevel,
        unlockCondition: d.unlockCondition,
      }
    },
  ),
  {
    id: "cottage",
    name: "Cottage",
    category: "housing",
    width: 2,
    height: 2,
    cost: { coins: 100 },
    buildSeconds: 60,
    unlockLevel: 1,
    retired: true,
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
    retired: true,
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
    retired: true,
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
    retired: true,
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
    retired: true,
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
    // Retired (BuildIt parity): the original game has no farms — food comes
    // from commercial crafting. Kept so existing saves still resolve.
    retired: true,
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
    retired: true,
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
    retired: true,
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
    retired: true,
  },
  // ---- raw factories (selectable recipes, see FACTORY_RECIPES) ----
  // Retired (Milestone 3): the real game uses tiered factories that host any
  // unlocked raw-material job (see supply.catalogue.ts). These per-material
  // factories stay so old saves still resolve but are never offered for
  // new placement.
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
      retired: true,
    }),
  ),
  // ---- tiered raw factories (supply-data pack, Milestone 3) ----
  // Standard factories host ANY unlocked standard raw-material job; regional
  // factories produce only their region's material. Values are
  // corroborated_community_reference / community_reference_unverified — see
  // lib/game/supply.catalogue.ts. Footprint and build time are not published;
  // 4x4/0s are placeholders pending in-game captures.
  ...FACTORY_BUILDINGS.map(
    (fb): BuildingDef => ({
      id: fb.id,
      name: fb.name,
      category: "industry",
      // Sourced footprints exist for the five regional factories (2026-11-30
      // supplemental pack); capital tiers keep the 4x4 placeholder.
      width: fb.footprint?.width ?? 4,
      height: fb.footprint?.height ?? 4,
      cost: fb.priceSimoleons > 0 ? { coins: fb.priceSimoleons } : {},
      buildSeconds: 60,
      unlockLevel: fb.unlock.type === "city_level" ? fb.unlock.level : fb.regionId === "capital" ? 1 : 25,
      ...(fb.unlock.type === "population" ? { unlockPopulation: fb.unlock.threshold } : {}),
      ...(fb.unlock.type === "region_owned" ? { unlockCondition: fb.unlock } : {}),
      jobs: fb.productionSlots,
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
    autoRun: false,
    jobs: 6,
    // Retired (BuildIt parity): processing happens in Commercial Shops, not
    // dedicated mills. Kept so existing saves still resolve.
    retired: true,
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
    autoRun: false,
    jobs: 8,
    retired: true,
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
    autoRun: false,
    jobs: 10,
    retired: true,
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
  // ---- commercial catalogue (supply-data pack): every shop definition is
  // generated from COMMERCIAL_BUILDINGS so there is exactly one definition
  // per shop. Cost/unlock level come from the catalogue; regional shops are
  // gated to their Satellite_City. Build time is not published — 120s is an
  // unsourced placeholder.
  ...COMMERCIAL_BUILDINGS.map(
    (cb): BuildingDef => ({
      id: cb.id,
      name: cb.name,
      category: "commercial",
      // The supplemental pack lists every regional shop as 2x2; capital
      // shops keep the 2x2 placeholder.
      width: cb.footprint?.width ?? 2,
      height: cb.footprint?.height ?? 2,
      cost: { coins: cb.priceSimoleons },
      buildSeconds: 120,
      unlockLevel: cb.unlockLevel,
      ...(cb.regionId !== "capital" ? { unlockCondition: { type: "region_owned" as const, regionId: cb.regionId } } : {}),
      jobs: 4,
    }),
  ),
  // ---- regional Export HQs (one per Official_Region) ----
  // Sells the region's Regional_Good for its Regional_Currency
  // (lib/game/regions.ts exportRegionalGood). Costs/dimensions are unsourced
  // placeholders pending in-game captures.
  ...OFFICIAL_REGIONS.map(
    (r): BuildingDef => ({
      id: `${r.id}_export_hq`,
      name: `${r.name} Export HQ`,
      category: "commercial",
      width: 3,
      height: 2,
      cost: { coins: 5000 },
      buildSeconds: 300,
      unlockLevel: 1,
      unlockCondition: { type: "region_owned", regionId: r.id },
      jobs: 2,
    }),
  ),
  // ---- retired fictional shops (BuildIt parity) ----
  // `bakery` and `electronics_store` are not part of the original game's
  // commercial catalogue; their recipes produced invented outputs. Kept so
  // existing saves still resolve, but never offered for new placement and
  // unable to start new craft jobs (ITEM_RECIPES marks them retired).
  ...(
    [
      ["bakery", "Bakery", 11, 1800, 300],
      ["electronics_store", "Electronics Store", 13, 3000, 420],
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
      retired: true,
    }),
  ),
  // ---- catalogue growth (Req 18): raw factories and crafting shops ----
  // Retired (Milestone 3): these per-material pseudo-factories are not part of
  // the real BuildIt factory model; kept for save compatibility only.
  ...NEW_FACTORY_ROWS.map(
    ([id, name, , unlockLevel, coins]): BuildingDef => ({
      id,
      name,
      category: "industry",
      width: 4,
      height: 4,
      cost: { coins },
      buildSeconds: 60 + unlockLevel * 10,
      unlockLevel,
      jobs: 4,
      retired: true,
    }),
  ),
  ...NEW_SHOP_ROWS.map(
    (s): BuildingDef => ({
      id: s.id,
      name: s.name,
      category: "commercial",
      width: 2,
      height: 2,
      cost: { coins: s.coins },
      buildSeconds: s.buildSeconds,
      unlockLevel: s.unlockLevel,
      jobs: 4,
      // Retired (BuildIt parity): these shops are not part of the original
      // game's commercial catalogue. Kept so existing saves still resolve.
      retired: true,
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
    // Community reference: unlocks at 8,000 population (not a city level).
    unlockLevel: 1,
    unlockPopulation: 8000,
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
    // Community reference: unlocks at 10,000 population (not a city level).
    unlockLevel: 1,
    unlockPopulation: 10000,
    jobs: 10,
  },
  // ---- cargo (Req 24.1) ----
  // Retired (BuildIt parity): the generated multi-shipment cargo system is
  // not part of the original game; sea cargo is the Port / Cargo_Ship_Dock.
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
    retired: true,
  },
  // ---- utilities ----
  {
    id: "wind_turbine",
    name: "Wind Power",
    category: "utility",
    width: 2,
    height: 2,
    cost: { coins: 6000 },
    buildSeconds: 180,
    unlockLevel: 1,
    provides: { power: 6, range: 0 },
    jobs: 1,
  },
  {
    id: "power_plant",
    name: "Coal Power Plant",
    category: "utility",
    width: 2,
    height: 2,
    cost: { coins: 4500 },
    buildSeconds: 600,
    unlockLevel: 1,
    provides: { power: 10, range: 0 },
    pollution: 2,
    dirtyArea: { width: 10, height: 10 },
    jobs: 4,
  },
  {
    id: "deluxe_wind_power",
    name: "Deluxe Wind Power Plant",
    category: "utility",
    width: 2,
    height: 2,
    cost: { coins: 15000 },
    buildSeconds: 600,
    unlockLevel: 1,
    unlockPopulation: 2000,
    provides: { power: 15, range: 0 },
    jobs: 4,
  },
  {
    id: "solar_farm",
    name: "Solar Power Plant",
    category: "utility",
    width: 4,
    height: 2,
    cost: { coins: 22000 },
    buildSeconds: 600,
    unlockLevel: 1,
    unlockPopulation: 23000,
    provides: { power: 20, range: 0 },
    jobs: 4,
  },
  {
    id: "earthday_solar",
    name: "Earth Day Solar Plant",
    category: "utility",
    width: 2,
    height: 2,
    cost: { coins: 20000 },
    buildSeconds: 600,
    unlockLevel: 1,
    unlockPopulation: 2000,
    provides: { power: 28, range: 0 },
    jobs: 4,
  },
  {
    id: "oil_power_plant",
    name: "Oil Power Plant",
    category: "utility",
    width: 2,
    height: 2,
    cost: { coins: 15000 },
    buildSeconds: 600,
    unlockLevel: 1,
    unlockPopulation: 40000,
    provides: { power: 35, range: 0 },
    pollution: 2,
    dirtyArea: { width: 8, height: 8 },
    jobs: 6,
  },
  {
    id: "nuclear_power_plant",
    name: "Nuclear Power Plant",
    category: "utility",
    width: 4,
    height: 4,
    cost: { coins: 35000 },
    buildSeconds: 900,
    unlockLevel: 1,
    unlockPopulation: 70000,
    provides: { power: 90, range: 0 },
    pollution: 2,
    dirtyArea: { width: 12, height: 12 },
    jobs: 10,
  },
  {
    id: "fusion_power_plant",
    name: "Fusion Power Plant",
    category: "utility",
    width: 4,
    height: 4,
    cost: { coins: 90000 },
    buildSeconds: 1800,
    unlockLevel: 1,
    provides: { power: 450, range: 0 },
    jobs: 14,
  },
  {
    id: "water_tower",
    name: "Basic Water Tower",
    category: "utility",
    width: 2,
    height: 2,
    cost: { coins: 6000 },
    buildSeconds: 300,
    unlockLevel: 1,
    provides: { water: 10, range: 0 },
  },
  {
    id: "water_pump",
    name: "Water Pumping Station",
    category: "utility",
    width: 3,
    height: 2,
    cost: { coins: 45000 },
    buildSeconds: 900,
    unlockLevel: 1,
    unlockPopulation: 15000,
    provides: { water: 45, range: 0 },
    jobs: 6,
  },
  {
    id: "sewage_outlet",
    name: "Basic Sewage Outflow Pipe",
    category: "utility",
    width: 2,
    height: 2,
    cost: { coins: 12000 },
    buildSeconds: 300,
    unlockLevel: 8,
    service: { kind: "sewage", radius: 0, capacity: 90 },
    pollution: 1,
    dirtyArea: { width: 12, height: 12 },
    jobs: 2,
  },
  {
    id: "sewage_plant",
    name: "Deluxe Sewage Treatment Plant",
    category: "utility",
    width: 3,
    height: 2,
    cost: { coins: 35000 },
    buildSeconds: 900,
    unlockLevel: 8,
    service: { kind: "sewage", radius: 0, capacity: 180 },
    jobs: 6,
  },
  {
    id: "garbage_dump",
    name: "Garbage Dump",
    category: "utility",
    width: 2,
    height: 2,
    cost: { coins: 12000 },
    buildSeconds: 300,
    unlockLevel: 14,
    service: { kind: "garbage", radius: 0, capacity: 135 },
    pollution: 1,
    dirtyArea: { width: 12, height: 12 },
    jobs: 2,
  },
  {
    id: "garbage_incinerator",
    name: "Garbage Incinerator",
    category: "utility",
    width: 2,
    height: 2,
    cost: { coins: 15000 },
    buildSeconds: 600,
    unlockLevel: 14,
    service: { kind: "garbage", radius: 0, capacity: 110 },
    pollution: 1,
    dirtyArea: { width: 16, height: 16 },
    jobs: 4,
  },
  {
    id: "recycling_center",
    name: "Recycling Center",
    category: "utility",
    width: 4,
    height: 4,
    cost: { coins: 60000 },
    buildSeconds: 900,
    unlockLevel: 14,
    service: { kind: "garbage", radius: 0, capacity: 450 },
    jobs: 6,
  },
  // ---- Essential_Service tier extensions (Req 12.2: >= 3 buildings per service, increasing radius) ----
  {
    id: "septic_tank",
    name: "Small Sewage Outflow Pipe",
    category: "utility",
    width: 2,
    height: 2,
    cost: { coins: 4000 },
    buildSeconds: 120,
    unlockLevel: 8,
    service: { kind: "sewage", radius: 0, capacity: 55 },
    pollution: 1,
    dirtyArea: { width: 10, height: 10 },
    jobs: 1,
  },
  {
    id: "compost_site",
    name: "Small Garbage Dump",
    category: "utility",
    width: 2,
    height: 2,
    cost: { coins: 6000 },
    buildSeconds: 120,
    unlockLevel: 14,
    service: { kind: "garbage", radius: 0, capacity: 55 },
    pollution: 1,
    dirtyArea: { width: 10, height: 10 },
    jobs: 1,
  },
  {
    id: "water_works",
    name: "Water Works",
    category: "utility",
    retired: true,
    width: 4,
    height: 4,
    cost: { coins: 2400 },
    buildSeconds: 900,
    unlockLevel: 11,
    provides: { water: 90, range: 28 },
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
  // Streetcar pieces (buildit-parity-completion Req 20.1): stops and connecting track.
  {
    id: "streetcar_stop",
    name: "Streetcar Stop",
    category: "service",
    width: 2,
    height: 2,
    cost: { coins: 800 },
    buildSeconds: 120,
    unlockLevel: 8,
  },
  {
    id: "streetcar_track",
    name: "Streetcar Line",
    category: "service",
    width: 2,
    height: 2,
    cost: { coins: 60 },
    buildSeconds: 0,
    unlockLevel: 8,
  },
  // Rail line piece (gap-closure Req 5.2): connects Train Stations into a Rail_Line.
  {
    id: "train_track",
    name: "Train Track",
    category: "service",
    width: 2,
    height: 2,
    cost: { coins: 100 },
    buildSeconds: 0,
    unlockLevel: 12,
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
    id: "fire_post",
    name: "Small Fire Station",
    category: "service",
    width: 2,
    height: 2,
    cost: { coins: 3100 },
    buildSeconds: 240,
    unlockLevel: 5,
    service: { kind: "fire", radius: 0, capacity: 50, coverageWidth: 6, coverageHeight: 8 },
    jobs: 3,
  },
  {
    id: "fire_station",
    name: "Fire Station",
    category: "service",
    width: 2,
    height: 2,
    cost: { coins: 5500 },
    buildSeconds: 600,
    unlockLevel: 5,
    service: { kind: "fire", radius: 0, capacity: 100, coverageWidth: 10, coverageHeight: 12 },
    jobs: 8,
  },
  {
    id: "fire_hq",
    name: "Deluxe Fire Station",
    category: "service",
    width: 4,
    height: 2,
    cost: { coins: 21000 },
    buildSeconds: 1200,
    unlockLevel: 5,
    service: { kind: "fire", radius: 0, capacity: 200, coverageWidth: 22, coverageHeight: 22 },
    jobs: 16,
  },
  {
    id: "police_kiosk",
    name: "Small Police Station",
    category: "service",
    width: 2,
    height: 2,
    cost: { coins: 5100 },
    buildSeconds: 240,
    unlockLevel: 12,
    service: { kind: "police", radius: 0, capacity: 100, coverageWidth: 6, coverageHeight: 8 },
    jobs: 3,
  },
  {
    id: "police_station",
    name: "Police Station",
    category: "service",
    width: 2,
    height: 2,
    cost: { coins: 9400 },
    buildSeconds: 600,
    unlockLevel: 12,
    service: { kind: "police", radius: 0, capacity: 200, coverageWidth: 12, coverageHeight: 12 },
    jobs: 8,
  },
  {
    id: "police_hq",
    name: "Police Precinct",
    category: "service",
    width: 4,
    height: 2,
    cost: { coins: 36000 },
    buildSeconds: 1200,
    unlockLevel: 12,
    service: { kind: "police", radius: 0, capacity: 250, coverageWidth: 24, coverageHeight: 24 },
    jobs: 16,
  },
  {
    id: "first_aid_post",
    name: "Small Health Clinic",
    category: "service",
    width: 2,
    height: 2,
    cost: { coins: 6200 },
    buildSeconds: 240,
    unlockLevel: 16,
    service: { kind: "clinic", radius: 0, capacity: 100, coverageWidth: 8, coverageHeight: 8 },
    jobs: 3,
  },
  {
    id: "clinic",
    name: "Health Clinic",
    category: "service",
    width: 2,
    height: 2,
    cost: { coins: 12000 },
    buildSeconds: 600,
    unlockLevel: 16,
    service: { kind: "clinic", radius: 0, capacity: 200, coverageWidth: 12, coverageHeight: 12 },
    jobs: 8,
  },
  {
    id: "hospital",
    name: "Hospital",
    category: "service",
    width: 4,
    height: 2,
    cost: { coins: 32000 },
    buildSeconds: 1500,
    unlockLevel: 16,
    service: { kind: "clinic", radius: 0, capacity: 250, coverageWidth: 24, coverageHeight: 24 },
    jobs: 20,
  },
  // ---- 2026 Area Services update: announced Compact/Central buildings ----
  // EA confirms the names and improved service capacity (July 2026
  // announcement) but publishes NO footprint, capacity, coverage, cost, unlock
  // or maintenance values. These defs exist so saves/UI/provenance can
  // represent the buildings; `retired` keeps them out of the build menu until
  // in-game captures supply the real numbers — they are NOT playable with
  // fabricated values. See lib/game/areaServices.catalogue.ts.
  ...(
    // UNSOURCED placeholder footprints — compact/central differ so the
    // model-variety rule (same footprint => distinct geometry) holds while
    // they reuse the base-tier models. Not placeable (retired).
    [
      ["compact_fire_station", "Compact Fire Station", "fire", 3, 2],
      ["compact_police_station", "Compact Police Station", "police", 3, 2],
      ["compact_health_clinic", "Compact Health Clinic", "clinic", 3, 2],
      ["central_fire_station", "Central Fire Station", "fire", 4, 3],
      ["central_police_station", "Central Police Station", "police", 4, 3],
      ["central_health_clinic", "Central Health Clinic", "clinic", 4, 3],
    ] as const
  ).map(
    ([id, name, kind, width, height]): BuildingDef => ({
      id,
      name,
      category: "service",
      width,
      height,
      cost: {}, // UNSOURCED: unpublished; retired until captured
      buildSeconds: 0,
      unlockLevel: 1, // UNSOURCED placeholder; retired until captured
      service: { kind, radius: 0 }, // capacity/coverage unpublished — null until capture
      jobs: 0,
      retired: true,
    }),
  ),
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
    id: "kindergarten",
    name: "Kindergarten",
    category: "service",
    width: 2,
    height: 2,
    cost: { coins: 600 },
    buildSeconds: 300,
    unlockLevel: 4,
    service: { kind: "school", radius: 10, capacity: 12 },
    jobs: 4,
  },
  {
    id: "college",
    name: "College",
    category: "service",
    width: 4,
    height: 4,
    cost: { coins: 3500 },
    buildSeconds: 1500,
    unlockLevel: 12,
    service: { kind: "school", radius: 22, capacity: 140 },
    jobs: 20,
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
    // EA Services 2.0 / Government: City Hall (Government) provides no
    // residential power or water coverage - utilities must be built.
    // The previous { power: 8, water: 8, range: 12 } provision was UNSOURCED.
  },
  // Vu Tower (gap-closure Req 7.3): one per city, gated by population (see VU_TOWER).
  {
    id: "vu_tower",
    name: "Vu Tower",
    category: "service",
    width: 3,
    height: 3,
    cost: { coins: VU_TOWER.cost },
    buildSeconds: 43_200,
    unlockLevel: 1,
    unlockPopulation: VU_TOWER.unlockPopulation,
    jobs: 20,
  },
  // Department of Epic Projects: free, unlocks at level 16, one per city. Footprint and
  // build time are UNSOURCED approximations; "free to build" is sourced.
  {
    id: "epic_department",
    name: "Department of Epic Projects",
    category: "service",
    width: 2,
    height: 2,
    cost: {},
    buildSeconds: 60, // UNSOURCED
    unlockLevel: 16,
    maxPerCity: 1,
    jobs: 0,
  },
  // Meteorology Center: unlocks at level 7, free, one per city. Build time is UNSOURCED.
  {
    id: "meteorology_center",
    name: "Meteorology Center",
    category: "service",
    width: 3,
    height: 3,
    cost: {},
    buildSeconds: 1800, // UNSOURCED
    unlockLevel: 7,
    maxPerCity: 1,
    jobs: 10,
  },
  // Manor: placeable once purchased with SimCash (see maxisManor.catalogue.ts); provides three services at once.
  {
    id: "maxis_manor",
    name: "Manor",
    category: "service",
    width: 2,
    height: 2,
    cost: {}, // paid in SimCash through performMaxisManorAction, not at placement
    buildSeconds: 0, // UNSOURCED
    unlockLevel: 22,
    services: [
      { kind: "fire", radius: 11, capacity: 100 }, // capacity UNSOURCED
      { kind: "police", radius: 11, capacity: 100 }, // capacity UNSOURCED
      { kind: "clinic", radius: 11, capacity: 100 }, // capacity UNSOURCED
    ],
    jobs: 0,
  },
  // ---- OMEGA line (buildit-mechanics-parity-rebuild Req 6): main-city buildings, unlocked at Capital level 30 ----
  {
    id: "control_hub",
    name: "Control Hub",
    category: "service",
    width: 4,
    height: 4,
    cost: { coins: 20000 },
    buildSeconds: 2400,
    unlockLevel: 30,
    service: { kind: "control", radius: 20, capacity: 60 },
    needs: { power: 2 },
    jobs: 8,
  },
  ...(
    [
      ["omega_pod", "Omega Pod", 2, 2, 12000, 600, 6],
      ["omega_loft", "Omega Loft", 4, 2, 30000, 1800, 14],
      ["omega_spire", "Omega Spire", 4, 4, 80000, 3600, 30],
    ] as const
  ).map(
    ([id, name, width, height, coins, buildSeconds, need]): BuildingDef => ({
      id,
      name,
      category: "housing",
      width,
      height,
      cost: { coins },
      buildSeconds,
      unlockLevel: 30,
      needs: { power: need, water: need },
    }),
  ),
  { id: "omega_lab", name: "OMEGA Lab", category: "service", width: 3, height: 3, cost: { coins: 50000 }, buildSeconds: 3600, unlockLevel: 30, jobs: 8, needs: { power: 4 } },
  { id: "omega_research_center", name: "OMEGA Research Center", category: "service", width: 3, height: 3, cost: { coins: 60000 }, buildSeconds: 3600, unlockLevel: 30, jobs: 8, needs: { power: 4 } },
  // ---- NeoMall, NeoBank, NeoStorage (buildit-mechanics-parity-rebuild Req 7) ----
  { id: "neomall", name: "NeoMall", category: "service", width: 4, height: 3, cost: { coins: 80000 }, buildSeconds: 3600, unlockLevel: 30, jobs: 12, needs: { power: 6 } },
  { id: "neobank", name: "NeoBank", category: "service", width: 3, height: 3, cost: { coins: 70000 }, buildSeconds: 3600, unlockLevel: 30, jobs: 8, needs: { power: 4 } },
  { id: "neostorage", name: "NeoStorage", category: "storage", width: 4, height: 4, cost: { coins: 60000 }, buildSeconds: 3600, unlockLevel: 30, storageCapacity: NEO_STORAGE_CAPACITY },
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
  // Water features (gap-closure Req 15.6): decorative, rendered by components/water-models.tsx.
  {
    id: "water",
    name: "Pond",
    category: "park",
    width: 4,
    height: 4,
    cost: { coins: 600 },
    buildSeconds: 120,
    unlockLevel: 3,
  },
  {
    id: "canal",
    name: "Canal",
    category: "park",
    width: 6,
    height: 2,
    cost: { coins: 400 },
    buildSeconds: 90,
    unlockLevel: 4,
  },
  {
    id: "bridge",
    name: "Bridge",
    category: "park",
    width: 4,
    height: 2,
    cost: { coins: 700, planks: 10 },
    buildSeconds: 150,
    unlockLevel: 4,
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
  ...EXTRA_SPEC_BUILDINGS,
  ...DESIGN_REWARD_BUILDINGS,
  ...FESTIVAL_SEASONAL_BUILDINGS,
] as const

// Housing capacity lives here (people at level 1) — kept out of the table above
// for readability; looked up by id in engine via HOUSING_CAPACITY.
export const HOUSING_CAPACITY: Record<string, number> = {
  cottage: 4,
  small_house: 8,
  townhouse: 16,
  apartment_block: 40,
  highrise: 90,
  // Omega residences (gap-closure Req 8.10)
  omega_pod: 60,
  omega_loft: 140,
  omega_spire: 320,
}

export const BUILDING_BY_ID: ReadonlyMap<string, BuildingDef> = new Map(
  BUILDINGS.map((b) => [b.id, b]),
)

export const HOUSING_UPGRADES = {
  maxLevel: 4, // reaches all 4 Evolution_Stages (Req 18.5)
  capacityMultiplierPerLevel: 1.5, // +50% per level
  // cost/time scale per target level, applied to base building cost
  costScale: [0, 0, 0.5, 1.0, 1.5] as const, // index = target level; L1→2 50%, L2→3 100%, L3→4 150%
  timeScale: [0, 0, 0.5, 1.0, 1.5] as const,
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
  pollutionPenaltyPerPointNearHouse: 1, // happiness points per pollution inside the dirty area
  /** Houses need a clinic or school in coverage to use levels above this. */
  serviceLevelCap: 2,
} as const

// XP / levels / objectives (§8)
export const PROGRESSION = {
  xpObjectiveMin: 50,
  xpObjectiveMax: 150,
  objectiveCoinRewardMin: 50,
  objectiveCoinRewardMax: 200,
  dailyObjectiveCount: 3,
  freeRerollsPerDay: 1,
} as const

/**
 * Published BuildIt XP requirement table. Index is the current level; the value
 * is the XP needed to reach the next level. Index 99 is the published
 * requirement for the theoretical level 100 (84,803,000 XP); MAX_LEVEL caps the
 * game at the practical maximum 99, so xpNeededForLevel returns 0 there.
 * Source: https://wikiwiki.jp/simcitybuild/レベル (retrieved 2026-11-29).
 */
export const LEVEL_XP_REQUIREMENTS = [
  0,
  50, 120, 230, 380, 560, 790, 1_060, 1_380, 1_760, 2_200,
  2_680, 3_240, 3_900, 4_610, 5_430, 6_320, 7_300, 8_320, 9_440, 10_670,
  11_950, 13_270, 14_790, 16_290, 18_000, 19_690, 21_610, 23_590, 25_650, 27_870,
  30_160, 32_630, 35_180, 37_910, 40_630, 43_540, 46_650, 49_860, 53_160, 56_560,
  60_180, 63_910, 67_860, 71_930, 76_110, 80_540, 85_090, 89_760, 94_690, 99_750,
  104_940, 110_420, 116_030, 121_770, 127_820, 134_010, 140_350, 147_010, 153_820, 160_980,
  168_290, 175_760, 183_390, 191_350, 199_660, 208_330, 217_380, 226_820, 236_670, 246_950,
  257_680, 268_880, 280_570, 292_770, 305_500, 318_780, 332_640, 347_100, 362_190, 377_940,
  394_370, 411_510, 429_390, 448_050, 467_520, 487_840, 509_040, 531_160, 554_240, 578_320,
  603_450, 629_670, 657_030, 685_580, 715_370, 746_450, 778_880, 812_720, 84_803_000,
] as const

export function xpNeededForLevel(level: number): number {
  if (!Number.isInteger(level) || level < 1 || level >= MAX_LEVEL) return 0
  return LEVEL_XP_REQUIREMENTS[level] ?? 0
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

/**
 * SIMULATED offline resource reference prices (approximation / unverified).
 * Used ONLY by the legacy offline municipal-exchange simulator — never by
 * server-side Marketplace validation, Trade Depot limits, Citizen Deal
 * rewards or execution statistics.
 */
export const SIMULATED_RESOURCE_REFERENCE_PRICES: Record<Exclude<ResourceId, "coins">, number> = {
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
export type MaterialId = BaseMaterialId | NewMaterialId
type BaseMaterialId = "metal" | "wood" | "plastic" | "seeds" | "minerals" | "chemicals"
/** Raw materials added by buildit-parity-completion Req 18 (each has one Raw_Factory). */
export const NEW_MATERIAL_IDS = [
  "clay",
  "sand",
  "cotton",
  "copper",
  "rubber",
  "grain",
  "sugar",
  "salt",
  "resin",
  "silica",
  "fiber",
  "dye",
  // supply-data pack (Milestone 3): the real BuildIt raw-material roster.
  // The clay..dye rows above are legacy ids kept so old saves still resolve.
  // `glass` is a raw material in the real game (also kept as an ItemId for
  // legacy crafted-glass saves; the unions may overlap).
  "glass",
  "textiles",
  "sugar_and_spices",
  "animal_feed",
  "electrical_components",
  "recycled_fabric",
  "crude_oil",
  "silk",
  "coconut",
  "fish",
] as const
type NewMaterialId = (typeof NEW_MATERIAL_IDS)[number]
export const MATERIAL_IDS: readonly MaterialId[] = [
  "metal",
  "wood",
  "plastic",
  "seeds",
  "minerals",
  "chemicals",
  ...NEW_MATERIAL_IDS,
] as const

/** Crafted items produced by Commercial_Buildings (construction + consumer goods). */
export type ItemId = BaseItemId | NewItemId
/** Products added by buildit-parity-completion Req 18. */
export const NEW_ITEM_IDS = [
  "pottery",
  "ceramic_tiles",
  "bottles",
  "lenses",
  "fabric",
  "rope",
  "shirt",
  "jacket",
  "copper_wire",
  "cable",
  "tires",
  "candy",
  "jam",
  "soup",
  "pasta",
  "paint",
  "varnish",
  "soap",
  "toy_blocks",
  "toy_car",
  "ball",
  "toaster",
  "lamp",
  "necklace",
  "paper",
  "book",
  "medicine",
  "fertilizer",
  "flower_pot",
  "drill",
  // commercial catalogue (supply-data pack, Milestone 3): outputs of the
  // sourced COMMERCIAL_RECIPES rows. Anomalous/conflicted recipes are
  // catalogued but their outputs stay unregistered until reviewed.
  "nails", "glue", "hammer", "measuring_tape", "hand_shovel", "cooking_utensils",
  "ladder", "fruit_and_berries", "cream", "corn", "cheese", "beef",
  "chairs", "table", "home_textiles", "cupboard", "couch",
  "grass", "sapling", "garden_chair", "firepit", "lawn_mower", "garden_gnome",
  "donuts", "green_smoothie", "bread_roll", "cherry_cheesecake",
  "frozen_yogurt", "coffee", "sneakers", "watch", "business_suit", "backpack",
  "ice_cream_sandwich", "pizza", "burger", "cheese_fries",
  "bottled_lemonade", "popcorn", "bbq_grill", "refrigerator",
  "lighting_system", "tv", "microwave", "tennis_racket", "sports_drink",
  "football_shoes", "protein_bar", "table_tennis_table", "letter_blocks",
  "kite", "teddy_bear", "video_game", "wrought_iron", "sculpted_wood",
  "carved_stone", "tapestry", "stained_glass", "wool_shirt", "picnic_basket",
  "apple_jam", "tiramisu", "churros", "profiteroles", "mochi", "pavlova",
  "reusable_bag", "eco_shoes", "yoga_mat", "motor_oil", "car_tire", "engine",
  "thread", "fan", "robe", "coconut_oil", "face_cream", "tropical_drink",
  "canned_fish", "fish_soup", "salmon_sandwich",
] as const
type NewItemId = (typeof NEW_ITEM_IDS)[number]
type BaseItemId =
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
  ...NEW_ITEM_IDS,
] as const

/** Unique storable ids; `glass` is intentionally both a MaterialId and a legacy ItemId. */
export const STORABLE_IDS: readonly (MaterialId | ItemId)[] = [...new Set<MaterialId | ItemId>([...MATERIAL_IDS, ...ITEM_IDS])]

export const SPECIAL_ITEM_ID_LIST = [
  "shovel",
  "plot_marker",
  "key",
  "blueprint",
  // keys, storage and land items (buildit-parity-completion Req 16)
  "platinum_key",
  "golden_key",
  "storage_expansion",
  "land_expansion",
  // original catalogue growth (Req 16.4)
  "lucky_coin",
  "builders_hammer",
  "surveyors_lens",
  "paint_bucket",
  "trade_voucher",
  "express_ticket",
  "harvest_charm",
  "foundry_gear",
  "festival_ribbon",
  "lantern_token",
  "compass_charm",
  "mason_chisel",
  "garden_seed_pack",
  "signal_flag",
  "crate_stamp",
  "design_pencil",
  "monument_chip",
  "season_badge",
  "tide_pearl",
  "city_banner",
  "atlas_page",
  // Vu Tower disaster items (gap-closure Req 7.2)
  "vu_circuit",
  "vu_coil",
  "vu_lens",
  // Epic Building Speed-Up Token Parts (Epic Projects rebuild)
  "epic_turtle_part",
  "epic_llama_part",
  "epic_cheetah_part",
] as const
export type SpecialItemId = (typeof SPECIAL_ITEM_ID_LIST)[number]
export const SPECIAL_ITEM_IDS: readonly SpecialItemId[] = SPECIAL_ITEM_ID_LIST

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
  | "control"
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
  "control",
] as const

export type SpecializationId =
  | "parks"
  | "education"
  | "entertainment"
  | "gambling"
  | "landmarks"
  | "transportation"
  | "worship"
  | "hot_spots"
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

/** Player-facing currency names. Internal ids (`cityCash`) are unchanged. */
export const CURRENCY_LABELS = { simoleons: "Simoleons", cityCash: "SimCash" } as const
export const MAX_LEVEL = 99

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
  ...Object.fromEntries(NEW_FACTORY_ROWS.map(([id, name, output, unlock]) => [id, rawFactory(id, name, output, unlock)])),
  // Tiered factories (supply-data pack): every standard factory can run any
  // unlocked standard raw-material job; a regional factory runs only its own
  // material. One unit per order, no inputs — matching the source model.
  ...Object.fromEntries(
    FACTORY_BUILDINGS.map((fb): [string, FactoryDef] => {
      const materialIds =
        fb.allowedProduction === "all-standard-raw-materials"
          ? STANDARD_RAW_MATERIAL_IDS
          : [fb.allowedProduction.materialId]
      return [
        fb.id,
        {
          buildingId: fb.id,
          name: fb.name,
          slots: fb.productionSlots,
          recipes: materialIds.map((mid) => {
            const job = RAW_MATERIAL_JOBS.find((j) => j.materialId === mid)!
            return {
              id: `raw_${mid}`,
              output: mid as MaterialId,
              outputQty: job.outputQuantity,
              durationSeconds: job.durationSeconds,
              unlockLevel: job.unlockLevel,
            }
          }),
          upgrades: [],
        },
      ]
    }),
  ),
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
  /** Minimum shop star level (Building.level) required; absent = any level. */
  requiredShopLevel?: number
}

export interface CommercialCraftDef {
  buildingId: string
  name: string
  slots: number
  recipes: readonly ItemRecipe[]
  /** Kept for save compatibility only; retired shops cannot start new craft jobs. */
  retired?: boolean
}

export const ITEM_RECIPES: Record<string, CommercialCraftDef> = {
  // ---- retired fictional shops (BuildIt parity) ----
  // `bakery` and `electronics_store` are not part of the original game's
  // commercial catalogue; their recipes produced invented outputs (`bread`,
  // `circuit`, `phone`). Kept for save compatibility only — retired defs
  // cannot start new craft jobs.
  bakery: {
    buildingId: "bakery",
    name: "Bakery",
    slots: 3,
    retired: true,
    recipes: [
      { id: "craft_bread", inputs: { flour_bag: 1, vegetables: 1 }, output: "bread", outputQty: 2, durationSeconds: 300, unlockLevel: 11 },
    ],
  },
  electronics_store: {
    buildingId: "electronics_store",
    name: "Electronics Store",
    slots: 3,
    retired: true,
    recipes: [
      { id: "craft_circuit", inputs: { metal: 1, plastic: 1 }, output: "circuit", outputQty: 1, durationSeconds: 300, unlockLevel: 13 },
      { id: "craft_phone", inputs: { circuit: 1, glass: 1, plastic: 1 }, output: "phone", outputQty: 1, durationSeconds: 900, unlockLevel: 14 },
    ],
  },
  // ---- retired fictional shops (BuildIt parity) ----
  // These per-material pseudo-factories are not part of the real BuildIt
  // factory model; kept for save compatibility only.
  ...Object.fromEntries(
    NEW_SHOP_ROWS.map((s): [string, CommercialCraftDef] => [
      s.id,
      {
        buildingId: s.id,
        name: s.name,
        slots: s.slots,
        retired: true,
        recipes: s.recipes.map(([output, inputs, outputQty, durationSeconds, unlockLevel]) => ({
          id: `craft_${output}`,
          inputs,
          output,
          outputQty,
          durationSeconds,
          unlockLevel: Math.max(unlockLevel, s.unlockLevel),
        })),
      },
    ]),
  ),
  // ---- commercial catalogue (supply-data pack, Milestone 3) ----
  // Runtime-ready rows only: published duration AND unlock level, no source
  // anomaly/conflict, and no shop-star gate (the star-upgrade mechanic is not
  // implemented yet — star-gated recipes stay catalogued-only). Shop slot
  // counts are not published; 3 is an unsourced placeholder.
  ...Object.fromEntries(
    COMMERCIAL_BUILDINGS.map((cb): [string, CommercialCraftDef | null] => {
      const recipes = COMMERCIAL_RECIPES.filter(
        (r) =>
          r.shopId === cb.id &&
          r.durationSeconds !== null &&
          r.unlockLevel !== null &&
          r.provenance === "community_reference_unverified",
      ).map((r) => ({
        id: r.id,
        inputs: r.inputs as Partial<Record<MaterialId | ItemId, number>>,
        output: r.id as ItemId,
        outputQty: 1,
        durationSeconds: r.durationSeconds as number,
        unlockLevel: Math.max(r.unlockLevel as number, cb.unlockLevel),
        // Shop "star" = Building.level; base level 1 is unstarred, so a
        // 1-star recipe needs level 2 (approximation pending captures).
        ...(r.requiredShopStarLevel > 0 ? { requiredShopLevel: r.requiredShopStarLevel + 1 } : {}),
      }))
      // Shops whose sourced rows are all blocked (unknown time/unlock,
      // anomalies, star gates) offer no runtime recipes yet — omit the def
      // entirely rather than registering an empty craft menu.
      if (recipes.length === 0) return [cb.id, null]
      return [cb.id, { buildingId: cb.id, name: cb.name, slots: 3, recipes }]
    }).filter((e): e is [string, CommercialCraftDef] => e[1] !== null),
  ),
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
  // catalogue growth (Req 18): each product unlocks with the recipe that makes it
  ...NEW_SHOP_ROWS.flatMap((s) =>
    s.recipes.map(([id, , , , unlockLevel]): AddedItemDef => ({ id, unlockLevel: Math.max(unlockLevel, s.unlockLevel), storable: true })),
  ),
]

/** Buildings added by Requirement 25 and Requirement 18 crafting shops (their definitions live in BUILDINGS). */
export const ADDED_BUILDING_IDS: readonly string[] = [
  "bakery",
  "electronics_store",
  "furniture_store",
  ...NEW_SHOP_ROWS.map((s) => s.id),
]

/**
 * Legacy per-item reference values, kept ONLY as Trade_Depot price-band
 * centres for items without a sourced depot maximum. These are invented
 * approximations — they are NOT resident sale prices. BuildIt has no fixed
 * per-item resident sale price; citizens offer per-offer deals instead
 * (see lib/game/citizenDeals.ts and data_claude/2/DEVIN_HANDOFF.md).
 */
const LEGACY_ITEM_TRADE_REFERENCE: Partial<Record<ItemId, number>> = {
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
  // catalogue growth (Req 18)
  pottery: 20,
  ceramic_tiles: 30,
  bottles: 14,
  lenses: 38,
  fabric: 22,
  rope: 18,
  shirt: 55,
  jacket: 90,
  copper_wire: 15,
  cable: 40,
  tires: 45,
  candy: 18,
  jam: 24,
  soup: 28,
  pasta: 26,
  paint: 40,
  varnish: 36,
  soap: 20,
  toy_blocks: 42,
  toy_car: 70,
  ball: 48,
  toaster: 90,
  lamp: 75,
  necklace: 85,
  paper: 20,
  book: 80,
  medicine: 70,
  fertilizer: 24,
  flower_pot: 40,
  drill: 120,
}

/**
 * SIMULATED market reference prices for materials and items — an invented
 * approximation, NOT original-game pricing and NOT a Global Trade HQ
 * reference. Seller-side Trade Depot ceilings live in
 * lib/game/supply.catalogue.ts (`tradeDepotMaxPrice`); this table only feeds
 * the explicitly-simulated offline market and deal/shipment estimators.
 */
export const SIMULATED_SIMULATED_RESOURCE_REFERENCE_PRICES: Record<MaterialId | ItemId, number> = {
  metal: 10,
  wood: 8,
  plastic: 12,
  seeds: 6,
  minerals: 9,
  chemicals: 15,
  clay: 7,
  sand: 5,
  cotton: 8,
  copper: 11,
  rubber: 10,
  grain: 6,
  sugar: 7,
  salt: 5,
  resin: 12,
  silica: 9,
  fiber: 7,
  dye: 13,
  // supply-data pack (Milestone 3): depot max prices from trade_prices.csv /
  // raw_materials.csv (community reference). Anomalous/conflicted rows are
  // excluded until reviewed — see lib/game/supply.catalogue.ts.
  textiles: 90,
  sugar_and_spices: 110,
  animal_feed: 140,
  electrical_components: 160,
  recycled_fabric: 30,
  crude_oil: 30,
  silk: 30,
  coconut: 30,
  fish: 30,
  // Items: prefer the sourced Trade Depot maximum; fall back to the legacy
  // invented reference, then a flat unsourced default. The whole table is an
  // approximation until real price bands are captured.
  ...(Object.fromEntries(
    ITEM_IDS.map((id) => [
      id,
      tradeDepotMaxPrice(id) ?? LEGACY_ITEM_TRADE_REFERENCE[id as ItemId] ?? 100,
    ]),
  ) as Record<ItemId, number>),
}

// ---- service networks ----

export interface ServiceBuildingSpec {
  /** BuildingDef id (existing or planned). */
  id: string
  name: string
  cost: number
  unlockLevel: number
  /** Population-gated unlock (Services 2.0 power/water tiers). */
  unlockPopulation?: number
  maintenancePerHour: number
  /**
   * Capacity units. For capacity services (power/water/sewage/garbage) this is
   * the pooled road-network capacity; for area services it is the number of
   * residential-zone demand units the coverage rectangle can support.
   * Undefined = unpublished/unknown (treated as unlimited).
   */
  capacity?: number
  /**
   * Provision range in tiles. 0 for road-network capacity services (delivery
   * is via road connectivity, not radius); area services carry their coverage
   * rectangle via coverageWidth/coverageHeight.
   */
  range: number
  coverageWidth?: number
  coverageHeight?: number
  /** Polluting footprint in tiles (EA 公害範囲). */
  dirtyWidth?: number
  dirtyHeight?: number
  buildSeconds: number
}

export interface ServiceNetworkDef {
  id: ServiceNetworkId
  name: string
  /** Capacity units demanded per resident (sewage/garbage). */
  demandPerResident: number
  buildings: readonly ServiceBuildingSpec[]
}

// Sourced roster (community_reference: wikiwiki.jp/simcitybuild service pages,
// cross-checked against hubsinfo; EA publishes no machine-readable specs).
// Capacity = pooled road-network units for power/water/sewage/garbage.
// Area services (fire/police/health) deliver via coverage rectangle + capacity.
export const SERVICE_NETWORKS: Record<ServiceNetworkId, ServiceNetworkDef> = {
  power: {
    id: "power",
    name: "Power",
    demandPerResident: 0, // demand is per-zone demand units / building needs, not per resident
    buildings: [
      { id: "wind_turbine", name: "Wind Power", cost: 6000, unlockLevel: 1, maintenancePerHour: 4, capacity: 6, range: 0, buildSeconds: 180 },
      { id: "power_plant", name: "Coal Power Plant", cost: 4500, unlockLevel: 1, maintenancePerHour: 15, capacity: 10, range: 0, dirtyWidth: 10, dirtyHeight: 10, buildSeconds: 600 },
      { id: "deluxe_wind_power", name: "Deluxe Wind Power Plant", cost: 15000, unlockLevel: 1, unlockPopulation: 2000, maintenancePerHour: 10, capacity: 15, range: 0, buildSeconds: 600 },
      { id: "solar_farm", name: "Solar Power Plant", cost: 22000, unlockLevel: 1, unlockPopulation: 23000, maintenancePerHour: 10, capacity: 20, range: 0, buildSeconds: 600 },
      { id: "earthday_solar", name: "Earth Day Solar Plant", cost: 20000, unlockLevel: 1, unlockPopulation: 2000, maintenancePerHour: 8, capacity: 28, range: 0, buildSeconds: 600 },
      { id: "oil_power_plant", name: "Oil Power Plant", cost: 15000, unlockLevel: 1, unlockPopulation: 40000, maintenancePerHour: 12, capacity: 35, range: 0, dirtyWidth: 8, dirtyHeight: 8, buildSeconds: 600 },
      { id: "nuclear_power_plant", name: "Nuclear Power Plant", cost: 35000, unlockLevel: 1, unlockPopulation: 70000, maintenancePerHour: 14, capacity: 90, range: 0, dirtyWidth: 12, dirtyHeight: 12, buildSeconds: 900 },
      { id: "fusion_power_plant", name: "Fusion Power Plant", cost: 90000, unlockLevel: 1, maintenancePerHour: 18, capacity: 450, range: 0, buildSeconds: 1800 },
    ],
  },
  water: {
    id: "water",
    name: "Water",
    demandPerResident: 0,
    buildings: [
      { id: "water_tower", name: "Basic Water Tower", cost: 6000, unlockLevel: 1, maintenancePerHour: 5, capacity: 10, range: 0, buildSeconds: 300 },
      { id: "water_pump", name: "Water Pumping Station", cost: 45000, unlockLevel: 1, unlockPopulation: 15000, maintenancePerHour: 12, capacity: 45, range: 0, buildSeconds: 900 },
    ],
  },
  sewage: {
    id: "sewage",
    name: "Sewage",
    demandPerResident: 0, // demand is per-zone demand units (EA Services 2.0), not per resident
    buildings: [
      { id: "septic_tank", name: "Small Sewage Outflow Pipe", cost: 4000, unlockLevel: 8, maintenancePerHour: 3, capacity: 55, range: 0, dirtyWidth: 10, dirtyHeight: 10, buildSeconds: 120 },
      { id: "sewage_outlet", name: "Basic Sewage Outflow Pipe", cost: 12000, unlockLevel: 8, maintenancePerHour: 6, capacity: 90, range: 0, dirtyWidth: 12, dirtyHeight: 12, buildSeconds: 300 },
      { id: "sewage_plant", name: "Deluxe Sewage Treatment Plant", cost: 35000, unlockLevel: 8, maintenancePerHour: 20, capacity: 180, range: 0, buildSeconds: 900 },
    ],
  },
  garbage: {
    id: "garbage",
    name: "Garbage",
    demandPerResident: 0,
    buildings: [
      { id: "compost_site", name: "Small Garbage Dump", cost: 6000, unlockLevel: 14, maintenancePerHour: 3, capacity: 55, range: 0, dirtyWidth: 10, dirtyHeight: 10, buildSeconds: 120 },
      { id: "garbage_dump", name: "Garbage Dump", cost: 12000, unlockLevel: 14, maintenancePerHour: 6, capacity: 135, range: 0, dirtyWidth: 12, dirtyHeight: 12, buildSeconds: 300 },
      { id: "garbage_incinerator", name: "Garbage Incinerator", cost: 15000, unlockLevel: 14, maintenancePerHour: 8, capacity: 110, range: 0, dirtyWidth: 16, dirtyHeight: 16, buildSeconds: 600 },
      { id: "recycling_center", name: "Recycling Center", cost: 60000, unlockLevel: 14, maintenancePerHour: 22, capacity: 450, range: 0, buildSeconds: 900 },
    ],
  },
  fire: {
    id: "fire",
    name: "Fire",
    demandPerResident: 0,
    buildings: [
      // Costs are EA's first-unit prices; each additional unit costs more
      // (community_reference). Coverage rectangles are EA "対応範囲".
      { id: "fire_post", name: "Small Fire Station", cost: 3100, unlockLevel: 5, maintenancePerHour: 5, capacity: 50, range: 4, coverageWidth: 6, coverageHeight: 8, buildSeconds: 240 },
      { id: "fire_station", name: "Fire Station", cost: 5500, unlockLevel: 5, maintenancePerHour: 10, capacity: 100, range: 6, coverageWidth: 10, coverageHeight: 12, buildSeconds: 600 },
      { id: "fire_hq", name: "Deluxe Fire Station", cost: 21000, unlockLevel: 5, maintenancePerHour: 30, capacity: 200, range: 11, coverageWidth: 22, coverageHeight: 22, buildSeconds: 1200 },
    ],
  },
  police: {
    id: "police",
    name: "Police",
    demandPerResident: 0,
    buildings: [
      { id: "police_kiosk", name: "Small Police Station", cost: 5100, unlockLevel: 12, maintenancePerHour: 5, capacity: 100, range: 5, coverageWidth: 6, coverageHeight: 8, buildSeconds: 240 },
      { id: "police_station", name: "Police Station", cost: 9400, unlockLevel: 12, maintenancePerHour: 12, capacity: 200, range: 6, coverageWidth: 12, coverageHeight: 12, buildSeconds: 600 },
      { id: "police_hq", name: "Police Precinct", cost: 36000, unlockLevel: 12, maintenancePerHour: 32, capacity: 250, range: 12, coverageWidth: 24, coverageHeight: 24, buildSeconds: 1200 },
    ],
  },
  health: {
    id: "health",
    name: "Health",
    demandPerResident: 0,
    buildings: [
      { id: "first_aid_post", name: "Small Health Clinic", cost: 6200, unlockLevel: 16, maintenancePerHour: 5, capacity: 100, range: 5, coverageWidth: 8, coverageHeight: 8, buildSeconds: 240 },
      { id: "clinic", name: "Health Clinic", cost: 12000, unlockLevel: 16, maintenancePerHour: 12, capacity: 200, range: 6, coverageWidth: 12, coverageHeight: 12, buildSeconds: 600 },
      { id: "hospital", name: "Hospital", cost: 32000, unlockLevel: 16, maintenancePerHour: 35, capacity: 250, range: 12, coverageWidth: 24, coverageHeight: 24, buildSeconds: 1500 },
    ],
  },
  education: {
    id: "education",
    name: "Education",
    demandPerResident: 0,
    buildings: [
      { id: "kindergarten", name: "Kindergarten", cost: 600, unlockLevel: 4, maintenancePerHour: 6, capacity: 12, range: 10, buildSeconds: 300 },
      { id: "school", name: "School", cost: 1500, unlockLevel: 8, maintenancePerHour: 15, capacity: 40, range: 16, buildSeconds: 900 },
      { id: "college", name: "College", cost: 3500, unlockLevel: 12, maintenancePerHour: 38, capacity: 140, range: 22, buildSeconds: 1500 },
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
  // Control Grid (gap-closure Req 8.11): future-only network that powers Courier Drones.
  control: {
    id: "control",
    name: "Control Grid",
    demandPerResident: 0,
    buildings: [
      { id: "control_hub", name: "Control Hub", cost: 20000, unlockLevel: 30, maintenancePerHour: 40, capacity: 60, range: 20, buildSeconds: 2400 },
    ],
  },
}

/** Penalties while a zone is unserved by a network (Req 12.4). Power and water are handled by occupancy and abandonment. */
export const SERVICE_PENALTIES: Partial<Record<ServiceNetworkId, { taxMultiplier: number; happiness: number }>> = {
  sewage: { taxMultiplier: 0.8, happiness: 5 },
  garbage: { taxMultiplier: 0.85, happiness: 4 },
  fire: { taxMultiplier: 1, happiness: 3 },
  // Police happiness is applied by the engine via SIMULATION.noPoliceHappinessPenalty (kept equal here).
  police: { taxMultiplier: 1, happiness: 5 },
  health: { taxMultiplier: 1, happiness: 4 },
}

/**
 * The seven Essential_Services (EA Services 2.0: Power, Water, Sewage, Waste,
 * Fire, Police, Health). Education and Transportation are Specializations in
 * the original and are deliberately not essential services.
 */
export const ESSENTIAL_SERVICES = [
  { id: "power", net: "power", group: "basic" },
  { id: "water", net: "water", group: "basic" },
  { id: "sewage", net: "sewage", group: "basic" },
  { id: "garbage", net: "garbage", group: "basic" },
  { id: "fire", net: "fire", group: "emergency" },
  { id: "police", net: "police", group: "emergency" },
  { id: "health", net: "clinic", group: "emergency" },
] as const satisfies readonly { id: ServiceNetworkId; net: NetKind; group: EssentialServiceGroup }[]

/**
 * Regional demand bonus (community_reference: EA residential-zone table on
 * wikiwiki.jp/simcitybuild/住宅). One capacity service in the named region
 * demands +1 unit per zone. Applied by coverage.ts per capacity net.
 */
export const REGIONAL_SERVICE_DEMAND: Record<string, "power" | "water" | "sewage" | "garbage"> = {
  green_valley: "sewage",
  cactus_canyon: "water",
  sunny_isles: "power",
  frosty_fjords: "power",
  limestone_cliffs: "sewage",
}

/** Menu grouping for Essential_Services (Req 11.1-11.7). */
export type EssentialServiceGroup = "basic" | "emergency" | "specialization"

export const ESSENTIAL_SERVICE_GROUPS: readonly { id: EssentialServiceGroup; label: string }[] = [
  { id: "basic", label: "Basic" },
  { id: "emergency", label: "Emergency" },
  { id: "specialization", label: "Specialization" },
]

export type EssentialServiceId = (typeof ESSENTIAL_SERVICES)[number]["id"]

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
  /** Worship only: which of the 7 Worship_Categories the building belongs to. */
  worshipCategory?: WorshipCategoryId
  /** Optional original icon (Worship and Hot_Spots). */
  icon?: string
  /** Hot_Spots only: the Themed_Region whose Regional_Currency upgrades it. */
  nativeRegion?: string
  /** Hot_Spots only: highest upgrade level. */
  maxLevel?: number
  /** Hot_Spots only: purchase and upgrades use the native region's Regional_Currency, not Simoleons. */
  hotSpot?: boolean
  /** Hot_Spots only: initial purchase cost in the native region's Regional_Currency. */
  regionalCost?: number
  /** Kept so saves still load; not offered for new placement. */
  retired?: boolean
}

export interface SpecializationDef {
  id: SpecializationId
  name: string
  /** Population needed to unlock (0 allowed per 14.4, 1+ per 7.1). */
  unlockPopulation: number
  buildings: readonly SpecializationBuildingDef[]
}

function extraSpecBuildings(spec: SpecializationId): SpecializationBuildingDef[] {
  return EXTRA_SPEC_ROWS.filter((r) => r.spec === spec).map((r) => r.def)
}

export const SPECIALIZATIONS: Record<SpecializationId, SpecializationDef> = {
  parks: {
    id: "parks",
    name: "Parks",
    unlockPopulation: 1,
    buildings: [
      { id: "spec_flower_garden", name: "Flower Garden", unlockLevel: 2, cost: 300, buildSeconds: 120, bonusType: "happiness", bonusValue: 2, radius: 6 },
      { id: "spec_fountain_park", name: "Fountain Park", unlockLevel: 6, cost: 1200, buildSeconds: 480, bonusType: "happiness", bonusValue: 5, radius: 10 },
      ...extraSpecBuildings("parks"),
    ],
  },
  education: {
    id: "education",
    name: "Education",
    unlockPopulation: 500,
    buildings: [
      { id: "spec_library", name: "Library", unlockLevel: 8, cost: 2000, buildSeconds: 900, bonusType: "happiness", bonusValue: 4, radius: 12 },
      { id: "spec_university", name: "University", unlockLevel: 14, cost: 6000, buildSeconds: 3600, bonusType: "taxMultiplier", bonusValue: 0.05, radius: 16 },
      ...extraSpecBuildings("education"),
    ],
  },
  entertainment: {
    id: "entertainment",
    name: "Entertainment",
    unlockPopulation: 2000,
    buildings: [
      { id: "spec_cinema", name: "Cinema", unlockLevel: 10, cost: 3000, buildSeconds: 1200, bonusType: "happiness", bonusValue: 6, radius: 14 },
      { id: "spec_stadium", name: "Stadium", unlockLevel: 18, cost: 12000, buildSeconds: 5400, bonusType: "populationCapacity", bonusValue: 200, radius: 0 },
      ...extraSpecBuildings("entertainment"),
    ],
  },
  gambling: {
    id: "gambling",
    name: "Gambling",
    unlockPopulation: 5000,
    buildings: [
      { id: "spec_casino", name: "Casino", unlockLevel: 20, cost: 20000, buildSeconds: 7200, bonusType: "taxMultiplier", bonusValue: 0.1, radius: 20 },
      ...extraSpecBuildings("gambling"),
    ],
  },
  landmarks: {
    id: "landmarks",
    name: "Landmarks",
    unlockPopulation: 3000,
    buildings: [
      { id: "spec_statue", name: "Grand Statue", unlockLevel: 12, cost: 8000, buildSeconds: 3600, bonusType: "happiness", bonusValue: 8, radius: 18 },
      { id: "spec_monument", name: "Monument", unlockLevel: 22, cost: 30000, buildSeconds: 10800, bonusType: "populationCapacity", bonusValue: 500, radius: 0 },
      ...extraSpecBuildings("landmarks"),
    ],
  },
  transportation: {
    id: "transportation",
    name: "Transportation",
    unlockPopulation: 1000,
    buildings: [
      { id: "spec_bus_depot", name: "Bus Depot", unlockLevel: 9, cost: 2500, buildSeconds: 900, bonusType: "happiness", bonusValue: 2, radius: 14, trafficReduction: 0.2 },
      { id: "spec_subway", name: "Subway Station", unlockLevel: 16, cost: 9000, buildSeconds: 3600, bonusType: "happiness", bonusValue: 3, radius: 18, trafficReduction: 0.4 },
      ...extraSpecBuildings("transportation"),
    ],
  },
  worship: {
    id: "worship",
    name: "Worship",
    unlockPopulation: 1500,
    buildings: extraSpecBuildings("worship"),
  },
  hot_spots: {
    id: "hot_spots",
    name: "Hot Spots",
    unlockPopulation: 1000,
    buildings: extraSpecBuildings("hot_spots"),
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
  /**
   * Seconds a complaint may stay unresolved before abandonment.
   * UNSOURCED engineering estimate: EA publishes no abandonment delay and
   * community sources only report that abandonment follows persistent
   * complaints. Pending in-game capture - see the `complaints.abandonment`
   * parity scenario, which times the real delay.
   */
  gracePeriodSeconds: 6 * 3600,
  offlineLimitSeconds: OFFLINE_LIMIT_SECONDS,
} as const

/** Seconds a zone may lack power or water before it is abandoned (Req 12.5). */
export const UTILITY_ABANDONMENT_DELAY_SECONDS = ABANDONMENT.gracePeriodSeconds

// ---- traffic and roads ----

export const TRAFFIC = {
  loadPerResident: 0.1,
  loadPerCommercialActivity: 2,
  /** Parts each zone's trip is split into when routed; later parts avoid loaded segments (M10). */
  assignmentChunks: 2,
} as const

/** Route-based Vehicle simulation tuning (Req 19). */
export const VEHICLES = {
  /** Hard cap on simultaneously simulated Vehicles (Req 19.6). */
  maxVehicles: 60,
  /** Residents represented by one simulated Vehicle before the cap applies. */
  residentsPerVehicle: 10,
  /** Route cost added per unit of Congestion on a segment (cost = 1 + penalty * congestion). */
  congestionPenalty: 4,
  /** Congestion above which Vehicles that have not entered a segment may reroute (Req 19.3). */
  rerouteCongestion: 1,
  /** Segments travelled per second at zero Congestion. */
  baseSpeed: 0.5,
  /** Minimum fraction of base speed on a fully jammed segment. */
  minSpeedFraction: 0.1,
} as const

/** Streetcar tuning (buildit-parity-completion Req 20). */
export { STREETCARS }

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
  sources: readonly ("level_up" | "objective" | "achievement" | "event" | "global_trade" | "mayors_pass" | "store" | "keyed_reward" | "epic_project")[]
  /** Global Trade HQ price in Simoleons, if sold there. */
  tradePrice?: number
  unlockLevel: number
  /** Inventory grouping (Req 16.4). */
  category: "key" | "expansion" | "tool" | "boost" | "collectible"
  /** One-line description shown in the inventory view (Req 16.9). */
  description: string
  /** What using the item does, or undefined when it has no use control yet (Req 16.9). */
  use?: "expand_storage" | "expand_land" | "open_keyed_reward" | "expand_plot" | "none"
}

const SPECIAL_ITEM_LIST: readonly SpecialItemDef[] = [
  { id: "shovel", name: "Shovel", maxHeld: 99, sources: ["level_up", "achievement", "event", "global_trade"], tradePrice: 800, unlockLevel: 1, category: "tool", description: "Breaks ground when expanding land.", use: "expand_plot" },
  { id: "plot_marker", name: "Plot Marker", maxHeld: 99, sources: ["objective", "achievement", "event", "global_trade"], tradePrice: 600, unlockLevel: 1, category: "tool", description: "Marks a new plot for expansion.", use: "expand_plot" },
  { id: "key", name: "Key", maxHeld: 20, sources: ["objective", "event"], unlockLevel: 5, category: "key", description: "Opens locked plots and projects.", use: "none" },
  { id: "blueprint", name: "Blueprint", maxHeld: 20, sources: ["achievement", "event"], unlockLevel: 8, category: "tool", description: "Plans for specialised buildings.", use: "none" },
  { id: "platinum_key", name: "Platinum Key", maxHeld: 50, sources: ["mayors_pass", "store", "event"], unlockLevel: 1, category: "key", description: "Opens a platinum reward chest.", use: "open_keyed_reward" },
  { id: "golden_key", name: "Golden Key", maxHeld: 99, sources: ["mayors_pass", "store", "objective", "event"], unlockLevel: 1, category: "key", description: "Opens a golden reward chest.", use: "open_keyed_reward" },
  { id: "storage_expansion", name: "Storage Expansion", maxHeld: 50, sources: ["mayors_pass", "store", "achievement"], unlockLevel: 1, category: "expansion", description: "Raises storage capacity of one city.", use: "expand_storage" },
  { id: "land_expansion", name: "Land Expansion Deed", maxHeld: 20, sources: ["mayors_pass", "store", "achievement"], unlockLevel: 1, category: "expansion", description: "Unlocks one plot next to your land.", use: "expand_land" },
  { id: "lucky_coin", name: "Lucky Coin", maxHeld: 99, sources: ["event", "keyed_reward"], unlockLevel: 1, category: "collectible", description: "A keepsake from a lucky draw." },
  { id: "builders_hammer", name: "Builder's Hammer", maxHeld: 99, sources: ["level_up", "keyed_reward"], unlockLevel: 3, category: "tool", description: "A sturdy tool for construction crews." },
  { id: "surveyors_lens", name: "Surveyor's Lens", maxHeld: 99, sources: ["objective", "keyed_reward"], unlockLevel: 3, category: "tool", description: "Helps plan new districts." },
  { id: "paint_bucket", name: "Paint Bucket", maxHeld: 99, sources: ["objective", "event"], unlockLevel: 2, category: "tool", description: "Fresh paint for tired facades." },
  { id: "trade_voucher", name: "Trade Voucher", maxHeld: 99, sources: ["mayors_pass", "event"], unlockLevel: 4, category: "boost", description: "A voucher for trade fees." },
  { id: "express_ticket", name: "Express Ticket", maxHeld: 99, sources: ["mayors_pass", "event"], unlockLevel: 4, category: "boost", description: "Skips the queue at the depot." },
  { id: "harvest_charm", name: "Harvest Charm", maxHeld: 99, sources: ["event", "keyed_reward"], unlockLevel: 2, category: "collectible", description: "Said to bring a good harvest." },
  { id: "foundry_gear", name: "Foundry Gear", maxHeld: 99, sources: ["objective", "keyed_reward"], unlockLevel: 5, category: "tool", description: "A spare gear for heavy industry." },
  { id: "festival_ribbon", name: "Festival Ribbon", maxHeld: 99, sources: ["event", "mayors_pass"], unlockLevel: 2, category: "collectible", description: "Worn at city festivals." },
  { id: "lantern_token", name: "Lantern Token", maxHeld: 99, sources: ["event", "mayors_pass"], unlockLevel: 2, category: "collectible", description: "Lights the way on festival nights." },
  { id: "compass_charm", name: "Compass Charm", maxHeld: 99, sources: ["achievement", "keyed_reward"], unlockLevel: 6, category: "collectible", description: "Points toward new regions." },
  { id: "mason_chisel", name: "Mason's Chisel", maxHeld: 99, sources: ["objective", "keyed_reward"], unlockLevel: 6, category: "tool", description: "Carves fine stonework." },
  { id: "garden_seed_pack", name: "Garden Seed Pack", maxHeld: 99, sources: ["objective", "store"], unlockLevel: 2, category: "boost", description: "Seeds for park planting." },
  { id: "signal_flag", name: "Signal Flag", maxHeld: 99, sources: ["achievement", "event"], unlockLevel: 5, category: "collectible", description: "Used by harbor crews." },
  { id: "crate_stamp", name: "Crate Stamp", maxHeld: 99, sources: ["objective", "store"], unlockLevel: 7, category: "tool", description: "Marks crates for the port." },
  { id: "design_pencil", name: "Design Pencil", maxHeld: 99, sources: ["achievement", "event"], unlockLevel: 8, category: "tool", description: "For sketching design ideas." },
  { id: "monument_chip", name: "Monument Chip", maxHeld: 99, sources: ["achievement", "keyed_reward"], unlockLevel: 10, category: "collectible", description: "A chip from a grand monument." },
  { id: "season_badge", name: "Season Badge", maxHeld: 99, sources: ["mayors_pass"], unlockLevel: 1, category: "collectible", description: "Proof of a season well played." },
  { id: "tide_pearl", name: "Tide Pearl", maxHeld: 99, sources: ["keyed_reward", "store"], unlockLevel: 9, category: "collectible", description: "A pearl from the far isles." },
  { id: "city_banner", name: "City Banner", maxHeld: 99, sources: ["mayors_pass", "store"], unlockLevel: 3, category: "collectible", description: "Flies over your city hall." },
  { id: "atlas_page", name: "Atlas Page", maxHeld: 99, sources: ["achievement", "keyed_reward"], unlockLevel: 12, category: "collectible", description: "A page from a travelling atlas." },
  { id: "vu_circuit", name: "Vu Circuit", maxHeld: 99, sources: ["keyed_reward"], unlockLevel: 1, category: "tool", description: "Powers the Vu Tower's basic disasters." },
  { id: "vu_coil", name: "Vu Coil", maxHeld: 99, sources: ["keyed_reward"], unlockLevel: 1, category: "tool", description: "Charges the Vu Tower's stronger disasters." },
  { id: "vu_lens", name: "Vu Lens", maxHeld: 99, sources: ["keyed_reward"], unlockLevel: 1, category: "tool", description: "Focuses the Vu Tower's most severe disasters." },
  { id: "epic_turtle_part", name: "Turtle Speed-Up Token Part", maxHeld: 99, sources: ["epic_project"], unlockLevel: 24, category: "boost", description: "A part that assembles into a Turtle Speed-Up Token." },
  { id: "epic_llama_part", name: "Llama Speed-Up Token Part", maxHeld: 99, sources: ["epic_project"], unlockLevel: 24, category: "boost", description: "A part that assembles into a Llama Speed-Up Token." },
  { id: "epic_cheetah_part", name: "Cheetah Speed-Up Token Part", maxHeld: 99, sources: ["epic_project"], unlockLevel: 24, category: "boost", description: "A part that assembles into a Cheetah Speed-Up Token." },
]

export const SPECIAL_ITEMS: Record<SpecialItemId, SpecialItemDef> = Object.fromEntries(
  SPECIAL_ITEM_LIST.map((d) => [d.id, d]),
) as Record<SpecialItemId, SpecialItemDef>

// ---- storage / land expansion items (Req 16.5-16.8) ----

export const STORAGE_EXPANSION = {
  /** Capacity added by each use of a `storage_expansion` item (Req 16.5). */
  amountPerUse: 50,
  /** Upper bound on uses per City. */
  maxUses: 40,
} as const

// ---- keyed rewards (Req 16.2) ----

export interface KeyedRewardDef {
  id: string
  weight: number
  simoleons?: number
  cityCash?: number
  specialItems?: Partial<Record<SpecialItemId, number>>
}

export type KeyTierId = "golden_key" | "platinum_key"

export const KEYED_REWARD_TABLES: Record<KeyTierId, readonly KeyedRewardDef[]> = {
  golden_key: [
    { id: "golden_coins", weight: 5, simoleons: 2_000 },
    { id: "golden_cash", weight: 2, cityCash: 3 },
    { id: "golden_lucky", weight: 3, specialItems: { lucky_coin: 2 } },
    { id: "golden_hammer", weight: 3, specialItems: { builders_hammer: 1 } },
    { id: "golden_storage", weight: 1, specialItems: { storage_expansion: 1 } },
    { id: "golden_vu_circuit", weight: 2, specialItems: { vu_circuit: 1 } },
  ],
  platinum_key: [
    { id: "platinum_coins", weight: 4, simoleons: 10_000 },
    { id: "platinum_cash", weight: 3, cityCash: 10 },
    { id: "platinum_storage", weight: 2, specialItems: { storage_expansion: 2 } },
    { id: "platinum_land", weight: 1, specialItems: { land_expansion: 1 } },
    { id: "platinum_monument", weight: 2, specialItems: { monument_chip: 1 } },
    { id: "platinum_vu_coil", weight: 2, specialItems: { vu_coil: 1 } },
    { id: "platinum_vu_lens", weight: 1, specialItems: { vu_lens: 1 } },
  ],
}

// ---- Mayor's Pass (Req 15) ----

export type PassTrackId = "free" | "premium" | "premium_plus"
export const PASS_TRACKS: readonly PassTrackId[] = ["free", "premium", "premium_plus"] as const

export interface PassReward {
  simoleons?: number
  cityCash?: number
  /** Raw materials by id. */
  materials?: Partial<Record<MaterialId, number>>
  specialItems?: Partial<Record<SpecialItemId, number>>
  /** Seasonal building id, granted as ownership (kept after the season ends, Req 15.7). */
  seasonalBuilding?: string
  /** Exclusive decoration id. */
  decoration?: string
}

export { MAYORS_PASS }

/**
 * Cumulative points needed to reach tier i (1-based); explicit and strictly increasing (Req 15.2, gap-closure 12.8).
 * Sourced: the 48 per-tier values of https://simcity-buildit.fandom.com/wiki/Mayor%E2%80%99s_Pass_Season_56:_Vibrant_Chicago
 * (5,000 for tier 1, 8,920 for tiers 2-15, 16,250 for tiers 16-27, 28,500 for tiers 28-35, 32,330 for tiers 36-38,
 * 15,000 for tiers 39-48; cumulative 649,870 at tier 38 and 799,870 at tier 48).
 */
export const MAYORS_PASS_THRESHOLDS: readonly number[] = [
  5000, 13920, 22840, 31760, 40680,
  49600, 58520, 67440, 76360, 85280,
  94200, 103120, 112040, 120960, 129880,
  146130, 162380, 178630, 194880, 211130,
  227380, 243630, 259880, 276130, 292380,
  308630, 324880, 353380, 381880, 410380,
  438880, 467380, 495880, 524380, 552880,
  585210, 617540, 649870, 664870, 679870,
  694870, 709870, 724870, 739870, 754870,
  769870, 784870, 799870,
]

/** Explicit per-tier, per-track rewards; index 0 is tier 1 (gap-closure 12.9). */
export const MAYORS_PASS_REWARDS: Record<PassTrackId, readonly PassReward[]> = {
  free: [
    { simoleons: 500 }, // 1
    { materials: { metal: 5, wood: 5 } }, // 2
    { cityCash: 1 }, // 3
    { specialItems: { storage_expansion: 1 } }, // 4
    { specialItems: { golden_key: 1 } }, // 5
    { simoleons: 3000 }, // 6
    { materials: { metal: 5, wood: 5 } }, // 7
    { cityCash: 1 }, // 8
    { specialItems: { trade_voucher: 1 } }, // 9
    { specialItems: { golden_key: 1 } }, // 10
    { simoleons: 5500 }, // 11
    { materials: { metal: 5, wood: 5 } }, // 12
    { cityCash: 1 }, // 13
    { specialItems: { storage_expansion: 1 } }, // 14
    { specialItems: { golden_key: 1 } }, // 15
    { simoleons: 8000 }, // 16
    { materials: { metal: 5, wood: 5 } }, // 17
    { cityCash: 1 }, // 18
    { specialItems: { trade_voucher: 1 } }, // 19
    { specialItems: { golden_key: 1 } }, // 20
    { simoleons: 10500 }, // 21
    { materials: { metal: 5, wood: 5 } }, // 22
    { cityCash: 1 }, // 23
    { specialItems: { storage_expansion: 1 } }, // 24
    { specialItems: { golden_key: 1 } }, // 25
    { simoleons: 13000 }, // 26
    { materials: { metal: 5, wood: 5 } }, // 27
    { cityCash: 1 }, // 28
    { specialItems: { trade_voucher: 1 } }, // 29
    { simoleons: 15000 }, // 30 (unsourced placeholder; seasonal building reward target unresolved)
    { simoleons: 15500 }, // 31 (unsourced placeholder)
    { materials: { metal: 5, wood: 5 } }, // 32 (unsourced placeholder)
    { cityCash: 1 }, // 33 (unsourced placeholder)
    { specialItems: { storage_expansion: 1 } }, // 34 (unsourced placeholder)
    { specialItems: { golden_key: 1 } }, // 35 (unsourced placeholder)
    { simoleons: 18000 }, // 36 (unsourced placeholder)
    { materials: { metal: 5, wood: 5 } }, // 37 (unsourced placeholder)
    { cityCash: 1 }, // 38 (unsourced placeholder)
    { specialItems: { trade_voucher: 1 } }, // 39 (unsourced placeholder)
    { specialItems: { golden_key: 1 } }, // 40 (unsourced placeholder)
    { simoleons: 20500 }, // 41 (unsourced placeholder)
    { materials: { metal: 5, wood: 5 } }, // 42 (unsourced placeholder)
    { cityCash: 1 }, // 43 (unsourced placeholder)
    { specialItems: { storage_expansion: 1 } }, // 44 (unsourced placeholder)
    { specialItems: { golden_key: 1 } }, // 45 (unsourced placeholder)
    { simoleons: 23000 }, // 46 (unsourced placeholder)
    { materials: { metal: 5, wood: 5 } }, // 47 (unsourced placeholder)
    { cityCash: 1 }, // 48 (unsourced placeholder)
  ],
  premium: [
    { simoleons: 1000 }, // 1
    { materials: { metal: 10, wood: 10 } }, // 2
    { cityCash: 2 }, // 3
    { specialItems: { storage_expansion: 1 } }, // 4
    { specialItems: { golden_key: 1 } }, // 5
    { simoleons: 6000 }, // 6
    { materials: { metal: 10, wood: 10 } }, // 7
    { cityCash: 2 }, // 8
    { specialItems: { trade_voucher: 2 } }, // 9
    { specialItems: { golden_key: 1 } }, // 10
    { simoleons: 11000 }, // 11
    { materials: { metal: 10, wood: 10 } }, // 12
    { cityCash: 2 }, // 13
    { specialItems: { storage_expansion: 1 } }, // 14
    { specialItems: { golden_key: 1 } }, // 15
    { simoleons: 16000 }, // 16
    { materials: { metal: 10, wood: 10 } }, // 17
    { cityCash: 2 }, // 18
    { specialItems: { trade_voucher: 2 } }, // 19
    { specialItems: { golden_key: 1 } }, // 20
    { simoleons: 21000 }, // 21
    { materials: { metal: 10, wood: 10 } }, // 22
    { cityCash: 2 }, // 23
    { specialItems: { storage_expansion: 1 } }, // 24
    { specialItems: { golden_key: 1 } }, // 25
    { simoleons: 26000 }, // 26
    { materials: { metal: 10, wood: 10 } }, // 27
    { cityCash: 2 }, // 28
    { specialItems: { trade_voucher: 2 } }, // 29
    { simoleons: 30000 }, // 30 (unsourced placeholder; seasonal building/decoration rewards removed: target ids unresolved)
    { simoleons: 31000 }, // 31 (unsourced placeholder)
    { materials: { metal: 10, wood: 10 } }, // 32 (unsourced placeholder)
    { cityCash: 2 }, // 33 (unsourced placeholder)
    { specialItems: { storage_expansion: 1 } }, // 34 (unsourced placeholder)
    { specialItems: { golden_key: 1 } }, // 35 (unsourced placeholder)
    { simoleons: 36000 }, // 36 (unsourced placeholder)
    { materials: { metal: 10, wood: 10 } }, // 37 (unsourced placeholder)
    { cityCash: 2 }, // 38 (unsourced placeholder)
    { specialItems: { trade_voucher: 2 } }, // 39 (unsourced placeholder)
    { specialItems: { golden_key: 1 } }, // 40 (unsourced placeholder)
    { simoleons: 41000 }, // 41 (unsourced placeholder)
    { materials: { metal: 10, wood: 10 } }, // 42 (unsourced placeholder)
    { cityCash: 2 }, // 43 (unsourced placeholder)
    { specialItems: { storage_expansion: 1 } }, // 44 (unsourced placeholder)
    { specialItems: { golden_key: 1 } }, // 45 (unsourced placeholder)
    { simoleons: 46000 }, // 46 (unsourced placeholder)
    { materials: { metal: 10, wood: 10 } }, // 47 (unsourced placeholder)
    { cityCash: 2 }, // 48 (unsourced placeholder)
  ],
  premium_plus: [
    { simoleons: 2000 }, // 1
    { materials: { metal: 20, wood: 20 } }, // 2
    { cityCash: 4 }, // 3
    { specialItems: { storage_expansion: 1 } }, // 4
    { specialItems: { platinum_key: 1 } }, // 5
    { simoleons: 12000 }, // 6
    { materials: { metal: 20, wood: 20 } }, // 7
    { cityCash: 4 }, // 8
    { specialItems: { trade_voucher: 4 } }, // 9
    { specialItems: { platinum_key: 1 } }, // 10
    { simoleons: 22000 }, // 11
    { materials: { metal: 20, wood: 20 } }, // 12
    { cityCash: 4 }, // 13
    { specialItems: { storage_expansion: 1 } }, // 14
    { specialItems: { platinum_key: 1 } }, // 15
    { simoleons: 32000 }, // 16
    { materials: { metal: 20, wood: 20 } }, // 17
    { cityCash: 4 }, // 18
    { specialItems: { trade_voucher: 4 } }, // 19
    { specialItems: { platinum_key: 1 } }, // 20
    { simoleons: 42000 }, // 21
    { materials: { metal: 20, wood: 20 } }, // 22
    { cityCash: 4 }, // 23
    { specialItems: { storage_expansion: 1 } }, // 24
    { specialItems: { platinum_key: 1 } }, // 25
    { simoleons: 52000 }, // 26
    { materials: { metal: 20, wood: 20 } }, // 27
    { cityCash: 4 }, // 28
    { specialItems: { trade_voucher: 4 } }, // 29
    { simoleons: 60000 }, // 30 (unsourced placeholder; seasonal building/decoration rewards removed: target ids unresolved)
    { simoleons: 62000 }, // 31 (unsourced placeholder)
    { materials: { metal: 20, wood: 20 } }, // 32 (unsourced placeholder)
    { cityCash: 4 }, // 33 (unsourced placeholder)
    { specialItems: { storage_expansion: 1 } }, // 34 (unsourced placeholder)
    { specialItems: { platinum_key: 1 } }, // 35 (unsourced placeholder)
    { simoleons: 72000 }, // 36 (unsourced placeholder)
    { materials: { metal: 20, wood: 20 } }, // 37 (unsourced placeholder)
    { cityCash: 4 }, // 38 (unsourced placeholder)
    { specialItems: { trade_voucher: 4 } }, // 39 (unsourced placeholder)
    { specialItems: { platinum_key: 1 } }, // 40 (unsourced placeholder)
    { simoleons: 82000 }, // 41 (unsourced placeholder)
    { materials: { metal: 20, wood: 20 } }, // 42 (unsourced placeholder)
    { cityCash: 4 }, // 43 (unsourced placeholder)
    { specialItems: { storage_expansion: 1 } }, // 44 (unsourced placeholder)
    { specialItems: { platinum_key: 1 } }, // 45 (unsourced placeholder)
    { simoleons: 92000 }, // 46 (unsourced placeholder)
    { materials: { metal: 20, wood: 20 } }, // 47 (unsourced placeholder)
    { cityCash: 4 }, // 48 (unsourced placeholder)
  ],
}

// ---- Premium store (Req 17) ----

export type StoreSection = "keys" | "storage" | "land" | "passes" | "bundles" | "regional" | "architect"
export type StoreCurrency = "cityCash" | "simoleons" | "regional"

export interface StoreItemDef {
  id: string
  name: string
  section: StoreSection
  /** Price currency; "regional" goods are priced in `regionId`'s Regional_Currency only (Req 17.7). */
  currency: StoreCurrency
  price: number
  regionId?: string
  /** Special_Items granted. */
  specialItems?: Partial<Record<SpecialItemId, number>>
  /** Pass track unlocked by this purchase. */
  passTrack?: "premium" | "premium_plus"
}

const BASE_STORE_ITEMS: readonly StoreItemDef[] = [
  { id: "golden_key_1", name: "Golden Key", section: "keys", currency: "cityCash", price: 5, specialItems: { golden_key: 1 } },
  { id: "golden_key_5", name: "Golden Key x5", section: "keys", currency: "cityCash", price: 22, specialItems: { golden_key: 5 } },
  { id: "platinum_key_1", name: "Platinum Key", section: "keys", currency: "cityCash", price: 15, specialItems: { platinum_key: 1 } },
  { id: "platinum_key_5", name: "Platinum Key x5", section: "keys", currency: "cityCash", price: 65, specialItems: { platinum_key: 5 } },
  { id: "storage_expansion_1", name: "Storage Expansion", section: "storage", currency: "cityCash", price: 10, specialItems: { storage_expansion: 1 } },
  { id: "storage_expansion_5", name: "Storage Expansion x5", section: "storage", currency: "cityCash", price: 45, specialItems: { storage_expansion: 5 } },
  { id: "land_expansion_1", name: "Land Expansion Deed", section: "land", currency: "cityCash", price: 20, specialItems: { land_expansion: 1 } },
  { id: "pass_premium", name: "Mayor's Pass: Premium", section: "passes", currency: "cityCash", price: MAYORS_PASS.price.premium, passTrack: "premium" },
  { id: "pass_premium_plus", name: "Mayor's Pass: Premium Plus", section: "passes", currency: "cityCash", price: MAYORS_PASS.price.premium_plus, passTrack: "premium_plus" },
  { id: "bundle_starter", name: "Starter Bundle", section: "bundles", currency: "cityCash", price: 30, specialItems: { golden_key: 3, storage_expansion: 2, land_expansion: 1 } },
  { id: "bundle_explorer", name: "Explorer Bundle", section: "bundles", currency: "cityCash", price: 60, specialItems: { platinum_key: 3, land_expansion: 2, storage_expansion: 3 } },
]

/** Regional_Currency to Simoleons exchange (Req 17.8). */
export const REGIONAL_EXCHANGE = {
  /** Simoleons per 1 unit of Regional_Currency. */
  simoleonsPerUnit: 25,
  /** Maximum Regional_Currency units exchanged per Account, per region, per UTC day. */
  dailyLimit: 200,
} as const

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

// ---- citizen deals (Req 24) ----
// The generic multi-shipment Cargo system was removed for BuildIt parity:
// sea cargo is handled by the Port / Cargo_Ship_Dock (lib/game/port.ts,
// lib/server/port.ts), not by generated shipment panels.

// ---- commercial production slots (community reference, unverified) ----
// Shops start with 3 production slots and can be expanded toward 11. The
// real game charges different SimCash prices per slot and per shop class
// (Building Supplies/Hardware, ordinary commercial, Vu's Random Generator);
// those prices are not yet captured, so a flat unsourced placeholder is used.
export const CRAFT_SLOTS = {
  baseSlots: 3,
  maxSlots: 11,
  simCashPerSlot: 10,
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
  /** Trade_Listing slots per Trade_Depot before purchased expansions (community reference). */
  depotSlots: 6,
  /** Maximum listing slots per Trade_Depot after expansions. */
  maxDepotSlots: 32,
  /** SimCash price per additional listing slot. */
  additionalSlotSimCash: 10,
  /** Advertisement duration per listing in hours (community reference: 12). */
  advertisementHours: 12,
  /** Legacy listing window kept only to settle listings written before the advertisement model. */
  listingDurationHours: 24,
  /** Fraction of listing price band relative to reference (reuses MARKET.priceBandFraction). */
  priceBandFraction: MARKET.priceBandFraction,
  /** Max units a single listing can sell per hour at the reference price. */
  baseSalesPerHour: 4,
  /** Global_Trade_HQ */
  hq: {
    offerCount: 20,
    refreshIntervalMinutes: 0.5,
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

  // Catalogue integrity (BuildIt parity): building ids and recipe ids must be
  // unique, and every craft def must point at a defined building.
  const seenBuildings = new Set<string>()
  for (const b of c.buildings) {
    if (seenBuildings.has(b.id)) errors.push(`building ${b.id}: duplicate id`)
    seenBuildings.add(b.id)
  }
  const seenRecipes = new Set<string>()
  for (const def of Object.values(c.craftDefs)) {
    if (!seenBuildings.has(def.buildingId)) errors.push(`craft def ${def.buildingId}: building is not defined`)
    for (const recipe of def.recipes) {
      if (seenRecipes.has(recipe.id)) errors.push(`recipe ${recipe.id}: duplicate id`)
      seenRecipes.add(recipe.id)
    }
  }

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

/** A region's currency (id and display name). */
export interface RegionalEntry {
  id: string
  name: string
}

/** Original map layout of a region (Req 10.1): terrain, palette and props for rendering. */
export interface RegionMapLayout {
  width: number
  height: number
  terrain: "coast" | "forest" | "highland" | "desert" | "island" | "tundra"
  palette: { ground: string; accent: string; water: string }
  props: readonly string[]
}

/**
 * A region as the game reads it for existing cities: production multipliers, scene layout and currency.
 * Ladder membership, order and gates are NOT here; they come from `OFFICIAL_REGIONS` only (audit-remediation Req 3.1).
 */
export interface ThemedRegionDef {
  id: string
  name: string
  /** Short theme description (Req 10.1). */
  theme: string
  /**
   * Multiplier on a job's output quantity per item id (Req 26.5). Applied to
   * production runs of the Satellite_City only; results are rounded down but
   * never below 1 for an output that was produced.
   */
  outputMultipliers: Readonly<Record<string, number>>
  mapLayout: RegionMapLayout
  /** Currency earned and spent only in this region (Req 10.1). */
  regionalCurrency: RegionalEntry
  /** True for a region removed from the founding ladder; existing cities in it still work. */
  retired?: boolean
}

/** Capital_City level that unlocks founding in the first region (Req 10.3). */
export { FIRST_REGION_CAPITAL_LEVEL }

/**
 * Production multipliers and scene layout per Official_Region id. Custom, unsourced presentation values carried over
 * from the previous custom regions; the ladder itself reads `OFFICIAL_REGIONS`.
 */
export const OFFICIAL_REGION_PRESENTATION: Readonly<Record<string, Pick<ThemedRegionDef, "outputMultipliers" | "mapLayout">>> = {
  green_valley: {
    outputMultipliers: { wood: 2, planks: 2, seeds: 2, timber: 2 },
    mapLayout: { width: 40, height: 40, terrain: "forest", palette: { ground: "#4f7a45", accent: "#8b5a2b", water: "#4a8aa0" }, props: ["pine_tree", "log_pile", "cabin"] },
  },
  cactus_canyon: {
    outputMultipliers: { glass: 2, cement: 2, bricks: 2 },
    mapLayout: { width: 40, height: 40, terrain: "desert", palette: { ground: "#d8b172", accent: "#b5532f", water: "#5fa8b5" }, props: ["cactus", "mesa_rock", "adobe_wall"] },
  },
  limestone_cliffs: {
    outputMultipliers: { metal: 2, minerals: 2, bricks: 2, cement: 2 },
    mapLayout: { width: 40, height: 40, terrain: "coast", palette: { ground: "#8a8f98", accent: "#c0722c", water: "#3b6f9c" }, props: ["crane", "container_stack", "smokestack"] },
  },
  frosty_fjords: {
    outputMultipliers: { metal: 2, minerals: 2, chemicals: 2 },
    mapLayout: { width: 40, height: 40, terrain: "tundra", palette: { ground: "#dfe9f2", accent: "#4b6a8c", water: "#8ec5e0" }, props: ["snow_pine", "ice_block", "steam_vent"] },
  },
  sunny_isles: {
    outputMultipliers: { seeds: 2, plastic: 2, vegetables: 2 },
    mapLayout: { width: 40, height: 40, terrain: "island", palette: { ground: "#e6d9a8", accent: "#e0627a", water: "#2fa7c4" }, props: ["palm_tree", "pier", "beach_hut"] },
  },
}

/** Regions that can no longer be founded but still resolve for existing cities (Req 4.10-4.12). */
export const RETIRED_REGIONS: readonly ThemedRegionDef[] = [
  {
    id: "tech",
    name: "Tech Highlands",
    theme: "Research campuses and glass towers on high ground",
    outputMultipliers: { plastic: 2, chemicals: 2, circuit: 2, phone: 2, glass: 2 },
    mapLayout: { width: 40, height: 40, terrain: "highland", palette: { ground: "#9aa7b4", accent: "#3fb6c9", water: "#5a86b8" }, props: ["antenna", "solar_panel", "glass_tower"] },
    regionalCurrency: { id: "highland_bits", name: "Highland Bits" },
    retired: true,
  },
] as const

/** Every region definition for lookups of existing cities and currencies: the Official_Regions, then the retired ones. */
export const ALL_REGION_DEFS: readonly ThemedRegionDef[] = [
  ...OFFICIAL_REGIONS.map((o): ThemedRegionDef => ({
    id: o.id,
    name: o.name,
    theme: o.theme,
    regionalCurrency: { id: o.currency.id, name: o.currency.name },
    ...OFFICIAL_REGION_PRESENTATION[o.id],
  })),
  ...RETIRED_REGIONS,
]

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

// ---- regional store goods (defined after ALL_REGION_DEFS) ----

/** Regional goods: five per region, each priced only in that region's currency (Req 17.7). */
const REGIONAL_GOOD_SPECS: readonly { suffix: string; name: string; price: number; item: SpecialItemId; qty: number }[] = [
  { suffix: "keys", name: "Key Cache", price: 40, item: "golden_key", qty: 1 },
  { suffix: "storage", name: "Storage Crate", price: 60, item: "storage_expansion", qty: 1 },
  { suffix: "banner", name: "Regional Banner", price: 25, item: "city_banner", qty: 1 },
  { suffix: "charm", name: "Regional Charm", price: 30, item: "lucky_coin", qty: 3 },
  { suffix: "atlas", name: "Atlas Leaf", price: 80, item: "atlas_page", qty: 1 },
]

export const REGIONAL_STORE_ITEMS: readonly StoreItemDef[] = ALL_REGION_DEFS.flatMap((r) =>
  REGIONAL_GOOD_SPECS.map((g): StoreItemDef => ({
    id: `${r.id}_${g.suffix}`,
    name: `${r.name} ${g.name}`,
    section: "regional",
    currency: "regional",
    price: g.price,
    regionId: r.id,
    specialItems: { [g.item]: g.qty },
  })),
)

export const STORE_ITEMS: readonly StoreItemDef[] = [...BASE_STORE_ITEMS, ...REGIONAL_STORE_ITEMS]
