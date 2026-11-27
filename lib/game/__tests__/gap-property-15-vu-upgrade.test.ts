// Feature: buildit-parity-gap-closure, Property 15: Vu Tower upgrade is a currency-and-level gate
// **Validates: Requirements 7.15, 7.16**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { createInitialCity } from "../engine"
import { VU_TOWER } from "../tuning"
import { upgradeVuTower } from "../vu"
import { VU_UPGRADE_POINTS } from "../vu.catalogue"
import type { Building, CityState } from "../types"

const tower = {
  id: "tower",
  type: VU_TOWER.buildingId,
  x: 100,
  y: 100,
  rotation: 0,
  level: 1,
  status: "active",
  endsAt: null,
  buffer: 0,
  connected: true,
  jobs: [],
} as Building

describe("Property 15: Vu Tower upgrade is a currency-and-level gate", () => {
  it("succeeds iff points >= tier cost (deducting exactly cost, level + 1); otherwise state unchanged", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: VU_TOWER.maxLevel }),
        fc.integer({ min: 0, max: 400 }),
        (level, points) => {
          const city: CityState = {
            ...createInitialCity("gap-p15", 1_000_000),
            buildings: [tower],
            vu: { points, level },
          }
          const before = JSON.stringify(city)
          const cost = level >= VU_TOWER.maxLevel ? null : VU_UPGRADE_POINTS[level - 1]
          const result = upgradeVuTower(city, 1_000)
          if (cost !== null && points >= cost) {
            expect(result.ok).toBe(true)
            if (!result.ok) return
            expect(result.state.vu!.points).toBe(points - cost)
            expect(result.state.vu!.level).toBe(level + 1)
          } else {
            expect(result.ok).toBe(false)
            expect(JSON.stringify(city)).toBe(before)
          }
        },
      ),
      { numRuns: 100 },
    )
  })
})
