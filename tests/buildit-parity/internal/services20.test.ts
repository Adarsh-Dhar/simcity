import { describe, expect, it } from "vitest"
import { BUILDING_BY_ID } from "@/lib/game/config"
import { computeCoverage, providerCapacityAtLevel, zoneNetDemand, zoneServiceDemandUnits } from "@/lib/game/coverage"
import { serviceCapacityAtLevel, serviceLevelDataFor, serviceMaxLevel, SERVICE_LEVELS_BY_ID } from "@/lib/game/serviceLevels.catalogue"
import { AREA_SERVICE_BUILDINGS, ALL_AREA_SERVICE_BUILDINGS, ANNOUNCED_AREA_SERVICE_BUILDINGS } from "@/lib/game/areaServices.catalogue"
import { RESIDENTIAL_DEFINITIONS, RESIDENTIAL_DEMAND_PROFILES, residentialMaxPopulation, residentialServiceDemandUnits } from "@/lib/game/residential.catalogue"
import { FORMULA_AUDIT } from "@/lib/game/formulaProvenance"
import { mk, zone } from "../lib/fixtures"

describe("service capacity by level", () => {
  it("every ladder building resolves level-1 capacity through providerCapacityAtLevel", () => {
    for (const data of Object.values(SERVICE_LEVELS_BY_ID)) {
      const def = BUILDING_BY_ID.get(data.buildingId)
      expect(def, `${data.buildingId} BUILDINGS def`).toBeDefined()
      const kinds: string[] = []
      if (def!.provides?.power !== undefined) kinds.push("power")
      if (def!.provides?.water !== undefined) kinds.push("water")
      if (def!.service?.kind) kinds.push(def!.service.kind)
      expect(kinds.length, `${data.buildingId} provides something`).toBeGreaterThan(0)
      const b = mk(`p-${data.buildingId}`, data.buildingId, 0, 0, { level: 1 })
      for (const kind of kinds) {
        const cap = providerCapacityAtLevel(b, def!, kind as never)
        // capacity networks and area nets both resolve through the level ladder
        expect(cap, `${data.buildingId} ${kind}`).toBe(serviceCapacityAtLevel(data.buildingId, 1) ?? cap)
      }
    }
  })

  it("capacity resolves exact chart levels and out-of-range clamps bounded, never unlimited", () => {
    // wind_turbine: full community chart sequence 6 -> 12 -> 20
    expect(serviceCapacityAtLevel("wind_turbine", 1)).toBe(6)
    expect(serviceCapacityAtLevel("wind_turbine", 2)).toBe(12)
    expect(serviceCapacityAtLevel("wind_turbine", 3)).toBe(20)
    // Levels beyond the published range clamp to the nearest anchor — bounded,
    // never unlimited. Unpublished in-range levels (EA-announced area-service
    // extensions) return null. Unknown buildings return null.
    expect(serviceCapacityAtLevel("wind_turbine", 99)).toBe(20)
    expect(serviceCapacityAtLevel("nonexistent", 1)).toBeNull()
    const def = BUILDING_BY_ID.get("wind_turbine")!
    const b = mk("w", "wind_turbine", 0, 0, { level: 99 })
    expect(providerCapacityAtLevel(b, def, "power")).toBe(20)
  })

  it("max levels are community_reference values", () => {
    expect(serviceMaxLevel("wind_turbine")).toBe(3)
    expect(serviceMaxLevel("power_plant")).toBe(3)
    expect(serviceMaxLevel("septic_tank")).toBe(5)
    expect(serviceLevelDataFor("city_hall")).toBeUndefined()
  })
})

describe("coverage uses provider level", () => {
  it("a level-1 turbine reports less pooled capacity than a level-3 turbine", () => {
    const city = (level: number) => [
      mk("w", "wind_turbine", 0, 0, { level }),
      mk("r0", "street", 2, 0), mk("r1", "street", 2, 2),
      zone("z1", 4, 0),
    ]
    const low = computeCoverage(city(1))
    const high = computeCoverage(city(3))
    expect(low.load["w"].capacity).toBe(6)
    expect(high.load["w"].capacity).toBe(20)
  })

  it("zone demand uses per-stage residential demand units", () => {
    const z = zone("z1", 0, 0, "residential_zone", { evolutionStage: 0 })
    const d = BUILDING_BY_ID.get("residential_zone")!
    // low demand class -> 1 unit until per-stage chart values are captured
    expect(zoneServiceDemandUnits(z)).toBe(residentialServiceDemandUnits("residential_zone", 0))
    expect(zoneNetDemand(z, d, "power")).toBeGreaterThanOrEqual(1)
  })
})

