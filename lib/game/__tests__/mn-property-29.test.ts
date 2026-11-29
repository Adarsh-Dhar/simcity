// Feature: mayors-network-online, Property 29: Building variant index is always in range
// **Validates: Requirements 31.8**
import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { RESIDENTIAL_DEFINITION_IDS } from "../residential.catalogue"
import { COMMERCIAL_TYPE_IDS, variantCountFor, variantIndex } from "../variants"

const arbBuildingId = fc.oneof(fc.string({ maxLength: 40 }), fc.uuid(), fc.string({ unit: "binary", maxLength: 40 }))
const arbKind = fc.constantFrom<string>(...RESIDENTIAL_DEFINITION_IDS, ...COMMERCIAL_TYPE_IDS)

describe("Property 29: Building variant index is always in range", () => {
  it("variantIndex is an integer in [0, count - 1] for any id and tier/type", () => {
    fc.assert(
      fc.property(arbBuildingId, arbKind, (id, kind) => {
        const count = variantCountFor(kind)
        expect(count).toBeGreaterThan(0)
        const idx = variantIndex(id, count)
        expect(Number.isInteger(idx)).toBe(true)
        expect(idx).toBeGreaterThanOrEqual(0)
        expect(idx).toBeLessThanOrEqual(count - 1)
        expect(variantIndex(id, count)).toBe(idx)
      }),
      { numRuns: 200 },
    )
  })

  it("is in range for arbitrary positive variant counts", () => {
    fc.assert(
      fc.property(arbBuildingId, fc.integer({ min: 1, max: 1000 }), (id, count) => {
        const idx = variantIndex(id, count)
        expect(Number.isInteger(idx)).toBe(true)
        expect(idx).toBeGreaterThanOrEqual(0)
        expect(idx).toBeLessThan(count)
      }),
      { numRuns: 200 },
    )
  })
})
