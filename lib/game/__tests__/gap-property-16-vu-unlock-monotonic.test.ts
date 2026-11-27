// Feature: buildit-parity-gap-closure, Property 16: Tower level unlocks disaster types monotonically
// **Validates: Requirements 7.17**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { createInitialCity } from "../engine"
import { VU_TOWER } from "../tuning"
import { launchVuDisaster, type VuDisasterType } from "../vu"
import { DISASTER_BY_ID, DISASTER_CATALOGUE, VU_DISASTER_IDS } from "../vu.catalogue"
import type { Building, CityState, SpecialItemId } from "../types"

const NOW = 10_000_000_000
const TYPES = VU_DISASTER_IDS as VuDisasterType[]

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

/** City with a tower at `level` and plenty of every Vu item, so only the level gate can reject. */
function richCity(level: number): CityState {
  const base = createInitialCity("gap-p16", 1_000_000)
  const items: Partial<Record<SpecialItemId, number>> = {}
  for (const spec of DISASTER_CATALOGUE) {
    for (const id of Object.keys(spec.requiredItems)) items[id as SpecialItemId] = 99
  }
  return {
    ...base,
    buildings: [tower],
    vu: { points: 0, level },
    specialItems: { ...base.specialItems, ...items } as CityState["specialItems"],
  }
}

/** Disaster types the tower can launch at `level` (not rejected by the level gate). */
function unlockedAt(level: number): Set<VuDisasterType> {
  const city = richCity(level)
  const out = new Set<VuDisasterType>()
  for (const t of TYPES) {
    const r = launchVuDisaster(city, t, 1, 1, NOW)
    if (r.ok || r.error.code !== "locked") out.add(t)
  }
  return out
}

describe("Property 16: Tower level unlocks disaster types monotonically", () => {
  it("unlocked set at a lower level is a subset of the set at a higher level", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: VU_TOWER.maxLevel }),
        fc.integer({ min: 1, max: VU_TOWER.maxLevel }),
        (a, b) => {
          const [lo, hi] = a <= b ? [a, b] : [b, a]
          const high = unlockedAt(hi)
          for (const t of unlockedAt(lo)) expect(high.has(t)).toBe(true)
        },
      ),
      { numRuns: 100 },
    )
  })

  it("a type is unlocked exactly when level >= its required level", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: VU_TOWER.maxLevel }), (level) => {
        const set = unlockedAt(level)
        for (const t of TYPES) expect(set.has(t)).toBe(level >= DISASTER_BY_ID.get(t)!.requiredTowerLevel)
      }),
      { numRuns: 100 },
    )
  })
})
