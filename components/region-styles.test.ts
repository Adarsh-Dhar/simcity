import { describe, expect, it } from "vitest"
import { OFFICIAL_REGIONS } from "@/lib/game/regions.catalogue"
import { REGION_STYLES, regionMaterialFor, regionOfBuilding, regionStyleFor } from "./region-styles"

describe("region styles", () => {
  it("covers exactly the Official_Regions", () => {
    expect(Object.keys(REGION_STYLES).sort()).toEqual(OFFICIAL_REGIONS.map((r) => r.id).sort())
  })

  it("gives each region at least one material and one part", () => {
    for (const r of OFFICIAL_REGIONS) {
      const s = regionStyleFor(r.id)!
      expect(s.regionId).toBe(r.id)
      expect(s.materials.length).toBeGreaterThanOrEqual(1)
      expect(s.parts.length).toBeGreaterThanOrEqual(1)
    }
  })

  it("uses unique ids and resolves every part material within its region", () => {
    const ids = Object.values(REGION_STYLES).flatMap((s) => [...s.materials.map((m) => m.id), ...s.parts.map((p) => p.id)])
    expect(new Set(ids).size).toBe(ids.length)
    for (const s of Object.values(REGION_STYLES)) {
      const mats = new Set(s.materials.map((m) => m.id))
      for (const p of s.parts) expect(mats.has(p.materialId)).toBe(true)
    }
  })

  it("gives every region a distinct wall colour", () => {
    const walls = OFFICIAL_REGIONS.map((r) => regionMaterialFor(r.id, "wall")?.color)
    expect(walls.every(Boolean)).toBe(true)
    expect(new Set(walls).size).toBe(walls.length)
  })

  it("resolves regional buildings and ignores unknown ids", () => {
    expect(regionOfBuilding("fishery")).toBe("frosty_fjords")
    expect(regionOfBuilding("house")).toBeUndefined()
    expect(regionStyleFor("forest")).toBeUndefined()
  })
})
