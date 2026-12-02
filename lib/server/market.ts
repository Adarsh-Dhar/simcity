import { randomUUID } from "node:crypto"
import type { PoolClient } from "pg"
import { CURRENCY, HOUR_MS, MARKET, TRADE } from "../game/config"
import { settle, storageFree } from "../game/engine"
import { matchOrder, type OrderBook } from "../game/matching"
import type { CityState, MarketOrder, MarketOrderSide, StorableId, TradeExecution } from "../game/types"
import { isStorableId, totalDepotSlots, TRADE_DEPOT_ID } from "../game/trade"
import { ERROR_CODES, type ErrorCode } from "../shared/errorCodes"
import { writeAudit } from "./audit"
import { loadCity, updateCity, type StoredCity } from "./cities"
import { query, withTransaction } from "./db"
import { checkReplay, hashRequest, IdempotencyMismatchError, recordApplied } from "./idempotency"
import { writeLedger } from "./ledger"
import { loadSellFeeResolver } from "./marketFees"

/**
 * Marketplace order placement, matching, cancel and expiry
 * (Req 13.1-13.12, 14.1, 14.7, 14.8, 18.1-18.8, 32.5).
 *
 * Escrow lives in `market_orders`: a sell order holds its remaining quantity,
 * a buy order holds `remaining * unit_price` Simoleons. Everything for one
 * request happens in one transaction. Lock order is always: book advisory
 * lock, own City row, resting book rows (`FOR UPDATE`), counterparty City
 * rows. A thrown error anywhere rolls the whole execution back (Req 14.7).
 */

/** Per-order quantity maximum (Req 13.6). */
export const ORDER_MAX_QUANTITY = 1000
/** Open orders per Account across the Marketplace (Req 18.1). */
export const OPEN_ORDER_LIMIT = 20
/** Order creations plus cancellations that start the rate-limit period (Req 18.6). */
export const OPERATION_LIMIT = 31
export const OPERATION_WINDOW_MS = 10 * 60_000
export const RATE_LIMIT_PERIOD_MS = 10 * 60_000
export const ORDER_BOOK_DEPTH = 10

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface PlaceOrderInput {
  accountId: string
  side: MarketOrderSide
  itemId: string
  quantity: number
  unitPrice: number
  /**
   * Global_Trade_HQ purchase: the Sell_Listing being bought. The order is
   * rejected with `listing_unavailable` unless that listing is still open at
   * this price with enough quantity left (Req 15.5, 15.6).
   */
  listingId?: string
  /** Optional Idempotency_Key (Req 1.8): an identical replay returns the first result without a second fill. */
  idempotencyKey?: string
  clock?: () => number
}

export type MarketFailure = { ok: false; error: ErrorCode; fields?: Record<string, string>; retryAfterSeconds?: number }

export interface PlaceOrderSuccess {
  ok: true
  order: MarketOrder
  executions: TradeExecution[]
  city: CityState
  cityVersion: number
  serverTime: number
}
export type PlaceOrderResult = PlaceOrderSuccess | MarketFailure

export interface CancelOrderSuccess {
  ok: true
  order: MarketOrder
  city: CityState
  cityVersion: number
  serverTime: number
}
export type CancelOrderResult = CancelOrderSuccess | MarketFailure

export interface BookLevel {
  unitPrice: number
  quantity: number
  orders: number
  /** Epoch ms of the oldest open order at this price. */
  oldestCreatedAt: number
}
export interface OrderBookView {
  itemId: StorableId
  regionId: string
  buys: BookLevel[]
  sells: BookLevel[]
}

const fail = (error: ErrorCode, fields?: Record<string, string>): MarketFailure => ({ ok: false, error, fields })

// ---------------------------------------------------------------------------
// Row mapping
// ---------------------------------------------------------------------------

const ORDER_COLUMNS = `id, account_id, city_id, region_id, item_id, side, quantity, filled_quantity,
  unit_price::text AS unit_price, status,
  floor(extract(epoch FROM created_at) * 1000)::text AS created_ms,
  floor(extract(epoch FROM expires_at) * 1000)::text AS expires_ms`

