// Feature: mayors-network-online, Property 17: Leaderboard ranks form a strict total order
import { describe, it, expect } from "vitest"
import fc from "fast-check"
import { rankEntries, compareEntries, type LeaderboardInput } from "../leaderboard"

// Small ranges force frequent ties on value and reachedAt.
const entriesArb = fc
  .uniqueArray(fc.string({ minLength: 1, maxLength: 6 }), { minLength: 0, maxLength: 40 })
  .chain((ids) =>
    fc.tuple(
      ...ids.map((accountId) =>
        fc.record({
          accountId: fc.constant(accountId),
          value: fc.integer({ min: 0, max: 5 }),
          reachedAt: fc.integer({ min: 0, max: 5 }),
        }),
      ),
    ),
  ) as fc.Arbitrary<LeaderboardInput[]>

describe("Property 17: Leaderboard ranks form a strict total order", () => {
  /** **Validates: Requirements 21.9** */
  it("assigns every player a unique rank 1..N consistent with the comparator", () => {
    fc.assert(
      fc.property(entriesArb, (entries) => {
        const ranked = rankEntries(entries)
        expect(ranked.length).toBe(entries.length)
        expect(ranked.map((r) => r.rank)).toEqual(ranked.map((_, i) => i + 1))
        expect(new Set(ranked.map((r) => r.accountId)).size).toBe(entries.length)
        for (let i = 1; i < ranked.length; i++) {
          expect(compareEntries(ranked[i - 1], ranked[i])).toBeLessThan(0)
        }
      }),
      { numRuns: 100 },
    )
  })

  it("is independent of input order", () => {
    fc.assert(
      fc.property(entriesArb, fc.integer(), (entries, seed) => {
        const shuffled = [...entries].sort((a, b) => ((a.accountId.length * 31 + seed) % 7) - ((b.accountId.length * 17 + seed) % 7))
        expect(rankEntries(shuffled)).toEqual(rankEntries(entries))
      }),
      { numRuns: 100 },
    )
  })
})
