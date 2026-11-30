// Supply catalogue (buildit-parity Milestone 3, supply-data integration).
//
// Data source: the community-reference pack in `1/` (DEVIN_HANDOFF.md,
// factory_buildings.json, raw_materials.csv, commercial_buildings.csv,
// commercial_recipes.csv, trade_prices.csv, city_tax.json, sources.json),
// assembled 2026-11-29 from wikiwiki.jp/simcitybuild, scbuildit.hubsinfo.net
// and simcity-buildit.fandom.com.
//
// Provenance discipline (per the handoff): every value is
// `corroborated_community_reference` or `community_reference_unverified`.
// NOTHING here is `measured` — only in-game captures may promote a value.
// Rows the sources flag as anomalous/conflicted are kept out of the
// runtime-ready tables and recorded in BLOCKED_SUPPLY_ENTRIES instead.

import type { UnlockCondition } from "./types"

export type SupplyProvenance =
  | "corroborated_community_reference"
  | "community_reference_unverified"
  | "source_anomaly_review_required"
  | "source_conflict_review_required"

// ---------------------------------------------------------------------------
// Factory buildings
// ---------------------------------------------------------------------------

export interface FactoryBuildingDefinition {
  id: string
  name: string
  /** Owning region id, or "capital". */
  regionId: string
  priceSimoleons: number
  unlock: UnlockCondition
  productionSlots: number
  /** Pollution footprint in tiles; null = no pollution listed. */
  pollutionArea: { width: number; height: number } | null
  /**
   * Placement footprint in tiles (width x height). Present only where a
   * source publishes it — the 2026-11-30 supplemental pack gives the five
   * regional factories; capital tiers stay undefined (4x4 placeholder).
   */
  footprint?: { width: number; height: number }
  /** "all-standard-raw-materials" for standard factories, else the single material id produced. */
  allowedProduction: "all-standard-raw-materials" | { materialId: string }
  provenance: SupplyProvenance
}

export const FACTORY_BUILDINGS: readonly FactoryBuildingDefinition[] = [
  { id: "small_factory", name: "Small Factory", regionId: "capital", priceSimoleons: 0, unlock: { type: "city_level", level: 1 }, productionSlots: 2, pollutionArea: { width: 12, height: 12 }, allowedProduction: "all-standard-raw-materials", provenance: "corroborated_community_reference" },
  { id: "basic_factory", name: "Basic Factory", regionId: "capital", priceSimoleons: 500, unlock: { type: "population", threshold: 4000 }, productionSlots: 3, pollutionArea: { width: 10, height: 10 }, allowedProduction: "all-standard-raw-materials", provenance: "corroborated_community_reference" },
  { id: "mass_production_factory", name: "Mass Production Factory", regionId: "capital", priceSimoleons: 7000, unlock: { type: "population", threshold: 27000 }, productionSlots: 4, pollutionArea: { width: 8, height: 8 }, allowedProduction: "all-standard-raw-materials", provenance: "corroborated_community_reference" },
  { id: "high_tech_factory", name: "High-tech Factory", regionId: "capital", priceSimoleons: 20000, unlock: { type: "population", threshold: 80000 }, productionSlots: 5, pollutionArea: { width: 6, height: 6 }, allowedProduction: "all-standard-raw-materials", provenance: "corroborated_community_reference" },
  { id: "nano_tech_factory", name: "Nano-tech Factory", regionId: "capital", priceSimoleons: 50000, unlock: { type: "population", threshold: 150000 }, productionSlots: 5, pollutionArea: null, allowedProduction: "all-standard-raw-materials", provenance: "corroborated_community_reference" },
  { id: "green_factory", name: "Green Factory", regionId: "green_valley", priceSimoleons: 15000, unlock: { type: "region_owned", regionId: "green_valley" }, productionSlots: 5, pollutionArea: null, footprint: { width: 2, height: 2 }, allowedProduction: { materialId: "recycled_fabric" }, provenance: "community_reference_unverified" },
  { id: "oil_plant", name: "Oil Plant", regionId: "cactus_canyon", priceSimoleons: 15000, unlock: { type: "region_owned", regionId: "cactus_canyon" }, productionSlots: 5, pollutionArea: { width: 10, height: 10 }, footprint: { width: 2, height: 2 }, allowedProduction: { materialId: "crude_oil" }, provenance: "community_reference_unverified" },
  { id: "mulberry_grove", name: "Mulberry Grove", regionId: "limestone_cliffs", priceSimoleons: 15000, unlock: { type: "region_owned", regionId: "limestone_cliffs" }, productionSlots: 5, pollutionArea: { width: 6, height: 6 }, footprint: { width: 2, height: 2 }, allowedProduction: { materialId: "silk" }, provenance: "community_reference_unverified" },
  { id: "coconut_farm", name: "Coconut Farm", regionId: "sunny_isles", priceSimoleons: 15000, unlock: { type: "region_owned", regionId: "sunny_isles" }, productionSlots: 5, pollutionArea: { width: 10, height: 10 }, footprint: { width: 2, height: 4 }, allowedProduction: { materialId: "coconut" }, provenance: "community_reference_unverified" },
  { id: "fishery", name: "Fishery", regionId: "frosty_fjords", priceSimoleons: 15000, unlock: { type: "region_owned", regionId: "frosty_fjords" }, productionSlots: 5, pollutionArea: { width: 12, height: 8 }, footprint: { width: 2, height: 4 }, allowedProduction: { materialId: "fish" }, provenance: "community_reference_unverified" },
]

/**
 * Ad Factory: a distinct temporary-advertisement mechanic, NOT a normal
 * factory (source warning in the pack). Catalogue entry only — it is not a
 * placeable BUILDINGS row and produces no raw materials.
 */
export const AD_FACTORY_DEFINITION: FactoryBuildingDefinition = {
  id: "ad_factory",
  name: "Ad Factory",
  regionId: "capital",
  priceSimoleons: 0,
  unlock: { type: "city_level", level: 4 },
  productionSlots: 5,
  pollutionArea: null,
  allowedProduction: "all-standard-raw-materials", // unused: ad-charge jobs only
  provenance: "community_reference_unverified",
}

/** Max number of factories a city may hold, by city level (community reference, unverified). */
export const FACTORY_COUNT_BY_LEVEL: readonly { cityLevel: number; maxFactories: number }[] = [
  { cityLevel: 1, maxFactories: 1 },
  { cityLevel: 2, maxFactories: 2 },
  { cityLevel: 3, maxFactories: 3 },
  { cityLevel: 4, maxFactories: 4 },
  { cityLevel: 6, maxFactories: 5 },
  { cityLevel: 12, maxFactories: 6 },
  { cityLevel: 18, maxFactories: 7 },
  { cityLevel: 24, maxFactories: 8 },
  { cityLevel: 30, maxFactories: 9 },
  { cityLevel: 37, maxFactories: 10 },
  { cityLevel: 46, maxFactories: 11 },
  { cityLevel: 58, maxFactories: 12 },
]

