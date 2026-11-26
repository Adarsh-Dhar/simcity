// Feature: mayors-network-online, Property 8: Matching conserves items and currency
// **Validates: Requirements 14.10, 14.11**
import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { matchOrder } from "../matching"
import type { OrderBook } from "../matching"
import type { MarketOrder } from "../types"
import { arbIncomingOrders, arbOrderBook } from "../test-utils"

const left = (o: MarketOrder) => o.quantity - o.filledQuantity

/** Items held in escrow: unfilled quantity of every sell order. */
const itemsInBook = (b: OrderBook) => b.sells.reduce((s, o) => s + left(o), 0)
/** Simoleons held in escrow: unfilled quantity times limit price of every buy order. */
const cashInBook = (b: OrderBook) => b.buys.reduce((s, o) => s + left(o) * o.unitPrice, 0)

describe("Property 8: Matching conserves items and currency", () => {
  it("conserves total items and Simoleons across a sequence of incoming orders", () => {
    fc.assert(
      fc.property(arbOrderBook(), arbIncomingOrders(), (initial, incoming) => {
        let book = initial
        for (const order of incoming) {
          // Value entering the system with this order: sell items or buy escrow.
          const itemsIn = itemsInBook(book) + (order.side === "sell" ? left(order) : 0)
          const cashIn = cashInBook(book) + (order.side === "buy" ? left(order) * order.unitPrice : 0)

          const result = matchOrder(book, order)

          // Value now: remaining book escrow plus everything paid out by executions.
          const itemsDelivered = result.executions.reduce((s, e) => s + e.quantity, 0)
          const cashPaidOut = result.executions.reduce((s, e) => s + e.sellerProceeds + e.fee + e.buyerRefund, 0)
          expect(itemsInBook(result.book) + itemsDelivered).toBe(itemsIn)
          expect(cashInBook(result.book) + cashPaidOut).toBe(cashIn)
          for (const e of result.executions) {
            expect(e.sellerProceeds + e.fee + e.buyerRefund).toBe(e.unitPrice * e.quantity + e.buyerRefund)
          }
          book = result.book
        }
      }),
      { numRuns: 200 },
    )
  })

  it("leaves the book unchanged when an order is rejected", () => {
    const book: OrderBook = { itemId: "wood" as never, regionId: "region-1", buys: [], sells: [] }
    const bad = { id: "x", accountId: "a", cityId: "c", regionId: "region-1", itemId: "wood", side: "buy", quantity: 0,
      filledQuantity: 0, unitPrice: 5, status: "open", createdAt: 0, expiresAt: 1 } as MarketOrder
    const r = matchOrder(book, bad)
    expect(r.error?.code).toBe("invalid_quantity")
    expect(r.book).toBe(book)
    expect(r.executions).toEqual([])
  })
})
