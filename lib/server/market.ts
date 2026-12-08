import { randomUUID } from "node:crypto"
import { CURRENCY, HOUR_MS, MARKET, TRADE } from "../game/config"
import { settle, storageFree } from "../game/engine"
import { matchOrder, type OrderBook } from "../game/matching"
import type { CityState, MarketOrder, MarketOrderSide, StorableId, TradeExecution } from "../game/types"
import { isStorableId, totalDepotSlots, TRADE_DEPOT_ID } from "../game/trade"
import { ERROR_CODES, type ErrorCode } from "../shared/errorCodes"
import { writeAudit } from "./audit"
import { cityMeta, commitCity, loadCity, type StoredCity } from "./cities"
import { docSet, getRedis, tableAll, tableGet, tablePut, type RedisLike } from "./db"
import { checkReplay, hashRequest, IdempotencyMismatchError, recordApplied, type KvStore } from "./idempotency"
import { writeLedger } from "./ledger"
import { loadSellFeeResolver } from "./marketFees"
import { recordTradeHistory, recordTradePrice } from "./marketStats"

/**
 * Marketplace order placement, matching, cancel and expiry (Req 13-14, 18),
 * Redis port. Orders are rows in the `order` table (`tbl:order`); executions
 * are docs `doc:trade_exec:{id}`. Escrow lives in the order: a sell order holds its
 * remaining quantity, a buy order holds `remaining * unit_price` Simoleons.
 * Concurrency note: the SQL version locked the book; here per-order docs are
 * last-writer-wins, which is acceptable for the Devvit scope.
 */

export const ORDER_MAX_QUANTITY = 1000
export const OPEN_ORDER_LIMIT = 20
export const OPERATION_LIMIT = 31
export const OPERATION_WINDOW_MS = 10 * 60_000
export const RATE_LIMIT_PERIOD_MS = 10 * 60_000
export const ORDER_BOOK_DEPTH = 10

export interface PlaceOrderInput {
  accountId: string
  side: MarketOrderSide
  itemId: string
  quantity: number
  unitPrice: number
  listingId?: string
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
  oldestCreatedAt: number
}
export interface OrderBookView {
  itemId: StorableId
  regionId: string
  buys: BookLevel[]
  sells: BookLevel[]
}

const fail = (error: ErrorCode, fields?: Record<string, string>): MarketFailure => ({ ok: false, error, fields })
const remaining = (o: MarketOrder) => o.quantity - o.filledQuantity

const TABLE = "order"
const EXEC_TABLE = "trade_exec"

interface OrderDoc extends MarketOrder {
  rev: number
}

async function allOrders(r: RedisLike = getRedis()): Promise<OrderDoc[]> {
  return tableAll<OrderDoc>(TABLE, r)
}

async function saveOrder(o: OrderDoc, r: RedisLike): Promise<void> {
  o.rev += 1
  await tablePut(TABLE, o, r)
}

function toMarketOrder(d: OrderDoc): MarketOrder {
  return {
    id: d.id, accountId: d.accountId, cityId: d.cityId, regionId: d.regionId,
    itemId: d.itemId, side: d.side, quantity: d.quantity, filledQuantity: d.filledQuantity,
    unitPrice: d.unitPrice, status: d.status, createdAt: d.createdAt, expiresAt: d.expiresAt,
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

/** Commits a City delta with ledger + audit inside one City commit. */
async function commitDelta(
  accountId: string,
  mutate: (state: CityState) => CityState,
  reason: string,
  now: number,
  r: RedisLike,
): Promise<{ state: CityState; version: number } | null> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const loaded = await loadCity(accountId, { redis: r })
    if (!loaded.ok) return null
    const before = loaded.city.state
    const next = mutate(before)
    const committed = await commitCity(accountId, next, loaded.city.version, {
      redis: r,
      lastSettledAt: new Date(now),
      extra: async (txn) => {
        await writeLedger(txn, accountId, loaded.city.id, before, next, reason, now)
      },
    })
    if (committed.ok) return { state: committed.city.state, version: committed.city.version }
    if (committed.error !== ERROR_CODES.versionConflict) return null
  }
  return null
}

