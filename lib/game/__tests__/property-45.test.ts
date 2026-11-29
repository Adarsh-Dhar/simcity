// Feature: simcity-buildit-parity, Property 45: Global_Trade_HQ offer purchase validates affordability, storage, and offer validity
// **Validates: Requirements 13.15, 13.16, 13.17, 13.18**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { RESOURCES, SIMULATED_SIMULATED_RESOURCE_REFERENCE_PRICES } from "../config"
import { storageCapacity, storageUsed } from "../engine"
import { buyGlobalOffer } from "../trade"
import type { CityState, StorableId, TradeOffer } from "../types"
import { BASE_TIME, freshCity } from "../test-utils"

const ITEMS = Object.keys(SIMULATED_SIMULATED_RESOURCE_REFERENCE_PRICES) as StorableId[]
const FILLER = RESOURCES[0]

function cityWith(offer: TradeOffer, free: number, simoleons: number): CityState {
  const base = freshCity("p45", BASE_TIME)
  const cap = storageCapacity(base)
  const others = storageUsed({ ...base.inventory, [FILLER]: 0 })
  return {
    ...base,
    simoleons,
    inventory: { ...base.inventory, [FILLER]: cap - free - others },
    globalOffers: [offer],
  }
}

const offerArb = fc.record({
  itemId: fc.constantFrom(...ITEMS),
  qty: fc.integer({ min: 1, max: 20 }),
  price: fc.integer({ min: 1, max: 5000 }),
})

function mk(p: { itemId: StorableId; qty: number; price: number }, sold = false): TradeOffer {
  return { id: "offer-p45", itemId: p.itemId, qty: p.qty, price: p.price, sold }
}

describe("Property 45: Global_Trade_HQ offer purchase validates affordability, storage, and offer validity", () => {
  it("affordable offer with room debits the price, adds the units and marks the offer sold", () => {
    fc.assert(
      fc.property(offerArb, fc.integer({ min: 0, max: 1000 }), fc.integer({ min: 0, max: 50 }), (p, extraCoins, extraRoom) => {
        const city = cityWith(mk(p), p.qty + extraRoom, p.price + extraCoins)
        const before = city.inventory[p.itemId] ?? 0
        const res = buyGlobalOffer(city, "offer-p45", BASE_TIME)
        expect(res.ok).toBe(true)
        if (!res.ok) return
        expect(res.state.simoleons).toBe(extraCoins)
        expect(res.state.inventory[p.itemId]).toBe(before + p.qty)
        expect(res.state.globalOffers[0].sold).toBe(true)
      }),
      { numRuns: 100 },
    )
  })

  it("insufficient Simoleons is rejected as unaffordable and changes nothing", () => {
    fc.assert(
      fc.property(offerArb, fc.integer({ min: 1, max: 5000 }), (p, shortBy) => {
        const city = cityWith(mk(p), p.qty + 10, Math.max(0, p.price - shortBy))
        const res = buyGlobalOffer(city, "offer-p45", BASE_TIME)
        expect(res.ok).toBe(false)
        if (res.ok) return
        expect(res.error.code).toBe("unaffordable")
        expect(city.globalOffers[0].sold).toBe(false)
      }),
      { numRuns: 100 },
    )
  })

  it("insufficient storage is rejected with storage_full and the offer stays purchasable", () => {
    fc.assert(
      fc.property(offerArb, (p) => {
        const city = cityWith(mk(p), p.qty - 1, p.price + 100)
        const res = buyGlobalOffer(city, "offer-p45", BASE_TIME)
        expect(res.ok).toBe(false)
        if (res.ok) return
        expect(res.error.code).toBe("storage_full")
        expect(city.simoleons).toBe(p.price + 100)
        expect(city.globalOffers[0].sold).toBe(false)
      }),
      { numRuns: 100 },
    )
  })

  it("a sold or unknown offer is rejected and a purchase cannot be repeated", () => {
    fc.assert(
      fc.property(offerArb, (p) => {
        const sold = cityWith(mk(p, true), p.qty + 10, p.price + 100)
        const r1 = buyGlobalOffer(sold, "offer-p45", BASE_TIME)
        expect(r1.ok).toBe(false)
        if (!r1.ok) expect(r1.error.code).toBe("already_settled")

        const fresh = cityWith(mk(p), p.qty + 10, p.price * 3)
        const r2 = buyGlobalOffer(fresh, "missing-offer", BASE_TIME)
        expect(r2.ok).toBe(false)

        const first = buyGlobalOffer(fresh, "offer-p45", BASE_TIME)
        expect(first.ok).toBe(true)
        if (!first.ok) return
        const again = buyGlobalOffer(first.state, "offer-p45", BASE_TIME)
        expect(again.ok).toBe(false)
        if (!again.ok) expect(again.error.code).toBe("already_settled")
      }),
      { numRuns: 100 },
    )
  })
})
