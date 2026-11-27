import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { createInitialCity } from "./engine"
import { VIP_MONTHLY_TIERS } from "./vip.catalogue"
import { rolloverVipMonth } from "./vip"

// Feature: buildit-mechanics-parity-rebuild, Property 30: VIP monthly points reset and reward delivery is idempotent per month
// **Validates: Requirements 14.3, 14.4, 14.8**
const JUNE = Date.UTC(2026, 5, 10, 12)
const tierCount = VIP_MONTHLY_TIERS.length

describe("Property 30: VIP rollover is idempotent per month", () => {
  it("delivers each reached-but-unclaimed reward once, resets points, and repeats are no-ops", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 8_000 }),
        fc.uniqueArray(fc.integer({ min: 0, max: tierCount - 1 }), { maxLength: tierCount }),
        fc.integer({ min: 1, max: 60 }),
        fc.integer({ min: 1, max: 5 }),
        (points, claimedRaw, daysLater, repeats) => {
          const claimed = claimedRaw.filter((i) => points >= VIP_MONTHLY_TIERS[i].threshold)
          const base = createInitialCity("vip-p30", 1)
          const city = { ...base, vip: { monthlyPoints: points, monthKey: "2026-06", claimedThisMonth: claimed, lastRolloverMonth: "2026-06" } }
          // always lands in a later month than June
          const next = Date.UTC(2026, 6, 1) + (daysLater - 1) * 86_400_000

          const expectedTiers = VIP_MONTHLY_TIERS.map((t, i) => i).filter((i) => points >= VIP_MONTHLY_TIERS[i].threshold && !claimed.includes(i))
          const first = rolloverVipMonth(city, next)
          expect(first.autoDelivered.map((d) => d.tier)).toEqual(expectedTiers)
          const sum = (k: "simoleons" | "cityCash") => expectedTiers.reduce((s, i) => s + (VIP_MONTHLY_TIERS[i].reward[k] ?? 0), 0)
          expect(first.city.simoleons).toBe(city.simoleons + sum("simoleons"))
          expect(first.city.cityCash).toBe(city.cityCash + sum("cityCash"))
          expect(first.city.vip?.monthlyPoints).toBe(0)
          expect(first.city.vip?.claimedThisMonth).toEqual([])

          let current = first.city
          for (let r = 0; r < repeats; r++) {
            const again = rolloverVipMonth(current, next)
            expect(again.autoDelivered).toEqual([])
            expect(again.city).toBe(current)
            current = again.city
          }
          expect(current.simoleons).toBe(first.city.simoleons)
          expect(current.cityCash).toBe(first.city.cityCash)
        },
      ),
      { numRuns: 100 },
    )
  })

  it("does not roll over when called again within the original month", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 8_000 }), (points) => {
        const base = createInitialCity("vip-p30", 1)
        const city = { ...base, vip: { monthlyPoints: points, monthKey: "2026-06", claimedThisMonth: [], lastRolloverMonth: "2026-06" } }
        const r = rolloverVipMonth(city, JUNE)
        expect(r.autoDelivered).toEqual([])
        expect(r.city).toBe(city)
      }),
      { numRuns: 100 },
    )
  })
})
