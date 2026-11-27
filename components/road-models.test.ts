import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { ROAD_TYPE_ORDER } from "@/lib/game/config"
import { ROAD_PIECE_BASE_MASK, rotateMask } from "./road-intersections"
import { ROAD_MODEL_IDS, ROAD_PIECE_KINDS, roadTypeForBuilding, selectRoadModel } from "./road-models"

describe("road models", () => {
  it("has one unique model per piece and level", () => {
    expect(ROAD_MODEL_IDS.length).toBe(ROAD_PIECE_KINDS.length * ROAD_TYPE_ORDER.length)
    expect(new Set(ROAD_MODEL_IDS).size).toBe(ROAD_MODEL_IDS.length)
  })
  it("maps road buildings to levels", () => {
    expect(roadTypeForBuilding("avenue")).toBe("avenue")
    expect(roadTypeForBuilding("house")).toBeUndefined()
  })
  // **Validates: Requirements 20.1, 20.2**
  it("open edges align with connections for every non-empty mask", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 15 }), fc.constantFrom(...ROAD_TYPE_ORDER), (mask, level) => {
        const s = selectRoadModel(level, mask)
        const piece = s.modelId.slice(`road_${level}_`.length) as keyof typeof ROAD_PIECE_BASE_MASK
        expect(rotateMask(ROAD_PIECE_BASE_MASK[piece], s.quarterTurns)).toBe(mask)
        expect(Math.abs(s.rotationY / (Math.PI / 2)) % 1).toBe(0)
      }),
    )
  })
})