// ---------------------------------------------------------------------------
// Raw material production jobs
// ---------------------------------------------------------------------------

export interface RawMaterialJobDefinition {
  materialId: string
  kind: "standard_raw_material" | "regional_raw_material"
  regionId: string
  unlockLevel: number
  /** Seconds per single-unit production order. */
  durationSeconds: number
  outputQuantity: 1
  /** Raw material jobs consume no inputs. */
  inputs: Record<string, never>
  /** City_Cash speed-up cost (community reference). */
  speedUpSimCash: number | null
  /** Maximum per-unit price a Trade Depot listing may ask for. */
  maxTradeDepotPricePerUnit: number
  provenance: SupplyProvenance
}

export const RAW_MATERIAL_JOBS: readonly RawMaterialJobDefinition[] = [
  { materialId: "metal", kind: "standard_raw_material", regionId: "capital", unlockLevel: 1, durationSeconds: 60, outputQuantity: 1, inputs: {}, speedUpSimCash: 1, maxTradeDepotPricePerUnit: 10, provenance: "corroborated_community_reference" },
  { materialId: "wood", kind: "standard_raw_material", regionId: "capital", unlockLevel: 2, durationSeconds: 180, outputQuantity: 1, inputs: {}, speedUpSimCash: 2, maxTradeDepotPricePerUnit: 20, provenance: "corroborated_community_reference" },
  { materialId: "plastic", kind: "standard_raw_material", regionId: "capital", unlockLevel: 5, durationSeconds: 540, outputQuantity: 1, inputs: {}, speedUpSimCash: 5, maxTradeDepotPricePerUnit: 25, provenance: "corroborated_community_reference" },
  { materialId: "seeds", kind: "standard_raw_material", regionId: "capital", unlockLevel: 7, durationSeconds: 1200, outputQuantity: 1, inputs: {}, speedUpSimCash: 9, maxTradeDepotPricePerUnit: 30, provenance: "corroborated_community_reference" },
  { materialId: "minerals", kind: "standard_raw_material", regionId: "capital", unlockLevel: 11, durationSeconds: 1800, outputQuantity: 1, inputs: {}, speedUpSimCash: 12, maxTradeDepotPricePerUnit: 40, provenance: "corroborated_community_reference" },
  { materialId: "chemicals", kind: "standard_raw_material", regionId: "capital", unlockLevel: 13, durationSeconds: 7200, outputQuantity: 1, inputs: {}, speedUpSimCash: 28, maxTradeDepotPricePerUnit: 60, provenance: "corroborated_community_reference" },
  { materialId: "textiles", kind: "standard_raw_material", regionId: "capital", unlockLevel: 15, durationSeconds: 10800, outputQuantity: 1, inputs: {}, speedUpSimCash: 36, maxTradeDepotPricePerUnit: 90, provenance: "corroborated_community_reference" },
  { materialId: "sugar_and_spices", kind: "standard_raw_material", regionId: "capital", unlockLevel: 17, durationSeconds: 14400, outputQuantity: 1, inputs: {}, speedUpSimCash: 44, maxTradeDepotPricePerUnit: 110, provenance: "corroborated_community_reference" },
  { materialId: "glass", kind: "standard_raw_material", regionId: "capital", unlockLevel: 19, durationSeconds: 18000, outputQuantity: 1, inputs: {}, speedUpSimCash: 52, maxTradeDepotPricePerUnit: 120, provenance: "corroborated_community_reference" },
  { materialId: "animal_feed", kind: "standard_raw_material", regionId: "capital", unlockLevel: 23, durationSeconds: 21600, outputQuantity: 1, inputs: {}, speedUpSimCash: 60, maxTradeDepotPricePerUnit: 140, provenance: "corroborated_community_reference" },
  { materialId: "electrical_components", kind: "standard_raw_material", regionId: "capital", unlockLevel: 29, durationSeconds: 25200, outputQuantity: 1, inputs: {}, speedUpSimCash: 65, maxTradeDepotPricePerUnit: 160, provenance: "corroborated_community_reference" },
  { materialId: "recycled_fabric", kind: "regional_raw_material", regionId: "green_valley", unlockLevel: 25, durationSeconds: 360, outputQuantity: 1, inputs: {}, speedUpSimCash: 3, maxTradeDepotPricePerUnit: 30, provenance: "community_reference_unverified" },
  { materialId: "crude_oil", kind: "regional_raw_material", regionId: "cactus_canyon", unlockLevel: 25, durationSeconds: 360, outputQuantity: 1, inputs: {}, speedUpSimCash: 3, maxTradeDepotPricePerUnit: 30, provenance: "community_reference_unverified" },
  { materialId: "silk", kind: "regional_raw_material", regionId: "limestone_cliffs", unlockLevel: 25, durationSeconds: 360, outputQuantity: 1, inputs: {}, speedUpSimCash: 3, maxTradeDepotPricePerUnit: 30, provenance: "community_reference_unverified" },
  { materialId: "coconut", kind: "regional_raw_material", regionId: "sunny_isles", unlockLevel: 25, durationSeconds: 360, outputQuantity: 1, inputs: {}, speedUpSimCash: 3, maxTradeDepotPricePerUnit: 30, provenance: "community_reference_unverified" },
  { materialId: "fish", kind: "regional_raw_material", regionId: "frosty_fjords", unlockLevel: 25, durationSeconds: 360, outputQuantity: 1, inputs: {}, speedUpSimCash: 3, maxTradeDepotPricePerUnit: 30, provenance: "community_reference_unverified" },
]

export const STANDARD_RAW_MATERIAL_IDS: readonly string[] = RAW_MATERIAL_JOBS.filter((j) => j.kind === "standard_raw_material").map((j) => j.materialId)
export const REGIONAL_RAW_MATERIAL_IDS: readonly string[] = RAW_MATERIAL_JOBS.filter((j) => j.kind === "regional_raw_material").map((j) => j.materialId)

// ---------------------------------------------------------------------------
// Commercial buildings and recipes (catalogue data; runtime wiring is a later task)
// ---------------------------------------------------------------------------

