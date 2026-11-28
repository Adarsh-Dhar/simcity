import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { createInitialCity } from "./engine"
import { MAXIS_MANOR_UNLOCK_LEVEL, maxisManorAvailable, performMaxisManorAction } from "./maxisManor"
import type { Building, BuildingStatus } from "./types"

const base = createInitialCity("manor-locked-prop", 0)

function building(type: string, status: BuildingStatus, i: number): Building {
  return { id: `b${i}`, type, x: i, y: 0, rotation: 0, level: 1, status, endsAt: null } as unknown as Building
}

type Tower = "none" | "under_construction" | "active"

const cityArb = fc
  .record({
    level: fc.integer({ min: 0, max: 60 }),
    tower: fc.constantFrom<Tower>("none", "under_construction", "active"),
    other: fc.integer({ min: 0, max: 3 }),
    simoleons: fc.integer({ min: 0, max: 1_000_000 }),
    cityCash: fc.integer({ min: 0, max: 1_000_000 }),
    now: fc.integer({ min: 0, max: 2_000_000 }),
    key: fc.option(fc.string({ minLength: 1, maxLength: 12 }), { nil: undefined }),
  })
  // Keep only locked cities: below the unlock level, or without an active Vu Tower.
  .filter((c) => c.level < MAXIS_MANOR_UNLOCK_LEVEL || c.tower !== "active")

describe("Manor locked actions", () => {
  // Feature: buildit-parity-audit-remediation, Property 18: Manor actions are locked until the unlock condition is met
  // **Validates: Requirements 17.3, 17.4**
  it("rejects every action on a locked city, leaves it unchanged and names the requirement", () => {
    fc.assert(
      fc.property(cityArb, ({ level, tower, other, simoleons, cityCash, now, key }) => {
        const buildings = Array.from({ length: other }, (_, i) => building("house", "active", i + 1))
        if (tower !== "none") buildings.push(building("vu_tower", tower, 0))
        const city = { ...base, level, buildings, simoleons, cityCash }
        const before = JSON.parse(JSON.stringify(city))

        expect(maxisManorAvailable(city)).toBe(false)
        const result = performMaxisManorAction(city, { type: "build" }, now, key)

        expect(result.ok).toBe(false)
        if (!result.ok) {
          expect(result.error.code).toBe("locked")
          expect(result.error.message).toContain(`level ${MAXIS_MANOR_UNLOCK_LEVEL}`)
          expect(result.error.message).toContain("Vu Tower")
        }
        expect(city).toEqual(before)
      }),
      { numRuns: 100 },
    )
  })

  // Feature: buildit-parity-audit-remediation, Property 18: Manor actions are locked until the unlock condition is met
  // **Validates: Requirements 17.3, 17.4**
  it("accepts the same action once the unlock condition is met and the city can afford it", () => {
    fc.assert(
      fc.property(fc.integer({ min: MAXIS_MANOR_UNLOCK_LEVEL, max: 60 }), (level) => {
        const city = { ...base, level, cityCash: 1_000_000, buildings: [building("vu_tower", "active", 0)] }
        const result = performMaxisManorAction(city, { type: "build" }, 1)
        expect(result.ok).toBe(true)
      }),
      { numRuns: 100 },
    )
  })
})
