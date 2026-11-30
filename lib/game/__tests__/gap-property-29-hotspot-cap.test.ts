// Feature: buildit-parity-gap-closure, Property 29: Hot Spot bonus stays within the specialization cap
// **Validates: Requirements 10.7**

import { describe, it } from "vitest"
import fc from "fast-check"
import { SPECIALIZATIONS, SPECIALIZATION_CAPS } from "../config"
import { isHotSpotType } from "../hotspots.catalogue"
import { specializationBonusFor } from "../specializations"
import type { Building } from "../types"

const allDefs = Object.values(SPECIALIZATIONS).flatMap((s) => s.buildings)
const hotSpots = allDefs.filter((d) => isHotSpotType(d.id) && d.radius > 0)
const otherSpecs = allDefs
  .filter((d) => !isHotSpotType(d.id) && d.radius > 0)

function mk(id: string, type: string, x: number, y: number, level = 1): Building {
  return { id, type, x, y, rotation: 0, level, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [] } as Building
}

const zone = mk("zone", "cottage", 0, 0)
const coord = fc.integer({ min: -3, max: 3 })

describe("Property 29: Hot Spot bonus stays within the specialization cap", () => {
  for (const type of ["happiness", "taxMultiplier"] as const) {
    it(`${type}: bonus never exceeds SPECIALIZATION_CAPS`, () => {
      fc.assert(
        fc.property(
          fc.array(
            fc.record({ def: fc.constantFrom(...hotSpots), level: fc.integer({ min: 1, max: 50 }), x: coord, y: coord }),
            { maxLength: 20 },
          ),
          fc.array(fc.record({ def: fc.constantFrom(...otherSpecs), x: coord, y: coord }), { maxLength: 10 }),
          (spots, others) => {
            const buildings = [
              zone,
              ...spots.map((s, i) => mk(`h${i}`, s.def.id, s.x + 4, s.y, s.level)),
              ...others.map((s, i) => mk(`o${i}`, s.def.id, s.x - 4, s.y)),
            ]
            const bonus = specializationBonusFor(zone, buildings, type)
            return bonus >= 0 && bonus <= SPECIALIZATION_CAPS[type]
          },
        ),
        { numRuns: 150 },
      )
    })
  }
})
