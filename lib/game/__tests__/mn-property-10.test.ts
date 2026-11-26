// Feature: mayors-network-online, Property 10: Matching is deterministic
// **Validates: Requirements 14.13**
import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { matchOrder, type OrderBook } from "../matching"
import type { MarketOrder, MarketOrderSide, StorableId } from "../types"

const ITEM = "wood" as StorableId
const REGION = "r1"

const orderArb = (side: MarketOrderSide) =>
  fc.record({
    acct: fc.integer({ min: 1, max: 4 }),
    quantity: fc.integer({ min: 1, max: 20 }),
    unitPrice: fc.integer({ min: 1, max: 12 }),
    createdAt: fc.integer({ min: 0, max: 50 }),
  }).map((o, ): Omit<MarketOrder, "id"> => ({
    accountId: `a${o.acct}`,
    cityId: `c${o.acct}`,
    regionId: REGION,
    itemId: ITEM,
    side,
    quantity: o.quantity,
    filledQuantity: 0,
    unitPrice: o.unitPrice,
    status: "open",
    createdAt: o.createdAt,
    expiresAt: 1_000_000,
  }))

const sequenceArb = fc.array(
  fc.oneof(orderArb("buy"), orderArb("sell")),
  { minLength: 1, maxLength: 30 },
).map((orders) => orders.map((o, i): MarketOrder => ({ ...o, id: `o${String(i).padStart(3, "0")}` })))

const emptyBook = (): OrderBook => ({ itemId: ITEM, regionId: REGION, buys: [], sells: [] })

function run(orders: MarketOrder[]) {
  let book = emptyBook()
  const executions = []
  for (const o of orders) {
    const r = matchOrder(book, { ...o })
    book = r.book
    executions.push(...r.executions)
  }
  return { book, executions }
}

describe("Property 10: Matching is deterministic", () => {
  it("replaying the same fixed-order sequence yields identical executions and book", () => {
    fc.assert(
      fc.property(sequenceArb, (orders) => {
        const first = run(orders)
        const second = run(orders)
        expect(second.executions).toEqual(first.executions)
        expect(second.book).toEqual(first.book)
      }),
      { numRuns: 200 },
    )
  })

  it("does not depend on the caller's ordering of the resting side", () => {
    fc.assert(
      fc.property(sequenceArb, fc.integer({ min: 0, max: 1000 }), (orders, seed) => {
        const { book } = run(orders)
        const incoming: MarketOrder = {
          ...orders[0],
          id: "zz-incoming",
          side: seed % 2 ? "buy" : "sell",
          quantity: 1 + (seed % 25),
          filledQuantity: 0,
          unitPrice: 1 + (seed % 12),
          createdAt: 100,
        }
        const shuffled: OrderBook = { ...book, buys: [...book.buys].reverse(), sells: [...book.sells].reverse() }
        const a = matchOrder(book, incoming)
        const b = matchOrder(shuffled, incoming)
        expect(b.executions).toEqual(a.executions)
        expect(b.book).toEqual(a.book)
      }),
      { numRuns: 200 },
    )
  })
})