export interface CommercialBuildingUpgrade {
  price: number | null
  unlockLevel: number | null
  /**
   * Fractional production-time reduction granted to jobs started after this
   * tier is reached. Community reference describes 10%/15%/20% at successive
   * star levels — unverified pending in-game captures.
   */
  productionTimeReduction?: number
  /**
   * Total production slots the shop has once this tier is reached
   * (community reference: capacity grows from 3 toward 11 slots). Unverified
   * pending captures; when absent the craft def's base `slots` applies.
   */
  productionSlotCount?: number
}

export interface CommercialBuildingDefinition {
  id: string
  name: string
  regionId: string
  priceSimoleons: number
  unlockLevel: number
  /** Star upgrades: price + unlock level; empty cells mean the source did not state them. */
  upgrades: readonly CommercialBuildingUpgrade[]
  /**
   * Placement footprint in tiles. Present only where a source publishes it —
   * the 2026-11-30 supplemental pack lists all five regional shops as 2x2;
   * capital shops stay undefined (2x2 placeholder).
   */
  footprint?: { width: number; height: number }
  provenance: SupplyProvenance
}

const COMMERCIAL_BUILDING_ROWS: readonly CommercialBuildingDefinition[] = [
  { id: "building_supplies_store", name: "Building Supplies Store", regionId: "capital", priceSimoleons: 100, unlockLevel: 1, upgrades: [{ price: 12000, unlockLevel: 13 }, { price: 24000, unlockLevel: 26 }, { price: 32000, unlockLevel: 33 }], provenance: "community_reference_unverified" },
  { id: "hardware_store", name: "Hardware Store", regionId: "capital", priceSimoleons: 2500, unlockLevel: 4, upgrades: [{ price: 15000, unlockLevel: 16 }, { price: 27000, unlockLevel: 28 }, { price: 35000, unlockLevel: 36 }], provenance: "community_reference_unverified" },
  { id: "farmers_market", name: "Farmers Market", regionId: "capital", priceSimoleons: 5000, unlockLevel: 8, upgrades: [{ price: 19000, unlockLevel: 20 }, { price: 31000, unlockLevel: 32 }, { price: 39000, unlockLevel: 40 }], provenance: "community_reference_unverified" },
  { id: "furniture_store", name: "Furniture Store", regionId: "capital", priceSimoleons: 8000, unlockLevel: 10, upgrades: [{ price: 21000, unlockLevel: 22 }, { price: 33000, unlockLevel: 34 }, { price: 41000, unlockLevel: 42 }], provenance: "community_reference_unverified" },
  { id: "gardening_supplies_store", name: "Gardening Supplies Store", regionId: "capital", priceSimoleons: 13000, unlockLevel: 14, upgrades: [{ price: 25000, unlockLevel: 27 }, { price: 37000, unlockLevel: 38 }, { price: 45000, unlockLevel: 46 }], provenance: "community_reference_unverified" },
  { id: "donut_shop", name: "Donut Shop", regionId: "capital", priceSimoleons: 17000, unlockLevel: 18, upgrades: [{ price: 29000, unlockLevel: 30 }, { price: 41000, unlockLevel: 42 }, { price: 49000, unlockLevel: 50 }], provenance: "community_reference_unverified" },
  { id: "fashion_store", name: "Fashion Store", regionId: "capital", priceSimoleons: 22000, unlockLevel: 19, upgrades: [{ price: 30000, unlockLevel: 31 }, { price: 42000, unlockLevel: 43 }, { price: 50000, unlockLevel: 51 }], provenance: "community_reference_unverified" },
  { id: "fast_food_restaurant", name: "Fast Food Restaurant", regionId: "capital", priceSimoleons: 25000, unlockLevel: 25, upgrades: [{ price: 36000, unlockLevel: 37 }, { price: 48000, unlockLevel: 49 }, { price: 56000, unlockLevel: 57 }], provenance: "community_reference_unverified" },
  { id: "home_appliances_store", name: "Home Appliances Store", regionId: "capital", priceSimoleons: 30000, unlockLevel: 29, upgrades: [{ price: 40000, unlockLevel: 41 }, { price: 52000, unlockLevel: 53 }, { price: 60000, unlockLevel: 61 }], provenance: "community_reference_unverified" },
  { id: "sports_shop", name: "Sports Shop", regionId: "capital", priceSimoleons: 80000, unlockLevel: 35, upgrades: [{ price: null, unlockLevel: 55 }, { price: null, unlockLevel: null }, { price: 500000, unlockLevel: null }], provenance: "community_reference_unverified" },
  { id: "toy_shop", name: "Toy Shop", regionId: "capital", priceSimoleons: 100000, unlockLevel: 40, upgrades: [{ price: 280000, unlockLevel: null }, { price: 420000, unlockLevel: null }, { price: 550000, unlockLevel: 75 }], provenance: "community_reference_unverified" },
  { id: "bureau_of_restoration", name: "Bureau of Restoration", regionId: "capital", priceSimoleons: 250000, unlockLevel: 45, upgrades: [{ price: 450000, unlockLevel: null }, { price: 600000, unlockLevel: null }, { price: 750000, unlockLevel: null }], provenance: "community_reference_unverified" },
  { id: "country_store", name: "Country Store", regionId: "capital", priceSimoleons: 300000, unlockLevel: 50, upgrades: [{ price: 310000, unlockLevel: null }, { price: 400000, unlockLevel: null }, { price: 450000, unlockLevel: null }], provenance: "community_reference_unverified" },
  { id: "dessert_shop", name: "Dessert Shop", regionId: "capital", priceSimoleons: 350000, unlockLevel: 55, upgrades: [{ price: 450000, unlockLevel: null }, { price: 550000, unlockLevel: null }, { price: 870000, unlockLevel: null }], provenance: "community_reference_unverified" },
  { id: "eco_shop", name: "Eco Shop", regionId: "green_valley", priceSimoleons: 13000, unlockLevel: 25, upgrades: [{ price: 25000, unlockLevel: null }, { price: 37000, unlockLevel: null }, { price: 45000, unlockLevel: 35 }], footprint: { width: 2, height: 2 }, provenance: "community_reference_unverified" },
  { id: "car_parts_store", name: "Car Parts Store", regionId: "cactus_canyon", priceSimoleons: 13000, unlockLevel: 25, upgrades: [{ price: 25000, unlockLevel: null }, { price: 37000, unlockLevel: null }, { price: 45000, unlockLevel: 35 }], footprint: { width: 2, height: 2 }, provenance: "community_reference_unverified" },
  { id: "silk_store", name: "Silk Store", regionId: "limestone_cliffs", priceSimoleons: 13000, unlockLevel: 25, upgrades: [{ price: 25000, unlockLevel: null }, { price: 37000, unlockLevel: null }, { price: 45000, unlockLevel: 35 }], footprint: { width: 2, height: 2 }, provenance: "community_reference_unverified" },
  { id: "tropical_products_store", name: "Tropical Products Store", regionId: "sunny_isles", priceSimoleons: 13000, unlockLevel: 25, upgrades: [{ price: 25000, unlockLevel: null }, { price: 37000, unlockLevel: null }, { price: 45000, unlockLevel: 35 }], footprint: { width: 2, height: 2 }, provenance: "community_reference_unverified" },
  { id: "fish_market", name: "Fish Market", regionId: "frosty_fjords", priceSimoleons: 13000, unlockLevel: 25, upgrades: [{ price: 25000, unlockLevel: null }, { price: 37000, unlockLevel: null }, { price: 45000, unlockLevel: 35 }], footprint: { width: 2, height: 2 }, provenance: "community_reference_unverified" },
]

