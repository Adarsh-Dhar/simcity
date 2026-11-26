import { describe, expect, it } from "vitest"
import {
  applyAction,
  CITY_WARS_CONFIG,
  decideOutcome,
  matchClubs,
  newRound,
  nextRetry,
  planRewards,
  processRoundEnd,
  sumMemberScores,
} from "./cityWars"

const T0 = 1_000_000
const club = (id: string, memberCount: number) => ({ id, memberCount })

describe("matchClubs (30.1, 30.2)", () => {
  it("pairs Clubs within 5 members and leaves others unmatched", () => {
    const r = matchClubs([club("a", 3), club("b", 8), club("c", 30), club("d", 20)])
    expect(r.pairs).toEqual([["a", "b"]])
    expect([...r.unmatched].sort()).toEqual(["c", "d"])
  })
  it("does not match at a difference of 6 and leaves a lone Club waiting", () => {
    expect(matchClubs([club("a", 1), club("b", 7)])).toEqual({ pairs: [], unmatched: ["a", "b"] })
    expect(matchClubs([club("a", 1)])).toEqual({ pairs: [], unmatched: ["a"] })
  })
  it("uses each Club at most once", () => {
    const r = matchClubs([club("a", 5), club("b", 5), club("c", 5)])
    expect(r.pairs).toHaveLength(1)
    expect(r.unmatched).toHaveLength(1)
  })
})

describe("scoring (30.3, 30.4, 30.10)", () => {
  it("adds points to member and Club only while active", () => {
    let r = newRound("A", "B", T0)
    r = applyAction(r, "p1", "A", "placeBuilding", T0)
    r = applyAction(r, "p2", "A", "upgradeBuilding", T0 + 1)
    r = applyAction(r, "p3", "B", "expandPlot", T0 + 2)
    expect(r.clubScores).toEqual({ A: 25, B: 25 })
    const before = r
    expect(applyAction(r, "p1", "A", "placeBuilding", T0 - 1)).toBe(before)
    expect(applyAction(r, "p1", "A", "placeBuilding", r.endsAt)).toBe(before)
    expect(applyAction(r, "p1", "A", "collectTaxes", T0 + 5)).toBe(before)
    expect(applyAction(r, "p1", "Z", "placeBuilding", T0 + 5)).toBe(before)
    expect(sumMemberScores(r, "A")).toBe(r.clubScores.A)
  })
})

describe("outcome and rewards (30.5-30.9)", () => {
  it("names the higher Club winner and rewards members with a score above zero", () => {
    let r = newRound("A", "B", T0)
    r = applyAction(r, "p1", "A", "placeBuilding", T0)
    r = applyAction(r, "p2", "B", "collectBuildingOutput", T0)
    expect(decideOutcome(r)).toEqual({ kind: "win", winner: "A", loser: "B" })
    const plan = planRewards(r)
    expect(plan.map((g) => `${g.type}:${g.accountId}`)).toEqual(["participation:p1", "winner:p1", "participation:p2"])
  })
  it("grants only participation on a tie", () => {
    let r = newRound("A", "B", T0)
    r = applyAction(r, "p1", "A", "placeBuilding", T0)
    r = applyAction(r, "p2", "B", "placeBuilding", T0)
    expect(decideOutcome(r).kind).toBe("tie")
    expect(planRewards(r).every((g) => g.type === "participation")).toBe(true)
  })
  it("round-end processing is idempotent and waits for the end time", () => {
    let r = newRound("A", "B", T0)
    r = applyAction(r, "p1", "A", "placeBuilding", T0)
    expect(processRoundEnd(r, r.endsAt - 1).grants).toEqual([])
    const first = processRoundEnd(r, r.endsAt)
    expect(first.grants).toHaveLength(2)
    const again = processRoundEnd(first.round, r.endsAt + 5)
    expect(again.grants).toEqual([])
  })
})

describe("nextRetry (30.8)", () => {
  it("retries 3 times at 10 s then fails", () => {
    expect(nextRetry(0, 100)).toEqual({ status: "pending", attempts: 1, nextAttemptAt: 100 + CITY_WARS_CONFIG.retryIntervalMs })
    expect(nextRetry(2, 100).status).toBe("pending")
    expect(nextRetry(3, 100)).toEqual({ status: "failed", attempts: 4 })
  })
})
