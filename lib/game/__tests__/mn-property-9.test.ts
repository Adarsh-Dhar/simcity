// Feature: mayors-network-online, Property 9: No crossed resting orders remain
// **Validates: Requirements 14.12**
import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { matchOrder, type OrderBook } from "../matching"
import type { MarketOrder, StorableId } from "../types"

const ITEM = "bricks" as StorableId
const REGION = "region-a"

const arbOrderSpec = fc.record({
  side: fc.constantFrom<"buy" | "sell">("buy", "sell"),
  quantity: fc.integer({ min: 1, max: 20 }),
  unitPrice: fc.integer({ min: 1, max: 15 }),
  accountId: fc.constantFrom("a1", "a2", "a3"),
})
type OrderSpec = { side: "buy" | "sell"; quantity: number; unitPrice: number; accountId: string }
const arbSequence = fc.array(arbOrderSpec, { minLength: 1, maxLength: 40 })

function toOrder(spec: OrderSpec, i: number): MarketOrder {
  return {
    id: `o${String(i).padStart(4, "0")}`,
    accountId: spec.accountId,
    cityId: `c-${spec.accountId}`,
    regionId: REGION,
    itemId: ITEM,
    side: spec.side,
    quantity: spec.quantity,
    filledQuantity: 0,
    unitPrice: spec.unitPrice,
    status: "open",
    createdAt: 1000 + i,
    expiresAt: 1_000_000,
  }
}

describe("Property 9: No crossed resting orders remain", () => {
  it("never leaves a resting buy priced >= a resting sell", () => {
    fc.assert(
      fc.property(arbSequence, (specs) => {
        let book: OrderBook = { itemId: ITEM, regionId: REGION, buys: [], sells: [] }
        specs.forEach((spec, i) => {
          book = matchOrder(book, toOrder(spec, i)).book
          for (const b of book.buys) {
            for (const s of book.sells) {
              expect(b.unitPrice).toBeLessThan(s.unitPrice)
            }
          }
        })
      }),
      { numRuns: 200 },
    )
  })

  it("does not cross a simple exact-price pair", () => {
    let book: OrderBook = { itemId: ITEM, regionId: REGION, buys: [], sells: [] }
    book = matchOrder(book, toOrder({ side: "sell", quantity: 5, unitPrice: 4, accountId: "a1" }, 0)).book
    book = matchOrder(book, toOrder({ side: "buy", quantity: 5, unitPrice: 4, accountId: "a2" }, 1)).book
    expect(book.buys).toHaveLength(0)
    expect(book.sells).toHaveLength(0)
  })
})
