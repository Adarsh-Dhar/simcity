import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { createInitialCity } from "./engine"
import { VU_TOWER } from "./tuning"
import { launchVuDisaster, upgradeVuTower, vuUpgradeCost } from "./vu"
import { DISASTER_CATALOGUE, VU_MAX_LEVEL } from "./vu.catalogue"
import type { Building, CityState, SpecialItemId } from "./types"

const NOW = 50_000_000
const mk = (id: string, type: string, x: number, y: number): Building => ({
  id, type, x, y, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [],
})

// Feature: buildit-mechanics-parity-rebuild, Property 3: Idempotency-key replay never double-applies an effect
describe("Property 3: Vu launch idempotency-key replay", () => {
  it("replaying a launch with the same key returns the first result and applies the effect once", () => {
    /** **Validates: Requirements 9.9, 9.12** */
    fc.assert(
      fc.property(
        fc.constantFrom(...DISASTER_CATALOGUE),
        fc.string({ minLength: 1, maxLength: 20 }),
        fc.integer({ min: 1, max: 5 }),
        fc.integer({ min: 0, max: 39 }),
        fc.integer({ min: 0, max: 39 }),
        fc.array(fc.tuple(fc.integer({ min: 0, max: 39 }), fc.integer({ min: 0, max: 39 })), { maxLength: 6 }),
        (spec, key, replays, x, y, houses) => {
          const base = createInitialCity("vu-p3", NOW)
          const specialItems: Partial<Record<SpecialItemId, number>> = {}
          for (const [id, qty] of Object.entries(spec.requiredItems) as [SpecialItemId, number][]) specialItems[id] = qty
          const city: CityState = {
            ...base,
            buildings: [mk("vu", VU_TOWER.buildingId, 39, 39), ...houses.map(([hx, hy], i) => mk(`h${i}`, "house", hx, hy))],
            specialItems: specialItems as CityState["specialItems"],
            vu: { points: 0, level: Math.max(spec.requiredTowerLevel, 1) },
          }
          const first = launchVuDisaster(city, spec.id, x, y, NOW, key)
          expect(first.ok).toBe(true)
          if (!first.ok) return
          for (let i = 1; i <= replays; i++) {
            const again = launchVuDisaster(first.state, spec.id, x, y, NOW + i * 1000, key)
            expect(again.ok).toBe(true)
            if (!again.ok) return
            expect(again.state).toEqual(first.state)
          }
        },
      ),
      { numRuns: 100 },
    )
  })
})

// Feature: buildit-mechanics-parity-rebuild, Property 1: Purchases and upgrades are all-or-nothing
describe("Property 1: Dr_Vu_Tower upgrade is all-or-nothing", () => {
  it("upgrades iff tower exists, not at max level and points suffice; otherwise state is unchanged", () => {
    /** **Validates: Requirements 9.8, 9.9, 9.12** */
    fc.assert(
      fc.property(
        fc.boolean(),
        fc.integer({ min: 1, max: VU_MAX_LEVEL }),
        fc.integer({ min: 0, max: 400 }),
        (towerPresent, level, points) => {
          const base = createInitialCity("vu-p1", NOW)
          const city: CityState = {
            ...base,
            buildings: towerPresent ? [mk("vu", VU_TOWER.buildingId, 39, 39)] : [],
            vu: { points, level },
          }
          const snapshot = structuredClone(city)
          const cost = vuUpgradeCost(level)
          const result = upgradeVuTower(city, NOW)
          expect(city).toEqual(snapshot)

          const shouldSucceed = towerPresent && cost !== null && points >= cost
          expect(result.ok).toBe(shouldSucceed)
          if (result.ok) {
            expect(result.state.vu?.level).toBe(level + 1)
            expect(result.state.vu?.points).toBe(points - cost!)
            expect(result.state.simoleons).toBe(city.simoleons)
          } else if (!towerPresent) {
            expect(result.error.code).toBe("invalid_state")
          } else if (cost === null) {
            expect(result.error.code).toBe("invalid_state")
            expect(result.error.details).toEqual({ maxLevel: VU_MAX_LEVEL })
          } else {
            expect(result.error.code).toBe("unaffordable")
            expect(result.error.details).toEqual({ shortfall: cost - points })
          }
        },
      ),
      { numRuns: 200 },
    )
  })
})