describe("area-service catalogue", () => {
  it("announced Compact/Central buildings are retired placeholders with null numerics", () => {
    expect(ANNOUNCED_AREA_SERVICE_BUILDINGS).toHaveLength(6)
    for (const b of ANNOUNCED_AREA_SERVICE_BUILDINGS) {
      expect(b.footprint).toBeNull()
      expect(b.coverage).toBeNull()
      expect(b.cost).toBeNull()
      expect(b.unlockLevel).toBeNull()
      expect(b.maintenancePerHour).toBeNull()
      expect(b.maxLevel).toBeNull()
      expect(b.levels).toBeNull()
      expect(b.announcedOnly).toBe(true)
      const def = BUILDING_BY_ID.get(b.id)
      expect(def, `${b.buildingId} BUILDINGS row`).toBeDefined()
      expect(def!.retired).toBe(true)
    }
    expect(ALL_AREA_SERVICE_BUILDINGS.length).toBe(AREA_SERVICE_BUILDINGS.length + 6)
  })

  it("existing area-service records carry community_reference provenance", () => {
    for (const b of AREA_SERVICE_BUILDINGS) {
      expect(b.source).toBe("community_reference")
      expect(b.sourceNote).toContain("namu.moe")
    }
  })
})

describe("residential catalogue", () => {
  it("cozy_homes is an independent 4-tier definition, not a residential_zone clone", () => {
    const cozy = RESIDENTIAL_DEFINITIONS["cozy_homes"]
    const rz = RESIDENTIAL_DEFINITIONS["residential_zone"]
    expect(cozy).toBeDefined()
    expect(cozy.stages).toHaveLength(4)
    expect(rz.stages.length).not.toBe(4)
    expect(residentialMaxPopulation("cozy_homes")).toBe(1836) // community_reference
    expect(RESIDENTIAL_DEMAND_PROFILES["cozy_homes"]).toBeDefined()
    // The Services 2.0 chart has no Cozy Homes row (verified 2026-12-07): its
    // demand profile is an unsourced approximation, not community_reference.
    expect(RESIDENTIAL_DEMAND_PROFILES["cozy_homes"].source).toBe("unsourced")
  })

  it("every residential definition has a demand profile keyed by family", () => {
    for (const id of Object.keys(RESIDENTIAL_DEFINITIONS)) {
      const p = RESIDENTIAL_DEMAND_PROFILES[id as keyof typeof RESIDENTIAL_DEMAND_PROFILES]
      expect(p, `${id} demand profile`).toBeDefined()
      expect(p.demandByStage.length).toBe(RESIDENTIAL_DEFINITIONS[id as keyof typeof RESIDENTIAL_DEFINITIONS].stages.length)
    }
  })

  it("demand resolves per-stage chart values, falling back to class units only where unpublished", () => {
    expect(residentialServiceDemandUnits("residential_zone", 0)).toBe(1) // chart T1
    expect(residentialServiceDemandUnits("residential_zone", 5)).toBe(35) // chart T6
    expect(residentialServiceDemandUnits("cozy_homes", 3)).toBe(30) // unsourced approximation (not chart data)
    expect(residentialServiceDemandUnits("omega_zone", 5)).toBe(50) // chart T6
    expect(residentialServiceDemandUnits("nonexistent" as never, 0)).toBe(0)
  })
})

describe("formula provenance audit", () => {
  it("every formula entry names runtime symbols and a parity status", () => {
    expect(FORMULA_AUDIT.length).toBeGreaterThanOrEqual(10)
    for (const f of FORMULA_AUDIT) {
      expect(f.runtime.length).toBeGreaterThan(0)
      expect(["unverified", "community_reference", "ea_official", "measured"]).toContain(f.parityStatus)
    }
  })
})

describe("city hall classification", () => {
  it("city hall provides no power or water", () => {
    const hall = BUILDING_BY_ID.get("city_hall")
    expect(hall).toBeDefined()
    expect(hall!.provides?.power).toBeUndefined()
    expect(hall!.provides?.water).toBeUndefined()
    expect(hall!.service).toBeUndefined()
  })
})
