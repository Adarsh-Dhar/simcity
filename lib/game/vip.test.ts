import { describe, expect, it } from "vitest"
import { createInitialCity } from "./engine"
import {
  VIP_MONTHLY_TIERS,
  addEligiblePurchasePoints,
  convertPermanentVipPoints,
  eligiblePurchasePoints,
  nextVipTier,
  rolloverVipMonth,
  vipMonthKey,
  vipTimeRemaining,
} from "./vip"

const JUNE = Date.UTC(2026, 5, 10, 12)
const JULY = Date.UTC(2026, 6, 1, 0, 0, 1)

describe("vip monthly tiers", () => {
  it("keys months in UTC", () => {
    expect(vipMonthKey(Date.UTC(2026, 11, 31, 23, 59))).toBe("2026-12")
    expect(vipMonthKey(Date.UTC(2027, 0, 1))).toBe("2027-01")
  })

  it("awards points only for eligible purchases", () => {
    const city = createInitialCity("vip-a", 1)
    expect(eligiblePurchasePoints("golden_key_1")).toBeUndefined()
    expect(addEligiblePurchasePoints(city, "golden_key_1", JUNE).city).toBe(city)
    const bought = addEligiblePurchasePoints(city, "pass_premium", JUNE)
    expect(bought.city.vip?.monthlyPoints).toBe(eligiblePurchasePoints("pass_premium"))
  })

  it("rolls over once: delivers unclaimed reached tiers, resets points, repeat is a no-op", () => {
    const base = createInitialCity("vip-b", 1)
    const city = { ...base, vip: { monthlyPoints: VIP_MONTHLY_TIERS[1].threshold, monthKey: "2026-06", claimedThisMonth: [0] } }
    const first = rolloverVipMonth(city, JULY)
    expect(first.autoDelivered).toEqual([{ month: "2026-06", tier: 1, reward: VIP_MONTHLY_TIERS[1].reward }])
    expect(first.city.vip).toEqual({ monthlyPoints: 0, monthKey: "2026-07", claimedThisMonth: [], lastRolloverMonth: "2026-07" })
    const again = rolloverVipMonth(first.city, JULY)
    expect(again.autoDelivered).toEqual([])
    expect(again.city).toBe(first.city)
  })

  it("reports next tier and time remaining", () => {
    expect(nextVipTier(0)?.pointsNeeded).toBe(VIP_MONTHLY_TIERS[0].threshold)
    expect(nextVipTier(VIP_MONTHLY_TIERS.at(-1)!.threshold)).toBeUndefined()
    expect(vipTimeRemaining(Date.UTC(2026, 5, 29, 22, 30))).toMatchObject({ days: 1, hours: 1, minutes: 30 })
  })

  it("converts permanent points once", () => {
    const city = createInitialCity("vip-c", 1)
    const first = convertPermanentVipPoints(city, 1_234, JUNE)
    expect(first.convertedPoints).toBe(123)
    expect(first.city.vip?.monthlyPoints).toBe(123)
    expect(first.city.vipMigratedAt).toBe(JUNE)
    const second = convertPermanentVipPoints(first.city, 1_234, JUNE + 1)
    expect(second.city).toBe(first.city)
    expect(second.convertedPoints).toBe(0)
  })
})
