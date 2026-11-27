// Feature: buildit-parity-gap-closure, Property 14: Vu disaster cooldown gate
// **Validates: Requirements 7.14**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { createInitialCity } from "../engine"
import { VU_TOWER } from "../tuning"
import { launchVuDisaster, type VuDisasterType } from "../vu"
import type { Building, CityState, SpecialItemId } from "../types"

const TYPES = Object.keys(VU_TOWER.disasters) as VuDisasterType[]

const tower: Building = {
  id: "vu-1",
  type: VU_TOWER.buildingId,
  x: 0,
  y: 0,
  rotation: 0,
  level: 1,
  status: "active",
  endsAt: null,
  buffer: 0,
  connected: true,
  jobs: [],
  abandoned: false,
  suspended: false,
}

/** City with a max-level tower and enough items for two launches of any type. */
function richCity(): CityState {
  const base = createInitialCity("gap-p14", 1_000_000)
  const items: Partial<Record<SpecialItemId, number>> = { ...base.specialItems }
  for (const spec of Object.values(VU_TOWER.disasters)) {
    for (const [id, qty] of Object.entries(spec.items)) {
      items[id as SpecialItemId] = (items[id as SpecialItemId] ?? 0) + qty * 2
    }
  }
  return {
    ...base,
    buildings: [tower],
    vu: { points: 0, level: VU_TOWER.maxLevel },
    specialItems: items as CityState["specialItems"],
  }
}

describe("Property 14: Vu disaster cooldown gate", () => {
  it("rejects a second launch before cooldownMs has elapsed since the first succeeded", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...TYPES),
        fc.constantFrom(...TYPES),
        fc.integer({ min: 1_000_000, max: 2_000_000_000 }),
        fc.integer({ min: 0, max: VU_TOWER.cooldownMs - 1 }),
        (t1, t2, t0, delta) => {
          const first = launchVuDisaster(richCity(), t1, 1, 1, t0)
          expect(first.ok).toBe(true)
          if (!first.ok) return
          const second = launchVuDisaster(first.state, t2, 2, 2, t0 + delta)
          expect(second.ok).toBe(false)
          if (!second.ok) expect(second.error.code).toBe("invalid_state")
        },
      ),
      { numRuns: 100 },
    )
  })

  it("allows a second launch once cooldownMs has elapsed", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...TYPES),
        fc.constantFrom(...TYPES),
        fc.integer({ min: 1_000_000, max: 2_000_000_000 }),
        fc.integer({ min: 0, max: 10 * VU_TOWER.cooldownMs }),
        (t1, t2, t0, extra) => {
          const first = launchVuDisaster(richCity(), t1, 1, 1, t0)
          expect(first.ok).toBe(true)
          if (!first.ok) return
          const second = launchVuDisaster(first.state, t2, 2, 2, t0 + VU_TOWER.cooldownMs + extra)
          expect(second.ok).toBe(true)
        },
      ),
      { numRuns: 100 },
    )
  })
})
