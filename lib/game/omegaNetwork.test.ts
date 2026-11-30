import { describe, expect, it } from "vitest"
import { aggregateOmegaNetwork, cityHasOmegaBuildings, summarizeOmegaCity, type OmegaNetworkCityInput } from "./omegaNetwork"
import type { Building, CityState } from "./types"
import { freshCity } from "./test-utils"

function mk(type: string, id: string, level = 1): Building {
  return { id, type, x: 0, y: 0, rotation: 0, level, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [] } as Building
}

function cityWith(buildings: Building[], omega?: CityState["omega"]): CityState {
  const city = freshCity()
  return { ...city, buildings: [...city.buildings, ...buildings], ...(omega ? { omega } : {}) }
}

const OMEGA: NonNullable<CityState["omega"]> = {
  buildings: {},
  neoSimoleons: 0,
  neoBankAccrual: 0,
  skyBridges: [],
  drones: [],
  research: { robopet: 2, jet_pack: 1, omega_item_2: 3 },
  components: { omega_material_1: 4 },
}

describe("omegaNetwork aggregate (Update 83)", () => {
  it("summarizes one city's OMEGA footprint", () => {
    const state = cityWith([mk("omega_pod", "p1", 3), mk("omega_spire", "p2", 5), mk("omega_lab", "l1"), mk("house", "h1")], {
      ...OMEGA,
      buildings: { p1: { level: 3 }, p2: { level: 5 } },
      neoSimoleons: 1200,
    })
    const s = summarizeOmegaCity({ id: "c1", kind: "capital", theme: null, state })
    expect(s.residences).toBe(2)
    expect(s.residenceLevels).toBe(8)
    expect(s.labs).toBe(1)
    expect(s.researchCenters).toBe(0)
    expect(s.researchItems).toEqual({ robopet: 2, jet_pack: 1, omega_item_2: 3 })
    expect(s.components).toEqual({ omega_material_1: 4 })
    expect(s.neoSimoleons).toBe(1200)
  })

  it("uses the omega registry level over the building level", () => {
    const state = cityWith([mk("omega_loft", "p1", 1)], {
      ...OMEGA,
      buildings: { p1: { level: 6 } },
    })
    expect(summarizeOmegaCity({ id: "c1", kind: "capital", theme: null, state }).residenceLevels).toBe(6)
  })

  it("aggregates residences, items and NeoSimoleons across capital and regions", () => {
    const capital: OmegaNetworkCityInput = {
      id: "cap",
      kind: "capital",
      theme: null,
      state: cityWith([mk("omega_pod", "p1", 2)], { ...OMEGA, buildings: { p1: { level: 2 } }, neoSimoleons: 100, research: { robopet: 1 } }),
    }
    const region: OmegaNetworkCityInput = {
      id: "sat",
      kind: "region",
      theme: "frosty_fjords",
      state: cityWith([mk("omega_spire", "p2", 4), mk("omega_lab", "l1")], { ...OMEGA, buildings: { p2: { level: 4 } }, neoSimoleons: 50, research: { robopet: 2, jet_pack: 1 } }),
    }
    const v = aggregateOmegaNetwork([capital, region])
    expect(v.cities).toHaveLength(2)
    expect(v.totals.cities).toBe(2)
    expect(v.totals.residences).toBe(2)
    expect(v.totals.residenceLevels).toBe(6)
    expect(v.totals.labs).toBe(1)
    expect(v.totals.researchItems).toEqual({ robopet: 3, jet_pack: 1 })
    expect(v.totals.components).toEqual({ omega_material_1: 8 })
    expect(v.totals.neoSimoleons).toBe(150)
    // Update 83 formulas are unpublished: derived values stay null.
    expect(v.neoSimoleonGenerationPerHour).toBeNull()
    expect(v.capitalCanisterProbabilityBonus).toBeNull()
  })

  it("handles cities with no OMEGA state", () => {
    const v = aggregateOmegaNetwork([{ id: "c", kind: "capital", theme: null, state: freshCity() }])
    expect(v.totals.residences).toBe(0)
    expect(v.totals.neoSimoleons).toBe(0)
    expect(v.cities[0].researchItems).toEqual({})
    expect(cityHasOmegaBuildings(freshCity())).toBe(false)
  })
})
