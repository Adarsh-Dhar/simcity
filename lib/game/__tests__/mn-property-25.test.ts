// Feature: mayors-network-online, Property 25: Repairing every damaged building reverses a Disaster
// **Validates: Requirements 28.13**
import { describe, expect, it } from "vitest"
import * as fc from "fast-check"
import { applyDisaster, isDamaged, repairAll, type DisasterEvent } from "../disasters"
import { arbCity } from "../test-utils"
import { BASE_TIME } from "../test-utils"
import { BUILD_MARGIN, GRID } from "../config"

const arbDisaster: fc.Arbitrary<DisasterEvent> = fc.record({
  slot: fc.nat(1000),
  x: fc.integer({ min: BUILD_MARGIN, max: GRID.width - BUILD_MARGIN - 1 }),
  y: fc.integer({ min: BUILD_MARGIN, max: GRID.height - BUILD_MARGIN - 1 }),
  radius: fc.integer({ min: 1, max: 40 }),
}).map((r) => ({ ...r, id: `disaster-${r.slot}`, at: BASE_TIME }))

describe("Property 25: Repairing every damaged building reverses a Disaster", () => {
  it("applyDisaster then repairAll restores the original buildings", () => {
    fc.assert(
      fc.property(arbCity(), arbDisaster, (generated, event) => {
        // Start from a fully undamaged, generously funded city.
        const original = {
          ...generated,
          simoleons: 1_000_000_000,
          buildings: generated.buildings.map(({ damage: _d, ...rest }) => rest),
        }
        const damaged = applyDisaster(original, event)
        const repaired = repairAll(damaged, BASE_TIME)
        expect(repaired.ok).toBe(true)
        if (!repaired.ok) return
        expect(repaired.state.buildings.some(isDamaged)).toBe(false)
        expect(repaired.state.buildings).toEqual(original.buildings)
      }),
      { numRuns: 100 },
    )
  })
})
