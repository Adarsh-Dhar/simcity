import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { createInitialCity } from "./engine"
import { convertPermanentVipPoints } from "./vip"
import { VIP_PERMANENT_CONVERSION_DIVISOR } from "./vip.catalogue"

// Feature: buildit-mechanics-parity-rebuild, Property 6: Migrations are idempotent and all-or-nothing
describe("Property 6: VIP conversion is idempotent and all-or-nothing", () => {
  it("converts once, floor(points / divisor), and a second run changes nothing", () => {
    // **Validates: Requirements 14.10**
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 10_000_000 }),
        fc.integer({ min: 1_700_000_000_000, max: 1_900_000_000_000 }),
        fc.integer({ min: 0, max: 10_000_000_000 }),
        (points, now, later) => {
          const city = createInitialCity("vip-prop", 1)
          const first = convertPermanentVipPoints(city, points, now)
          expect(first.convertedPoints).toBe(Math.floor(points / VIP_PERMANENT_CONVERSION_DIVISOR))
          expect(first.city.vip?.monthlyPoints).toBe(first.convertedPoints)
          expect(first.city.vipMigratedAt).toBe(now)
          const second = convertPermanentVipPoints(first.city, points, now + later)
          expect(second.city).toBe(first.city)
          expect(second.convertedPoints).toBe(0)
        },
      ),
      { numRuns: 100 },
    )
  })
})
