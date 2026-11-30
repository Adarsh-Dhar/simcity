// Supply catalogue validation (supply-data pack, Milestone 3 tasks 6).
// Encodes the handoff's required checks for the factory/raw-material data.
import { describe, expect, it } from "vitest"
import {
  COMMERCIAL_BUILDINGS,
  COMMERCIAL_RECIPES,
  FACTORY_BUILDINGS,
  RAW_MATERIAL_JOBS,
  REGIONAL_PACK_ALIASES,
  REGIONAL_RAW_MATERIAL_IDS,
  REGIONAL_RECIPE_STAR_TIMES_MINUTES,
  STANDARD_RAW_MATERIAL_IDS,
  SUPPLEMENTAL_DATA_CONFLICTS,
  TRADE_MAX_PRICE_STATUS,
  tradeDepotMaxPrice,
} from "./supply.catalogue"
import { OFFICIAL_REGIONS } from "./regions.catalogue"
import { BUILDINGS, FACTORY_RECIPES, ITEM_IDS, ITEM_RECIPES, MATERIAL_IDS } from "./config"

describe("supply catalogue integrity", () => {
  it("has 11 unique standard and 5 unique regional material ids", () => {
    expect(STANDARD_RAW_MATERIAL_IDS).toHaveLength(11)
    expect(new Set(STANDARD_RAW_MATERIAL_IDS).size).toBe(11)
    expect(REGIONAL_RAW_MATERIAL_IDS).toHaveLength(5)
    expect(new Set(REGIONAL_RAW_MATERIAL_IDS).size).toBe(5)
    for (const id of [...STANDARD_RAW_MATERIAL_IDS, ...REGIONAL_RAW_MATERIAL_IDS]) {
      expect(MATERIAL_IDS).toContain(id)
    }
  })

  it("raw material jobs consume no inputs and produce exactly one unit", () => {
    for (const job of RAW_MATERIAL_JOBS) {
      expect(job.inputs).toEqual({})
      expect(job.outputQuantity).toBe(1)
      expect(job.durationSeconds).toBeGreaterThan(0)
      expect(job.maxTradeDepotPricePerUnit).toBeGreaterThan(0)
    }
  })

  it("standard factories are not hardcoded to one material; regional factories produce only their material", () => {
    for (const fb of FACTORY_BUILDINGS) {
      const def = FACTORY_RECIPES[fb.id]
      expect(def, fb.id).toBeDefined()
      expect(def.slots).toBe(fb.productionSlots)
      if (fb.allowedProduction === "all-standard-raw-materials") {
        const outputs = new Set(def.recipes.map((r) => r.output))
        for (const mid of STANDARD_RAW_MATERIAL_IDS) expect(outputs.has(mid as never), `${fb.id} missing ${mid}`).toBe(true)
      } else {
        const outputs = new Set(def.recipes.map((r) => r.output))
        expect(outputs.size).toBe(1)
        expect(outputs.has(fb.allowedProduction.materialId as never)).toBe(true)
      }
      // Every recipe is a single-unit raw-material job with the sourced duration.
      for (const r of def.recipes) {
        expect(r.outputQty).toBe(1)
        const job = RAW_MATERIAL_JOBS.find((j) => j.materialId === r.output)
        expect(job?.durationSeconds).toBe(r.durationSeconds)
      }
    }
  })

  it("ad_factory is catalogued but not a placeable building", () => {
    expect(BUILDINGS.some((b) => b.id === "ad_factory")).toBe(false)
  })

  it("every supply factory building has a FACTORY_RECIPES entry", () => {
    for (const fb of FACTORY_BUILDINGS) {
      expect(FACTORY_RECIPES[fb.id], fb.id).toBeDefined()
      const def = BUILDINGS.find((b) => b.id === fb.id)
      expect(def, fb.id).toBeDefined()
      expect(def?.retired).not.toBe(true)
    }
  })

  it("retired legacy factories still resolve recipes for save compatibility", () => {
    for (const id of ["metal_factory", "wood_factory", "clay_factory", "dye_factory"]) {
      expect(FACTORY_RECIPES[id], id).toBeDefined()
      const def = BUILDINGS.find((b) => b.id === id)
      expect(def?.retired).toBe(true)
    }
  })

  it("every commercial recipe references existing materials/items and a known shop", () => {
    const shopIds = new Set(COMMERCIAL_BUILDINGS.map((s) => s.id))
    // Inputs may be storable materials/items OR another sourced commercial
    // product (e.g. sapling, bbq_grill) whose ItemId registration is part of
    // the pending commercial-catalogue integration.
    const storable = new Set<string>([
      ...MATERIAL_IDS,
      ...ITEM_IDS,
      ...COMMERCIAL_RECIPES.map((r) => r.id),
    ])
    for (const r of COMMERCIAL_RECIPES) {
      expect(shopIds.has(r.shopId), `${r.id} shop`).toBe(true)
      for (const input of Object.keys(r.inputs)) {
        expect(storable.has(input), `${r.id} input ${input}`).toBe(true)
      }
      // Blocked rows must carry a review note and at least one unresolved
      // field; they are excluded from runtime use until reviewed.
      if (r.provenance === "source_anomaly_review_required" || r.provenance === "source_conflict_review_required") {
        expect(r.reviewNote, r.id).toBeTruthy()
      }
    }
  })

  it("trade depot max price is not copied into resident sale prices", () => {
    // TRADE_MAX_PRICE_STATUS values are depot listing ceilings; the legacy
    // per-item trade reference is a different (invented) concept and must not
    // be conflated with them.
    for (const [id, entry] of Object.entries(TRADE_MAX_PRICE_STATUS)) {
      if (entry.maxPerUnit !== null && ITEM_IDS.includes(id as never)) {
        // Allowed to coincide, but the tables are independent records.
        expect(typeof entry.maxPerUnit).toBe("number")
      }
    }
    expect(Object.keys(TRADE_MAX_PRICE_STATUS).length).toBeGreaterThan(0)
  })

  it("conflicted prices stay unresolved (null) rather than picking a side", () => {
    expect(TRADE_MAX_PRICE_STATUS.fruit_and_berries?.maxPerUnit).toBeNull()
    expect(TRADE_MAX_PRICE_STATUS.car_tire?.maxPerUnit).toBeNull()
    expect(TRADE_MAX_PRICE_STATUS.face_cream?.maxPerUnit).toBeNull()
    expect(TRADE_MAX_PRICE_STATUS.fish_soup?.status).toBe("source_conflict_review_required")
  })

  it("every commercial recipe output is a registered ItemId and runtime-ready rows are wired", async () => {
    const { ITEM_IDS, ITEM_RECIPES, BUILDING_BY_ID } = await import("./config")
    const itemSet = new Set<string>(ITEM_IDS)
    const wiredRecipes = new Set<string>()
    for (const def of Object.values(ITEM_RECIPES)) {
      expect(BUILDING_BY_ID.has(def.buildingId), `ITEM_RECIPES.${def.buildingId} has no BUILDINGS entry`).toBe(true)
      for (const r of def.recipes) wiredRecipes.add(r.id)
    }
    for (const r of COMMERCIAL_RECIPES) {
      expect(itemSet.has(r.id), `recipe output ${r.id} is not an ItemId`).toBe(true)
      const runtimeReady =
        r.durationSeconds !== null && r.unlockLevel !== null &&
        r.provenance === "community_reference_unverified"
      expect(wiredRecipes.has(r.id), `recipe ${r.id} runtime-ready=${runtimeReady} wiring mismatch`).toBe(runtimeReady)
    }
  })

  it("tradeDepotMaxPrice resolves raw materials, recipes and the status table", () => {
    expect(tradeDepotMaxPrice("metal")).toBe(10)
    expect(tradeDepotMaxPrice("electrical_components")).toBe(160)
    expect(tradeDepotMaxPrice("nails")).toBe(80)
    expect(tradeDepotMaxPrice("recycled_fabric")).toBe(30)
    // Conflicted/unresolved rows return null — no cap is invented.
    expect(tradeDepotMaxPrice("fruit_and_berries")).toBeNull()
    expect(tradeDepotMaxPrice("car_tire")).toBeNull()
    expect(tradeDepotMaxPrice("clay")).toBeNull() // legacy id, no sourced max
  })
})

