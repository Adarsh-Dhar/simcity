// Feature: simcity-buildit-parity, Property 41: Trade_Listing creation validates price, quantity, and slot availability
// **Validates: Requirements 13.2, 13.3, 13.4, 13.5**
import fc from "fast-check"
import { tradeDepotMaxPrice } from "../supply.catalogue"
import { describe, expect, it } from "vitest"
import { HOUR_MS, TRADE } from "../config"
import { createListing, depotSlotLimit, TRADE_DEPOT_ID } from "../trade"
import type { Building, CityState, StorableId, TradeListing } from "../types"
import { arbStorableId, BASE_TIME, freshCity } from "../test-utils"

const DEPOT_ID = "depot-1"

function depot(): Building {
  return {
    id: DEPOT_ID,
    type: TRADE_DEPOT_ID,
    x: 0,
    y: 0,
    rotation: 0,
    level: 1,
    status: "active",
    endsAt: null,
    buffer: 0,
    connected: true,
    jobs: [],
  }
}

function setup(itemId: StorableId, held: number, usedSlots: number, extraSlots = 0): CityState {
  const base = freshCity("p41", BASE_TIME)
  const listings: TradeListing[] = Array.from({ length: usedSlots }, (_, i) => ({
    id: `existing-${i}`,
    buildingId: DEPOT_ID,
    itemId,
    qty: 3,
    price: 1,
    expiresAt: BASE_TIME + HOUR_MS,
    proceeds: 0,
  }))
  return {
    ...base,
    buildings: [...base.buildings, depot()],
    inventory: { ...base.inventory, [itemId]: held },
    tradeListings: listings,
    ...(extraSlots > 0 ? { depotSlotPurchases: { [DEPOT_ID]: extraSlots } } : {}),
  }
}

const arbCase = fc.record({
  itemId: arbStorableId,
  held: fc.integer({ min: 1, max: 200 }),
  used: fc.integer({ min: 0, max: TRADE.maxDepotSlots }),
  extra: fc.integer({ min: 0, max: TRADE.maxDepotSlots }),
  qtySeed: fc.integer({ min: -5, max: 400 }),
  priceSeed: fc.integer({ min: -10, max: 5000 }),
})

describe("Property 41: Trade_Listing creation validates price, quantity, and slot availability", () => {
  it("accepts valid listings, rejects invalid ones with the right code, and leaves state unchanged on rejection", () => {
    fc.assert(
      fc.property(arbCase, ({ itemId, held, used, extra, qtySeed, priceSeed }) => {
        const city = setup(itemId, held, Math.min(used, TRADE.depotSlots + extra), extra)
        const slotLimit = depotSlotLimit(city, DEPOT_ID)
        // The seller picks any whole positive price; the sourced Trade Depot
        // maximum per unit is the only ceiling (null blocks the listing).
        const ceiling = tradeDepotMaxPrice(itemId)
        const priceOk = ceiling !== null && Number.isInteger(priceSeed) && priceSeed >= 1 && priceSeed <= ceiling
        const qtyOk = qtySeed >= 1 && qtySeed <= held
        const slotFree = used < slotLimit

        const result = createListing(city, DEPOT_ID, itemId, qtySeed, priceSeed, BASE_TIME)

        if (priceOk && qtyOk && slotFree) {
          expect(result.ok).toBe(true)
          if (!result.ok) return
          expect(result.state.inventory[itemId]).toBe(held - qtySeed)
          expect(result.state.tradeListings).toHaveLength(Math.min(used, slotLimit) + 1)
          const created = result.state.tradeListings.at(-1)!
          expect(created.buildingId).toBe(DEPOT_ID)
          expect(created.itemId).toBe(itemId)
          expect(created.qty).toBe(qtySeed)
          expect(created.price).toBe(priceSeed)
          // Listings advertise for TRADE.advertisementHours, then unsold units return.
          expect(created.advertisedUntil).toBe(BASE_TIME + TRADE.advertisementHours * HOUR_MS)
          expect(created.expiresAt).toBe(created.advertisedUntil)
        } else {
          expect(result.ok).toBe(false)
          if (result.ok) return
          const expected = !priceOk ? "invalid_state" : !qtyOk ? "insufficient_input" : "slots_full"
          expect(result.error.code).toBe(expected)
          expect(city.inventory[itemId]).toBe(held)
        }
      }),
      { numRuns: 200 },
    )
  })

  it("accepts any price up to the depot maximum and rejects just above it", () => {
    fc.assert(
      fc.property(arbStorableId, (itemId) => {
        const ceiling = tradeDepotMaxPrice(itemId)
        if (ceiling === null) {
          // No verified maximum: every price is rejected.
          const city = setup(itemId, 10, 0)
          expect(createListing(city, DEPOT_ID, itemId, 1, 1, BASE_TIME).ok).toBe(false)
          return
        }
        const city = setup(itemId, 10, 0)
        expect(createListing(city, DEPOT_ID, itemId, 1, 1, BASE_TIME).ok).toBe(true)
        expect(createListing(city, DEPOT_ID, itemId, 1, ceiling, BASE_TIME).ok).toBe(true)
        const above = createListing(city, DEPOT_ID, itemId, 1, ceiling + 1, BASE_TIME)
        expect(above.ok).toBe(false)
        if (!above.ok) expect(above.error.code).toBe("invalid_state")
      }),
      { numRuns: 100 },
    )
  })
})