async function returnEscrow(order: MarketOrder, r: RedisLike, now: number): Promise<void> {
  const left = remaining(order)
  if (left <= 0) return
  if (order.side === "sell") {
    await commitDelta(order.accountId, (s) => creditItem(s, order.itemId, left), "market_escrow_return", now, r)
  } else {
    await commitDelta(order.accountId, (s) => ({ ...s, simoleons: Math.min(CURRENCY.cap, s.simoleons + left * order.unitPrice) }), "market_escrow_return", now, r)
  }
}

// ---------------------------------------------------------------------------
// Rate limiting (Redis counters; simplified from market_operations/market_rate_limits)
// ---------------------------------------------------------------------------

async function rateLimitRemainingSeconds(accountId: string, now: number, r: RedisLike): Promise<number> {
  const limitedUntil = Number((await r.get(`marketlimited:${accountId}`)) ?? 0)
  return limitedUntil > now ? Math.ceil((limitedUntil - now) / 1000) : 0
}

async function recordOperation(accountId: string, now: number, r: RedisLike): Promise<void> {
  const windowKey = `marketops:${accountId}:${Math.floor(now / OPERATION_WINDOW_MS)}`
  const count = await r.incrBy(windowKey, 1)
  await r.expire(windowKey, Math.ceil(OPERATION_WINDOW_MS / 1000) + 60)
  if (count >= OPERATION_LIMIT) {
    const existing = Number((await r.get(`marketlimited:${accountId}`)) ?? 0)
    if (existing <= now) await r.set(`marketlimited:${accountId}`, String(now + RATE_LIMIT_PERIOD_MS), { expireInSeconds: Math.ceil(RATE_LIMIT_PERIOD_MS / 1000) + 60 })
  }
}

// ---------------------------------------------------------------------------
// Expiry (Req 13.10)
// ---------------------------------------------------------------------------

async function expireOrders(filter: { accountId?: string; regionId?: string; itemId?: string }, now: number, r: RedisLike): Promise<number> {
  const due = (await allOrders(r)).filter(
    (o) => o.status === "open" && o.expiresAt <= now &&
      (!filter.accountId || o.accountId === filter.accountId) &&
      (!filter.regionId || o.regionId === filter.regionId) &&
      (!filter.itemId || o.itemId === filter.itemId),
  )
  let n = 0
  for (const order of due) {
    await returnEscrow(toMarketOrder(order), r, now)
    order.status = "expired"
    await saveOrder(order, r)
    await writeAudit(r, order.accountId, "market_order_expired", { orderId: order.id, itemId: order.itemId, side: order.side, returned: remaining(order) }, now)
    n++
  }
  return n
}

export async function expireDueOrders(
  now: number = Date.now(),
  filter: { accountId?: string; regionId?: string; itemId?: string } = {},
): Promise<number> {
  return expireOrders(filter, now, getRedis())
}

// ---------------------------------------------------------------------------
// Place
// ---------------------------------------------------------------------------

