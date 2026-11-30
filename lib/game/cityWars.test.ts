import { describe, expect, it } from "vitest"
import { createInitialCity } from "./engine"
import type { CityState } from "./types"
import {
  activeDisasterMultipliers,
  applyAction,
  applyAttackAction,
  applyDisasterCard,
  chargeAttackCost,
  cooldownRemaining,
  repairBuilding,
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
  it("adds points to member and Club only while the attack phase runs", () => {
    const A0 = T0 + CITY_WARS_CONFIG.preparationMs // attack phase start
    let r = newRound("A", "B", T0)
    r = applyAction(r, "p1", "A", "graffiti", A0)
    r = applyAction(r, "p2", "A", "wrecking_crew", A0 + 1)
    r = applyAction(r, "p3", "B", "wrecking_crew", A0 + 2)
    expect(r.clubScores).toEqual({ A: 50, B: 40 })
    // Building, upgrade and production Actions score 0 (7.3)
    for (const k of ["placeBuilding", "upgradeBuilding", "expandPlot", "startProductionJob", "collectBuildingOutput"]) {
      expect(applyAction(r, "p1", "A", k, A0 + 5)).toBe(r)
    }
    const before = r
    expect(applyAction(r, "p1", "A", "graffiti", T0 + 1)).toBe(before) // preparation phase
    expect(applyAction(r, "p1", "A", "graffiti", A0 - 1)).toBe(before)
    expect(applyAction(r, "p1", "A", "graffiti", r.endsAt)).toBe(before)
    expect(applyAction(r, "p1", "A", "collectTaxes", A0 + 5)).toBe(before)
    expect(applyAction(r, "p1", "Z", "graffiti", A0 + 5)).toBe(before)
    expect(sumMemberScores(r, "A")).toBe(r.clubScores.A)
  })
})

describe("outcome and rewards (30.5-30.9)", () => {
  it("names the higher Club winner and rewards members with a score above zero", () => {
    const A0 = T0 + CITY_WARS_CONFIG.preparationMs
    let r = newRound("A", "B", T0)
    r = applyAction(r, "p1", "A", "wrecking_crew", A0)
    r = applyAction(r, "p2", "B", "graffiti", A0)
    expect(decideOutcome(r)).toEqual({ kind: "win", winner: "A", loser: "B" })
    const plan = planRewards(r)
    expect(plan.map((g) => `${g.type}:${g.accountId}`)).toEqual(["participation:p1", "winner:p1", "participation:p2"])
  })
  it("grants only participation on a tie", () => {
    const A0 = T0 + CITY_WARS_CONFIG.preparationMs
    let r = newRound("A", "B", T0)
    r = applyAction(r, "p1", "A", "graffiti", A0)
    r = applyAction(r, "p2", "B", "graffiti", A0)
    expect(decideOutcome(r).kind).toBe("tie")
    expect(planRewards(r).every((g) => g.type === "participation")).toBe(true)
  })
  it("round-end processing is idempotent and waits for the end time", () => {
    const A0 = T0 + CITY_WARS_CONFIG.preparationMs
    let r = newRound("A", "B", T0)
    r = applyAction(r, "p1", "A", "graffiti", A0)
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

describe("combat rules (7.4, 7.5, 7.8, 7.9, 7.10, 8.2, 8.5)", () => {
  const city = (): CityState => {
    const c = createInitialCity("t", 0)
    const mk = (id: string): CityState["buildings"][number] => ({ ...c.buildings[0], id, type: "cottage", status: "active" })
    return { ...c, buildings: ["b1", "b2", "b3", "b4"].map(mk), simoleons: 5000 }
  }
  it("is deterministic in (state, action, seed) and damages the configured count", () => {
    const a = applyAttackAction(city(), "wrecking_crew", "s1")
    const b = applyAttackAction(city(), "wrecking_crew", "s1")
    expect(a).toEqual(b)
    if (a.ok) {
      expect(a.damaged).toHaveLength(2)
      for (const id of a.damaged) expect(a.state.damagedBuildings?.[id]).toBe(25)
    }
  })
  it("halves points under defence and charges cost and cooldown", () => {
    const r = applyAttackAction(city(), "wrecking_crew", 1, true)
    expect(r.ok && r.points).toBe(20)
    const c = chargeAttackCost(city(), "wrecking_crew")
    expect(c.ok && c.state.simoleons).toBe(4000)
    expect(cooldownRemaining("wrecking_crew", 1000, 1000 + 299_999)).toBe(1)
    expect(cooldownRemaining("wrecking_crew", 1000, 1000 + 300_000)).toBe(0)
  })
  it("repairs for a cost and rejects undamaged buildings", () => {
    const hit = applyAttackAction(city(), "graffiti", 7)
    if (!hit.ok) throw new Error("attack failed")
    const id = hit.damaged[0]
    const fixed = repairBuilding(hit.state, id)
    expect(fixed.ok && fixed.cost).toBe(100)
    expect(repairBuilding(city(), id)).toEqual({ ok: false, error: "not_damaged" })
  })
  it("disaster cards need ownership and expire", () => {
    expect(applyDisasterCard("comic-hand", 0, 0)).toEqual({ ok: false, error: "not_owned" })
    const r = applyDisasterCard("comic-hand", 1, 100)
    if (!r.ok) throw new Error("play failed")
    expect(activeDisasterMultipliers([r.effect], 101).production).toBe(0.5)
    expect(activeDisasterMultipliers([r.effect], r.effect.endsAt)).toEqual({ production: 1, income: 1 })
  })
})
