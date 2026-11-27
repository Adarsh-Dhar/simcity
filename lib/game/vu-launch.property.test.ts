import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { createInitialCity } from "./engine"
import { VU_TOWER } from "./tuning"
import { affectedBuildings, launchVuDisaster } from "./vu"
import { DISASTER_CATALOGUE } from "./vu.catalogue"
import type { Building, CityState, SpecialItemId } from "./types"

const NOW = 50_000_000
const mk = (id: string, type: string, x: number, y: number): Building => ({
  id, type, x, y, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [],
})

// Feature: buildit-mechanics-parity-rebuild, Property 11: Vu Disaster launch validation and application
describe("Property 11: Vu Disaster launch validation and application", () => {
  it("launches iff items, tower level and cooldown all permit; otherwise names the unmet precondition and changes nothing", () => {
    /** **Validates: Requirements 9.3, 9.4, 9.5, 9.6** */
    fc.assert(
      fc.property(
        fc.constantFrom(...DISASTER_CATALOGUE),
        fc.integer({ min: 1, max: 18 }),
        fc.integer({ min: -2, max: 2 }),
        fc.boolean(),
        fc.option(fc.integer({ min: 0, max: 2 * 3_600_000 }), { nil: undefined }),
        fc.integer({ min: 0, max: 39 }),
        fc.integer({ min: 0, max: 39 }),
        fc.array(fc.tuple(fc.integer({ min: 0, max: 39 }), fc.integer({ min: 0, max: 39 })), { maxLength: 8 }),
        (spec, level, itemDelta, towerPresent, sinceLast, x, y, houses) => {
          const base = createInitialCity("vu-p11", NOW)
          const specialItems: Partial<Record<SpecialItemId, number>> = {}
          for (const [id, qty] of Object.entries(spec.requiredItems) as [SpecialItemId, number][]) {
            specialItems[id] = Math.max(0, qty + itemDelta)
          }
          const buildings = [
            ...(towerPresent ? [mk("vu", VU_TOWER.buildingId, 39, 39)] : []),
            ...houses.map(([hx, hy], i) => mk(`h${i}`, "house", hx, hy)),
          ]
          const city: CityState = {
            ...base,
            buildings,
            specialItems: specialItems as CityState["specialItems"],
            vu: {
              points: 0,
              level,
              ...(sinceLast === undefined ? {} : { lastLaunchAt: NOW - sinceLast, cooldowns: { [spec.id]: NOW - sinceLast } }),
            },
          }
          const result = launchVuDisaster(city, spec.id, x, y, NOW)

          const cooling = sinceLast !== undefined && sinceLast < spec.cooldownMs
          const levelOk = level >= spec.requiredTowerLevel
          const itemsOk = itemDelta >= 0
          const shouldSucceed = towerPresent && !cooling && levelOk && itemsOk
          expect(result.ok).toBe(shouldSucceed)

          if (result.ok) {
            const s = result.state
            for (const [id, qty] of Object.entries(spec.requiredItems) as [SpecialItemId, number][]) {
              const reward = (spec.rewards.items as Partial<Record<SpecialItemId, number>>)[id] ?? 0
              expect(s.specialItems[id] ?? 0).toBe((city.specialItems[id] ?? 0) - qty + reward)
            }
            expect(s.vu?.cooldowns?.[spec.id]).toBe(NOW)
            const hit = new Set(affectedBuildings(city.buildings, { x, y }, spec.radius).map((b) => b.id))
            for (const b of s.buildings) {
              if (b.type === VU_TOWER.buildingId) expect(b.damage).toBeUndefined()
              else expect(b.damage !== undefined).toBe(hit.has(b.id))
            }
          } else {
            const err = result.error
            if (!towerPresent) expect(err.code).toBe("invalid_state")
            else if (cooling) {
              expect(err.code).toBe("invalid_state")
              expect(err.details?.remainingSeconds).toBe(Math.ceil((spec.cooldownMs - sinceLast!) / 1000))
            } else if (!levelOk) {
              expect(err.code).toBe("locked")
              expect(err.details).toEqual({ requiredLevel: spec.requiredTowerLevel, currentLevel: level })
            } else {
              expect(err.code).toBe("unaffordable")
              const expected: Partial<Record<SpecialItemId, number>> = {}
              for (const [id, qty] of Object.entries(spec.requiredItems) as [SpecialItemId, number][]) {
                const short = qty - (city.specialItems[id] ?? 0)
                if (short > 0) expected[id] = short
              }
              expect(err.missing).toEqual(expected)
            }
            // rejected launch never mutates the input city
            expect(city.buildings.every((b) => b.damage === undefined)).toBe(true)
          }
        },
      ),
      { numRuns: 200 },
    )
  })
})
