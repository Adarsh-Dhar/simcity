import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { BUILDINGS, HOUSING_UPGRADES } from "./config"
import { EVOLUTION_STAGE_COUNT, MAX_REACHABLE_STAGE, evolutionStage, generateProceduralModel, modelForBuilding } from "./models"

const SHAPES = ["box", "cylinder", "cone", "sphere"]

describe("models and evolution properties", () => {
  // Feature: buildit-parity-completion, Property 58: Residential evolution stage is a monotonic function of level
  it("Property 58: stage is non-decreasing in level and exposes >= 4 distinct stages", () => {
    // **Validates: Requirements 18.5**
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 50 }), fc.integer({ min: 1, max: 50 }), (a, b) => {
        const [lo, hi] = a <= b ? [a, b] : [b, a]
        expect(evolutionStage(lo)).toBeLessThanOrEqual(evolutionStage(hi))
      }),
      { numRuns: 100 },
    )
    fc.assert(
      fc.property(fc.integer({ min: EVOLUTION_STAGE_COUNT, max: 40 }), (span) => {
        const stages = new Set(Array.from({ length: span }, (_, i) => evolutionStage(i + 1, span)))
        expect(stages.size).toBeGreaterThanOrEqual(4)
      }),
      { numRuns: 50 },
    )
    expect(new Set(Array.from({ length: EVOLUTION_STAGE_COUNT }, (_, i) => evolutionStage(i + 1))).size).toBeGreaterThanOrEqual(4)
    // Stage 3 (the last) is reachable in play at the engine's level cap.
    expect(MAX_REACHABLE_STAGE).toBe(EVOLUTION_STAGE_COUNT - 1)
    expect(evolutionStage(HOUSING_UPGRADES.maxLevel)).toBe(EVOLUTION_STAGE_COUNT - 1)
    expect(HOUSING_UPGRADES.costScale[HOUSING_UPGRADES.maxLevel]).toBeGreaterThan(0)
    expect(HOUSING_UPGRADES.timeScale[HOUSING_UPGRADES.maxLevel]).toBeGreaterThan(0)
  })

  // Feature: buildit-parity-completion, Property 59: Every catalogue building type renders without error
  it("Property 59: every catalogue type yields valid renderable parts", () => {
    // **Validates: Requirements 18.7**
    fc.assert(
      fc.property(
        fc.constantFrom(...BUILDINGS),
        fc.integer({ min: 1, max: 6 }),
        fc.constantFrom("low", "medium", "high"),
        fc.string({ maxLength: 12 }),
        (def, level, tier, id) => {
          const lists = [
            generateProceduralModel(def, { level, seed: id || def.id }),
            modelForBuilding(def, { id: id || "x", type: def.id, tier, level }),
          ]
          for (const parts of lists) {
            expect(parts.length).toBeGreaterThan(0)
            for (const p of parts) {
              expect(SHAPES).toContain(p.shape)
              expect(p.color).toMatch(/^#[0-9a-fA-F]{6}$/)
              expect(p.size.length).toBeGreaterThan(0)
              expect(p.size.every(Number.isFinite)).toBe(true)
              expect(p.position.every(Number.isFinite)).toBe(true)
            }
          }
        },
      ),
      { numRuns: 200 },
    )
  })
})
