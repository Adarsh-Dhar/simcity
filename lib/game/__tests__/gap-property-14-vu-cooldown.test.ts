// Feature: buildit-parity-gap-closure, Property 14: Vu disaster cooldown gate
// **Validates: Requirements 7.14**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { createInitialCity } from "../engine"
import { VU_TOWER } from "../tuning"
import { launchVuDisaster, type VuDisasterType } from "../vu"
import { DISASTER_BY_ID, DISASTER_CATALOGUE, VU_DISASTER_IDS } from "../vu.catalogue"
import type { Building, CityState, SpecialItemId } from "../types"

const TYPES = VU_DISASTER_IDS as VuDisasterType[]
const COOLDOWN_MS = DISASTER_CATALOGUE[0].cooldownMs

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
  for (const spec of DISASTER_CATALOGUE) {
    for (const [id, qty] of Object.entries(spec.requiredItems)) {
      items[id as SpecialItemId] = Math.min(99, (items[id as SpecialItemId] ?? 0) + (qty ?? 0) * 2)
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
  it("rejects a repeat launch of the same disaster before its cooldown has elapsed", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...TYPES),
        fc.integer({ min: 1_000_000, max: 2_000_000_000 }),
        fc.integer({ min: 0, max: DISASTER_BY_ID.get(TYPES[0])!.cooldownMs - 1 }),
        (t1, t0, delta) => {
          const t2 = t1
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

  it("allows a repeat launch once the cooldown has elapsed", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...TYPES),
        fc.constantFrom(...TYPES),
        fc.integer({ min: 1_000_000, max: 2_000_000_000 }),
        fc.integer({ min: 0, max: 10 * COOLDOWN_MS }),
        (t1, t2, t0, extra) => {
          const first = launchVuDisaster(richCity(), t1, 1, 1, t0)
          expect(first.ok).toBe(true)
          if (!first.ok) return
          const second = launchVuDisaster(first.state, t2, 2, 2, t0 + DISASTER_BY_ID.get(t2)!.cooldownMs + extra)
          expect(second.ok).toBe(true)
        },
      ),
      { numRuns: 100 },
    )
  })
})