interface OrderRow {
  id: string
  account_id: string
  city_id: string
  region_id: string
  item_id: string
  side: MarketOrderSide
  quantity: number
  filled_quantity: number
  unit_price: string
  status: MarketOrder["status"]
  created_ms: string
  expires_ms: string
}

function toOrder(r: OrderRow): MarketOrder {
  return {
    id: r.id,
    accountId: r.account_id,
    cityId: r.city_id,
    regionId: r.region_id,
    itemId: r.item_id as StorableId,
    side: r.side,
    quantity: r.quantity,
    filledQuantity: r.filled_quantity,
    unitPrice: Number(r.unit_price),
    status: r.status,
    createdAt: Number(r.created_ms),
    expiresAt: Number(r.expires_ms),
  }
}

const remaining = (o: MarketOrder) => o.quantity - o.filledQuantity
const ts = (n: string) => `to_timestamp(${n}::float8 / 1000.0)`

// ---------------------------------------------------------------------------
// Per-transaction City cache: loads (and locks) each City once, applies
// credits in memory, then writes each changed City plus its Ledger entries.
// ---------------------------------------------------------------------------

interface CachedCity {
  stored: StoredCity
  state: CityState
  own: boolean
}

class CityCache {
  private readonly cities = new Map<string, CachedCity>()
  constructor(
    private readonly client: PoolClient,
    private readonly now: number,
    private readonly reason: string,
  ) {}

  /** Loads and locks the City (settled to Server_Time when `settleToNow`). */
  async get(accountId: string, settleToNow = false): Promise<CachedCity> {
    const hit = this.cities.get(accountId)
    if (hit) return hit
    const loaded = await loadCity(accountId, { db: this.client, forUpdate: true })
    if (!loaded.ok) throw new Error(`city unavailable for account ${accountId}: ${loaded.error}`)
    const state = settleToNow ? settle(loaded.city.state, this.now).state : loaded.city.state
    const entry: CachedCity = { stored: loaded.city, state, own: settleToNow }
    this.cities.set(accountId, entry)
    return entry
  }

  async creditItems(accountId: string, itemId: StorableId, qty: number): Promise<void> {
    if (qty <= 0) return
    const c = await this.get(accountId)
    c.state = creditItem(c.state, itemId, qty)
  }

  async creditSimoleons(accountId: string, amount: number): Promise<void> {
    if (amount <= 0) return
    const c = await this.get(accountId)
    c.state = { ...c.state, simoleons: Math.min(CURRENCY.cap, c.state.simoleons + amount) }
  }

  /** Writes every City whose state changed, with Ledger entries. Returns the own City result. */
  async flush(ownAccountId?: string): Promise<{ city: CityState; version: number } | undefined> {
    let own: { city: CityState; version: number } | undefined
    const ids = [...this.cities.keys()].sort()
    for (const id of ids) {
      const c = this.cities.get(id)!
      if (c.state.simoleons < 0 || Object.values(c.state.inventory).some((v) => (v ?? 0) < 0)) {
        throw new Error("negative balance")
      }
      const changed = c.own || c.state !== c.stored.state
      if (!changed) continue
      const updated = await updateCity(id, c.state, c.stored.version, {
        db: this.client,
        lastSettledAt: c.own ? new Date(this.now) : undefined,
      })
      if (!updated.ok) throw new Error(`city update rejected: ${updated.error}`)
      await writeLedger(this.client, id, c.stored.id, c.stored.state, c.state, this.reason)
      if (id === ownAccountId) own = { city: updated.city.state, version: updated.city.version }
    }
    return own
  }
}

/** Adds items to the Inventory; whatever does not fit goes to the return queue (Req 13.10). */
export function creditItem(state: CityState, itemId: StorableId, qty: number): CityState {
  const free = storageFree(state)
  const toInventory = Math.min(qty, free)
  const overflow = qty - toInventory
  let next = state
  if (toInventory > 0) {
    next = { ...next, inventory: { ...next.inventory, [itemId]: (next.inventory[itemId] ?? 0) + toInventory } }
  }
  if (overflow > 0) {
    next = { ...next, tradeReturnQueue: { ...next.tradeReturnQueue, [itemId]: (next.tradeReturnQueue?.[itemId] ?? 0) + overflow } }
  }
  return next
}

