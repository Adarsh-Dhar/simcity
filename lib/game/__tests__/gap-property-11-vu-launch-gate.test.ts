// Feature: buildit-parity-gap-closure, Property 11: Launching a Vu disaster is a layered precondition gate
// **Validates: Requirements 7.8, 7.9, 7.10, 7.11**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { createInitialCity } from "../engine"
import { VU_TOWER } from "../tuning"
import { launchVuDisaster, type VuDisasterType } from "../vu"
import { DISASTER_BY_ID, VU_DISASTER_IDS } from "../vu.catalogue"
import type { Building, CityState, SpecialItemId } from "../types"

const NOW = 10_000_000_000
const TYPES = VU_DISASTER_IDS as VuDisasterType[]
const specOf = (t: string) => DISASTER_BY_ID.get(t)!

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

function cityWith(hasTower: boolean, level: number, items: Partial<Record<SpecialItemId, number>>): CityState {
  const base = createInitialCity("gap-p11", 1_000_000)
  return {
    ...base,
    buildings: hasTower ? [tower] : [],
    vu: { points: 0, level },
    specialItems: { ...base.specialItems, ...items } as CityState["specialItems"],
  }
}

const exactItems = (t: VuDisasterType): Partial<Record<SpecialItemId, number>> => ({ ...specOf(t).requiredItems })

describe("Property 11: Launching a Vu disaster is a layered precondition gate", () => {
  it("rejects with invalid_state when no Vu_Tower exists, regardless of level or items", () => {
    fc.assert(
      fc.property(fc.constantFrom(...TYPES), fc.integer({ min: 1, max: VU_TOWER.maxLevel }), (t, level) => {
        const city = cityWith(false, level, exactItems(t))
        const r = launchVuDisaster(city, t, 1, 1, NOW)
        expect(r.ok).toBe(false)
        if (!r.ok) expect(r.error.code).toBe("invalid_state")
      }),
      { numRuns: 100 },
    )
  })

  it("rejects with locked when level is below the requirement, even without items", () => {
    fc.assert(
      fc.property(fc.constantFrom(...TYPES), fc.boolean(), (t, withItems) => {
        const req = specOf(t).requiredTowerLevel
        fc.pre(req > 1)
        for (let level = 1; level < req; level++) {
          const city = cityWith(true, level, withItems ? exactItems(t) : {})
          const r = launchVuDisaster(city, t, 1, 1, NOW)
          expect(r.ok).toBe(false)
          if (!r.ok) expect(r.error.code).toBe("locked")
        }
      }),
      { numRuns: 100 },
    )
  })

  it("rejects with unaffordable and leaves items unchanged when any required item is short", () => {
    fc.assert(
      fc.property(fc.constantFrom(...TYPES), fc.nat(), fc.integer({ min: 0, max: 3 }), (t, pick, extraLevels) => {
        const spec = specOf(t)
        const level = Math.min(VU_TOWER.maxLevel, spec.requiredTowerLevel + extraLevels)
        const ids = Object.keys(spec.requiredItems) as SpecialItemId[]
        const short = ids[pick % ids.length]
        const items = { ...exactItems(t), [short]: (spec.requiredItems[short] ?? 0) - 1 }
        const city = cityWith(true, level, items)
        const r = launchVuDisaster(city, t, 1, 1, NOW)
        expect(r.ok).toBe(false)
        if (!r.ok) expect(r.error.code).toBe("unaffordable")
        expect(city.specialItems).toEqual(cityWith(true, level, items).specialItems)
      }),
      { numRuns: 100 },
    )
  })

  it("succeeds and consumes exactly the required items and credits the reward items otherwise", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...TYPES),
        fc.integer({ min: 0, max: 3 }),
        fc.integer({ min: 0, max: 5 }),
        (t, extraLevels, surplus) => {
          const spec = specOf(t)
          const level = Math.min(VU_TOWER.maxLevel, spec.requiredTowerLevel + extraLevels)
          const items: Partial<Record<SpecialItemId, number>> = {}
          for (const [id, qty] of Object.entries(spec.requiredItems)) items[id as SpecialItemId] = (qty ?? 0) + surplus
          const city = cityWith(true, level, items)
          const before = city.specialItems
          const r = launchVuDisaster(city, t, 1, 1, NOW)
          expect(r.ok).toBe(true)
          if (r.ok) {
            for (const id of Object.keys(before) as SpecialItemId[]) {
              const need = spec.requiredItems[id] ?? 0
              const reward = (spec.rewards.items as Partial<Record<SpecialItemId, number>>)[id] ?? 0
              expect(r.state.specialItems[id] ?? 0).toBe((before[id] ?? 0) - need + reward)
            }
          }
        },
      ),
      { numRuns: 100 },
    )
  })
})
