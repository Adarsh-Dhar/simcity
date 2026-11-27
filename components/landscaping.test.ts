import { describe, expect, it } from "vitest"
import {
  FESTIVAL_ELEMENTS, LANDSCAPE_REGION_IDS, LOW_POWER_PROFILE, PARK_MODELS, STANDARD_PROFILE, TERRAIN_MATERIALS, TREE_SIZES,
  WATER_CYCLE_SECONDS, parkHasRoles, profileForQuality, resolveFestivalElement, resolveParkModel, resolveTerrain, resolveTreeSpecies,
  shoreTiles, shorelineBlend, terrainForProfile, treeHeight, treeParts, treeSpeciesForRegion, visibleTrees, waterFlowPhase, STANDARD_WATER,
  type TreePlacement,
} from "./landscaping"

describe("trees (Req 21.1)", () => {
  it("has 3+ species per region with 3 variants differing by 20%+", () => {
    expect(LANDSCAPE_REGION_IDS).toHaveLength(5)
    for (const id of LANDSCAPE_REGION_IDS) {
      const species = treeSpeciesForRegion(id)
      expect(species.length).toBeGreaterThanOrEqual(3)
      for (const s of species) {
        const hs = TREE_SIZES.map((z) => treeHeight(s, z))
        expect(new Set(hs).size).toBe(3)
        expect(Math.max(...hs) / Math.min(...hs)).toBeGreaterThanOrEqual(1.2)
        expect(treeParts(s, "medium").length).toBeGreaterThan(0)
      }
    }
  })
  it("falls back to a placeholder for unknown species", () => {
    const r = resolveTreeSpecies("nope")
    expect(r.placeholder).toBe(true)
    expect(r.missingId).toBe("nope")
    expect(resolveTreeSpecies("gv_oak").placeholder).toBe(false)
  })
})

describe("parks and plazas (Req 21.2)", () => {
  it("has 2 parks and 2 plazas each with path, planting and furniture", () => {
    expect(PARK_MODELS.filter((m) => m.kind === "park").length).toBeGreaterThanOrEqual(2)
    expect(PARK_MODELS.filter((m) => m.kind === "plaza").length).toBeGreaterThanOrEqual(2)
    for (const m of PARK_MODELS) expect(parkHasRoles(m)).toBe(true)
  })
  it("uses a placeholder for unknown models", () => {
    expect(resolveParkModel("zzz").placeholder).toBe(true)
  })
})

describe("water (Req 21.3)", () => {
  it("cycles within 10 seconds and repeats", () => {
    expect(WATER_CYCLE_SECONDS).toBeLessThanOrEqual(10)
    expect(waterFlowPhase(1.5)).toBeCloseTo(waterFlowPhase(1.5 + WATER_CYCLE_SECONDS))
    expect(waterFlowPhase(3, true)).toBe(0)
  })
  it("blends from land to water across at least one tile", () => {
    expect(shorelineBlend(0)).toBe(1)
    expect(shorelineBlend(1)).toBe(0)
    expect(shorelineBlend(0.5)).toBeCloseTo(0.5)
  })
  it("finds land tiles adjacent to water", () => {
    const tiles = shoreTiles(new Set(["1,1"]), 3, 3)
    expect(tiles.map((t) => `${t.x},${t.z}`).sort()).toEqual(["0,1", "1,0", "1,2", "2,1"])
  })
  it("shades water differently from land", () => {
    expect(STANDARD_WATER.waterRoughness).not.toBe(STANDARD_WATER.landRoughness)
    expect(STANDARD_WATER.waterColor).not.toBe(STANDARD_WATER.landColor)
  })
})

describe("terrain (Req 21.4)", () => {
  it("gives every region a distinct base ground", () => {
    expect(TERRAIN_MATERIALS.map((m) => m.regionId).sort()).toEqual([...LANDSCAPE_REGION_IDS].sort())
    expect(new Set(TERRAIN_MATERIALS.map((m) => m.ground)).size).toBe(TERRAIN_MATERIALS.length)
  })
  it("uses a placeholder for unknown regions", () => {
    expect(resolveTerrain("atlantis").placeholder).toBe(true)
  })
})

describe("Festival of Lights (Req 21.5)", () => {
  it("includes the canal and the shore", () => {
    const ids = FESTIVAL_ELEMENTS.map((e) => e.id)
    expect(ids).toContain("festival_canal")
    expect(ids).toContain("festival_shore")
    expect(resolveFestivalElement("x").placeholder).toBe(true)
  })
})

describe("low-power profile (Req 21.6)", () => {
  const trees: TreePlacement[] = Array.from({ length: 20 }, (_, i) => ({ id: `t${i}`, x: i, z: i % 4, speciesId: "gv_oak", size: "medium" }))
  it("selects the profile from the quality level", () => {
    expect(profileForQuality(0)).toBe(STANDARD_PROFILE)
    expect(profileForQuality(3)).toBe(LOW_POWER_PROFILE)
  })
  it("draws fewer trees but never moves them", () => {
    const std = visibleTrees(trees, STANDARD_PROFILE)
    const low = visibleTrees(trees, LOW_POWER_PROFILE)
    expect(std).toEqual(trees)
    expect(low.length).toBeLessThan(std.length)
    for (const t of low) expect(trees.find((o) => o.id === t.id)).toEqual(t)
  })
  it("reduces water effects and terrain detail", () => {
    expect(LOW_POWER_PROFILE.water.reflections).toBe(false)
    const t = terrainForProfile("green_valley", LOW_POWER_PROFILE)
    expect(t.material.detailLayer).toBe(false)
    expect(t.material.ground).toBe(resolveTerrain("green_valley").material.ground)
  })
})