/**
 * Community reference (unverified, pending in-game captures): each successive
 * star tier reduces craft time — 10% at one star, 15% at two, 20% at three.
 * Applied only where a tier does not already carry an explicit value.
 */
const STAR_PRODUCTION_TIME_REDUCTION = [0.1, 0.15, 0.2] as const

export const COMMERCIAL_BUILDINGS: readonly CommercialBuildingDefinition[] = COMMERCIAL_BUILDING_ROWS.map((cb) => ({
  ...cb,
  upgrades: cb.upgrades.map((u, i) => ({
    ...u,
    productionTimeReduction: u.productionTimeReduction ?? (i < STAR_PRODUCTION_TIME_REDUCTION.length ? STAR_PRODUCTION_TIME_REDUCTION[i] : undefined),
  })),
}))

export interface CommercialRecipeDefinition {
  id: string
  name: string
  shopId: string
  /** null when the source table has no production time (blocked, not defaulted). */
  durationSeconds: number | null
  speedUpSimCash: number | null
  unlockLevel: number | null
  requiredShopStarLevel: number
  inputs: Record<string, number>
  maxTradeDepotPricePerUnit: number | null
  sourceMaterialCostSimoleons: number | null
  provenance: SupplyProvenance
  reviewNote?: string
}

const RECIPE = (
  id: string, name: string, shopId: string, minutes: number | null, speedUp: number | null,
  unlock: number | null, star: number, inputs: Record<string, number>,
  maxPrice: number | null, materialCost: number | null,
  provenance: SupplyProvenance = "community_reference_unverified", reviewNote?: string,
): CommercialRecipeDefinition => ({
  id, name, shopId,
  durationSeconds: minutes === null ? null : minutes * 60,
  speedUpSimCash: speedUp, unlockLevel: unlock, requiredShopStarLevel: star,
  inputs, maxTradeDepotPricePerUnit: maxPrice, sourceMaterialCostSimoleons: materialCost,
  provenance, reviewNote,
})

