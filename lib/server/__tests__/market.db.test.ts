// Integration tests for order placement, matching, cancel and expiry.
// Requirements: 13.1-13.12, 14.1, 14.7, 18.1-18.8, 32.5
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from "vitest"
import { createInitialCity, storageCapacity } from "../../game/engine"
import type { Building, CityState } from "../../game/types"
import { createCity, loadCity } from "../cities"
import { resetConfigCache } from "../config"
import { TRADE } from "../../game/config"
import { closePool, query } from "../db"
import { createTestRegion } from "./testRegion"
import { cancelOrder, expireDueOrders, getOrderBook, listOrders, placeOrder } from "../market"

const databaseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""
const T0 = 1_700_000_000_000

const depot: Building = {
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

describe.skipIf(!databaseUrl)("Marketplace orders (database)", () => {
  let regionId = ""
  let seq = 0

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl
    process.env.SESSION_SIGNING_KEY ??= "test-signing-key-test-signing-key-0123456789"
    resetConfigCache()
  })
  // A fresh Region per test keeps the Order_Books independent.
  beforeEach(async () => {
    regionId = (await createTestRegion())
  })
  afterAll(async () => {
    await closePool()
  })

  async function makeAccount(over: Partial<CityState> = {}, withDepot = true): Promise<string> {
    const n = `${Date.now()}-${seq++}`
    const acct = await query<{ id: string }>(
      "INSERT INTO accounts (username, email, password_hash) VALUES ($1, $2, 'x') RETURNING id",
      [`mkt-${n}`, `mkt-${n}@example.com`],
    )
    const id = acct.rows[0].id
    const base = createInitialCity(`mkt-${n}`, T0)
    const state: CityState = {
      ...base,
      simoleons: 10_000,
      inventory: { ...base.inventory, timber: 0, stone: 0, planks: 0, metal: 50 },
      buildings: withDepot ? [depot] : [],
      ...over,
    }
    const created = await createCity(id, state, { regionId })
    if (!created.ok) throw new Error("city not created")
    return id
  }
  const state = async (id: string) => {
    const l = await loadCity(id)
    if (!l.ok) throw new Error("missing city")
    return l.city.state
  }
  const place = (accountId: string, side: "buy" | "sell", quantity: number, unitPrice: number, t = T0) =>
    placeOrder({ accountId, side, itemId: "metal", quantity, unitPrice, clock: () => t })

  it("rests a sell, matches a crossing buy at the resting price, refunds, fees and records both accounts", async () => {
    const seller = await makeAccount()
    const buyer = await makeAccount()
    const sell = await place(seller, "sell", 10, 8)
    expect(sell.ok).toBe(true)
    expect((await state(seller)).inventory.metal).toBe(40) // escrowed

    const buy = await place(buyer, "buy", 4, 12)
    if (!buy.ok) throw new Error(buy.error)
    expect(buy.executions).toHaveLength(1)
    expect(buy.executions[0]).toMatchObject({ quantity: 4, unitPrice: 8, fee: 1, sellerProceeds: 31, buyerRefund: 16 })
    expect(buy.order.status).toBe("filled")

    // buyer: paid 4*12 escrow, refunded 16 -> net 32; received 4 metal
    const b = await state(buyer)
    expect(b.simoleons).toBe(10_000 - 32)
    expect(b.inventory.metal).toBe(54)
    expect((await state(seller)).simoleons).toBe(10_000 + 31)

    const exec = await query("SELECT buyer_account_id, seller_account_id, quantity FROM trade_executions WHERE buy_order_id = $1", [buy.order.id])
    expect(exec.rows).toEqual([{ buyer_account_id: buyer, seller_account_id: seller, quantity: 4 }])
    const audit = await query("SELECT 1 FROM audit_log WHERE event_type = 'trade_execution' AND account_id = $1", [buyer])
    expect(audit.rows.length).toBe(1)
    const ledger = await query("SELECT delta FROM ledger_entries WHERE account_id = $1 AND resource = 'simoleons' ORDER BY id", [seller])
    expect(ledger.rows.map((r) => Number(r.delta))).toContain(31)

    const book = await getOrderBook(regionId, "metal", { clock: () => T0 })
    expect(book.sells).toEqual([{ unitPrice: 8, quantity: 6, orders: 1, oldestCreatedAt: T0 }])
  })

  it("rejects: no depot, unaffordable buy, bad quantity, untradable item, self trade", async () => {
    const noDepot = await makeAccount({}, false)
    expect(await place(noDepot, "sell", 1, 10)).toMatchObject({ ok: false, error: "trade_depot_required" })

    const a = await makeAccount()
    const before = await state(a)
    // Order-book prices are player-chosen; the sourced Trade Depot maximum
    // applies to Trade_Depot listings (createListing), not Market_Orders.
    expect(await placeOrder({ accountId: a, side: "buy", itemId: "metal", quantity: 1, unitPrice: 1e9, clock: () => T0 })).toMatchObject({
      ok: false,
      error: "invalid_request",
    })
    expect(await place(a, "sell", 0, 10)).toMatchObject({ ok: false, error: "invalid_request" })
    expect(await place(a, "sell", 51, 10)).toMatchObject({ ok: false, error: "invalid_request" })
    expect(await placeOrder({ accountId: a, side: "sell", itemId: "coins", quantity: 1, unitPrice: 1, clock: () => T0 })).toMatchObject({
      ok: false,
      error: "item_not_tradable",
    })
    expect(await state(a)).toEqual(before)

    expect((await place(a, "sell", 1, 10)).ok).toBe(true)
    expect(await place(a, "buy", 1, 10)).toMatchObject({ ok: false, error: "self_trade" })
  })

  it("idempotent placeOrder: identical replay returns the first result with no double fill; changed content is rejected (Req 1.8)", async () => {
    const seller = await makeAccount()
    const buyer = await makeAccount()
    expect((await place(seller, "sell", 10, 8)).ok).toBe(true)
    const args = { accountId: buyer, side: "buy" as const, itemId: "metal", quantity: 4, unitPrice: 12, idempotencyKey: "idem-key-0001", clock: () => T0 }
    const first = await placeOrder(args)
    if (!first.ok) throw new Error(first.error)
    const afterFirst = await state(buyer)
    const second = await placeOrder({ ...args, clock: () => T0 + 5_000 })
    expect(second).toEqual(first)
    expect(await state(buyer)).toEqual(afterFirst)
    const execs = await query("SELECT 1 FROM trade_executions WHERE buyer_account_id = $1", [buyer])
    expect(execs.rows).toHaveLength(1)
    const orders = await query("SELECT 1 FROM market_orders WHERE account_id = $1", [buyer])
    expect(orders.rows).toHaveLength(1)
    expect(await placeOrder({ ...args, quantity: 3 })).toMatchObject({
      ok: false,
      error: "invalid_request",
      fields: { idempotencyKey: "reused_with_different_content" },
    })
  })
  it("idempotent placeOrder: concurrent same-key requests apply once", async () => {
    const seller = await makeAccount()
    const buyer = await makeAccount()
    expect((await place(seller, "sell", 10, 8)).ok).toBe(true)
    const args = { accountId: buyer, side: "buy" as const, itemId: "metal", quantity: 2, unitPrice: 8, idempotencyKey: "idem-key-0002", clock: () => T0 }
    const rs = await Promise.all([placeOrder(args), placeOrder(args), placeOrder(args)])
    expect(rs.every((r) => r.ok)).toBe(true)
    expect(new Set(rs.map((r) => (r.ok ? r.order.id : ""))).size).toBe(1)
    const execs = await query("SELECT 1 FROM trade_executions WHERE buyer_account_id = $1", [buyer])
    expect(execs.rows).toHaveLength(1)
  })
  it("enforces listing slots", async () => {
    const a = await makeAccount()
    // One Trade Depot grants TRADE.depotSlots listing slots.
    for (let i = 0; i < TRADE.depotSlots; i++) expect((await place(a, "sell", 1, 10 + i)).ok).toBe(true)
    expect(await place(a, "sell", 1, 10 + TRADE.depotSlots)).toMatchObject({ ok: false, error: "slots_full" })
  })

  it("cancel returns escrow; expiry returns escrow and overflow items go to the return queue", async () => {
    const a = await makeAccount()
    const sell = await place(a, "sell", 10, 10)
    if (!sell.ok) throw new Error(sell.error)
    const cancelled = await cancelOrder({ accountId: a, orderId: sell.order.id, clock: () => T0 + 1 })
    expect(cancelled.ok).toBe(true)
    expect((await state(a)).inventory.metal).toBe(50)

    const buy = await place(a, "buy", 5, 10)
    if (!buy.ok) throw new Error(buy.error)
    expect((await state(a)).simoleons).toBe(10_000 - 50)
    expect(await expireDueOrders(buy.order.expiresAt + 1)).toBeGreaterThanOrEqual(1)
    expect((await state(a)).simoleons).toBe(10_000)
    expect((await listOrders(a, { clock: () => T0 })).find((o) => o.id === buy.order.id)?.status).toBe("expired")

    // Overflow: sell 10, fill the Inventory to capacity, then expire.
    const s2 = await place(a, "sell", 10, 10, T0 + 5)
    if (!s2.ok) throw new Error(s2.error)
    const city = await state(a)
    const cap = storageCapacity(city)
    const used = Object.values(city.inventory).reduce((n, v) => n + (v ?? 0), 0)
    const filled: CityState = { ...city, inventory: { ...city.inventory, timber: (city.inventory.timber ?? 0) + (cap - used) } }
    await query("UPDATE cities SET state = $2::jsonb WHERE account_id = $1", [a, JSON.stringify(filled)])
    await expireDueOrders(s2.order.expiresAt + 1)
    const after = await state(a)
    expect(after.tradeReturnQueue.metal).toBe(10)
    expect(after.inventory.metal).toBe(city.inventory.metal)
  })

  it("rate-limits after 31 create/cancel operations but still allows cancels", async () => {
    const a = await makeAccount()
    const first = await place(a, "sell", 1, 10)
    if (!first.ok) throw new Error(first.error)
    // 1 create + 15 cancel/create pairs = 31 operations.
    let id = first.order.id
    for (let i = 0; i < 15; i++) {
      expect((await cancelOrder({ accountId: a, orderId: id, clock: () => T0 + i })).ok).toBe(true)
      const r = await place(a, "sell", 1, 10, T0 + i)
      if (!r.ok) throw new Error(`${i}: ${r.error}`)
      id = r.order.id
    }
    expect(await place(a, "sell", 1, 11, T0 + 20)).toMatchObject({ ok: false, error: "rate_limited" })
    expect((await cancelOrder({ accountId: a, orderId: id, clock: () => T0 + 21 })).ok).toBe(true)
    // Period ends 10 minutes after it started.
    expect((await place(a, "sell", 1, 10, T0 + 14 + 10 * 60_000 + 1)).ok).toBe(true)
  })
})
