import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { COMMUNITY_RANKS, type CommunityRank } from "../reputation"
import {
  SPEND_WEIGHT_BY_RANK,
  TREASURY_CONFIG,
  allocatedOf,
  computeAllocation,
  dailyBudgetOf,
  latePoolOf,
  lateRemainingOf,
  limitFor,
  remainingOf,
  rollAllowance,
  unallocatedOf,
} from "../treasury"

const cfg = { ...TREASURY_CONFIG }
const members = (spec: Partial<Record<CommunityRank, number>>) =>
  COMMUNITY_RANKS.flatMap((rank) => Array.from({ length: spec[rank] ?? 0 }, (_, i) => ({ id: `${rank}-${i}`, rank })))

describe("treasury -> daily budget", () => {
  it("is treasury x rate / period, floored", () => {
    expect(dailyBudgetOf(12_000, cfg)).toBe(80) // the design example: 12,000 x 20% / 30
    expect(dailyBudgetOf(0, cfg)).toBe(0)
    expect(dailyBudgetOf(-5, cfg)).toBe(0)
  })
})

describe("computeAllocation", () => {
  const roster = members({ newcomer: 20, resident: 10, contributor: 5, proven: 3, steward: 1 }) // 39 members, weight 58

  it("gives higher ranks larger limits in the design's 1 / 1.5 / 2 / 3 / 4 ratios", () => {
    const a = computeAllocation("2026-12-06", 120_000, roster, cfg)
    const per = Object.fromEntries(a.byRank.map((r) => [r.rank, r.perMember]))
    expect(per.newcomer).toBeLessThan(per.resident)
    expect(per.resident).toBeLessThan(per.contributor)
    expect(per.contributor).toBeLessThan(per.proven)
    expect(per.proven).toBeLessThan(per.steward)
    expect(Math.abs(per.steward - 4 * per.newcomer)).toBeLessThanOrEqual(4) // flooring only
    expect(a.totalWeight).toBe(58)
  })

  it("never allocates more than the daily budget", () => {
    const a = computeAllocation("2026-12-06", 120_000, roster, cfg)
    expect(allocatedOf(a)).toBeLessThanOrEqual(a.budget)
    expect(a.floor).toBe(Math.floor(120_000 * 0.8))
  })

  it("uses largest-remainder shares so the design example keeps every rank distinct", () => {
    const a = computeAllocation("2026-12-06", 12_000, roster, cfg) // budget 80, pool 72
    expect(a.budget).toBe(80)
    expect(a.rosterPool).toBe(72)
    expect(a.limits["newcomer-0"]).toBe(1)
    expect(a.limits["resident-0"]).toBe(2)
    expect(a.limits["contributor-0"]).toBe(3)
    expect(a.limits["proven-0"]).toBe(4)
    expect(a.limits["steward-0"]).toBe(5)
    expect(allocatedOf(a)).toBe(72)
    expect(a.lateLimit).toBe(1)
    expect(a.lateSlots).toBe(8)
    expect(latePoolOf(a)).toBe(8)
    expect(lateRemainingOf(a)).toBe(8)
    expect(unallocatedOf(a)).toBe(0)
  })

  it("accounts for the whole budget across roster, late slots and remainder", () => {
    const a = computeAllocation("2026-12-06", 120_000, roster, cfg)
    expect(a.rosterPool).toBe(720)
    expect(allocatedOf(a)).toBe(720)
    expect(a.lateLimit).toBe(12)
    expect(a.lateSlots).toBe(6)
    expect(latePoolOf(a)).toBe(80)
    expect(unallocatedOf(a)).toBe(8)
    expect(allocatedOf(a) + lateRemainingOf(a) + unallocatedOf(a)).toBe(a.budget)
  })

  it("doesn't let a tiny community hand its first member the whole budget", () => {
    const a = computeAllocation("2026-12-06", 120_000, members({ newcomer: 1 }), cfg)
    expect(a.limits["newcomer-0"]).toBeLessThanOrEqual(Math.floor(a.pool / cfg.minTotalWeight))
  })

  it("handles an empty roster", () => {
    const a = computeAllocation("2026-12-06", 120_000, [], cfg)
    expect(a.limits).toEqual({})
    expect(a.lateSlots).toBeGreaterThan(0)
    expect(allocatedOf(a)).toBe(0)
  })

  it("holds a reserve for late joiners, who get a newcomer share until the slots run out", () => {
    const a = computeAllocation("2026-12-06", 120_000, roster, cfg)
    expect(limitFor(a, "someone-new")).toBe(a.lateLimit)
    const full = { ...a, lateClaimed: Array.from({ length: a.lateSlots }, (_, i) => `x${i}`) }
    expect(limitFor(full, "someone-new")).toBe(0)
    expect(limitFor(full, "x0")).toBe(a.lateLimit)
    expect(allocatedOf(full)).toBeLessThanOrEqual(a.budget)
  })

  it("property: allocated <= budget for any treasury, roster and config", () => {
    const rank = fc.constantFrom(...COMMUNITY_RANKS)
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 5_000_000 }),
        fc.array(rank, { maxLength: 80 }),
        fc.integer({ min: 1, max: 100 }),
        fc.integer({ min: 1, max: 60 }),
        fc.integer({ min: 0, max: 50 }),
        (treasury, ranks, ratePct, periodDays, lateReservePct) => {
          const c = { ...cfg, spendRatePct: ratePct, periodDays, lateReservePct }
          const a = computeAllocation("d", treasury, ranks.map((r, i) => ({ id: `p${i}`, rank: r })), c)
          const full = { ...a, lateClaimed: Array.from({ length: a.lateSlots }, (_, i) => `late${i}`) }
          expect(allocatedOf(full)).toBeLessThanOrEqual(a.budget)
          for (const v of Object.values(a.limits)) expect(v).toBeGreaterThanOrEqual(0)
        },
      ),
    )
  })

  it("property: a higher rank never gets a smaller limit", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 5_000_000 }), fc.array(fc.constantFrom(...COMMUNITY_RANKS), { maxLength: 60 }), (treasury, ranks) => {
        const a = computeAllocation("d", treasury, ranks.map((r, i) => ({ id: `p${i}`, rank: r })), cfg)
        const order = COMMUNITY_RANKS.map((r) => a.byRank.find((x) => x.rank === r)!).filter((row) => row.count > 0).map((row) => row.perMember)
        for (let i = 1; i < order.length; i++) expect(order[i]).toBeGreaterThanOrEqual(order[i - 1])
        expect(SPEND_WEIGHT_BY_RANK.steward).toBeGreaterThan(SPEND_WEIGHT_BY_RANK.newcomer)
      }),
    )
  })
})