/** All 89 sourced recipe rows; anomalous rows keep their status and are excluded from runtime use. */
export const COMMERCIAL_RECIPES: readonly CommercialRecipeDefinition[] = [
  RECIPE("nails", "Nails", "building_supplies_store", 5, 3, 1, 0, { metal: 2 }, 80, 20),
  RECIPE("planks", "Planks", "building_supplies_store", 30, 12, 3, 0, { wood: 2 }, 120, 40),
  RECIPE("bricks", "Bricks", "building_supplies_store", 20, 9, 13, 0, { minerals: 2 }, 190, 80),
  RECIPE("cement", "Cement", "building_supplies_store", 50, 17, 14, 0, { minerals: 2, chemicals: 1 }, 440, 140),
  RECIPE("glue", "Glue", "building_supplies_store", 60, 20, 15, 0, { plastic: 1, chemicals: 2 }, 440, 145),
  RECIPE("paint", "Paint", "building_supplies_store", 60, 9, 16, 1, { metal: 2, minerals: 1, chemicals: 2 }, 320, 180),
  RECIPE("hammer", "Hammer", "hardware_store", 14, 7, 4, 0, { metal: 1, wood: 1 }, 90, 30),
  RECIPE("measuring_tape", "Measuring Tape", "hardware_store", 20, 9, 6, 0, { metal: 1, plastic: 1 }, 110, 35),
  RECIPE("hand_shovel", "Shovel", "hardware_store", 30, 12, 9, 0, { metal: 1, plastic: 1, wood: 1 }, 150, 55),
  RECIPE("cooking_utensils", "Cooking Utensils", "hardware_store", 45, 16, 17, 0, { metal: 2, plastic: 2, wood: 2 }, 250, 110),
  RECIPE("ladder", "Ladder", "hardware_store", 60, 17, 20, 1, { planks: 2, metal: 2 }, 420, 260),
  RECIPE("drill", "Drill", "hardware_store", 120, null, 30, 0, { metal: 2, plastic: 2, electrical_components: 1 }, 590, null),
  RECIPE("vegetables", "Vegetables", "farmers_market", 20, 9, 8, 0, { seeds: 2 }, 160, 60),
  RECIPE("flour_bag", "Flour Bag", "farmers_market", 30, 12, 17, 0, { seeds: 2, textiles: 2 }, 570, 240),
  RECIPE("fruit_and_berries", "Fruit and Berries", "farmers_market", 90, 24, 18, 0, { seeds: 2, sapling: 1 }, null, 480, "community_reference_unverified", "Price conflict: wikiwiki lists 730; Fandom Trade Depot table lists 750. Do not select a single max price until checked in-game."),
  RECIPE("cream", "Cream", "farmers_market", 75, 22, 23, 0, { animal_feed: 1 }, 440, 140),
  RECIPE("corn", "Corn", "farmers_market", 60, 17, 24, 1, { minerals: 1, seeds: 4 }, 280, 160),
  RECIPE("cheese", "Cheese", "farmers_market", 105, null, 26, 0, { animal_feed: 2 }, 660, null),
  RECIPE("beef", "Beef", "farmers_market", 150, null, 27, 0, { animal_feed: 3 }, 860, null),
  RECIPE("chairs", "Chairs", "furniture_store", 20, 9, 10, 0, { wood: 2, nails: 1, hammer: 1 }, 300, 210),
  RECIPE("table", "Table", "furniture_store", 30, 12, 16, 0, { nails: 2, planks: 1, hammer: 1 }, 500, 370),
  RECIPE("home_textiles", "Home Textiles", "furniture_store", 75, 22, 25, 0, { textiles: 2, measuring_tape: 1 }, 610, 290),
  RECIPE("cupboard", "Cupboard", "furniture_store", 45, 13, 26, 1, { planks: 2, glass: 2, paint: 1 }, 900, 800),
  RECIPE("couch", "Couch", "furniture_store", 150, 32, 33, 0, { textiles: 3, drill: 1, glue: 1 }, 1810, 1300),
  RECIPE("grass", "Grass", "gardening_supplies_store", 30, 12, 14, 0, { seeds: 1, hand_shovel: 1 }, 310, 180),
  RECIPE("sapling", "Tree Sapling", "gardening_supplies_store", 90, 24, 16, 0, { seeds: 2, hand_shovel: 1 }, 420, 210),
  RECIPE("garden_chair", "Garden Chair", "gardening_supplies_store", 135, 30, 21, 0, { planks: 2, plastic: 2, textiles: 2 }, 820, 470),
  RECIPE("firepit", "Fire Pit", "gardening_supplies_store", 240, 44, 28, 0, { bricks: 2, hand_shovel: 1, cement: 2 }, 1740, 1410),
  RECIPE("lawn_mower", "Lawn Mower", "gardening_supplies_store", 120, null, 30, 1, { metal: 3, paint: 1, electrical_components: 1 }, 840, null),
  RECIPE("garden_gnome", "Garden Gnome", "gardening_supplies_store", 90, null, 34, 0, { cement: 2, glue: 1 }, 1600, null),
  RECIPE("donuts", "Donuts", "donut_shop", 45, 16, 18, 0, { flour_bag: 1, sugar_and_spices: 1 }, 950, 680),
  RECIPE("green_smoothie", "Green Smoothie", "donut_shop", 30, 12, 20, 0, { vegetables: 1, fruit_and_berries: 1 }, 1150, 890),
  RECIPE("bread_roll", "Bread Roll", "donut_shop", 60, 20, 24, 0, { flour_bag: 2, cream: 1 }, 1840, 1580),
  RECIPE("cherry_cheesecake", "Cherry Cheesecake", "donut_shop", 90, 24, 27, 0, { flour_bag: 1, fruit_and_berries: 1, cheese: 1 }, 2240, 1960),
  RECIPE("frozen_yogurt", "Frozen Yogurt", "donut_shop", 240, 44, 28, 0, { fruit_and_berries: 1, cream: 1, sugar_and_spices: 1 }, 1750, 1280),
  RECIPE("coffee", "Coffee", "donut_shop", 60, 17, 33, 1, { cream: 1, seeds: 2, sugar_and_spices: 1 }, 750, 610),
  RECIPE("cap", "Cap", "fashion_store", 60, 20, 19, 0, { textiles: 2, measuring_tape: 1 }, 600, 290),
  RECIPE("sneakers", "Sneakers", "fashion_store", 75, 22, 21, 0, { textiles: 2, plastic: 1, glue: 1 }, 980, 645),
  RECIPE("watch", "Watch", "fashion_store", 90, 24, 22, 0, { plastic: 2, glass: 1, chemicals: 1 }, 580, 230),
  RECIPE("business_suit", "Business Suit", "fashion_store", 210, null, 32, 0, { textiles: 3, measuring_tape: 1, glue: 1 }, 1170, null),
  RECIPE("backpack", "Backpack", "fashion_store", 150, null, 34, 1, { textiles: 2, plastic: 2, measuring_tape: 1 }, 430, null, "community_reference_unverified", "Low max value is what the community table reports; verify in-game."),
  RECIPE("ice_cream_sandwich", "Ice Cream Sandwich", "fast_food_restaurant", 14, 7, 25, 0, { bread_roll: 1, cream: 1 }, 2560, 2280),
  RECIPE("pizza", "Pizza", "fast_food_restaurant", 24, 10, 28, 0, { flour_bag: 1, cheese: 1, beef: 1 }, 2560, 2090),
  RECIPE("burger", "Burger", "fast_food_restaurant", 35, 13, 31, 0, { beef: 1, bread_roll: 1, bbq_grill: 1 }, 3620, 3230),
  RECIPE("cheese_fries", "Cheese Fries", "fast_food_restaurant", 20, 9, 33, 0, { vegetables: 1, cheese: 1 }, 1050, 820),
  RECIPE("bottled_lemonade", "Lemonade Bottle", "fast_food_restaurant", 60, 20, 37, 0, { glass: 2, sugar_and_spices: 2, fruit_and_berries: 1 }, 1690, 1190),
  RECIPE("popcorn", "Popcorn", "fast_food_restaurant", 30, 10, 43, 1, { microwave: 1, corn: 2 }, 1250, 1040),
  RECIPE("bbq_grill", "BBQ Grill", "home_appliances_store", 165, 34, 29, 0, { metal: 3, cooking_utensils: 1 }, 530, 280),
  RECIPE("refrigerator", "Refrigerator", "home_appliances_store", 210, 40, 35, 0, { plastic: 2, chemicals: 2, electrical_components: 2 }, 1060, 490),
  RECIPE("lighting_system", "Lighting System", "home_appliances_store", 105, 26, 36, 0, { chemicals: 1, electrical_components: 1, glass: 1 }, 890, 340),
  RECIPE("tv", "TV", "home_appliances_store", 150, 32, 38, 0, { plastic: 2, glass: 2, electrical_components: 2 }, 1280, 610),
  RECIPE("microwave", "Microwave Oven", "home_appliances_store", 120, 25, 42, 1, { metal: 4, glass: 1, electrical_components: 1 }, 480, 320),
  RECIPE("tennis_racket", "Tennis Racket", "sports_shop", 45, null, null, 0, { minerals: 4, hammer: 2 }, 780, 340, "community_reference_unverified", "The main shop table has player-level value shown as unknown. Recipe/value are community-table values."),
  RECIPE("sports_drink", "Sports Drink", "sports_shop", 35, null, null, 0, { fruit_and_berries: 2, sugar_and_spices: 4 }, null, 1900, "source_anomaly_review_required", "Source table lists a selling value of 270 and material cost 1,900, an obvious anomaly. Price omitted from runtime-ready field."),
  RECIPE("football_shoes", "Football Shoes", "sports_shop", 35, null, null, 0, { sneakers: 1, chemicals: 3 }, 920, 1160, "source_anomaly_review_required", "Source material cost exceeds listed max value; do not accept as economically verified."),
  RECIPE("protein_bar", "Protein Bar", "sports_shop", 45, null, null, 0, { cherry_cheesecake: 1, sugar_and_spices: 2 }, 1045, 2460, "source_anomaly_review_required", "Source material cost exceeds listed max value; verify source table and game capture."),
  RECIPE("table_tennis_table", "Table Tennis Table", "sports_shop", 90, null, null, 0, { table: 1, minerals: 4, wood: 4 }, 1245, 740, "community_reference_unverified", "Player unlock level is not stated in source table."),
  RECIPE("letter_blocks", "Letter Blocks", "toy_shop", 60, null, 40, 0, { wood: 4, measuring_tape: 1 }, 360, 190),
  RECIPE("kite", "Kite", "toy_shop", 75, null, null, 0, { home_textiles: 2, planks: 2, paint: 2 }, 1000, 2100, "source_anomaly_review_required", "Source material cost exceeds listed max value and item unlock level is unknown; review before runtime use."),
  RECIPE("teddy_bear", "Teddy Bear", "toy_shop", 60, null, null, 0, { home_textiles: 4, plastic: 2 }, 600, 2490, "source_anomaly_review_required", "Source material cost exceeds listed max value and item unlock level is unknown; review before runtime use."),
  RECIPE("video_game", "Video Game", "toy_shop", 75, null, 58, 1, { lighting_system: 1, glass: 3, electrical_components: 3 }, 2240, 1730),
  RECIPE("wrought_iron", "Wrought Iron", "bureau_of_restoration", 30, null, 45, 0, { metal: 4, hammer: 2, chemicals: 2 }, 560, 340),
  RECIPE("sculpted_wood", "Sculpted Wood", "bureau_of_restoration", 60, null, 54, 0, { planks: 5, measuring_tape: 2, drill: 2 }, 2800, 2000),
  RECIPE("carved_stone", "Carved Stone", "bureau_of_restoration", null, null, 59, 0, { hammer: 2, minerals: 6, drill: 2 }, 2300, 1600, "community_reference_unverified", "Production time is not present in source table."),
  RECIPE("tapestry", "Tapestry", "bureau_of_restoration", null, null, 67, 0, { textiles: 4, paint: 2, glue: 2 }, 2560, 1880, "community_reference_unverified", "Production time is not present in source table."),
  RECIPE("stained_glass", "Stained Glass", "bureau_of_restoration", null, null, 76, 0, { metal: 5, glass: 6, glue: 2 }, 2300, 1650, "community_reference_unverified", "Production time is not present in source table."),
  RECIPE("wool_shirt", "Wool Shirt", "country_store", 75, null, 50, 0, { textiles: 4, measuring_tape: 2, paint: 2 }, 1700, 1310),
  RECIPE("picnic_basket", "Picnic Basket", "country_store", null, null, null, 0, { fruit_and_berries: 4, textiles: 4, glue: 2 }, 6000, null, "community_reference_unverified", "Time, unlock and material cost are missing in source table."),
  RECIPE("apple_jam", "Apple Jam", "country_store", null, null, 73, 0, { seeds: 4, glass: 2, flour_bag: 4 }, 3700, null, "community_reference_unverified", "Time and material cost are missing in source table."),
  RECIPE("tiramisu", "Tiramisu", "dessert_shop", null, null, 55, 0, { sugar_and_spices: 1, vegetables: 1, cream: 1 }, 1250, null, "community_reference_unverified", "Time and material cost are missing in source table."),
  RECIPE("churros", "Churros", "dessert_shop", null, null, 62, 0, { cooking_utensils: 1, flour_bag: 2 }, 1750, null, "community_reference_unverified", "Time and material cost are missing in source table."),
  RECIPE("profiteroles", "Profiteroles", "dessert_shop", null, null, 71, 0, { donuts: 2, bread_roll: 2, cream: 1 }, 6550, null, "community_reference_unverified", "Time and material cost are missing in source table."),
  RECIPE("mochi", "Mochi", "dessert_shop", null, null, 79, 0, { frozen_yogurt: 1, green_smoothie: 1 }, 3950, null, "community_reference_unverified", "Time and material cost are missing in source table."),
  RECIPE("pavlova", "Pavlova", "dessert_shop", null, null, null, 0, { cooking_utensils: 1, fruit_and_berries: 2, cream: 2 }, 3470, null, "community_reference_unverified", "Time, unlock and material cost are missing in source table."),
  // Regional shops (2026-11-30 supplemental pack): unlock levels 25/30/35 per
  // product tier and per-star shop times are now sourced (community reference).
  RECIPE("reusable_bag", "Reusable Bag", "eco_shop", 20, null, 25, 0, { recycled_fabric: 2 }, 120, 90),
  RECIPE("eco_shoes", "Eco Shoes", "eco_shop", 120, null, 30, 0, { recycled_fabric: 2, glue: 1, measuring_tape: 1 }, 750, 562),
  RECIPE("yoga_mat", "Yoga Mat", "eco_shop", 240, null, 35, 0, { recycled_fabric: 3, home_textiles: 2, paint: 1 }, 2000, 1500),
  RECIPE("motor_oil", "Motor Oil", "car_parts_store", 20, null, 25, 0, { crude_oil: 2 }, 120, 90),
  RECIPE("car_tire", "Car Tire", "car_parts_store", 120, null, 30, 0, { crude_oil: 2, glue: 1, nails: 3 }, null, 950, "source_conflict_review_required", "Source table reports 712 as max value and 950 as material cost. Fandom/other trade reference reports a conflicting max of 950. The 2026-11-30 pack lists 712 as the default listing price and 950 as the max — still unresolved."),
  RECIPE("engine", "Engine", "car_parts_store", 240, null, 35, 0, { electrical_components: 1, drill: 1, nails: 3 }, 2000, 1500),
  RECIPE("thread", "Thread", "silk_store", 20, null, 25, 0, { silk: 2 }, 120, 90),
  RECIPE("fan", "Fan", "silk_store", 150, null, 30, 0, { silk: 2, wood: 1, glue: 2 }, 1100, 825),
  RECIPE("robe", "Robe", "silk_store", 240, null, 35, 0, { silk: 3, paint: 2, home_textiles: 1 }, 2000, 1500),
  RECIPE("coconut_oil", "Coconut Oil", "tropical_products_store", 20, null, 25, 0, { coconut: 2 }, 120, 90),
  RECIPE("face_cream", "Face Cream", "tropical_products_store", 120, null, 30, 0, { coconut_oil: 2, chemicals: 1 }, null, 950, "source_anomaly_review_required", "Source table reports max value 712 and material cost 950; treat as anomaly and do not use max price pending in-game check. The 2026-11-30 pack disagrees further: 90 min base time, chemicals:2, max listing 850 — unresolved."),
  RECIPE("tropical_drink", "Tropical Drink", "tropical_products_store", 240, null, 35, 0, { fruit_and_berries: 2, coconut: 2, sugar_and_spices: 1 }, 2000, 1500, "community_reference_unverified", "The 2026-11-30 pack reports a 250 min base time vs 240 here; minor conflict, 240 kept pending captures."),
  RECIPE("canned_fish", "Canned Fish", "fish_market", 20, null, 25, 0, { fish: 1, metal: 1 }, 120, 90),
  RECIPE("fish_soup", "Fish Soup", "fish_market", 120, null, 30, 0, { vegetables: 1, fish: 2, cooking_utensils: 2 }, 1100, 825, "source_conflict_review_required", "Wikiwiki table says 1,100; Fandom Trade Depot table says 400. The 2026-11-30 pack corroborates 400 (default 300 / max 400) — still a 2-vs-1 community conflict, unresolved."),
  RECIPE("salmon_sandwich", "Salmon Sandwich", "fish_market", 180, null, 35, 0, { bread_roll: 1, fish: 2 }, 2200, 1650),
]

