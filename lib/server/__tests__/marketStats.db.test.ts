// Integration tests for Price_Statistics, trade history and execution recording.
// Requirements: 17.1, 17.2, 17.3, 17.4, 17.5, 17.8, 17.9
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from "vitest"
import { createInitialCity } from "../../game/engine"
import type { Building, CityState } from "../../game/types"
import { createCity, loadCity } from "../cities"
import { resetConfigCache } from "../config"
import { closePool, query } from "../db"
import { createTestRegion } from "./testRegion"
import { placeOrder } from "../market"
import { getPriceStats, getTradeHistory } from "../marketStats"

const databaseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""
const T0 = 1_700_000_000_000
const HOUR = 3_600_000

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

describe.skipIf(!databaseUrl)("Market statistics and history (database)", () => {
  let regionId = ""
  let seq = 0

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl
    process.env.SESSION_SIGNING_KEY ??= "test-signing-key-test-signing-key-0123456789"
    resetConfigCache()
  })
  beforeEach(async () => {
    regionId = (await createTestRegion())
  })
  afterAll(async () => {
    await query("DROP TRIGGER IF EXISTS fail_exec ON trade_executions")
    await closePool()
  })

  async function makeAccount(): Promise<string> {
    const n = `${Date.now()}-${seq++}`
    const acct = await query<{ id: string }>(
      "INSERT INTO accounts (username, email, password_hash) VALUES ($1, $2, 'x') RETURNING id",
      [`stat-${n}`, `stat-${n}@example.com`],
    )
    const base = createInitialCity(`stat-${n}`, T0)
    const state: CityState = {
      ...base,
      simoleons: 100_000,
      inventory: { ...base.inventory, metal: 500 },
      buildings: [depot],
    }
    const created = await createCity(acct.rows[0].id, state, { regionId })
    if (!created.ok) throw new Error("city not created")
    return acct.rows[0].id
  }
  const place = (accountId: string, side: "buy" | "sell", quantity: number, unitPrice: number, t: number) =>
    placeOrder({ accountId, side, itemId: "metal", quantity, unitPrice, clock: () => t })

  /** One fill: seller rests at `price`, buyer crosses at `t`. */
  async function trade(seller: string, buyer: string, qty: number, price: number, t: number) {
    const s = await place(seller, "sell", qty, price, t)
    const b = await place(buyer, "buy", qty, price, t)
    if (!s.ok || !b.ok) throw new Error("trade setup failed")
  }

  it("returns the reference fallback with no executions (17.4)", async () => {
    const stats = await getPriceStats(regionId, "metal", T0)
    expect(stats).toMatchObject({ dailyVolume: 0 })
    expect(stats.last).toBe(stats.dailyHigh)
    expect(stats.last).toBe(stats.weeklyAverage)
  })

  it("records executions with ms Server_Time and computes stats (17.1, 17.3, 17.5)", async () => {
    const seller = await makeAccount()
    const buyer = await makeAccount()
    await trade(seller, buyer, 2, 8, T0 - 3 * 24 * HOUR)
    await trade(seller, buyer, 2, 10, T0 - 2 * HOUR + 123)

    const rows = await query("SELECT quantity, unit_price::float8 AS p, region_id FROM trade_executions WHERE region_id = $1 ORDER BY executed_at", [regionId])
    expect(rows.rows).toEqual([
      { quantity: 2, p: 8, region_id: regionId },
      { quantity: 2, p: 10, region_id: regionId },
    ])
    const ms = await query<{ ms: string }>("SELECT floor(extract(epoch FROM max(executed_at)) * 1000)::text AS ms FROM trade_executions WHERE region_id = $1", [regionId])
    expect(Number(ms.rows[0].ms)).toBe(T0 - 2 * HOUR + 123)

    expect(await getPriceStats(regionId, "metal", T0)).toEqual({ last: 10, dailyHigh: 10, dailyLow: 10, dailyVolume: 2, weeklyAverage: 9 })
    // Two days later only the older-than-24h fallback applies.
    expect(await getPriceStats(regionId, "metal", T0 + 2 * 24 * HOUR)).toMatchObject({ last: 10, dailyHigh: 10, dailyLow: 10, dailyVolume: 0 })
  })

  it("rolls the whole execution back when recording the history entry fails (17.2)", async () => {
    const seller = await makeAccount()
    const buyer = await makeAccount()
    const s = await place(seller, "sell", 3, 8, T0)
    expect(s.ok).toBe(true)
    const before = async (id: string) => {
      const l = await loadCity(id)
      if (!l.ok) throw new Error("missing")
      return { sim: l.city.state.simoleons, metal: l.city.state.inventory.metal }
    }
    const sellerBefore = await before(seller)
    const buyerBefore = await before(buyer)

    await query(`CREATE OR REPLACE FUNCTION fail_exec_fn() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'history unavailable'; END $$ LANGUAGE plpgsql`)
    await query("CREATE TRIGGER fail_exec BEFORE INSERT ON trade_executions FOR EACH ROW EXECUTE FUNCTION fail_exec_fn()")
    try {
      await expect(place(buyer, "buy", 3, 8, T0 + 1000)).rejects.toThrow()
    } finally {
      await query("DROP TRIGGER fail_exec ON trade_executions")
    }

    expect(await before(seller)).toEqual(sellerBefore)
    expect(await before(buyer)).toEqual(buyerBefore)
    const open = await query("SELECT filled_quantity, status FROM market_orders WHERE account_id = $1", [seller])
    expect(open.rows).toEqual([{ filled_quantity: 0, status: "open" }])
    expect((await query("SELECT 1 FROM trade_executions WHERE region_id = $1", [regionId])).rows).toHaveLength(0)
  })

  it("pages history newest first, 50 per page, with a further-page flag (17.8, 17.9)", async () => {
    const seller = await makeAccount()
    const buyer = await makeAccount()
    const loner = await makeAccount()
    expect(await getTradeHistory(loner)).toEqual({ entries: [], hasMore: false })

    const so = await place(seller, "sell", 1, 8, T0)
    const bo = await place(buyer, "buy", 1, 8, T0)
    if (!so.ok || !bo.ok) throw new Error("setup")
    // 59 more synthetic executions against the same orders, at distinct times.
    await query(
      `INSERT INTO trade_executions (buy_order_id, sell_order_id, buyer_account_id, seller_account_id, region_id, item_id, quantity, unit_price, executed_at)
       SELECT $1, $2, $3, $4, $5, 'metal', 1, 8, to_timestamp(($6::float8 + g * 1000) / 1000.0) FROM generate_series(1, 59) g`,
      [bo.order.id, so.order.id, buyer, seller, regionId, T0],
    )
    await query(
      `INSERT INTO trade_contracts (proposer_account_id, recipient_account_id, offered, requested, expires_at, created_at)
       VALUES ($1, $2, '{}', '{}', now(), to_timestamp(($3::float8 + 500000) / 1000.0))`,
      [buyer, seller, T0],
    )

    const p0 = await getTradeHistory(buyer, 0)
    expect(p0.entries).toHaveLength(50)
    expect(p0.hasMore).toBe(true)
    expect(p0.entries[0].kind).toBe("contract")
    const times0 = p0.entries.map((e) => e.serverTime)
    expect(times0).toEqual([...times0].sort((a, b) => b - a))
    const p1 = await getTradeHistory(buyer, 1)
    expect(p1.entries).toHaveLength(11)
    expect(p1.hasMore).toBe(false)
    expect(p1.entries[0].serverTime).toBeLessThanOrEqual(times0[49])
  })
})
