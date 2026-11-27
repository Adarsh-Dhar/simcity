// Feature: buildit-mechanics-parity-rebuild, Property 1: Purchases and upgrades are all-or-nothing
// **Validates: Requirements 12.11, 12.12**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { MAYORS_PASS } from "./config"
import { createInitialCity } from "./engine"
import { applyPassPurchase, type PassProgress } from "./mayorsPass"

const NOW = 1_700_000_000_000
const trackArb = fc.constantFrom("premium" as const, "premium_plus" as const)
const progressArb = fc
  .tuple(fc.boolean(), fc.boolean(), fc.nat(100000))
  .map(([p, pp, points]): PassProgress => ({ points, premiumUnlocked: p || pp, premiumPlusUnlocked: pp }))
const cashArb = fc.integer({ min: 0, max: 5000 })

describe("Property 1: Purchases and upgrades are all-or-nothing (Premium+ activation)", () => {
  it("either charges the price and unlocks the track with its extras, or changes nothing", () => {
    fc.assert(
      fc.property(trackArb, progressArb, cashArb, (track, progress, cash) => {
        const city = { ...createInitialCity("c", NOW), cityCash: cash }
        const snapshot = JSON.stringify({ city, progress })
        const price = MAYORS_PASS.price[track]
        const alreadyOwned = track === "premium" ? progress.premiumUnlocked : progress.premiumPlusUnlocked
        const r = applyPassPurchase(city, progress, track, NOW, "k")
        // inputs are never mutated
        expect(JSON.stringify({ city, progress })).toBe(snapshot)
        if (alreadyOwned || cash < price) {
          expect(r.ok).toBe(false)
          return
        }
        expect(r.ok).toBe(true)
        if (!r.ok) return
        expect(r.city.cityCash).toBe(cash - price)
        expect(r.progress.premiumUnlocked).toBe(true)
        expect(r.progress.premiumPlusUnlocked).toBe(track === "premium_plus" ? true : progress.premiumPlusUnlocked)
        expect(r.progress.points).toBe(progress.points)
        if (track === "premium_plus") {
          expect(r.city.tempStorage).toEqual({
            amount: MAYORS_PASS.premiumPlusStorageBoost.amount,
            until: NOW + MAYORS_PASS.premiumPlusStorageBoost.durationMs,
          })
        } else {
          expect(r.city.tempStorage).toEqual(city.tempStorage)
        }
      }),
      { numRuns: 100 },
    )
  })
})