export async function placeOrder(input: PlaceOrderInput): Promise<PlaceOrderResult> {
  const now = (input.clock ?? Date.now)()
  const { accountId, side, itemId, quantity, unitPrice, listingId } = input
  const r = getRedis()
  const meta = await cityMeta(accountId, r)
  if (!meta) return fail(ERROR_CODES.notFound)
  const regionId = meta.regionId
  if (!regionId) return fail(ERROR_CODES.notFound, { region: "no_region" })

  const kv: KvStore = r
  const requestHash = hashRequest({ side, itemId, quantity, unitPrice, listingId })
  if (input.idempotencyKey !== undefined) {
    try {
      const replay = await checkReplay(accountId, input.idempotencyKey, requestHash, kv)
      if (replay) return { ...(replay.result as Omit<PlaceOrderSuccess, "ok">), ok: true }
    } catch (e) {
      if (e instanceof IdempotencyMismatchError) return fail(ERROR_CODES.invalidRequest, { idempotencyKey: "reused_with_different_content" })
      throw e
    }
  }

  const loaded = await loadCity(accountId, { redis: r })
  if (!loaded.ok) return fail(ERROR_CODES.notFound)
  if (loaded.city.regionId !== regionId) return fail(ERROR_CODES.versionConflict)
  const city = settle(loaded.city.state, now).state

  const waitSecs = await rateLimitRemainingSeconds(accountId, now, r)
  if (waitSecs > 0) return { ...fail(ERROR_CODES.rateLimited), retryAfterSeconds: waitSecs }

  const depots = city.buildings.filter((b) => b.type === TRADE_DEPOT_ID && b.status === "active").length
  if (depots === 0) return fail(ERROR_CODES.tradeDepotRequired)
  if (!isStorableId(itemId)) return fail(ERROR_CODES.itemNotTradable, { itemId: "not_tradable" })
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > ORDER_MAX_QUANTITY) {
    return fail(ERROR_CODES.invalidRequest, { quantity: "out_of_range" })
  }
  if (!Number.isFinite(unitPrice) || unitPrice <= 0) return fail(ERROR_CODES.invalidRequest, { unitPrice: "must_be_positive" })

  if (side === "sell") {
    if ((city.inventory[itemId] ?? 0) < quantity) return fail(ERROR_CODES.invalidRequest, { quantity: "insufficient_inventory" })
  } else if (city.simoleons < quantity * unitPrice) {
    return fail(ERROR_CODES.invalidRequest, { quantity: "insufficient_simoleons" })
  }

  const all = await allOrders(r)
  const myOpen = all.filter((o) => o.accountId === accountId && o.status === "open")
  if (myOpen.length >= OPEN_ORDER_LIMIT) return fail(ERROR_CODES.openOrderLimit)
  if (myOpen.length >= totalDepotSlots(city)) return fail(ERROR_CODES.slotsFull)

  // Self-trade: an own opposite order that this order would cross (Req 13.8, 18.3).
  const opposite = side === "buy" ? "sell" : "buy"
  if (myOpen.some((o) => o.itemId === itemId && o.regionId === regionId && o.side === opposite && (side === "buy" ? o.unitPrice <= unitPrice : o.unitPrice >= unitPrice))) {
    return fail(ERROR_CODES.selfTrade)
  }

  if (listingId !== undefined) {
    const wanted = all.find(
      (o) => o.id === listingId && o.regionId === regionId && o.itemId === itemId && o.side === "sell" && o.status === "open" &&
        o.expiresAt > now && o.unitPrice === unitPrice && remaining(o) >= quantity,
    )
    if (!wanted) return fail(ERROR_CODES.listingUnavailable, { listingId: "unavailable" })
  }

  // Expire due orders on this book, then assemble the resting book.
  await expireOrders({ regionId, itemId }, now, r)
  const fresh = await allOrders(r)
  const resting = fresh.filter((o) => o.regionId === regionId && o.itemId === itemId && o.status === "open")
  const book: OrderBook = {
    itemId: itemId as StorableId,
    regionId,
    buys: resting.filter((o) => o.side === "buy").map(toMarketOrder),
    sells: resting.filter((o) => o.side === "sell").map(toMarketOrder),
  }

  // Escrow: debit own City inside its commit (combined with fill credits below).
  const escrowed = side === "sell"
    ? { ...city, inventory: { ...city.inventory, [itemId]: (city.inventory[itemId as StorableId] ?? 0) - quantity } }
    : { ...city, simoleons: city.simoleons - quantity * unitPrice }

  const incoming: MarketOrder = {
    id: randomUUID(),
    accountId,
    cityId: loaded.city.id,
    regionId,
    itemId: itemId as StorableId,
    side,
    quantity,
    filledQuantity: 0,
    unitPrice,
    status: "open",
    createdAt: now,
    expiresAt: now + MARKET.defaultListingHours * HOUR_MS,
  }

  const accountIds = [...new Set([...book.buys.map((o) => o.accountId), ...book.sells.map((o) => o.accountId), accountId])]
  const feeResolver = await loadSellFeeResolver(null, accountIds, now)
  const result = matchOrder(book, incoming, { sellFeeFractionFor: feeResolver })
  if (result.error) return fail(ERROR_CODES.invalidRequest, { match: result.error.code })

  const filled = result.executions.reduce((n, e) => n + e.quantity, 0)
  const final: MarketOrder = {
    ...incoming,
    filledQuantity: filled,
    status: filled >= quantity ? "filled" : "open",
  }

  // Persist the incoming order.
  const newDoc: OrderDoc = { ...final, rev: 0 }
  await tablePut(TABLE, newDoc, r)
  await writeAudit(r, accountId, "market_order_placed", { orderId: final.id, itemId, side, quantity, unitPrice }, now)

  // Update resting orders that were filled. Fully filled makers are dropped
  // from the matched book entirely, so their fill is recovered from the
  // executions (keyed by the resting order's id, i.e. whichever side isn't
  // the incoming order).
  const afterById = new Map([...result.book.buys, ...result.book.sells].map((o) => [o.id, o]))
  const makerFill = new Map<string, number>()
  for (const e of result.executions) {
    const makerId = e.buyOrderId === final.id ? e.sellOrderId : e.buyOrderId
    makerFill.set(makerId, (makerFill.get(makerId) ?? 0) + e.quantity)
  }
  for (const o of resting) {
    const extra = makerFill.get(o.id) ?? 0
    const updated = afterById.get(o.id)
    const newFilled = updated ? updated.filledQuantity : o.filledQuantity + extra
    const newStatus = updated ? updated.status : newFilled >= o.quantity ? "filled" : "open"
    if (newFilled === o.filledQuantity && newStatus === o.status) continue
    o.filledQuantity = newFilled
    o.status = newStatus
    await saveOrder(o, r)
  }

  // Aggregate credits per account.
  const items = new Map<string, number>()
  const coins = new Map<string, number>()
  const bump = (m: Map<string, number>, k: string, n: number) => m.set(k, (m.get(k) ?? 0) + n)
  for (const e of result.executions) {
    bump(items, e.buyerAccountId, e.quantity)
    bump(coins, e.sellerAccountId, e.sellerProceeds)
    bump(coins, e.buyerAccountId, e.buyerRefund)
    await docSet(EXEC_TABLE, e.id, { ...e, rev: 0 }, r)
    await writeAudit(r, e.buyerAccountId, "trade_execution", {
      buyOrderId: e.buyOrderId, sellOrderId: e.sellOrderId, buyerAccountId: e.buyerAccountId,
      sellerAccountId: e.sellerAccountId, itemId, quantity: e.quantity, unitPrice: e.unitPrice, fee: e.fee,
    }, now)
    await recordTradePrice(itemId, e.unitPrice, e.quantity, r)
    await recordTradeHistory(e.buyerAccountId, { id: e.id, itemId, side: "buy", qty: e.quantity, price: e.unitPrice, at: now, counterparty: e.sellerAccountId }, r)
    await recordTradeHistory(e.sellerAccountId, { id: e.id, itemId, side: "sell", qty: e.quantity, price: e.unitPrice, at: now, counterparty: e.buyerAccountId }, r)
  }

  // Apply credits. Taker: escrowed state + fill deltas in one commit.
  const takerItems = items.get(accountId) ?? 0
  const takerCoins = coins.get(accountId) ?? 0
  const takerNext = takerItems > 0
    ? creditItem({ ...escrowed, simoleons: Math.min(CURRENCY.cap, escrowed.simoleons + takerCoins) }, itemId, takerItems)
    : { ...escrowed, simoleons: Math.min(CURRENCY.cap, escrowed.simoleons + takerCoins) }

  const committed = await commitCity(accountId, takerNext, loaded.city.version, {
    redis: r,
    lastSettledAt: new Date(now),
    extra: async (txn) => {
      await writeLedger(txn, accountId, loaded.city.id, loaded.city.state, takerNext, "market_order", now)
      if (input.idempotencyKey !== undefined) {
        // recordApplied happens after body is known; store order+execs now, city after.
      }
    },
  })
  if (!committed.ok) return fail(committed.error)

  // Makers: apply their aggregated deltas.
  const makerIds = [...new Set([...items.keys(), ...coins.keys()])].filter((id) => id !== accountId).sort()
  for (const id of makerIds) {
    const mi = items.get(id) ?? 0
    const mc = coins.get(id) ?? 0
    await commitDelta(id, (s) => {
      let next = s
      if (mi > 0) next = creditItem(next, itemId, mi)
      if (mc > 0) next = { ...next, simoleons: Math.min(CURRENCY.cap, next.simoleons + mc) }
      return next
    }, "market_fill", now, r)
  }

  await recordOperation(accountId, now, r)
  const body = { order: final, executions: result.executions, city: committed.city.state, cityVersion: committed.city.version, serverTime: now }
  if (input.idempotencyKey !== undefined) await recordApplied(accountId, input.idempotencyKey, requestHash, body, kv)
  return { ok: true, ...body }
}

