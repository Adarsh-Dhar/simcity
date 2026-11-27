import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { architectOffers, architectPurchased, architectWindow, buyArchitectOffer } from "./architect"
import { createInitialCity } from "./engine"

const ROTATION = 24 * 3_600_000
const base = createInitialCity("architect-prop", 0)

describe("Architect_Shop purchases", () => {
  // Feature: buildit-mechanics-parity-rebuild, Property 1: Purchases and upgrades are all-or-nothing
  // **Validates: Requirements 16.9, 16.10**
  it("succeeds with the full debit and grant iff offered, not yet bought and affordable; otherwise leaves the city unchanged", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 400 }),
        fc.integer({ min: 0, max: ROTATION - 1 }),
        fc.integer({ min: 0, max: 5 }),
        fc.boolean(),
        fc.integer({ min: 0, max: 3000 }),
        fc.boolean(),
        (window, offset, pick, alreadyBought, cash, unknownItem) => {
          const now = window * ROTATION + offset
          const offers = architectOffers(window)
          const offer = offers[pick % offers.length]
          const itemId = unknownItem ? "not-an-offer" : offer.itemId
          const city = {
            ...base,
            cityCash: cash,
            architectPurchases: alreadyBought ? { rotation: window, itemIds: [offer.itemId] } : undefined,
          }
          const before = JSON.parse(JSON.stringify(city))
          const r = buyArchitectOffer(city, itemId, now)
          expect(city).toEqual(before)
          const shouldSucceed = !unknownItem && !alreadyBought && cash >= offer.price
          expect(r.ok).toBe(shouldSucceed)
          if (r.ok) {
            expect(r.state.cityCash).toBe(cash - offer.price)
            expect(r.state.architectItems?.[offer.itemId]).toBe(offer.quantity)
            expect(architectPurchased(r.state, architectWindow(now))).toContain(offer.itemId)
          } else {
            const code = unknownItem ? "not_found" : alreadyBought ? "already_claimed" : "unaffordable"
            expect(r.error.code).toBe(code)
            expect(r.error.message.length).toBeGreaterThan(0)
          }
        },
      ),
      { numRuns: 200 },
    )
  })
})