/**
 * Trade Depot maximum per-unit prices (trade_prices.csv). This is the
 * seller's maximum listing price — a different concept from resident sale
 * prices and from any Global Trade HQ midpoint (which the sources do not
 * publish). Anomalous/conflicted rows carry their review status.
 */
export const TRADE_MAX_PRICE_STATUS: Record<string, { maxPerUnit: number | null; status: SupplyProvenance; note?: string }> = {
  metal: { maxPerUnit: 10, status: "corroborated_community_reference" },
  wood: { maxPerUnit: 20, status: "corroborated_community_reference" },
  plastic: { maxPerUnit: 25, status: "corroborated_community_reference" },
  seeds: { maxPerUnit: 30, status: "corroborated_community_reference" },
  minerals: { maxPerUnit: 40, status: "corroborated_community_reference" },
  chemicals: { maxPerUnit: 60, status: "corroborated_community_reference" },
  textiles: { maxPerUnit: 90, status: "corroborated_community_reference" },
  sugar_and_spices: { maxPerUnit: 110, status: "corroborated_community_reference" },
  glass: { maxPerUnit: 120, status: "corroborated_community_reference" },
  animal_feed: { maxPerUnit: 140, status: "corroborated_community_reference" },
  electrical_components: { maxPerUnit: 160, status: "corroborated_community_reference" },
  recycled_fabric: { maxPerUnit: 30, status: "community_reference_unverified" },
  crude_oil: { maxPerUnit: 30, status: "community_reference_unverified" },
  silk: { maxPerUnit: 30, status: "community_reference_unverified" },
  coconut: { maxPerUnit: 30, status: "community_reference_unverified" },
  fish: { maxPerUnit: 30, status: "community_reference_unverified" },
  fruit_and_berries: { maxPerUnit: null, status: "community_reference_unverified", note: "Price conflict: wikiwiki 730 vs Fandom 750." },
  football_shoes: { maxPerUnit: 920, status: "source_anomaly_review_required" },
  protein_bar: { maxPerUnit: 1045, status: "source_anomaly_review_required" },
  kite: { maxPerUnit: 1000, status: "source_anomaly_review_required" },
  teddy_bear: { maxPerUnit: 600, status: "source_anomaly_review_required" },
  car_tire: { maxPerUnit: null, status: "source_conflict_review_required", note: "Max 712 vs conflicting 950." },
  face_cream: { maxPerUnit: null, status: "source_anomaly_review_required" },
  fish_soup: { maxPerUnit: 1100, status: "source_conflict_review_required", note: "Wikiwiki 1,100 vs Fandom 400." },
}