// ---------------------------------------------------------------------------
// Cancel
// ---------------------------------------------------------------------------

export async function cancelOrder(input: { accountId: string; orderId: string; clock?: () => number }): Promise<CancelOrderResult> {
  const now = (input.clock ?? Date.now)()
  const { accountId, orderId } = input
  const r = getRedis()
  const doc = await tableGet<OrderDoc>(TABLE, orderId, r)
  if (!doc || doc.accountId !== accountId) return fail(ERROR_CODES.notFound)
  const order = toMarketOrder(doc)
  if (order.status !== "open") return fail(ERROR_CODES.invalidRequest, { orderId: "not_open" })

  await returnEscrow(order, r, now)
  doc.status = "cancelled"
  await saveOrder(doc, r)
  await writeAudit(r, accountId, "market_order_cancelled", { orderId, itemId: order.itemId, side: order.side, returned: remaining(order) }, now)
  await recordOperation(accountId, now, r)
  const written = await commitDelta(accountId, (s) => s, "market_cancel_noop", now, r)
  const loaded = await loadCity(accountId, { redis: r })
  if (!loaded.ok) return fail(ERROR_CODES.notFound)
  return {
    ok: true,
    order: { ...order, status: "cancelled" },
    city: loaded.city.state,
    cityVersion: loaded.city.version,
    serverTime: now,
  }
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
  const r = getRedis()
  await expireDueOrders(now, { accountId })
  return (await allOrders(r))
    .filter((o) => o.accountId === accountId && (!opts.status || o.status === opts.status))
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 200)
    .map(toMarketOrder)
}

