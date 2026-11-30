import { REGIONAL_PACK_ALIASES } from "./supply.catalogue"
import { FIRST_REGION_CAPITAL_LEVEL, REGION_POPULATION_MILESTONES } from "./tuning"

/**
 * Official_Regions catalogue (buildit-mechanics-parity-rebuild Req 2.1-2.3, 2.6).
 * Data only. Every building, resource and Regional_Good carries a source record
 * (URL and retrieval date) that mirrors a row in docs/parity-sources.md.
 * This file imports only `tuning.ts`, so `store.ts` can read it without a cycle.
 */

export interface SourceRef {
  /** http(s) URL of the published source. */
  url: string
  /** Retrieval date, YYYY-MM-DD. */
  retrieved: string
}

export type RegionGate = { kind: "capital_level"; level: number } | { kind: "population"; threshold: number }

export interface RegionalGoodDef {
  id: string
  /** Id of the region's currency; must equal `OfficialRegionDef.currency.id`. */
  currencyId: string
  /** Price of one unit, in the region's currency; null = unpriced (purchase/export rejected). 10 is the previous unsourced placeholder pending captures. */
  price: number | null
}

/** A regional commercial product (community reference; runtime ids snake_cased). */
export interface RegionalCommercialGood {
  id: string
  name: string
  /** Regional shop building id that crafts it. */
  shopId: string
}

export interface OfficialRegionDef {
  /** "green_valley" | "cactus_canyon" | "limestone_cliffs" | "frosty_fjords" | "sunny_isles" */
  id: string
  name: string
  theme: string
  order: 1 | 2 | 3 | 4 | 5
  gate: RegionGate
  /** The region's own currency (the balance is keyed by the region id in `CityState.regionalCurrency`). */
  currency: { id: string; name: string }
  /** Regional building ids (>= 1). Catalogue ids; not all are placeable `BUILDINGS` yet. */
  buildings: readonly string[]
  /** Regional resource ids (>= 1). */
  resources: readonly string[]
  /** Regional_Goods (>= 1). */
  regionalGoods: readonly RegionalGoodDef[]
  /** Regional commercial products crafted by the region's shop (community reference, 2026-11-30 pack). */
  commercialGoods: readonly RegionalCommercialGood[]
  /** The region's signature service and the service whose demand rises there (community reference). */
  services: { regionalService: string; increasedDemand: string }
  /** Residential zone categories the region supports / does not support (community reference). */
  zoneSupport: { supports: readonly string[]; doesNotSupport: readonly string[] }
  /** Source record per item id in `buildings`, `resources` and `regionalGoods`. */
  sources: Readonly<Record<string, SourceRef>>
}

const RETRIEVED = "2026-11-27"
const WIKI = "https://simcity-buildit.fandom.com/wiki/"
const src = (page: string): SourceRef => ({ url: `${WIKI}${page}`, retrieved: RETRIEVED })

/**
 * Maps an `OFFICIAL_REGIONS` catalogue id (regionalGoods / commercialGoods /
 * buildings / resources) to the runtime id used by the supply catalogue and
 * inventories. Reviewed alias map lives in `supply.catalogue.ts`; ids without
 * an alias resolve to themselves.
 */
export const canonicalGoodId = (id: string): string =>
  REGIONAL_PACK_ALIASES.find((a) => a.regionsCatalogueId === id)?.runtimeId ?? id

