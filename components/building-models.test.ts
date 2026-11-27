import { describe, expect, it } from "vitest"
import { BUILDINGS } from "@/lib/game/config"
import { BUILDING_MODEL_REGISTRY, GenericBox, KNOWN_FALLBACKS, geometrySignature, modelFor } from "./building-models"
import { WATER_FEATURE_IDS } from "./water-models"

describe("building model registry (Req 15.2, 15.3, 15.4)", () => {
  it("has no known fallbacks, so every BUILDINGS id has a registry entry", () => {
    expect([...KNOWN_FALLBACKS]).toEqual([])
    for (const def of BUILDINGS) {
      expect(BUILDING_MODEL_REGISTRY[def.id], def.id).toBeDefined()
    }
  })

  it("returns a non-generic model for every id", () => {
    for (const def of BUILDINGS) {
      expect(modelFor(def.id), def.id).not.toBe(GenericBox)
    }
  })

  it("falls back to GenericBox only for unknown ids", () => {
    expect(modelFor("__no_such_building__")).toBe(GenericBox)
  })

  it("gives every level of each residential, OMEGA and seasonal line distinct geometry (Req 19.2, 19.5)", () => {
    const lines: Record<string, number> = {
      cottage: 4, small_house: 4, townhouse: 4, apartment_block: 4, highrise: 4,
      omega_pod: 6, omega_loft: 6, omega_spire: 6, serenity_shore: 3, small_canal: 3,
    }
    for (const [id, levels] of Object.entries(lines)) {
      const sigs = Array.from({ length: levels }, (_, i) => geometrySignature(id, i + 1))
      expect(new Set(sigs).size, id).toBe(levels)
    }
  })

  it("gives ids with the same footprint different geometry (Req 19.6)", () => {
    const seen = new Map<string, string>()
    const dupes: string[] = []
    for (const def of BUILDINGS) {
      const sig = geometrySignature(def.id)
      const key = `${def.width}x${def.height}:${sig}`
      const prior = seen.get(key)
      if (prior) dupes.push(`${prior} = ${def.id}`)
      else seen.set(key, def.id)
    }
    expect(dupes).toEqual([])
  })

  it("renders a visible placeholder for an unregistered id (Req 19.7)", () => {
    const def = BUILDINGS[0]
    const b = { id: "x", type: "nope", level: 1, status: "active", connected: true } as never
    expect(GenericBox({ b, def, w: 2, h: 2 })).not.toBeNull()
  })

  it("handles water, canal and bridge via the water module", () => {
    for (const id of ["water", "canal", "bridge"]) {
      expect(WATER_FEATURE_IDS.has(id)).toBe(true)
      expect(BUILDINGS.some((d) => d.id === id)).toBe(true)
      expect(modelFor(id)).not.toBe(GenericBox)
    }
  })
})