async function returnEscrow(cache: CityCache, order: MarketOrder): Promise<void> {
  const left = remaining(order)
  if (left <= 0) return
  if (order.side === "sell") await cache.creditItems(order.accountId, order.itemId, left)
  else await cache.creditSimoleons(order.accountId, left * order.unitPrice)
}

// ---------------------------------------------------------------------------
// Locks and rate limiting
// ---------------------------------------------------------------------------

async function lockBook(client: PoolClient, regionId: string, itemId: string): Promise<void> {
  await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`market:${regionId}:${itemId}`])
}

async function recordOperation(client: PoolClient, accountId: string, kind: "create" | "cancel", now: number): Promise<void> {
  await client.query(`INSERT INTO market_operations (account_id, kind, created_at) VALUES ($1, $2, ${ts("$3")})`, [accountId, kind, now])
  const res = await client.query(
    `SELECT count(*)::int AS n FROM market_operations
      WHERE account_id = $1 AND created_at > ${ts("$2")} - make_interval(secs => $3::int) AND created_at <= ${ts("$2")}`,
    [accountId, now, OPERATION_WINDOW_MS / 1000],
  )
  if (res.rows[0].n >= OPERATION_LIMIT) {
    // Starts a period only when none is active, so cancels do not extend it (Req 18.6, 18.8).
    await client.query(
      `INSERT INTO market_rate_limits (account_id, limited_until)
       VALUES ($1, ${ts("$2")} + make_interval(secs => $3::int))
       ON CONFLICT (account_id) DO UPDATE SET limited_until = EXCLUDED.limited_until
       WHERE market_rate_limits.limited_until <= ${ts("$2")}`,
      [accountId, now, RATE_LIMIT_PERIOD_MS / 1000],
    )
  }
}

async function rateLimitRemainingSeconds(client: PoolClient, accountId: string, now: number): Promise<number> {
  const res = await client.query(
    `SELECT ceil(extract(epoch FROM (limited_until - ${ts("$2")})))::int AS secs
       FROM market_rate_limits WHERE account_id = $1 AND limited_until > ${ts("$2")}`,
    [accountId, now],
  )
  return res.rows[0]?.secs ?? 0
}

// ---------------------------------------------------------------------------
// Expiry (Req 13.10)
// ---------------------------------------------------------------------------

/** Expires due orders of one book. The caller must hold the book lock. */
async function expireBook(client: PoolClient, regionId: string, itemId: string, now: number, cache: CityCache): Promise<number> {
  const res = await client.query<OrderRow>(
    `SELECT ${ORDER_COLUMNS} FROM market_orders
      WHERE region_id = $1 AND item_id = $2 AND status = 'open' AND expires_at <= ${ts("$3")}
      ORDER BY id FOR UPDATE`,
    [regionId, itemId, now],
  )
  if (res.rows.length === 0) return 0
  const orders = res.rows.map(toOrder).sort((a, b) => (a.accountId < b.accountId ? -1 : a.accountId > b.accountId ? 1 : 0))
  for (const order of orders) {
    await returnEscrow(cache, order)
    await client.query("UPDATE market_orders SET status = 'expired' WHERE id = $1", [order.id])
    await writeAudit(client, order.accountId, "market_order_expired", {
      orderId: order.id,
      itemId,
      side: order.side,
      returned: remaining(order),
    })
  }
  return orders.length
}

/**
 * Expires every due order (or those matching `filter`), one transaction per
 * book. Safe to call from a scheduler or lazily before reads.
 */