export const OFFICIAL_REGIONS: readonly OfficialRegionDef[] = [
  {
    id: "green_valley",
    name: "Green Valley",
    theme: "Eco-friendly valley with beaches and organic services",
    order: 1,
    gate: { kind: "capital_level", level: FIRST_REGION_CAPITAL_LEVEL },
    currency: { id: "leaf_simoleons", name: "Leaf Simoleons" },
    buildings: ["green_factory", "eco_shop"],
    resources: ["recycled_fabric"],
    regionalGoods: [{ id: "recycled_fabric", currencyId: "leaf_simoleons", price: 10 }],
    commercialGoods: [
      { id: "reusable_bag", name: "Reusable Bag", shopId: "eco_shop" },
      { id: "ecological_shoes", name: "Ecological Shoes", shopId: "eco_shop" },
      { id: "yoga_mat", name: "Yoga Mat", shopId: "eco_shop" },
    ],
    services: { regionalService: "Organic Food", increasedDemand: "Waste Management" },
    zoneSupport: { supports: ["Beach Zones"], doesNotSupport: ["Mountain Zones"] },
    sources: {
      green_factory: src("Recycled_Fabric"),
      eco_shop: src("Eco_Shop"),
      recycled_fabric: src("Recycled_Fabric"),
    },
  },
  {
    id: "cactus_canyon",
    name: "Cactus Canyon",
    theme: "Desert canyon with oil and car parts",
    order: 2,
    gate: { kind: "population", threshold: REGION_POPULATION_MILESTONES.desert },
    currency: { id: "cactus_simoleons", name: "Cactus Simoleons" },
    buildings: ["oil_plant", "car_parts"],
    resources: ["crude_oil"],
    regionalGoods: [{ id: "crude_oil", currencyId: "cactus_simoleons", price: 10 }],
    commercialGoods: [
      { id: "motor_oil", name: "Motor Oil", shopId: "car_parts" },
      { id: "car_tire", name: "Car Tire", shopId: "car_parts" },
      { id: "engine", name: "Engine", shopId: "car_parts" },
    ],
    services: { regionalService: "Gas Station", increasedDemand: "Water" },
    zoneSupport: { supports: [], doesNotSupport: ["Beach Zones", "Mountain Zones"] },
    sources: {
      oil_plant: src("Oil_Plant"),
      car_parts: src("Cactus_Canyon"),
      crude_oil: src("Crude_Oil"),
    },
  },
  {
    id: "limestone_cliffs",
    name: "Limestone Cliffs",
    theme: "Cliff country with silk and street food",
    order: 3,
    gate: { kind: "population", threshold: REGION_POPULATION_MILESTONES.industrial },
    currency: { id: "lime_simoleons", name: "Lime Simoleons" },
    buildings: ["mulberry_grove", "silk_store"],
    resources: ["silk"],
    regionalGoods: [{ id: "silk", currencyId: "lime_simoleons", price: 10 }],
    commercialGoods: [
      { id: "string", name: "String", shopId: "silk_store" },
      { id: "fan", name: "Fan", shopId: "silk_store" },
      { id: "robe", name: "Robe", shopId: "silk_store" },
    ],
    services: { regionalService: "Street Food", increasedDemand: "Sewage" },
    zoneSupport: { supports: [], doesNotSupport: ["Beach Zones", "Mountain Zones"] },
    sources: {
      mulberry_grove: src("Silk"),
      silk_store: src("Silk_Store"),
      silk: src("Silk"),
    },
  },
  {
    id: "frosty_fjords",
    name: "Frosty Fjords",
    theme: "Snowy fjords with fisheries and central heating",
    order: 4,
    gate: { kind: "population", threshold: REGION_POPULATION_MILESTONES.tundra },
    currency: { id: "fish_simoleons", name: "Fish Simoleons" },
    buildings: ["fishery", "fish_marketplace"],
    resources: ["fish"],
    regionalGoods: [{ id: "fish", currencyId: "fish_simoleons", price: 10 }],
    commercialGoods: [
      { id: "canned_fish", name: "Canned Fish", shopId: "fish_marketplace" },
      { id: "fish_soup", name: "Fish Soup", shopId: "fish_marketplace" },
      { id: "salmon_sandwich", name: "Salmon Sandwich", shopId: "fish_marketplace" },
    ],
    services: { regionalService: "Central Heating", increasedDemand: "Power" },
    zoneSupport: { supports: ["Mountain Zones"], doesNotSupport: ["Beach Zones"] },
    sources: {
      fishery: src("Fish"),
      fish_marketplace: src("Fish_Marketplace"),
      fish: src("Fish"),
    },
  },
  {
    id: "sunny_isles",
    name: "Sunny Isles",
    theme: "Tropical islands with coconuts and tourism",
    order: 5,
    gate: { kind: "population", threshold: REGION_POPULATION_MILESTONES.island },
    currency: { id: "wave_simoleons", name: "Wave Simoleons" },
    buildings: ["coconut_farm", "tropical_products_store"],
    resources: ["coconut"],
    regionalGoods: [{ id: "coconut", currencyId: "wave_simoleons", price: 10 }],
    commercialGoods: [
      { id: "coconut_oil", name: "Coconut Oil", shopId: "tropical_products_store" },
      { id: "face_cream", name: "Face Cream", shopId: "tropical_products_store" },
      { id: "tropical_drink", name: "Tropical Drink", shopId: "tropical_products_store" },
    ],
    services: { regionalService: "Tourist Info", increasedDemand: "Power" },
    zoneSupport: { supports: ["Beach Zones"], doesNotSupport: ["Mountain Zones"] },
    sources: {
      coconut_farm: src("Coconut"),
      tropical_products_store: src("Coconut_Oil"),
      coconut: src("Coconut"),
    },
  },
]

/**
 * Previous custom region id -> Official_Region id, or null when the previous region has no
 * official counterpart (kept resolvable as a retired region, Req 2.4, 2.5).
 */
export const RETIRED_REGION_MAP: Readonly<Record<string, string | null>> = {
  forest: "green_valley",
  desert: "cactus_canyon",
  industrial: "limestone_cliffs",
  tundra: "frosty_fjords",
  island: "sunny_isles",
  tech: null,
}