// Commercial recipe max prices mirror COMMERCIAL_RECIPES; rows not listed
// there have no sourced depot price.
for (const r of COMMERCIAL_RECIPES) {
  if (r.maxTradeDepotPricePerUnit !== null && !(r.id in TRADE_MAX_PRICE_STATUS)) {
    TRADE_MAX_PRICE_STATUS[r.id] = { maxPerUnit: r.maxTradeDepotPricePerUnit, status: r.provenance }
  }
}

/**
 * Maximum per-unit price a Trade Depot listing may ask for, from the supply
 * pack (raw_materials.csv + commercial_recipes.csv + trade_prices.csv).
 * Returns null when the sources give no usable max (conflicted/anomalous
 * rows) — callers must not treat null as "unlimited", only as "no sourced cap".
 */
export function tradeDepotMaxPrice(itemId: string): number | null {
  const job = RAW_MATERIAL_JOBS.find((j) => j.materialId === itemId)
  if (job) return job.maxTradeDepotPricePerUnit
  const recipe = COMMERCIAL_RECIPES.find((r) => r.id === itemId)
  if (recipe) return recipe.maxTradeDepotPricePerUnit
  return TRADE_MAX_PRICE_STATUS[itemId]?.maxPerUnit ?? null
}

/** City Hall tax model data (community reference; NOT yet wired into the engine). */
export const CITY_TAX_MODEL = {
  happinessToTaxRate: [
    { minHappiness: 0, maxHappiness: 9, rateDecimal: 0 },
    { minHappiness: 10, maxHappiness: 19, rateDecimal: 0.01 },
    { minHappiness: 20, maxHappiness: 29, rateDecimal: 0.02 },
    { minHappiness: 30, maxHappiness: 39, rateDecimal: 0.03 },
    { minHappiness: 40, maxHappiness: 49, rateDecimal: 0.04 },
    { minHappiness: 50, maxHappiness: 59, rateDecimal: 0.06 },
    { minHappiness: 60, maxHappiness: 69, rateDecimal: 0.08 },
    { minHappiness: 70, maxHappiness: 79, rateDecimal: 0.1 },
    { minHappiness: 80, maxHappiness: 89, rateDecimal: 0.14 },
    { minHappiness: 90, maxHappiness: 100, rateDecimal: 0.2 },
  ],
  populationFormula: [
    { minPopulation: 0, maxPopulation: 5000, baseConstant: 5995, perResidentCoefficient: 1.68 },
    { minPopulation: 5001, maxPopulation: 50000, baseConstant: 10665, perResidentCoefficient: 0.7465 },
    { minPopulation: 50001, maxPopulation: 100000, baseConstant: 35740, perResidentCoefficient: 0.2432 },
    { minPopulation: 100001, maxPopulation: 500000, baseConstant: 51000, perResidentCoefficient: 0.09 },
    { minPopulation: 500001, maxPopulation: null, baseConstant: 84000, perResidentCoefficient: 0.024 },
  ],
  provenance: "community_reference_unverified" as SupplyProvenance,
  warning:
    "City-level happiness-bracket x piecewise-population formula. Incompatible with per-resident-per-hour zone tax; the accumulation window is unstated and must be validated in-game before wiring.",
}

