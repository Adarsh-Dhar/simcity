// Order concurrency tests (buildit-parity-completion task 25.1).
// 50+ concurrent Order submissions against one item in one Region.
// Feature: buildit-parity-completion, Property 76: Concurrent order conservation
// Feature: buildit-parity-completion, Property 77: Matching price and time priority hold under concurrency
// **Validates: Requirements 25.1, 25.2, 25.3, 25.4**
import fc from "fast-check"
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { createInitialCity } from "../../game/engine"
import { priceBand } from "../../game/trade"
import type { Building, CityState, StorableId } from "../../game/types"
import { createCity, loadCity } from "../cities"
import { resetConfigCache } from "../config"
import { closePool, query } from "../db"
import { placeOrder, type PlaceOrderResult } from "../market"
import { createTestRegion } from "./testRegion"

const databaseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""
const T0 = 1_700_000_000_000
const ITEM: StorableId = "metal"

const depot = {
  id: "depot-1",
  type: "trade_depot",
  x: 0,
  y: 0,
  rotation: 0,
  level: 1,
  status: "active",
  endsAt: null,
  buffer: 0,
  connected: true,
  jobs: [],
} as Building

describe.skipIf(!databaseUrl)("Order concurrency (database)", () => {
  let seq = 0

  beforeAll(() => {
    process.env.DATABASE_URL = databaseUrl
    process.env.SESSION_SIGNING_KEY ??= "test-signing-key-test-signing-key-0123456789"
    process.env.DB_POOL_MAX = "4"
    resetConfigCache()
  })
  afterAll(async () => {
    await closePool()
    delete process.env.DB_POOL_MAX
    resetConfigCache()
  })

  async function makeAccount(regionId: string): Promise<string> {
    const n = `${Date.now()}-${seq++}`
    const acct = await query<{ id: string }>(
      "INSERT INTO accounts (username, email, password_hash) VALUES ($1, $2, 'x') RETURNING id",
      [`oc-${n}`, `oc-${n}@example.com`],
    )
    const id = acct.rows[0].id
    const base = createInitialCity(`oc-${n}`, T0)
    const state: CityState = {
      ...base,
      simoleons: 100_000,
      inventory: { ...base.inventory, metal: 100 },
      buildings: [depot],
    }
    const created = await createCity(id, state, { regionId })
    if (!created.ok) throw new Error("city not created")
    return id
  }

  async function cityState(id: string): Promise<CityState> {
    const l = await loadCity(id)
    if (!l.ok) throw new Error("missing city")
    return l.city.state
  }

  /** Item units (inventory, return queue, sell escrow) and Simoleons (balance, buy escrow). */
  async function totals(ids: string[]) {
    let simoleons = 0
    let items = 0
    for (const id of ids) {
      const s = await cityState(id)
      simoleons += s.simoleons
      items += (s.inventory[ITEM] ?? 0) + (s.tradeReturnQueue?.[ITEM] ?? 0)
    }
    const open = await query<{ side: string; rem: string; unit_price: string }>(
      `SELECT side, (quantity - filled_quantity)::text AS rem, unit_price::text AS unit_price
         FROM market_orders WHERE account_id = ANY($1::uuid[]) AND status = 'open'`,
      [ids],
    )
    for (const o of open.rows) {
      if (o.side === "sell") items += Number(o.rem)
      else simoleons += Number(o.rem) * Number(o.unit_price)
    }
    return { simoleons, items }
  }

  // -------------------------------------------------------------------------
  it("Property 76/77: 60 concurrent orders on one item conserve totals, never overfill, trade at the resting price", async () => {
    const band = priceBand(ITEM)
    const lo = Math.ceil(band.min)
    const span = Math.max(1, Math.min(3, Math.floor(band.max) - lo + 1))

    await fc.assert(
      fc.asyncProperty(
        fc.array(
          fc.record({
            account: fc.integer({ min: 0, max: 14 }),
            side: fc.constantFrom("buy" as const, "sell" as const),
            quantity: fc.integer({ min: 1, max: 5 }),
            price: fc.integer({ min: 0, max: span - 1 }),
          }),
          { minLength: 60, maxLength: 80 },
        ),
        async (reqs) => {
          const regionId = await createTestRegion()
          const ids: string[] = []
          for (let i = 0; i < 15; i++) ids.push(await makeAccount(regionId))
          const before = await totals(ids)

          const settled = await Promise.allSettled(
            reqs.map((r, k) =>
              placeOrder({
                accountId: ids[r.account],
                side: r.side,
                itemId: ITEM,
                quantity: r.quantity,
                unitPrice: lo + r.price,
                clock: () => T0 + k,
              }),
            ),
          )
          expect(settled.filter((s) => s.status === "rejected").map((s) => String((s as PromiseRejectedResult).reason))).toEqual([])
          const results = settled.map((s) => (s as PromiseFulfilledResult<PlaceOrderResult>).value)
          const placed = results.flatMap((r) => (r.ok ? [r] : []))
          expect(placed.length).toBeGreaterThan(0)

          // Property 76: conservation. Fees are the only Simoleon sink.
          const fees = await query<{ fee: string }>(
            "SELECT coalesce(sum(fee), 0)::text AS fee FROM trade_executions WHERE region_id = $1",
            [regionId],
          )
          const after = await totals(ids)
          expect(after.items).toBe(before.items)
          expect(after.simoleons + Number(fees.rows[0].fee)).toBe(before.simoleons)

          // Property 76: no order over-filled, and fills equal recorded executions.
          const orders = await query<{ id: string; quantity: number; filled_quantity: number; unit_price: string; status: string }>(
            "SELECT id, quantity, filled_quantity, unit_price::text AS unit_price, status FROM market_orders WHERE region_id = $1",
            [regionId],
          )
          const byId = new Map(orders.rows.map((o) => [o.id, o]))
          const execs = await query<{ buy_order_id: string; sell_order_id: string; quantity: number; unit_price: string }>(
            "SELECT buy_order_id, sell_order_id, quantity, unit_price::text AS unit_price FROM trade_executions WHERE region_id = $1",
            [regionId],
          )
          expect(execs.rows.length).toBeGreaterThan(0) // the scenario really matched orders
          const filledByExec = new Map<string, number>()
          for (const e of execs.rows) {
            for (const oid of [e.buy_order_id, e.sell_order_id]) filledByExec.set(oid, (filledByExec.get(oid) ?? 0) + e.quantity)
          }
          for (const o of orders.rows) {
            expect(o.filled_quantity).toBeGreaterThanOrEqual(0)
            expect(o.filled_quantity).toBeLessThanOrEqual(o.quantity)
            expect(filledByExec.get(o.id) ?? 0).toBe(o.filled_quantity)
          }

          // Property 77: each trade is at the resting order's price, within the taker's limit.
          for (const r of placed) {
            for (const e of r.executions) {
              const restingId = e.buyOrderId === r.order.id ? e.sellOrderId : e.buyOrderId
              const resting = byId.get(restingId)!
              expect(Number(resting.unit_price)).toBe(e.unitPrice)
              if (r.order.side === "buy") expect(e.unitPrice).toBeLessThanOrEqual(r.order.unitPrice)
              else expect(e.unitPrice).toBeGreaterThanOrEqual(r.order.unitPrice)
            }
          }

          // The final book is not crossed.
          const open = orders.rows.filter((o) => o.status === "open")
          const buys = open.filter((o) => (placed.find((p) => p.order.id === o.id)?.order.side ?? "") === "buy")
          const sells = open.filter((o) => (placed.find((p) => p.order.id === o.id)?.order.side ?? "") === "sell")
          if (buys.length > 0 && sells.length > 0) {
            const bestBuy = Math.max(...buys.map((o) => Number(o.unit_price)))
            const bestSell = Math.min(...sells.map((o) => Number(o.unit_price)))
            expect(bestBuy).toBeLessThan(bestSell)
          }
        },
      ),
      { numRuns: 3, seed: 7625 },
    )
  }, 300_000)

  // -------------------------------------------------------------------------
  it("Property 77: 50 concurrent buys fill the cheapest, then the earliest, resting sells", async () => {
    const band = priceBand(ITEM)
    const P = Math.ceil(band.min)
    expect(P + 1).toBeLessThanOrEqual(Math.floor(band.max))

    const regionId = await createTestRegion()
    const sellers: string[] = []
    for (let i = 0; i < 21; i++) sellers.push(await makeAccount(regionId))
    const buyers: string[] = []
    for (let i = 0; i < 10; i++) buyers.push(await makeAccount(regionId))
    const all = [...sellers, ...buyers]
    const before = await totals(all)

    // Resting book, placed one at a time so creation order is known.
    // 20 sells of 3 units at P (earliest first), plus one dearer sell at P + 1 created earliest of all.
    const dear = await placeOrder({ accountId: sellers[20], side: "sell", itemId: ITEM, quantity: 3, unitPrice: P + 1, clock: () => T0 - 1 })
    if (!dear.ok) throw new Error(`dear sell failed: ${dear.error}`)
    const sameLevel: string[] = []
    for (let i = 0; i < 20; i++) {
      const r = await placeOrder({ accountId: sellers[i], side: "sell", itemId: ITEM, quantity: 3, unitPrice: P, clock: () => T0 + i })
      if (!r.ok) throw new Error(`sell ${i} failed: ${r.error}`)
      sameLevel.push(r.order.id)
    }

    // 50 concurrent single-unit buys that cross both price levels.
    const results = await Promise.all(
      Array.from({ length: 50 }, (_, k) =>
        placeOrder({ accountId: buyers[k % buyers.length], side: "buy", itemId: ITEM, quantity: 1, unitPrice: P + 1, clock: () => T0 + 1000 + k }),
      ),
    )
    for (const r of results) expect(r.ok).toBe(true)
    const execs = results.flatMap((r) => (r.ok ? r.executions : []))
    expect(execs).toHaveLength(50)
    // Price priority: every trade at the resting (cheaper) price, never the buyer's limit.
    for (const e of execs) expect(e.unitPrice).toBe(P)

    // Time priority: 50 units fill sells 0..15 fully (48) and sell 16 for 2; the rest are untouched.
    const filled = await query<{ id: string; filled_quantity: number }>(
      "SELECT id, filled_quantity FROM market_orders WHERE id = ANY($1::uuid[])",
      [sameLevel],
    )
    const fillOf = new Map(filled.rows.map((o) => [o.id, o.filled_quantity]))
    sameLevel.forEach((id, i) => expect(fillOf.get(id), `sell ${i}`).toBe(i < 16 ? 3 : i === 16 ? 2 : 0))
    const dearRow = await query<{ filled_quantity: number }>("SELECT filled_quantity FROM market_orders WHERE id = $1", [dear.order.id])
    expect(dearRow.rows[0].filled_quantity).toBe(0)

    const fees = await query<{ fee: string }>("SELECT coalesce(sum(fee), 0)::text AS fee FROM trade_executions WHERE region_id = $1", [regionId])
    const after = await totals(all)
    expect(after.items).toBe(before.items)
    expect(after.simoleons + Number(fees.rows[0].fee)).toBe(before.simoleons)
  }, 300_000)
})
