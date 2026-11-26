// Feature: mayors-network-online, Property 18: Increasing a metric never worsens rank
// **Validates: Requirements 21.10**
import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { rankEntries, type LeaderboardInput } from "../leaderboard"

const arbValue = fc.integer({ min: 0, max: 20 }) // small range forces many ties
const arbTime = fc.integer({ min: 0, max: 1_000_000 })

const arbEntries = fc
  .uniqueArray(fc.integer({ min: 0, max: 40 }), { minLength: 1, maxLength: 30 })
  .chain((ids) =>
    fc.tuple(
      ...ids.map((id) =>
        fc.record({
          accountId: fc.constant(`acc-${id}`),
          value: arbValue,
          reachedAt: arbTime,
        }),
      ),
    ),
  )

const rankOf = (entries: LeaderboardInput[], id: string) => rankEntries(entries).find((e) => e.accountId === id)!.rank

describe("Property 18: Increasing a metric never worsens rank", () => {
  it("raising one player's value (with a new, possibly later, reachedAt) while others are fixed never worsens their rank", () => {
    fc.assert(
      fc.property(
        arbEntries,
        fc.nat(),
        fc.integer({ min: 1, max: 20 }),
        arbTime,
        (entries, pick, delta, newTime) => {
          const target = entries[pick % entries.length]
          const before = rankOf(entries, target.accountId)
          const raised = entries.map((e) =>
            e.accountId === target.accountId
              ? { ...e, value: e.value + delta, reachedAt: Math.max(e.reachedAt, newTime) }
              : e,
          )
          expect(rankOf(raised, target.accountId)).toBeLessThanOrEqual(before)
        },
      ),
      { numRuns: 200 },
    )
  })

  it("a later reachedAt for the raised value still does not worsen rank", () => {
    const entries: LeaderboardInput[] = [
      { accountId: "a", value: 5, reachedAt: 10 },
      { accountId: "b", value: 6, reachedAt: 1 },
    ]
    const raised = [entries[0], { accountId: "b", value: 7, reachedAt: 999 }]
    expect(rankOf(raised, "b")).toBeLessThanOrEqual(rankOf(entries, "b"))
  })
})
