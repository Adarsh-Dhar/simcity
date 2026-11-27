import { describe, expect, it } from "vitest"
import {
  OFFICIAL_REGIONS,
  RETIRED_REGION_MAP,
  currentCatalogue,
  isRetiredRegion,
  officialRegionById,
  regionGateMet,
  validateCatalogue,
} from "./regions"

// Validates: Requirements 2.1, 2.2, 2.3, 2.5, 2.6
const [gv, cc] = OFFICIAL_REGIONS

describe("region catalogue", () => {
  it("has exactly five regions with unique ids and themes, in order 1..5 (2.1)", () => {
    expect(OFFICIAL_REGIONS).toHaveLength(5)
    expect(OFFICIAL_REGIONS.map((r) => r.order)).toEqual([1, 2, 3, 4, 5])
    expect(new Set(OFFICIAL_REGIONS.map((r) => r.id)).size).toBe(5)
    for (const r of OFFICIAL_REGIONS) {
      expect(r.name).not.toBe("")
      expect(r.theme).not.toBe("")
    }
  })

  it("gates: capital level 25 first, then the four population thresholds (2.2)", () => {
    expect(gv.gate).toEqual({ kind: "capital_level", level: 25 })
    expect(OFFICIAL_REGIONS.slice(1).map((r) => r.gate)).toEqual(
      [15_000, 250_000, 1_000_000, 10_000_000].map((threshold) => ({ kind: "population", threshold })),
    )
    // Population gates ignore the capital level; the capital gate ignores population.
    expect(regionGateMet(cc, 99, 14_999)).toBe(false)
    expect(regionGateMet(gv, 25, 0)).toBe(true)
  })

  it("every region has at least one building, resource and good, each sourced (2.3)", () => {
    for (const r of OFFICIAL_REGIONS) {
      expect(r.buildings.length).toBeGreaterThanOrEqual(1)
      expect(r.resources.length).toBeGreaterThanOrEqual(1)
      expect(r.regionalGoods.length).toBeGreaterThanOrEqual(1)
      for (const g of r.regionalGoods) expect(g.currencyId).toBe(r.currency.id)
      for (const id of [...r.buildings, ...r.resources, ...r.regionalGoods.map((g) => g.id)]) {
        expect(r.sources[id]?.url).toMatch(/^https?:\/\//)
      }
    }
  })

  it("keeps an unmapped retired region resolvable by its old id, not as an official region (2.5)", () => {
    expect(isRetiredRegion("tech")).toBe(true)
    expect(officialRegionById("tech")).toBeUndefined()
    expect(OFFICIAL_REGIONS.some((r) => r.id === "tech")).toBe(false)
    expect(isRetiredRegion("green_valley")).toBe(false)
    expect(isRetiredRegion("toString")).toBe(false)
    // Mapped retired ids are not "retired": they migrate.
    expect(RETIRED_REGION_MAP.desert).toBe("cactus_canyon")
    expect(isRetiredRegion("desert")).toBe(false)
  })

  it("rejects an unsourced resource, naming region and item (2.6)", () => {
    const { crude_oil: _drop, ...sources } = cc.sources
    const result = validateCatalogue([{ ...cc, sources }], OFFICIAL_REGIONS)
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error).toMatchObject({ regionId: "cactus_canyon", itemId: "crude_oil" })
      expect(result.catalogue).toBe(OFFICIAL_REGIONS)
    }
  })

  it("rejects a bad URL or date, and a region with no buildings (2.6)", () => {
    const badUrl = { ...gv, sources: { ...gv.sources, eco_shop: { url: "not a url", retrieved: "2026-01-01" } } }
    const r1 = validateCatalogue([badUrl])
    expect(!r1.ok && r1.error.itemId).toBe("eco_shop")
    const badDate = { ...gv, sources: { ...gv.sources, eco_shop: { url: "https://x.test/a", retrieved: "yesterday" } } }
    expect(validateCatalogue([badDate]).ok).toBe(false)
    const none = validateCatalogue([{ ...gv, buildings: [] }])
    expect(!none.ok && none.error).toMatchObject({ regionId: "green_valley", kind: "building" })
  })

  it("leaves the current catalogue as the shipped one after rejections", () => {
    expect(currentCatalogue()).toBe(OFFICIAL_REGIONS)
  })
})