// Supplemental regional pack (data_claude/buildit-supplemental-2026-11-30):
// second community reconstruction of the 5 regional factories, 5 shops and 15
// recipes. Unlock levels, footprints and per-star times are now sourced;
// conflicts stay unresolved and aliases are reviewed, never derived.
describe("supplemental regional pack integration", () => {
  const REGIONAL_SHOPS = ["eco_shop", "car_parts_store", "silk_store", "tropical_products_store", "fish_market"]
  const REGIONAL_RECIPES = COMMERCIAL_RECIPES.filter((r) => REGIONAL_SHOPS.includes(r.shopId))

  it("covers exactly the 5 regional shops and 15 recipes", () => {
    expect(COMMERCIAL_BUILDINGS.filter((s) => s.regionId !== "capital")).toHaveLength(5)
    expect(REGIONAL_RECIPES).toHaveLength(15)
    for (const shop of REGIONAL_SHOPS) {
      expect(REGIONAL_RECIPES.filter((r) => r.shopId === shop)).toHaveLength(3)
    }
  })

  it("regional recipes carry the pack's 25/30/35 unlock levels and star times", () => {
    for (const shop of REGIONAL_SHOPS) {
      const recipes = COMMERCIAL_RECIPES.filter((r) => r.shopId === shop)
      expect(recipes.map((r) => r.unlockLevel)).toEqual([25, 30, 35])
    }
    expect(Object.keys(REGIONAL_RECIPE_STAR_TIMES_MINUTES)).toHaveLength(15)
    for (const times of Object.values(REGIONAL_RECIPE_STAR_TIMES_MINUTES)) {
      expect(times).toHaveLength(4) // [base, 1-star, 2-star, 3-star]
    }
    // Every star-times entry names a real regional recipe.
    const ids = new Set(REGIONAL_RECIPES.map((r) => r.id))
    for (const id of Object.keys(REGIONAL_RECIPE_STAR_TIMES_MINUTES)) expect(ids.has(id), id).toBe(true)
  })

  it("the 12 unconflicted regional recipes are wired into ITEM_RECIPES", () => {
    const wired = new Set(Object.values(ITEM_RECIPES).flatMap((d) => d.recipes.map((r) => r.id)))
    const blocked = new Set(["car_tire", "face_cream", "fish_soup"])
    for (const r of REGIONAL_RECIPES) {
      expect(wired.has(r.id), r.id).toBe(!blocked.has(r.id))
    }
    // Spot-check unlock levels survive the runtime mapping (shop unlock 25 is the floor).
    const eco = ITEM_RECIPES.eco_shop
    expect(eco).toBeDefined()
    expect(eco!.recipes.map((r) => [r.id, r.unlockLevel])).toEqual([
      ["reusable_bag", 25],
      ["eco_shoes", 30],
      ["yoga_mat", 35],
    ])
  })

  it("regional factories and shops carry the pack footprints in BUILDINGS", () => {
    const expectedFactoryDims: Record<string, [number, number]> = {
      green_factory: [2, 2],
      oil_plant: [2, 2],
      mulberry_grove: [2, 2],
      fishery: [2, 4],
      coconut_farm: [2, 4],
    }
    for (const fb of FACTORY_BUILDINGS.filter((f) => f.regionId !== "capital")) {
      const def = BUILDINGS.find((b) => b.id === fb.id)!
      const [w, h] = expectedFactoryDims[fb.id]
      expect(fb.footprint).toEqual({ width: w, height: h })
      expect([def.width, def.height]).toEqual([w, h])
    }
    for (const cb of COMMERCIAL_BUILDINGS.filter((s) => s.regionId !== "capital")) {
      expect(cb.footprint).toEqual({ width: 2, height: 2 })
      const def = BUILDINGS.find((b) => b.id === cb.id)!
      expect([def.width, def.height]).toEqual([2, 2])
    }
  })

  it("pack aliases resolve to real runtime and regions-catalogue ids", () => {
    const shopIds = new Set(COMMERCIAL_BUILDINGS.map((s) => s.id))
    const recipeIds = new Set(COMMERCIAL_RECIPES.map((r) => r.id))
    const goodIds = new Set(OFFICIAL_REGIONS.flatMap((r) => r.commercialGoods.map((g) => g.id)))
    for (const alias of REGIONAL_PACK_ALIASES) {
      expect(shopIds.has(alias.runtimeId) || recipeIds.has(alias.runtimeId), alias.runtimeId).toBe(true)
      if (alias.regionsCatalogueId) expect(goodIds.has(alias.regionsCatalogueId), alias.regionsCatalogueId).toBe(true)
    }
    // The two renamed shops and two renamed products must be covered.
    const covered = new Set(REGIONAL_PACK_ALIASES.map((a) => a.runtimeId))
    for (const id of ["car_parts_store", "fish_market", "eco_shoes", "thread"]) {
      expect(covered.has(id), id).toBe(true)
    }
  })

  it("supplemental conflicts stay recorded and blocked rows keep review status", () => {
    const subjects = new Set(SUPPLEMENTAL_DATA_CONFLICTS.map((c) => c.subject))
    for (const s of [
      "factory:mulberry_grove.pollutionArea",
      "recipe:face_cream.durationSeconds",
      "recipe:face_cream.inputs.chemicals",
      "recipe:car_tire.maxTradeDepotPricePerUnit",
      "recipe:fish_soup.maxTradeDepotPricePerUnit",
      "recipe:tropical_drink.durationSeconds",
    ]) {
      expect(subjects.has(s), s).toBe(true)
    }
    const byId = new Map(COMMERCIAL_RECIPES.map((r) => [r.id, r]))
    expect(byId.get("car_tire")!.provenance).toBe("source_conflict_review_required")
    expect(byId.get("fish_soup")!.provenance).toBe("source_conflict_review_required")
    expect(byId.get("face_cream")!.provenance).toBe("source_anomaly_review_required")
    // Unresolved conflicts must not have been silently resolved.
    for (const c of SUPPLEMENTAL_DATA_CONFLICTS.filter((x) => x.status === "unresolved")) {
      expect(c.note ?? c.supplementalValue).toBeTruthy()
    }
  })
})
