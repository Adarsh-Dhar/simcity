import { describe, expect, it } from "vitest"
import { BUILDINGS } from "./config"
import { RESIDENTIAL_DEFINITION_IDS } from "./residential.catalogue"
import { EVOLUTION_STAGE_COUNT, evolutionStage, generateProceduralModel, modelForBuilding } from "./models"
import { residentialVariants } from "./variants"

describe("procedural models", () => {
  it("renders every catalogue building without error (Req 18.7)", () => {
    for (const def of BUILDINGS) {
      const parts = generateProceduralModel(def, { seed: def.id })
      expect(parts.length).toBeGreaterThan(0)
      expect(modelForBuilding(def, { id: "x", type: def.id, tier: "residential_zone", level: 2 }).length).toBeGreaterThan(0)
    }
  })

  it("has >= 3 variants per tier and 4 stages, monotonic in level", () => {
    for (const t of RESIDENTIAL_DEFINITION_IDS) expect(residentialVariants(t).length).toBeGreaterThanOrEqual(3)
    const stages = Array.from({ length: 8 }, (_, i) => evolutionStage(i + 1))
    expect(new Set(stages).size).toBe(EVOLUTION_STAGE_COUNT)
    for (let i = 1; i < stages.length; i++) expect(stages[i]).toBeGreaterThanOrEqual(stages[i - 1])
  })
})
