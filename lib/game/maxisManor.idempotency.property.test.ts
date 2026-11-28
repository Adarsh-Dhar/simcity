import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { createInitialCity } from "./engine"
import { MAXIS_MANOR_MAX_COUNT, MAXIS_MANOR_UNLOCK_LEVEL, maxisManorStateOf, performMaxisManorAction } from "./maxisManor"
import type { Building } from "./types"

const base = createInitialCity("manor-idem-prop", 0)

const tower = { id: "vu", type: "vu_tower", x: 0, y: 0, rotation: 0, level: 1, status: "active", endsAt: null } as unknown as Building

const arb = fc.record({
  level: fc.integer({ min: MAXIS_MANOR_UNLOCK_LEVEL, max: 60 }),
  built: fc.integer({ min: 0, max: MAXIS_MANOR_MAX_COUNT - 1 }),
  cityCash: fc.integer({ min: 100_000, max: 1_000_000 }),
  now: fc.integer({ min: 0, max: 2_000_000 }),
  laterNow: fc.integer({ min: 0, max: 4_000_000 }),
  repeats: fc.integer({ min: 1, max: 5 }),
  key: fc.string({ minLength: 1, maxLength: 16 }),
})

describe("Manor action idempotency", () => {
  // Feature: buildit-parity-audit-remediation, Property 20: Manor action idempotency
  // **Validates: Requirements 17.7**
  it("repeating a build with the same Idempotency_Key applies it once and returns the current state", () => {
    fc.assert(
      fc.property(arb, ({ level, built, cityCash, now, laterNow, repeats, key }) => {
        const city = { ...base, level, cityCash, buildings: [tower], maxisManor: built > 0 ? { level: built, unlockedAt: 1 } : undefined }

        const first = performMaxisManorAction(city, { type: "build" }, now, key)
        expect(first.ok).toBe(true)
        if (!first.ok) return
        expect(maxisManorStateOf(first.state).level).toBe(built + 1)
        expect(first.state.cityCash).toBeLessThan(cityCash)

        let current = first.state
        for (let i = 0; i < repeats; i++) {
          const again = performMaxisManorAction(current, { type: "build" }, laterNow, key)
          expect(again.ok).toBe(true)
          if (!again.ok) return
          expect(again.state).toEqual(first.state)
          current = again.state
        }
        expect(maxisManorStateOf(current).level).toBe(built + 1)
        expect(current.cityCash).toBe(first.state.cityCash)
      }),
      { numRuns: 100 },
    )
  })
})
