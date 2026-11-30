import { describe, expect, it } from "vitest"
import { createInitialCity } from "./engine"
import {
  OFFICIAL_REGIONS,
  RETIRED_REGION_MAP,
  applyCandidateCatalogue,
  currentCatalogue,
  migrateRegion,
  purchaseRegionalGood,
  regionGateMet,
  unmappedRegionIds,
  validateCatalogue,
} from "./regions"

// Validates: Requirements 2.1, 2.2, 2.4, 2.5, 2.6, 2.9, 2.10
const NOW = 1_700_000_000_000
const [gv, cc, lc, ff, si] = OFFICIAL_REGIONS

describe("Official_Regions", () => {
  it("defines five regions in order", () => {
    expect(OFFICIAL_REGIONS.map((r) => [r.order, r.name])).toEqual([
      [1, "Green Valley"],
      [2, "Cactus Canyon"],
      [3, "Limestone Cliffs"],
      [4, "Frosty Fjords"],
      [5, "Sunny Isles"],
    ])
  })

  it("uses >= for the capital level and population gates", () => {
    expect(regionGateMet(gv, 24, 0)).toBe(false)
    expect(regionGateMet(gv, 25, 0)).toBe(true)
    for (const [r, t] of [[cc, 15_000], [lc, 250_000], [ff, 1_000_000], [si, 10_000_000]] as const) {
      expect(regionGateMet(r, 99, t - 1)).toBe(false)
      expect(regionGateMet(r, 0, t)).toBe(true)
    }
  })
})

describe("migrateRegion", () => {
  it("remaps once and keeps other data", () => {
    const city = { ...createInitialCity("m", NOW), satelliteTheme: "desert" }
    const first = migrateRegion(city, NOW)
    expect(first.city.satelliteTheme).toBe("cactus_canyon")
    expect(first.changeLogEntry).toEqual({ previousRegionId: "desert", mappedRegionId: "cactus_canyon" })
    expect({ ...first.city, satelliteTheme: "desert", regionMigratedAt: undefined }).toEqual({ ...city, regionMigratedAt: undefined })
    expect(migrateRegion(first.city, NOW + 1).changeLogEntry).toBeUndefined()
  })

  it("remaps legacy regionalCurrency and regionTimeSettings keys, summing balances", () => {
    const city = { ...createInitialCity("m", NOW), regionalCurrency: { forest: 5, green_valley: 2, tech: 7 }, regionTimeSettings: { industrial: 3, capital: 1 } }
    const r = migrateRegion(city, NOW)
    expect(r.city.regionalCurrency).toEqual({ green_valley: 7, tech: 7 })
    expect(r.city.regionTimeSettings).toEqual({ limestone_cliffs: 3, capital: 1 })
    expect(r.city.regionMigratedAt).toBe(NOW)
    expect(unmappedRegionIds(r.city)).toEqual(["tech"])
  })
  it("leaves a city in an unmapped retired region unchanged", () => {
    expect(RETIRED_REGION_MAP.tech).toBeNull()
    const city = { ...createInitialCity("t", NOW), satelliteTheme: "tech" }
    const r = migrateRegion(city, NOW)
    expect(r.city).toBe(city)
    expect(r.changeLogEntry).toBeUndefined()
  })
})

describe("validateCatalogue", () => {
  it("accepts the shipped catalogue", () => {
    expect(validateCatalogue(OFFICIAL_REGIONS).ok).toBe(true)
  })

  it("rejects an unsourced building, names it and keeps the previous catalogue", () => {
    const { eco_shop: _drop, ...sources } = gv.sources
    const bad = [{ ...gv, sources }, ...OFFICIAL_REGIONS.slice(1)]
    const result = applyCandidateCatalogue(bad)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error).toMatchObject({ regionId: "green_valley", itemId: "eco_shop", kind: "building" })
    expect(currentCatalogue()).toBe(OFFICIAL_REGIONS)
  })

  it("rejects an unsourced good", () => {
    const bad = [{ ...cc, regionalGoods: [...cc.regionalGoods, { id: "mystery", currencyId: cc.currency.id, price: 1 }] }]
    const result = validateCatalogue(bad)
    expect(!result.ok && result.error).toMatchObject({ regionId: "cactus_canyon", itemId: "mystery", kind: "good" })
  })
})

describe("purchaseRegionalGood", () => {
  const withCurrency = (n: number) => ({ ...createInitialCity("p", NOW), regionalCurrency: { green_valley: n } })

  it("debits and grants in one step", () => {
    const price = gv.regionalGoods[0].price ?? 0
    const r = purchaseRegionalGood(withCurrency(price * 2), "green_valley", "recycled_fabric", 2)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.state.regionalCurrency?.green_valley).toBe(0)
    expect((r.state.inventory as Record<string, number>).recycled_fabric).toBe(2)
  })

  it("rejects insufficient currency and leaves the city unchanged", () => {
    const city = withCurrency(1)
    const r = purchaseRegionalGood(city, "green_valley", "recycled_fabric", 1)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error.code).toBe("insufficient_funds")
    expect(city.regionalCurrency.green_valley).toBe(1)
  })
})
