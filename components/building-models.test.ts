import { describe, expect, it } from "vitest"
import { BUILDINGS } from "@/lib/game/config"
import { BUILDING_MODEL_REGISTRY, GenericBox, KNOWN_FALLBACKS, modelFor } from "./building-models"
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

  it("handles water, canal and bridge via the water module", () => {
    for (const id of ["water", "canal", "bridge"]) {
      expect(WATER_FEATURE_IDS.has(id)).toBe(true)
      expect(BUILDINGS.some((d) => d.id === id)).toBe(true)
      expect(modelFor(id)).not.toBe(GenericBox)
    }
  })
})
