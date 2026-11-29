// Feature: simcity-buildit-parity, Property 43: Proceeds collection and listing cancellation/expiry round-trip correctly
// **Validates: Requirements 13.8, 13.9, 13.10, 13.11, 13.12**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { HOUR_MS, RESOURCES, TRADE, SIMULATED_SIMULATED_RESOURCE_REFERENCE_PRICES } from "../config"
import { storageCapacity, storageUsed } from "../engine"
import { cancelListing, collectListingProceeds, collectReturnQueue, settleTrade } from "../trade"
import type { CityState, StorableId, TradeListing } from "../types"
import { BASE_TIME, freshCity } from "../test-utils"

const ITEMS = Object.keys(SIMULATED_SIMULATED_RESOURCE_REFERENCE_PRICES) as StorableId[]
const FILLER = RESOURCES[0]

function cityWith(listing: TradeListing, free: number): CityState {
  const base = freshCity("p43", BASE_TIME)
  const cap = storageCapacity(base)
  const others = storageUsed({ ...base.inventory, [FILLER]: 0 })
  return { ...base, inventory: { ...base.inventory, [FILLER]: cap - free - others }, tradeListings: [listing] }
}

function listingArb(minQty = 1) {
  return fc.record({
    itemId: fc.constantFrom(...ITEMS),
    qty: fc.integer({ min: minQty, max: 40 }),
    proceeds: fc.integer({ min: 0, max: 5000 }),
  })
}

function mk(p: { itemId: StorableId; qty: number; proceeds: number }): TradeListing {
  return {
    id: "lst-p43",
    buildingId: "depot",
    itemId: p.itemId,
    qty: p.qty,
    price: SIMULATED_SIMULATED_RESOURCE_REFERENCE_PRICES[p.itemId],
    expiresAt: BASE_TIME + TRADE.listingDurationHours * HOUR_MS,
    proceeds: p.proceeds,
  }
}

describe("Property 43: Proceeds collection and listing cancellation/expiry round-trip correctly", () => {
  it("collecting adds proceeds to Simoleons, zeroes them and writes one market_trade entry", () => {
    fc.assert(
      fc.property(listingArb(0), fc.integer({ min: 1, max: 5000 }), (p, proceeds) => {
        const city = cityWith(mk({ ...p, proceeds }), 100)
        const res = collectListingProceeds(city, "lst-p43", BASE_TIME)
        expect(res.ok).toBe(true)
        if (!res.ok) return
        expect(res.state.simoleons).toBe(city.simoleons + proceeds)
        const l = res.state.tradeListings.find((x) => x.id === "lst-p43")
        if (l) expect(l.proceeds).toBe(0)
        else expect(p.qty).toBe(0)
        const added = res.state.ledger.slice(city.ledger.length)
        expect(added).toHaveLength(1)
        expect(added[0].kind).toBe("market_trade")
        expect(added[0].delta).toBe(proceeds)
      }),
      { numRuns: 100 },
    )
  })

  it("cancelling with room returns units, frees the slot and keeps proceeds collectible", () => {
    fc.assert(
      fc.property(listingArb(), fc.integer({ min: 0, max: 50 }), (p, extra) => {
        const city = cityWith(mk(p), p.qty + extra)
        const before = city.inventory[p.itemId] ?? 0
        const res = cancelListing(city, "lst-p43", BASE_TIME)
        expect(res.ok).toBe(true)
        if (!res.ok) return
        expect(res.state.inventory[p.itemId]).toBe(before + p.qty)
        const l = res.state.tradeListings.find((x) => x.id === "lst-p43")
        if (p.proceeds > 0) {
          expect(l?.qty).toBe(0)
          expect(l?.proceeds).toBe(p.proceeds)
          const col = collectListingProceeds(res.state, "lst-p43", BASE_TIME)
          expect(col.ok).toBe(true)
          if (col.ok) {
            expect(col.state.simoleons).toBe(res.state.simoleons + p.proceeds)
            expect(col.state.tradeListings).toHaveLength(0)
          }
        } else {
          expect(l).toBeUndefined()
        }
      }),
      { numRuns: 100 },
    )
  })

  it("cancelling without room is rejected with storage_full and keeps the listing active", () => {
    fc.assert(
      fc.property(listingArb(), (p) => {
        const city = cityWith(mk(p), p.qty - 1)
        const res = cancelListing(city, "lst-p43", BASE_TIME)
        expect(res.ok).toBe(false)
        if (res.ok) return
        expect(res.error.code).toBe("storage_full")
        expect(city.tradeListings[0].qty).toBe(p.qty)
      }),
      { numRuns: 100 },
    )
  })

  it("expiry returns units to the Inventory when they fit, else queues them until capacity frees", () => {
    fc.assert(
      fc.property(listingArb(), fc.boolean(), (p, fits) => {
        // price above band => no simulated sales, so the full quantity is unsold at expiry
        const listing = { ...mk(p), price: SIMULATED_SIMULATED_RESOURCE_REFERENCE_PRICES[p.itemId] * 10 }
        const city = cityWith(listing, fits ? p.qty : p.qty - 1)
        const before = city.inventory[p.itemId] ?? 0
        const out = settleTrade(city, BASE_TIME, listing.expiresAt + 1)
        const remaining = out.tradeListings.find((l) => l.id === "lst-p43")
        if (p.proceeds > 0) expect(remaining?.qty).toBe(0)
        else expect(remaining).toBeUndefined()
        if (fits) {
          expect(out.inventory[p.itemId]).toBe(before + p.qty)
          expect(out.tradeReturnQueue[p.itemId] ?? 0).toBe(0)
          return
        }
        expect(out.inventory[p.itemId] ?? 0).toBe(before)
        expect(out.tradeReturnQueue[p.itemId]).toBe(p.qty)
        const blocked = collectReturnQueue(out, p.itemId, listing.expiresAt + 2)
        expect(blocked.ok).toBe(false)
        if (!blocked.ok) expect(blocked.error.code).toBe("storage_full")
        const freed = { ...out, inventory: { ...out.inventory, [FILLER]: (out.inventory[FILLER] ?? 0) - p.qty } }
        expect(storageUsed(freed.inventory) + p.qty).toBeLessThanOrEqual(storageCapacity(freed))
        const ok = collectReturnQueue(freed, p.itemId, listing.expiresAt + 2)
        expect(ok.ok).toBe(true)
        if (ok.ok) {
          expect(ok.state.inventory[p.itemId]).toBe(before + p.qty)
          expect(ok.state.tradeReturnQueue[p.itemId] ?? 0).toBe(0)
        }
      }),
      { numRuns: 100 },
    )
  })
})