export async function expireDueOrders(
  now: number = Date.now(),
  filter: { accountId?: string; regionId?: string; itemId?: string } = {},
): Promise<number> {
  const books = await query<{ region_id: string; item_id: string }>(
    `SELECT DISTINCT region_id, item_id FROM market_orders
      WHERE status = 'open' AND expires_at <= ${ts("$1")}
        AND ($2::uuid IS NULL OR account_id = $2)
        AND ($3::uuid IS NULL OR region_id = $3)
        AND ($4::text IS NULL OR item_id = $4)`,
    [now, filter.accountId ?? null, filter.regionId ?? null, filter.itemId ?? null],
  )
  let total = 0
  for (const b of books.rows) {
    total += await withTransaction(async (client) => {
      await lockBook(client, b.region_id, b.item_id)
      const cache = new CityCache(client, now, "market_expire")
      const n = await expireBook(client, b.region_id, b.item_id, now, cache)
      await cache.flush()
      return n
    })
  }
  return total
}

// ---------------------------------------------------------------------------
// Place
// ---------------------------------------------------------------------------

export async function placeOrder(input: PlaceOrderInput): Promise<PlaceOrderResult> {
  const now = (input.clock ?? Date.now)()
  const { accountId, side, itemId, quantity, unitPrice, listingId } = input
  return withTransaction(async (client): Promise<PlaceOrderResult> => {
    const peek = await client.query("SELECT region_id FROM cities WHERE account_id = $1", [accountId])
    if (peek.rows.length === 0) return fail(ERROR_CODES.notFound)
    const regionId: string | null = peek.rows[0].region_id
    if (!regionId) return fail(ERROR_CODES.notFound, { region: "no_region" })

    // The item id is only a lock key here; validated below before any write.
    await lockBook(client, regionId, itemId.slice(0, 64))
    const cache = new CityCache(client, now, "market_order")
    const own = await cache.get(accountId, true)
    if (own.stored.regionId !== regionId) return fail(ERROR_CODES.versionConflict)
    const city = own.state

    // Replay check under the City lock, before any mutating work (Req 1.8).
    const requestHash = hashRequest({ side, itemId, quantity, unitPrice, listingId })
    if (input.idempotencyKey !== undefined) {
      try {
        const replay = await checkReplay(accountId, input.idempotencyKey, requestHash, client)
        if (replay) return { ...(replay.result as Omit<PlaceOrderSuccess, "ok">), ok: true }
      } catch (e) {
        if (e instanceof IdempotencyMismatchError) return fail(ERROR_CODES.invalidRequest, { idempotencyKey: "reused_with_different_content" })
        throw e
      }
    }

    const waitSecs = await rateLimitRemainingSeconds(client, accountId, now)
    if (waitSecs > 0) return { ...fail(ERROR_CODES.rateLimited), retryAfterSeconds: waitSecs }

    const depots = city.buildings.filter((b) => b.type === TRADE_DEPOT_ID && b.status === "active").length
    if (depots === 0) return fail(ERROR_CODES.tradeDepotRequired)
    if (!isStorableId(itemId)) return fail(ERROR_CODES.itemNotTradable, { itemId: "not_tradable" })

    if (!Number.isInteger(quantity) || quantity < 1 || quantity > ORDER_MAX_QUANTITY) {
      return fail(ERROR_CODES.invalidRequest, { quantity: "out_of_range" })
    }
    if (!Number.isFinite(unitPrice) || unitPrice <= 0) return fail(ERROR_CODES.invalidRequest, { unitPrice: "must_be_positive" })
    // Order-book prices are player-chosen; the sourced Trade Depot maximum
    // applies to Trade_Depot listings (lib/game/trade.ts createListing),
    // not to Market_Orders.

    if (side === "sell") {
      if ((city.inventory[itemId] ?? 0) < quantity) return fail(ERROR_CODES.invalidRequest, { quantity: "insufficient_inventory" })
    } else if (city.simoleons < quantity * unitPrice) {
      return fail(ERROR_CODES.invalidRequest, { quantity: "insufficient_simoleons" })
    }

    const open = await client.query("SELECT count(*)::int AS n FROM market_orders WHERE account_id = $1 AND status = 'open'", [accountId])
    const openCount: number = open.rows[0].n
    if (openCount >= OPEN_ORDER_LIMIT) return fail(ERROR_CODES.openOrderLimit)
    if (openCount >= totalDepotSlots(city)) return fail(ERROR_CODES.slotsFull)

    // Self-trade: an own opposite order that this order would cross (Req 13.8, 18.3).
    const self = await client.query(
      `SELECT 1 FROM market_orders
        WHERE account_id = $1 AND region_id = $2 AND item_id = $3 AND status = 'open' AND side = $4
          AND (($4 = 'sell' AND unit_price <= $5) OR ($4 = 'buy' AND unit_price >= $5))
        LIMIT 1`,
      [accountId, regionId, itemId, side === "buy" ? "sell" : "buy", unitPrice],
    )
    if (self.rows.length > 0) return fail(ERROR_CODES.selfTrade)

    if (listingId !== undefined) {
      const wanted = side === "buy" ? await client.query(
        `SELECT 1 FROM market_orders
          WHERE id = $1 AND region_id = $2 AND item_id = $3 AND side = 'sell' AND status = 'open'
            AND expires_at > ${ts("$4")} AND unit_price = $5 AND quantity - filled_quantity >= $6`,
        [listingId, regionId, itemId, now, unitPrice, quantity],
      ) : { rows: [] }
      if (wanted.rows.length === 0) return fail(ERROR_CODES.listingUnavailable, { listingId: "unavailable" })
    }

    // Everything validated. Expire due orders, then lock and read the resting book.
    await expireBook(client, regionId, itemId, now, cache)
    const rest = await client.query<OrderRow>(
      `SELECT ${ORDER_COLUMNS} FROM market_orders
        WHERE region_id = $1 AND item_id = $2 AND status = 'open' ORDER BY id FOR UPDATE`,
      [regionId, itemId],
    )
    const resting = rest.rows.map(toOrder)
    const book: OrderBook = {
      itemId,
      regionId,
      buys: resting.filter((o) => o.side === "buy"),
      sells: resting.filter((o) => o.side === "sell"),
    }

    // Escrow (Req 13.3, 13.4).
    const funded = own.state
    own.state =
      side === "sell"
        ? { ...funded, inventory: { ...funded.inventory, [itemId]: (funded.inventory[itemId] ?? 0) - quantity } }
        : { ...funded, simoleons: funded.simoleons - quantity * unitPrice }

    const incoming: MarketOrder = {
      id: randomUUID(),
      accountId,
      cityId: own.stored.id,
      regionId,
      itemId,
      side,
      quantity,
      filledQuantity: 0,
      unitPrice,
      status: "open",
      createdAt: now,
      expiresAt: now + MARKET.defaultListingHours * HOUR_MS,
    }
    const feeResolver = await loadSellFeeResolver(client, [accountId, ...book.buys.map((o) => o.accountId), ...book.sells.map((o) => o.accountId)], now)
    const result = matchOrder(book, incoming, { sellFeeFractionFor: feeResolver })
    if (result.error) throw new Error(`matching rejected a validated order: ${result.error.code}`)

    const filled = result.executions.reduce((n, e) => n + e.quantity, 0)
    const final: MarketOrder = {
      ...incoming,
      filledQuantity: filled,
      status: filled >= quantity ? "filled" : "open",
    }

    // Persist the incoming order first so executions can reference it.
    await client.query(
      `INSERT INTO market_orders (id, account_id, city_id, region_id, item_id, side, quantity, filled_quantity, unit_price, status, created_at, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, ${ts("$11")}, ${ts("$12")})`,
      [final.id, accountId, final.cityId, regionId, itemId, side, quantity, final.filledQuantity, unitPrice, final.status, now, final.expiresAt],
    )
    await writeAudit(client, accountId, "market_order_placed", { orderId: final.id, itemId, side, quantity, unitPrice })

    // Update every resting order that was filled in part or in full.
    const after = new Map([...result.book.buys, ...result.book.sells].map((o) => [o.id, o]))
    for (const o of resting) {
      const now_ = after.get(o.id)
      const filledNow = now_ ? now_.filledQuantity : o.quantity
      if (filledNow === o.filledQuantity) continue
      await client.query("UPDATE market_orders SET filled_quantity = $2, status = $3 WHERE id = $1", [
        o.id,
        filledNow,
        filledNow >= o.quantity ? "filled" : "open",
      ])
    }

    for (const e of result.executions) {
      await client.query(
        `INSERT INTO trade_executions (buy_order_id, sell_order_id, buyer_account_id, seller_account_id, region_id, item_id, quantity, unit_price, fee, executed_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, ${ts("$10")})`,
        [e.buyOrderId, e.sellOrderId, e.buyerAccountId, e.sellerAccountId, regionId, itemId, e.quantity, e.unitPrice, e.fee, e.executedAt],
      )
      await writeAudit(client, e.buyerAccountId, "trade_execution", {
        buyOrderId: e.buyOrderId,
        sellOrderId: e.sellOrderId,
        buyerAccountId: e.buyerAccountId,
        sellerAccountId: e.sellerAccountId,
        itemId,
        quantity: e.quantity,
        unitPrice: e.unitPrice,
        fee: e.fee,
      })
    }

    // Credits, applied per City in account-id order (own City is already locked).
    const items = new Map<string, number>()
    const coins = new Map<string, number>()
    const bump = (m: Map<string, number>, k: string, n: number) => m.set(k, (m.get(k) ?? 0) + n)
    for (const e of result.executions) {
      bump(items, e.buyerAccountId, e.quantity)
      bump(coins, e.sellerAccountId, e.sellerProceeds)
      bump(coins, e.buyerAccountId, e.buyerRefund)
    }
    const accounts = [...new Set([...items.keys(), ...coins.keys()])].sort()
    for (const id of accounts) {
      await cache.creditItems(id, itemId, items.get(id) ?? 0)
      await cache.creditSimoleons(id, coins.get(id) ?? 0)
    }

    await recordOperation(client, accountId, "create", now)
    const written = await cache.flush(accountId)
    if (!written) throw new Error("own city was not written")
    const body = {
      order: final,
      executions: result.executions,
      city: written.city,
      cityVersion: written.version,
      serverTime: now,
    }
    if (input.idempotencyKey !== undefined) await recordApplied(accountId, input.idempotencyKey, requestHash, body, client)
    return { ok: true, ...body }
  })
}

