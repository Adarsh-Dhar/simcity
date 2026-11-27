import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { emptyPassState, enterSeason, type PassState } from "./mayorsPass"

const idArb = fc.string({ minLength: 1, maxLength: 12 })
const tiers = fc.uniqueArray(fc.integer({ min: 1, max: 100 }), { maxLength: 20 })

const stateArb: fc.Arbitrary<PassState> = fc
  .record({
    seasonId: idArb,
    points: fc.integer({ min: 0, max: 1_000_000 }),
    premiumUnlocked: fc.boolean(),
    premiumPlusUnlocked: fc.boolean(),
    free: tiers,
    premium: tiers,
    premium_plus: tiers,
  })
  .map((s) => ({
    seasonId: s.seasonId,
    progress: { points: s.points, premiumUnlocked: s.premiumUnlocked, premiumPlusUnlocked: s.premiumPlusUnlocked, seasonId: s.seasonId },
    claims: { free: s.free, premium: s.premium, premium_plus: s.premium_plus },
  }))

describe("Mayor's Pass season reset", () => {
  // Feature: buildit-mechanics-parity-rebuild, Property 25: New season progress always starts at zero
  it("Property 25: New season progress always starts at zero", () => {
    // **Validates: Requirements 12.5**
    fc.assert(
      fc.property(stateArb, idArb, (prev, nextId) => {
        fc.pre(nextId !== prev.seasonId)
        const next = enterSeason(prev, { id: nextId })
        expect(next.seasonId).toBe(nextId)
        expect(next.progress.points).toBe(0)
        expect(next.claims.free).toEqual([])
        expect(next.claims.premium).toEqual([])
        expect(next.claims.premium_plus).toEqual([])
        expect(next).toEqual(emptyPassState(nextId))
      }),
      { numRuns: 100 },
    )
  })
})
