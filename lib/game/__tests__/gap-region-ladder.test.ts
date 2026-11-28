// Task 1.7: region ladder unit tests (Requirements 4.1, 4.4, 4.5, 4.12)
import { describe, expect, it } from "vitest"
import { ALL_REGION_DEFS, RETIRED_REGIONS } from "../config"
import { OFFICIAL_REGIONS } from "../regions.catalogue"
import { exchangeRegionalCurrency } from "../store"
import { BASE_TIME, freshCity } from "../test-utils"
import { REGIONAL_EXCHANGE } from "../config"

describe("Region ladder", () => {
  it("lists the five regions in BuildIt order (Req 4.1)", () => {
    expect(OFFICIAL_REGIONS.map((r) => r.id)).toEqual(["green_valley", "cactus_canyon", "limestone_cliffs", "frosty_fjords", "sunny_isles"])
  })

  it("uses the official region names (Req 4.4)", () => {
    expect(OFFICIAL_REGIONS.map((r) => r.name)).toEqual(["Green Valley", "Cactus Canyon", "Limestone Cliffs", "Frosty Fjords", "Sunny Isles"])
    for (const r of OFFICIAL_REGIONS) expect(r.theme.length).toBeGreaterThan(0)
  })

  it("marks only tech as retired and keeps it out of the ladder (Req 4.5)", () => {
    expect(RETIRED_REGIONS.map((r) => r.id)).toEqual(["tech"])
    expect(RETIRED_REGIONS[0].retired).toBe(true)
    expect(OFFICIAL_REGIONS.some((r) => r.id === "tech")).toBe(false)
    for (const r of ALL_REGION_DEFS.filter((d) => OFFICIAL_REGIONS.some((o) => o.id === d.id))) expect(r.retired).toBeFalsy()
  })

  it("ALL_REGION_DEFS holds the five ladder regions then the retired region (Req 4.5)", () => {
    expect(ALL_REGION_DEFS.map((r) => r.id)).toEqual(["green_valley", "cactus_canyon", "limestone_cliffs", "frosty_fjords", "sunny_isles", "tech"])
  })

  it("still exchanges highland_bits for the retired tech region (Req 4.12)", () => {
    expect(RETIRED_REGIONS[0].regionalCurrency.id).toBe("highland_bits")
    const city = { ...freshCity(), regionalCurrency: { tech: 5 } }
    const res = exchangeRegionalCurrency(city, "tech", 3, 0, BASE_TIME)
    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.simoleonsGranted).toBe(3 * REGIONAL_EXCHANGE.simoleonsPerUnit)
      expect(res.state.regionalCurrency?.tech).toBe(2)
    }
  })
})
