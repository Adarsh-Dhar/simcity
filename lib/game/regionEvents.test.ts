// Unit and property tests for Regional_Event logic. Requirements: 23.1, 23.2, 23.3, 23.4, 23.7
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import {
  activeWindow,
  addScore,
  EVENT_TEMPLATES,
  eventWindow,
  planRewards,
  rankScores,
  type EventScores,
} from "./regionEvents"

const T = EVENT_TEMPLATES[0]

describe("event windows (23.1)", () => {
  it("is deterministic, second-aligned and contains the time when active", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1_700_000_000_000, max: 1_900_000_000_000 }), fc.constantFrom(...EVENT_TEMPLATES), (t, tpl) => {
        const w = eventWindow(tpl, t)
        expect(eventWindow(tpl, t)).toEqual(w)
        expect(w.startsAt % 1000).toBe(0)
        expect(w.endsAt - w.startsAt).toBe(tpl.durationMs)
        expect(w.startsAt).toBeLessThanOrEqual(t)
        const a = activeWindow(tpl, t)
        expect(a === null ? t >= w.endsAt : t < w.endsAt).toBe(true)
      }),
    )
  })
})

describe("scoring (23.2, 23.7)", () => {
  const w = eventWindow(T, 1_750_000_000_000)
  it("adds template points for qualifying actions only", () => {
    const s = addScore({}, T, w, "a", "placeBuilding", w.startsAt + 5)
    expect(s.a).toEqual({ points: 10, reachedAt: w.startsAt + 5 })
    expect(addScore(s, T, w, "a", "collectTaxes", w.startsAt + 6)).toBe(s)
  })
  it("ignores actions at or after the end time", () => {
    const s: EventScores = { a: { points: 10, reachedAt: w.startsAt } }
    expect(addScore(s, T, w, "a", "placeBuilding", w.endsAt)).toBe(s)
    expect(addScore(s, T, w, "b", "placeBuilding", w.endsAt + 1000)).toBe(s)
  })
})

describe("ranking and rewards (23.3, 23.4)", () => {
  it("excludes zero scores, breaks ties by time then account id, and skips rewarded accounts", () => {
    const scores: EventScores = {
      b: { points: 20, reachedAt: 5 },
      a: { points: 20, reachedAt: 5 },
      c: { points: 30, reachedAt: 9 },
      z: { points: 0, reachedAt: 1 },
    }
    expect(rankScores(scores).map((e) => e.accountId)).toEqual(["c", "a", "b"])
    const plan = planRewards(T, scores, [])
    expect(plan.map((p) => p.accountId)).toEqual(["c", "a", "b"])
    expect(plan[0].simoleons).toBe(T.tiers[0].simoleons)
    expect(planRewards(T, scores, ["c", "a", "b"])).toEqual([])
  })
  it("never plans a reward for a zero score and plans each account at most once", () => {
    fc.assert(
      fc.property(
        fc.dictionary(fc.string({ minLength: 1, maxLength: 3 }), fc.record({ points: fc.integer({ min: 0, max: 50 }), reachedAt: fc.integer({ min: 0, max: 20 }) })),
        (scores) => {
          const plan = planRewards(T, scores, [])
          expect(new Set(plan.map((p) => p.accountId)).size).toBe(plan.length)
          for (const p of plan) expect(scores[p.accountId].points).toBeGreaterThan(0)
        },
      ),
    )
  })
})