// ---------------------------------------------------------------------------
// Supplemental regional pack (data_claude/buildit-supplemental-2026-11-30)
//
// Second independent community reconstruction of the five regional factories,
// shops and their 15 commercial recipes (sources.csv: COMMUNITY_REGIONAL_*).
// Per the pack's DEVIN_HANDOFF rules: values are recorded as
// community_reference, conflicts stay unresolved, and a reviewed alias map
// connects the pack's display names/ids to the runtime ids — ids are never
// derived mechanically and saves keep the existing ids.
// ---------------------------------------------------------------------------

export const REGIONAL_SUPPLEMENTAL_PACK = {
  retrieved: "2026-11-30",
  confidence: "community_reference" as const,
  sourceIds: [
    "COMMUNITY_REGIONAL_FACTORIES",
    "COMMUNITY_REGIONAL_SHOPS",
    "COMMUNITY_REGIONS",
    "REGP_*",
  ],
} as const

/** One reviewed mapping from a supplemental-pack name/id to a runtime id. */
export interface RegionalPackAlias {
  /** Pack `building_id` or display `item_name`. */
  packId: string
  packName: string
  /** Runtime catalogue id (FACTORY_BUILDINGS / COMMERCIAL_BUILDINGS / recipe id). */
  runtimeId: string
  /** `OFFICIAL_REGIONS.commercialGoods` id when it differs from the runtime id. */
  regionsCatalogueId?: string
  note?: string
}

/**
 * Reviewed name/id mappings. Only entries whose pack and runtime names differ
 * are listed; identical ids (eco_shop, silk_store, …) need no alias.
 */
export const REGIONAL_PACK_ALIASES: readonly RegionalPackAlias[] = [
  { packId: "car_parts", packName: "Car Parts", runtimeId: "car_parts_store", note: "Pack drops the 'Store' suffix." },
  { packId: "fish_marketplace", packName: "Fish Marketplace", runtimeId: "fish_market", note: "Pack uses 'Marketplace'; runtime id keeps 'market'." },
  { packId: "Ecological Shoes", packName: "Ecological Shoes", runtimeId: "eco_shoes", regionsCatalogueId: "ecological_shoes" },
  { packId: "String", packName: "String", runtimeId: "thread", regionsCatalogueId: "string", note: "Two community sources name the silk product differently; runtime keeps 'thread'." },
]

/**
 * Per-star shop times reported by the supplemental pack, in minutes:
 * [base, 1-star, 2-star, 3-star]; null = the pack left the cell empty. These
 * corroborate the fractional 10%/15%/20% reduction model in
 * `STAR_PRODUCTION_TIME_REDUCTION` (e.g. reusable_bag 20→18/17/16) but are
 * kept as absolute reference values, not wired into the engine.
 */
export const REGIONAL_RECIPE_STAR_TIMES_MINUTES: Readonly<Record<string, readonly (number | null)[]>> = {
  reusable_bag: [20, 18, 17, 16],
  eco_shoes: [120, 108, 102, 96],
  yoga_mat: [240, 216, 204, 192],
  motor_oil: [20, 18, 17, 16],
  car_tire: [120, 108, 102, 96],
  engine: [240, 216, 204, 192],
  thread: [20, 18, 17, 16],
  fan: [150, 135, 129, 120],
  robe: [240, 216, 204, 192],
  coconut_oil: [20, 18, 17, 16],
  face_cream: [90, null, null, 72],
  tropical_drink: [250, null, null, 200],
  canned_fish: [20, 18, 17, 16],
  fish_soup: [120, 108, 102, 96],
  salmon_sandwich: [180, 162, 153, 144],
}

/** A field where the supplemental pack disagrees with (or fails to confirm) the runtime value. */
export interface SupplyDataConflict {
  /** Dotted subject, e.g. "recipe:face_cream.inputs.chemicals". */
  subject: string
  runtimeValue: string
  supplementalValue: string
  /** "unresolved" blocks promotion; "noted" is a minor discrepancy kept for review. */
  status: "unresolved" | "noted"
  note?: string
}

/**
 * Conflicts between the runtime catalogue and the 2026-11-30 supplemental
 * pack. Unresolved rows must not silently pick a side; `noted` rows keep the
 * runtime value with the discrepancy recorded for in-game capture.
 */
export const SUPPLEMENTAL_DATA_CONFLICTS: readonly SupplyDataConflict[] = [
  {
    subject: "factory:mulberry_grove.pollutionArea",
    runtimeValue: "6x6",
    supplementalValue: "4x4",
    status: "unresolved",
    note: "Pollution footprint not consumed at runtime yet; kept at 6x6 pending captures.",
  },
  {
    subject: "recipe:face_cream.durationSeconds",
    runtimeValue: "7200 (120 min)",
    supplementalValue: "5400 (90 min)",
    status: "unresolved",
    note: "Row already flagged source_anomaly_review_required; stays out of runtime recipes.",
  },
  {
    subject: "recipe:face_cream.inputs.chemicals",
    runtimeValue: "1",
    supplementalValue: "2",
    status: "unresolved",
  },
  {
    subject: "recipe:face_cream.maxTradeDepotPricePerUnit",
    runtimeValue: "null",
    supplementalValue: "850",
    status: "unresolved",
    note: "Pack lists default listing blank / max 850; prior sources reported an anomalous 712/950 pair.",
  },
  {
    subject: "recipe:tropical_drink.durationSeconds",
    runtimeValue: "14400 (240 min)",
    supplementalValue: "15000 (250 min)",
    status: "noted",
    note: "Minor 10-minute disagreement between community tables; 240 kept, recorded for captures.",
  },
  {
    subject: "recipe:car_tire.maxTradeDepotPricePerUnit",
    runtimeValue: "null",
    supplementalValue: "950 (pack: default listing 712, max 950)",
    status: "unresolved",
    note: "Pack reinterprets 712 as the default listing price rather than a max; conflict stands.",
  },
  {
    subject: "recipe:fish_soup.maxTradeDepotPricePerUnit",
    runtimeValue: "1100",
    supplementalValue: "400 (pack: default 300, max 400)",
    status: "unresolved",
    note: "Second community source corroborates the Fandom 400 side (now 2-vs-1); price stays conflicted.",
  },
  {
    subject: "recipe:yoga_mat.inputs.home_textile",
    runtimeValue: "home_textiles: 2",
    supplementalValue: "home_textile: 2",
    status: "noted",
    note: "Pack writes the ingredient singular; runtime id is the plural recipe output 'home_textiles'.",
  },
  {
    subject: "recipe:fan.starTimes[1]",
    runtimeValue: "-15% model → ~127.5 min",
    supplementalValue: "129 min",
    status: "noted",
    note: "Pack's absolute per-star times mostly match the 10/15/20% model; this cell is ~14% off — approximation pending captures.",
  },
]