describe("rollAllowance", () => {
  it("starts fresh with no history", () => {
    expect(rollAllowance(undefined, "2026-12-06", 20, cfg)).toEqual({ date: "2026-12-06", limit: 20, carry: 0, spent: 0 })
  })

  it("keeps today's spend and only refreshes the limit", () => {
    const prev = { date: "2026-12-06", limit: 20, carry: 5, spent: 12 }
    expect(rollAllowance(prev, "2026-12-06", 30, cfg)).toEqual({ ...prev, limit: 30 })
  })

  it("carries unused allowance from yesterday, capped at two days of today's limit", () => {
    expect(rollAllowance({ date: "2026-12-05", limit: 20, carry: 0, spent: 5 }, "2026-12-06", 20, cfg).carry).toBe(15)
    expect(rollAllowance({ date: "2026-12-05", limit: 100, carry: 100, spent: 0 }, "2026-12-06", 20, cfg).carry).toBe(40)
  })

  it("expires anything older than yesterday, and handles month boundaries", () => {
    expect(rollAllowance({ date: "2026-12-04", limit: 20, carry: 0, spent: 0 }, "2026-12-06", 20, cfg).carry).toBe(0)
    expect(rollAllowance({ date: "2026-11-30", limit: 20, carry: 0, spent: 0 }, "2026-12-01", 20, cfg).carry).toBe(20)
  })

  it("remaining never goes negative", () => {
    expect(remainingOf({ limit: 10, carry: 0, spent: 15 })).toBe(0)
  })
})