export interface RegionListing {
  id: string
  cityId: string
  itemId: StorableId
  quantity: number
  unitPrice: number
  expiresAt: number
}

/** Open Sell_Listings of other Players in the Account's Region (Global_Trade_HQ). */
export async function listRegionListings(accountId: string, opts: { clock?: () => number; limit?: number } = {}): Promise<RegionListing[]> {
  const now = (opts.clock ?? Date.now)()
  const r = getRedis()
  const regionId = await regionOf(accountId)
  if (!regionId) return []
  await expireDueOrders(now, { regionId })
  const all = (await allOrders(r))
    .filter((o) => o.regionId === regionId && o.side === "sell" && o.status === "open" && o.accountId !== accountId)
    .sort((a, b) => a.unitPrice - b.unitPrice || a.createdAt - b.createdAt)
    .map((o) => ({ id: o.id, cityId: o.cityId, itemId: o.itemId, quantity: remaining(o), unitPrice: o.unitPrice, expiresAt: o.expiresAt }))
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
  const r = getRedis()
  await expireDueOrders(now, { regionId, itemId: itemId as string })
  const open = (await allOrders(r)).filter((o) => o.regionId === regionId && o.itemId === itemId && o.status === "open")
  const side = (s: "buy" | "sell"): BookLevel[] => {
    const byPrice = new Map<number, { quantity: number; orders: number; oldest: number }>()
    for (const o of open.filter((x) => x.side === s)) {
      const left = remaining(o)
      if (left <= 0) continue
      const cur = byPrice.get(o.unitPrice) ?? { quantity: 0, orders: 0, oldest: o.createdAt }
      cur.quantity += left
      cur.orders += 1
      cur.oldest = Math.min(cur.oldest, o.createdAt)
      byPrice.set(o.unitPrice, cur)
    }
    return [...byPrice.entries()]
      .sort((a, b) => (s === "buy" ? b[0] - a[0] : a[0] - b[0]))
      .slice(0, depth)
      .map(([unitPrice, v]) => ({ unitPrice, quantity: v.quantity, orders: v.orders, oldestCreatedAt: v.oldest }))
  }
  return { itemId, regionId, buys: side("buy"), sells: side("sell") }
}

/** The Account's Region id, or null when none is assigned. */
export async function regionOf(accountId: string): Promise<string | null | undefined> {
  const meta = await cityMeta(accountId)
  return meta ? meta.regionId : undefined
}
