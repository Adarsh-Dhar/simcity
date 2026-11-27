import fc from "fast-check"
import { describe, expect, it } from "vitest"

import { SPECIALIZATIONS } from "../config"
import { hotSpotUpgradeCost, upgradeHotSpot } from "../hotspots"
import { freshCity } from "../test-utils"
import type { Building, CityState } from "../types"

const upgradable = SPECIALIZATIONS.hot_spots.buildings.filter((d) => d.nativeRegion && d.maxLevel)
const otherTypes = [
  "cottage",
  ...Object.values(SPECIALIZATIONS)
    .filter((s) => s.id !== "hot_spots")
    .flatMap((s) => s.buildings.map((d) => d.id)),
]

function mk(type: string, level: number): Building {
  return { id: "b1", type, x: 0, y: 0, rotation: 0, level, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [] } as Building
}

function cityWith(b: Building, regionalCurrency: Record<string, number>): CityState {
  return { ...freshCity(), buildings: [b], regionalCurrency }
}

// Feature: buildit-parity-gap-closure, Property 30: Hot Spot upgrade is a target-currency-level gate
// **Validates: Requirements 10.9, 10.10, 10.11, 10.12, 10.13**
describe("Feature: buildit-parity-gap-closure, Property 30: Hot Spot upgrade is a target-currency-level gate", () => {
  it("rejects a non-Hot_Spot building unchanged", () => {
    fc.assert(
      fc.property(fc.constantFrom(...otherTypes), fc.integer({ min: 1, max: 10 }), fc.integer({ min: 0, max: 100000 }), (type, level, bal) => {
        const city = cityWith(mk(type, level), { forest: bal, desert: bal, industrial: bal, tundra: bal, island: bal })
        const r = upgradeHotSpot(city, "b1", 0)
        expect(r.ok).toBe(false)
        expect(city.buildings[0].level).toBe(level)
      }),
      { numRuns: 100 },
    )
  })

  it("rejects when balance < cost, leaving state unchanged", () => {
    fc.assert(
      fc.property(fc.constantFrom(...upgradable), fc.integer({ min: 1, max: 9 }), fc.nat(), (def, level, n) => {
        const cost = hotSpotUpgradeCost(level)
        const bal = n % cost
        const city = cityWith(mk(def.id, level), { [def.nativeRegion!]: bal })
        const snapshot = JSON.stringify(city)
        const r = upgradeHotSpot(city, "b1", 0)
        expect(r.ok).toBe(false)
        expect(JSON.stringify(city)).toBe(snapshot)
      }),
      { numRuns: 100 },
    )
  })

  it("rejects at max level even with ample balance", () => {
    fc.assert(
      fc.property(fc.constantFrom(...upgradable), fc.integer({ min: 0, max: 3 }), fc.integer({ min: 0, max: 1_000_000 }), (def, extra, bal) => {
        const city = cityWith(mk(def.id, def.maxLevel! + extra), { [def.nativeRegion!]: bal + 100000 })
        expect(upgradeHotSpot(city, "b1", 0).ok).toBe(false)
      }),
      { numRuns: 100 },
    )
  })

  it("accepts when balance >= cost (including == cost leaving 0); debits only nativeRegion and raises level by 1", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...upgradable),
        fc.integer({ min: 1, max: 9 }),
        fc.oneof(fc.constant(0), fc.integer({ min: 0, max: 5000 })),
        (def, level, surplus) => {
          const cost = hotSpotUpgradeCost(level)
          const native = def.nativeRegion!
          const city = cityWith(mk(def.id, level), { [native]: cost + surplus, other: 777 })
          const r = upgradeHotSpot(city, "b1", 0)
          expect(r.ok).toBe(true)
          if (!r.ok) return
          expect(r.state.regionalCurrency?.[native]).toBe(surplus)
          expect(r.state.regionalCurrency?.other).toBe(777)
          expect(r.state.buildings[0].level).toBe(level + 1)
        },
      ),
      { numRuns: 100 },
    )
  })
})