// ---------------------------------------------------------------------------
// Cancel
// ---------------------------------------------------------------------------

export async function cancelOrder(input: { accountId: string; orderId: string; clock?: () => number }): Promise<CancelOrderResult> {
  const now = (input.clock ?? Date.now)()
  const { accountId, orderId } = input
  return withTransaction(async (client): Promise<CancelOrderResult> => {
    const peek = await client.query("SELECT region_id, item_id FROM market_orders WHERE id = $1 AND account_id = $2", [orderId, accountId])
    if (peek.rows.length === 0) return fail(ERROR_CODES.notFound)
    await lockBook(client, peek.rows[0].region_id, peek.rows[0].item_id)
    const cache = new CityCache(client, now, "market_cancel")
    await cache.get(accountId, true)
    const res = await client.query<OrderRow>(`SELECT ${ORDER_COLUMNS} FROM market_orders WHERE id = $1 FOR UPDATE`, [orderId])
    const order = res.rows[0] ? toOrder(res.rows[0]) : undefined
    if (!order || order.accountId !== accountId) return fail(ERROR_CODES.notFound)
    if (order.status !== "open") return fail(ERROR_CODES.invalidRequest, { orderId: "not_open" })

    await returnEscrow(cache, order)
    await client.query("UPDATE market_orders SET status = 'cancelled' WHERE id = $1", [orderId])
    await writeAudit(client, accountId, "market_order_cancelled", {
      orderId,
      itemId: order.itemId,
      side: order.side,
      returned: remaining(order),
    })
    await recordOperation(client, accountId, "cancel", now)
    const written = await cache.flush(accountId)
    if (!written) throw new Error("own city was not written")
    return {
      ok: true,
      order: { ...order, status: "cancelled" },
      city: written.city,
      cityVersion: written.version,
      serverTime: now,
    }
  })
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

/** The Account's orders, newest first. Due orders are expired first. */
export async function listOrders(
  accountId: string,
  opts: { status?: MarketOrder["status"]; clock?: () => number } = {},
): Promise<MarketOrder[]> {
  const now = (opts.clock ?? Date.now)()
  await expireDueOrders(now, { accountId })
  const res = await query<OrderRow>(
    `SELECT ${ORDER_COLUMNS} FROM market_orders
      WHERE account_id = $1 AND ($2::text IS NULL OR status = $2)
      ORDER BY created_at DESC, id LIMIT 200`,
    [accountId, opts.status ?? null],
  )
  return res.rows.map(toOrder)
}

export interface RegionListing {
  id: string
  /** Seller's City id — the Global_Trade_HQ "visit the seller's city" target. */
  cityId: string
  itemId: StorableId
  /** Units still for sale. */
  quantity: number
  unitPrice: number
  expiresAt: number
}

/** Open Sell_Listings of other Players in the Account's Region (Global_Trade_HQ). */
export async function listRegionListings(accountId: string, opts: { clock?: () => number; limit?: number } = {}): Promise<RegionListing[]> {
  const now = (opts.clock ?? Date.now)()
  const regionId = await regionOf(accountId)
  if (!regionId) return []
  await expireDueOrders(now, { regionId })
  const res = await query<OrderRow>(
    `SELECT ${ORDER_COLUMNS} FROM market_orders
      WHERE region_id = $1 AND side = 'sell' AND status = 'open' AND account_id <> $2
      ORDER BY unit_price, created_at, id LIMIT $3`,
    [regionId, accountId, opts.limit ?? 200],
  )
  const all = res.rows.map(toOrder).map((o) => ({
    id: o.id,
    cityId: o.cityId,
    itemId: o.itemId,
    quantity: remaining(o),
    unitPrice: o.unitPrice,
    expiresAt: o.expiresAt,
  }))
  // Global_Trade_HQ shows TRADE.hq.offerCount listings at a time, rotating the
  // window every TRADE.hq.refreshIntervalMinutes (community reference: 20
  // offers, 30-second rotation — unverified pending captures). With 20 or
  // fewer listings everything is shown in price order, unchanged.
  const shown = TRADE.hq.offerCount
  if (all.length <= shown) return all
  const slot = Math.floor(now / (TRADE.hq.refreshIntervalMinutes * 60_000))
  const offset = (slot * shown) % all.length
  return [...all.slice(offset), ...all.slice(0, offset)].slice(0, shown)
}

/** Up to `depth` price levels per side, best price outward (Req 13.11). */
export async function getOrderBook(
  regionId: string,
  itemId: StorableId,
  opts: { depth?: number; clock?: () => number } = {},
): Promise<OrderBookView> {
  const now = (opts.clock ?? Date.now)()
  const depth = opts.depth ?? ORDER_BOOK_DEPTH
  await expireDueOrders(now, { regionId, itemId })
  const side = async (s: "buy" | "sell"): Promise<BookLevel[]> => {
    const res = await query<{ unit_price: string; qty: string; n: string; oldest: string }>(
      `SELECT unit_price::text AS unit_price, sum(quantity - filled_quantity)::text AS qty, count(*)::text AS n,
              floor(extract(epoch FROM min(created_at)) * 1000)::text AS oldest
         FROM market_orders
        WHERE region_id = $1 AND item_id = $2 AND side = $3 AND status = 'open'
        GROUP BY unit_price
        ORDER BY unit_price ${s === "buy" ? "DESC" : "ASC"}
        LIMIT $4`,
      [regionId, itemId, s, depth],
    )
    return res.rows.map((r) => ({ unitPrice: Number(r.unit_price), quantity: Number(r.qty), orders: Number(r.n), oldestCreatedAt: Number(r.oldest) }))
  }
  return { itemId, regionId, buys: await side("buy"), sells: await side("sell") }
}

/** The Account's Region id, or null when none is assigned. */
export async function regionOf(accountId: string): Promise<string | null | undefined> {
  const res = await query<{ region_id: string | null }>("SELECT region_id FROM cities WHERE account_id = $1", [accountId])
  return res.rows.length === 0 ? undefined : res.rows[0].region_id
}
