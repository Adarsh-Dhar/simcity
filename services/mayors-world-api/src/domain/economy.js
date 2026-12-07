import { getDb, txn } from "../db.js"
import { assertMutable, config, requireAdmin, requireInstallation } from "../auth.js"
import {
  badRequest, conflict, dayKey, HttpError, newId, notFound, now,
} from "../util.js"
import { treatyBenefitBps } from "./treatyBenefits.js"
import { adjust as repAdjust } from "./reputation.js"
import { assertNotSanctioned, activeRuleValue } from "./sanctionState.js"

/**
 * Phase 2 — CC international currency, treasuries, daily limits, marketplace.
 *
 * Accounting model (ONE representation, documented):
 *  - `accounts` holds every CC balance. Account keys:
 *      city:<cityId>          per-city treasury (isolated)
 *      reserve:unallocated    bootstrap supply awaiting admin allocation
 *      reserve:fees           trading fees + tariffs collected
 *      reserve:burned         CC destroyed by admin burn (still counted as issued)
 *      escrow:market          matched trade value between debit and settle
 *  - Every movement writes ONE `ledger` row (positive amount, from->to) inside
 *    the same SQLite transaction as the balance updates — conservation is
 *    structural: sum(accounts) == config cc.total_issued at all times.
 *  - totalIssuedCC = sum(all account balances). Bootstrap mints exactly once
 *    into reserve:unallocated; admin issue/allocate/burn are the only other
 *    supply changes, each ledgered.
 *
 * Daily limits (UTC day):
 *  - city limit:  city_economy.daily_spend_limit_cc ?? config limits.city_daily_cc
 *  - member limit: config limits.member_daily_cc * rank multiplier
 *    (rank asserted by the member's installation — the verified community rank
 *    model lives installation-side; the service trusts the signed caller).
 *  Spend = CC debited from a city account for trades/transfers/construction.
 *
 * Marketplace matching: price-time priority. Buy orders carry maxUnitPrice,
 * sell orders unitPrice; a fill executes at the SELL order's unit price.
 * Partial fills supported. Fills settle atomically: buyer debit -> escrow ->
 * seller credit (net of export tariff + platform fee) + fee/tariff credits to
 * reserve:fees, a `deliveries` row (state pending) for the buyer installation
 * to ack, trade + price-point rows. Orders hold NO funds while open, so
 * cancel/expiry never needs a refund.
 */

const ESCROW = "escrow:market"
export const ESCROW_ROUTES = "escrow:routes"
export const RESERVE_CONSTRUCTION = "reserve:construction"
const RESERVE_UNALLOCATED = "reserve:unallocated"
const RESERVE_FEES = "reserve:fees"
const RESERVE_BURNED = "reserve:burned"
const cityAccount = (cityId) => `city:${cityId}`

const ITEM_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_\-]{0,63}$/
const RANKS = ["newcomer", "resident", "contributor", "proven", "steward"]

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

function getConfig(db, key, fallback) {
  const row = db.prepare("SELECT value FROM config WHERE key = ?").get(key)
  return row ? row.value : fallback
}
function setConfig(db, key, value) {
  db.prepare("INSERT INTO config (key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, String(value))
}
function jsonConfig(db, key, fallback) {
  try {
    return JSON.parse(getConfig(db, key, JSON.stringify(fallback)))
  } catch {
    return fallback
  }
}

export function economyConfig(db = getDb()) {
  const t = now()
  // Enacted council rules (domain 'economy') override static config keys.
  // Lookup is effective-dated (activeRuleValue picks effective_at <= now),
  // so rule changes are never retroactive.
  const rule = (key, fallback) => {
    const v = activeRuleValue(db, "economy", key, t)
    return v === null || v === undefined ? fallback : v
  }
  const baseFee = Number(rule("market.fee_bps", getConfig(db, "market.fee_bps", 100)))
  const baseRestricted = rule("market.restricted_goods", jsonConfig(db, "market.restricted_goods", []))
  // Phase 6 world events: active market_modifier events aggregate into these
  // config keys (recomputed deterministically at event activate/settle).
  const eventFeeDelta = Number(getConfig(db, "event.fee_bps_delta", 0))
  const eventItems = jsonConfig(db, "event.restricted_items", [])
  return {
    initialSupplyMinor: Number(rule("cc.initial_supply_minor", getConfig(db, "cc.initial_supply_minor", 100_000_000))),
    feeBps: Math.max(0, baseFee + eventFeeDelta),
    cityDailyDefault: Number(rule("limits.city_daily_cc", getConfig(db, "limits.city_daily_cc", 500_000))),
    memberDailyBase: Number(rule("limits.member_daily_cc", getConfig(db, "limits.member_daily_cc", 50_000))),
    rankMultipliers: rule("limits.rank_multipliers", jsonConfig(db, "limits.rank_multipliers", { newcomer: 1, resident: 1.5, contributor: 2, proven: 3, steward: 4 })),
    networkRestricted: [...new Set([...(Array.isArray(baseRestricted) ? baseRestricted : []), ...eventItems])],
  }
}

/** One-time bootstrap: mint initial supply into the unallocated reserve. */
function ensureBootstrap(db) {
  if (getConfig(db, "cc.bootstrapped") !== undefined) return
  const supply = economyConfig(db).initialSupplyMinor
  db.prepare("INSERT INTO accounts (account, balance) VALUES (?,?) ON CONFLICT(account) DO NOTHING").run(RESERVE_UNALLOCATED, supply)
  db.prepare(
    `INSERT INTO ledger (idem_key, type, from_account, to_account, amount, day, created_at)
     VALUES (?,?,?,?,?,?,?)`,
  ).run("bootstrap:initial-supply", "issue", null, RESERVE_UNALLOCATED, supply, dayKey(), now())
  setConfig(db, "cc.total_issued", supply)
  setConfig(db, "cc.bootstrapped", "1")
}

function balance(db, account) {
  const row = db.prepare("SELECT balance FROM accounts WHERE account = ?").get(account)
  return row ? row.balance : 0
}

function credit(db, account, amount) {
  db.prepare("INSERT INTO accounts (account, balance) VALUES (?,?) ON CONFLICT(account) DO UPDATE SET balance = balance + excluded.balance").run(account, amount)
}

/** Debit with CHECK-safe guard; throws conflict on insufficient funds. */
function debit(db, account, amount) {
  const res = db.prepare("UPDATE accounts SET balance = balance - ? WHERE account = ? AND balance >= ?").run(amount, account, amount)
  if (res.changes === 0) throw conflict(`insufficient CC in ${account}`, { account })
}

/**
 * Records a spend for limit accounting. Called for every city-account debit
 * that represents spending (trade settlement buyer side, transfers).
 */
function recordSpend(db, cityId, memberRefValue, day, amount) {
  db.prepare(
    `INSERT INTO city_daily_spend (city_id, day, amount) VALUES (?,?,?)
     ON CONFLICT(city_id, day) DO UPDATE SET amount = amount + excluded.amount`,
  ).run(cityId, day, amount)
  if (memberRefValue) {
    db.prepare(
      `INSERT INTO member_daily_spend (city_id, member_ref, day, amount) VALUES (?,?,?,?)
       ON CONFLICT(city_id, member_ref, day) DO UPDATE SET amount = amount + excluded.amount`,
    ).run(cityId, memberRefValue, day, amount)
  }
}

function spentToday(db, cityId, memberRefValue, day) {
  const city = db.prepare("SELECT amount FROM city_daily_spend WHERE city_id = ? AND day = ?").get(cityId, day)?.amount ?? 0
  const member = memberRefValue
    ? db.prepare("SELECT amount FROM member_daily_spend WHERE city_id = ? AND member_ref = ? AND day = ?").get(cityId, memberRefValue, day)?.amount ?? 0
    : 0
  return { city, member }
}

function cityLimit(db, cityId) {
  const row = db.prepare("SELECT daily_spend_limit_cc FROM city_economy WHERE city_id = ?").get(cityId)
  return row?.daily_spend_limit_cc ?? economyConfig(db).cityDailyDefault
}
function memberLimit(db, rank) {
  const cfg = economyConfig(db)
  const mult = cfg.rankMultipliers[rank] ?? cfg.rankMultipliers.newcomer ?? 1
  return Math.floor(cfg.memberDailyBase * mult)
}

/** Throws 429-style HttpError when the spend would exceed either limit. */
function assertSpendAllowed(db, cityId, memberRefValue, rank, amount, day) {
  if (amount <= 0) return
  const spent = spentToday(db, cityId, memberRefValue, day)
  const cl = cityLimit(db, cityId)
  const ml = memberLimit(db, rank ?? "newcomer")
  if (cl > 0 && spent.city + amount > cl) {
    throw new HttpError(429, "city_daily_limit", "city daily CC spend limit reached", { limit: cl, spent: spent.city, remaining: Math.max(0, cl - spent.city) })
  }
  if (ml > 0 && memberRefValue && spent.member + amount > ml) {
    throw new HttpError(429, "member_daily_limit", "member daily CC spend limit reached", { limit: ml, spent: spent.member, remaining: Math.max(0, ml - spent.member) })
  }
}

function ledger(db, { idemKey, type, from, to, amount, refType, refId, day, detail, settlement = "settled" }) {
  db.prepare(
    `INSERT INTO ledger (idem_key, type, from_account, to_account, amount, ref_type, ref_id, settlement, detail, day, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
  ).run(idemKey, type, from ?? null, to ?? null, amount, refType ?? null, refId ?? null, settlement, detail ?? null, day ?? dayKey(), now())
}

function cityRow(db, cityId) {
  const row = db.prepare("SELECT * FROM cities WHERE city_id = ?").get(cityId)
  if (!row) throw notFound("city not found")
  return row
}
function econRow(db, cityId) {
  db.prepare("INSERT INTO city_economy (city_id, updated_at) VALUES (?,?) ON CONFLICT(city_id) DO NOTHING").run(cityId, now())
  return db.prepare("SELECT * FROM city_economy WHERE city_id = ?").get(cityId)
}

// ---------------------------------------------------------------------------
// Balances / treasury views
// ---------------------------------------------------------------------------

export function balanceView(req, body) {
  const city = requireInstallation(req, { subredditId: body?.subredditId, cityId: body?.cityId })
  const db = getDb()
  ensureBootstrap(db)
  const day = dayKey()
  const ref = typeof body?.memberRef === "string" ? body.memberRef : null
  const rank = typeof body?.rank === "string" && RANKS.includes(body.rank) ? body.rank : "newcomer"
  const spent = spentToday(db, city.city_id, ref, day)
  return {
    ok: true,
    cityId: city.city_id,
    balanceCc: balance(db, cityAccount(city.city_id)),
    daily: {
      cityLimit: cityLimit(db, city.city_id),
      citySpent: spent.city,
      cityRemaining: Math.max(0, cityLimit(db, city.city_id) - spent.city),
      memberLimit: ref ? memberLimit(db, rank) : null,
      memberSpent: ref ? spent.member : null,
      memberRemaining: ref ? Math.max(0, memberLimit(db, rank) - spent.member) : null,
      day,
    },
    serverTime: now(),
  }
}

export function treasurySummary() {
  const db = getDb()
  ensureBootstrap(db)
  const accounts = db.prepare("SELECT account, balance FROM accounts ORDER BY account").all()
  const issued = Number(getConfig(db, "cc.total_issued", 0))
  const sum = accounts.reduce((s, a) => s + a.balance, 0)
  return {
    ok: true,
    issuedCc: issued,
    accountedCc: sum,
    conserved: issued === sum,
    accounts: accounts.map((a) => ({ account: a.account, balance: a.balance })),
    serverTime: now(),
  }
}

// ---------------------------------------------------------------------------
// Transfers
// ---------------------------------------------------------------------------

export function transfer(req, body) {
  const from = requireInstallation(req, { subredditId: body?.subredditId, cityId: body?.cityId })
  assertMutable(from)
  assertNotSanctioned(from.city_id, "restrict_trade")
  const toCityId = String(body.toCityId ?? "")
  const amount = Number(body.amount)
  if (!Number.isInteger(amount) || amount <= 0) throw badRequest("amount must be a positive integer (minor units)")
  const idemKey = String(body.idempotencyKey ?? "")
  if (!idemKey || idemKey.length > 128) throw badRequest("idempotencyKey required")
  const memberRefValue = typeof body.memberRef === "string" ? body.memberRef : null
  const rank = typeof body.rank === "string" && RANKS.includes(body.rank) ? body.rank : "newcomer"
  const db = getDb()
  ensureBootstrap(db)
  const day = dayKey()
  const t = now()

  return txn(db, () => {
    const dup = db.prepare("SELECT id FROM ledger WHERE idem_key = ?").get(`transfer:${idemKey}`)
    if (dup) return { ok: true, idempotent: true }
    const to = cityRow(db, toCityId)
    if (to.status === "deregistered" || to.status === "suspended") throw conflict("destination city cannot receive CC")
    if (toCityId === from.city_id) throw badRequest("cannot transfer to own city")
    assertSpendAllowed(db, from.city_id, memberRefValue, rank, amount, day)
    const fromAcc = cityAccount(from.city_id)
    const toAcc = cityAccount(toCityId)
    debit(db, fromAcc, amount)
    credit(db, toAcc, amount)
    ledger(db, { idemKey: `transfer:${idemKey}`, type: "transfer", from: fromAcc, to: toAcc, amount, refType: "transfer", refId: idemKey, day, detail: memberRefValue ?? undefined })
    recordSpend(db, from.city_id, memberRefValue, day, amount)
    return { ok: true, idempotent: false, amount, fromBalance: balance(db, fromAcc), toBalance: balance(db, toAcc), serverTime: t }
  })
}

// ---------------------------------------------------------------------------
// Marketplace orders
// ---------------------------------------------------------------------------

function validateItem(itemId) {
  if (typeof itemId !== "string" || !ITEM_ID_RE.test(itemId)) throw badRequest("invalid itemId")
  return itemId
}
function validateQty(qty) {
  const n = Number(qty)
  if (!Number.isInteger(n) || n <= 0 || n > 1_000_000) throw badRequest("quantity must be an integer 1..1000000")
  return n
}
function validatePrice(v, field) {
  const n = Number(v)
  if (!Number.isInteger(n) || n <= 0 || n > 1_000_000_000) throw badRequest(`${field} must be a positive integer (minor units)`)
  return n
}

export function placeOrder(req, body) {
  const city = requireInstallation(req, { subredditId: body?.subredditId, cityId: body?.cityId })
  assertMutable(city)
  assertNotSanctioned(city.city_id, "restrict_trade")
  const side = String(body.side ?? "")
  if (side !== "buy" && side !== "sell") throw badRequest("side must be buy or sell")
  const itemId = validateItem(body.itemId)
  const quantity = validateQty(body.quantity)
  const unitPrice = side === "sell" ? validatePrice(body.unitPrice, "unitPrice") : null
  const maxUnitPrice = side === "buy" ? validatePrice(body.maxUnitPrice, "maxUnitPrice") : null
  const memberRefValue = typeof body.memberRef === "string" ? body.memberRef : null
  const rank = typeof body.rank === "string" && RANKS.includes(body.rank) ? body.rank : "newcomer"
  const idemKey = String(body.idempotencyKey ?? "")
  if (!idemKey || idemKey.length > 128) throw badRequest("idempotencyKey required")
  const expiresAt = body.expiresAt != null ? Number(body.expiresAt) : null
  const recurring = body.recurring && typeof body.recurring === "object" ? { everyMs: Math.max(60000, Number(body.recurring.everyMs) || 0) } : null

  const db = getDb()
  ensureBootstrap(db)
  const t = now()

  return txn(db, () => {
    const dup = db.prepare("SELECT * FROM orders WHERE idem_key = ?").get(`ord:${idemKey}`)
    if (dup) return { ok: true, idempotent: true, order: orderView(db, dup) }

    const econ = econRow(db, city.city_id)
    const restricted = JSON.parse(econ.restricted_goods ?? "[]")
    const networkRestricted = economyConfig(db).networkRestricted
    if (side === "buy" && (restricted.includes(itemId) || networkRestricted.includes(itemId))) {
      throw new HttpError(403, "restricted_good", "this item cannot be imported")
    }
    if (side === "sell" && networkRestricted.includes(itemId)) {
      throw new HttpError(403, "restricted_good", "this item cannot be exported")
    }
    // NOTE: daily limits are enforced at settlement on the ACTUAL spend
    // (executeFill -> assertSpendAllowed), not on the order ceiling, so
    // partial fills never over- or under-count.

    const orderId = newId("ord")
    db.prepare(
      `INSERT INTO orders (order_id, city_id, member_ref, member_rank, side, item_id, quantity,
         unit_price, max_unit_price, status, recurring, idem_key, created_at, expires_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,'open',?,?,?,?,?)`,
    ).run(orderId, city.city_id, memberRefValue, rank, side, itemId, quantity, unitPrice, maxUnitPrice,
      recurring ? JSON.stringify(recurring) : null, `ord:${idemKey}`, t, expiresAt, t)

    // Immediate matching attempt (also fills against resting opposite orders).
    const fills = matchOrder(db, orderId, t)
    const order = db.prepare("SELECT * FROM orders WHERE order_id = ?").get(orderId)
    return { ok: true, idempotent: false, order: orderView(db, order), fills, serverTime: t }
  })
}

function orderView(db, o) {
  return {
    orderId: o.order_id,
    cityId: o.city_id,
    side: o.side,
    itemId: o.item_id,
    quantity: o.quantity,
    filledQuantity: o.filled_quantity,
    remaining: o.quantity - o.filled_quantity,
    unitPrice: o.unit_price,
    maxUnitPrice: o.max_unit_price,
    status: o.status,
    recurring: o.recurring ? JSON.parse(o.recurring) : null,
    createdAt: o.created_at,
    expiresAt: o.expires_at,
    updatedAt: o.updated_at,
  }
}

/**
 * Deterministic matching: price-time priority.
 *  - sell order scans buy orders: highest maxUnitPrice first, then oldest.
 *  - buy order scans sell orders: lowest unitPrice first, then oldest.
 * Fills execute at the sell order's unit price. Runs inside the caller's txn.
 */
function matchOrder(db, orderId, t) {
  const fills = []
  for (let guard = 0; guard < 1000; guard++) {
    const o = db.prepare("SELECT * FROM orders WHERE order_id = ?").get(orderId)
    if (!o || (o.status !== "open" && o.status !== "partially_filled")) break
    if (o.expires_at && o.expires_at <= t) {
      db.prepare("UPDATE orders SET status = 'expired', updated_at = ? WHERE order_id = ?").run(t, orderId)
      break
    }
    const remaining = o.quantity - o.filled_quantity
    if (remaining <= 0) break

    const candidates = o.side === "sell"
      ? db.prepare(
          `SELECT * FROM orders WHERE side = 'buy' AND item_id = ? AND city_id != ?
             AND status IN ('open','partially_filled') AND max_unit_price >= ?
             AND (expires_at IS NULL OR expires_at > ?)
           ORDER BY max_unit_price DESC, created_at ASC LIMIT 50`,
        ).all(o.item_id, o.city_id, o.unit_price, t)
      : db.prepare(
          `SELECT * FROM orders WHERE side = 'sell' AND item_id = ? AND city_id != ?
             AND status IN ('open','partially_filled') AND unit_price <= ?
             AND (expires_at IS NULL OR expires_at > ?)
           ORDER BY unit_price ASC, created_at ASC LIMIT 50`,
        ).all(o.item_id, o.city_id, o.max_unit_price, t)

    let progressed = false
    for (const cand of candidates) {
      const cur = db.prepare("SELECT * FROM orders WHERE order_id = ?").get(orderId)
      if (!cur || (cur.status !== "open" && cur.status !== "partially_filled")) break
      const curRemaining = cur.quantity - cur.filled_quantity
      if (curRemaining <= 0) break
      const candRemaining = cand.quantity - cand.filled_quantity
      if (candRemaining <= 0) continue
      const sellOrder = cur.side === "sell" ? cur : cand
      const buyOrder = cur.side === "buy" ? cur : cand
      const qty = Math.min(curRemaining, candRemaining)
      const price = sellOrder.unit_price
      executeFill(db, buyOrder, sellOrder, qty, price, t)
      fills.push({ buyOrderId: buyOrder.order_id, sellOrderId: sellOrder.order_id, quantity: qty, unitPrice: price })
      progressed = true
      const after = db.prepare("SELECT status FROM orders WHERE order_id = ?").get(orderId)
      if (after.status !== "open" && after.status !== "partially_filled") break
    }
    if (!progressed) break
  }
  // Recurring orders: a filled recurring order reposts remaining demand/supply
  // as a fresh order (documented refill semantics; cancel via order cancel).
  const final = db.prepare("SELECT * FROM orders WHERE order_id = ?").get(orderId)
  if (final && final.status === "filled" && final.recurring) {
    try {
      const rec = JSON.parse(final.recurring)
      const nextIdem = `ord:recur:${final.order_id}:${rec.count ?? 0}`
      const exists = db.prepare("SELECT order_id FROM orders WHERE idem_key = ?").get(nextIdem)
      if (!exists && (rec.everyMs ?? 0) > 0) {
        const nid = newId("ord")
        db.prepare(
          `INSERT INTO orders (order_id, city_id, member_ref, member_rank, side, item_id, quantity,
             unit_price, max_unit_price, status, recurring, idem_key, created_at, expires_at, updated_at)
           VALUES (?,?,?,?,?,?,?,?,?,'open',?,?,?,?,?)`,
        ).run(nid, final.city_id, final.member_ref, final.member_rank, final.side, final.item_id,
          final.quantity, final.unit_price, final.max_unit_price,
          JSON.stringify({ everyMs: rec.everyMs, count: (rec.count ?? 0) + 1 }), nextIdem, t, final.expires_at, t)
        matchOrder(db, nid, t)
      }
    } catch {
      // Recurring repost failure (e.g. limits) leaves the original filled; the
      // order is marked failed only if explicitly reported — documented.
    }
  }
  return fills
}

/**
 * Executes one fill inside the caller's transaction:
 *  buyer debit (total + import tariff) -> escrow -> seller credit (net) +
 *  fee/tariff credits; delivery claim; trade + price point; order updates.
 */
function executeFill(db, buyOrder, sellOrder, qty, price, t) {
  const day = dayKey(t)
  const total = qty * price
  const cfg = economyConfig(db)
  const buyerEcon = econRow(db, buyOrder.city_id)
  const sellerEcon = econRow(db, sellOrder.city_id)
  // Phase 4 treaty benefits: bounded, server-validated discounts between two
  // cities with an ACTIVE treaty. Never bypasses limits or restricted goods.
  const treaty = treatyBenefitBps(db, buyOrder.city_id, sellOrder.city_id)
  const feeBps = Math.max(0, cfg.feeBps - Math.min(cfg.feeBps, treaty.tradeFeeDiscountBps ?? 0))
  const tariffDisc = Math.min(10000, Math.max(0, treaty.tariffDiscountBps ?? 0))
  const fee = Math.ceil((total * feeBps) / 10000)
  const importTariff = Math.ceil((total * Math.max(0, buyerEcon.import_tariff_bps - tariffDisc)) / 10000)
  const exportTariff = Math.ceil((total * Math.max(0, sellerEcon.export_tariff_bps - tariffDisc)) / 10000)
  const buyerDebit = total + importTariff
  const sellerNet = total - exportTariff - fee
  if (sellerNet < 0) throw badRequest("tariffs exceed trade value")

  // Daily limits on the ACTUAL spend (not the order ceiling).
  assertSpendAllowed(db, buyOrder.city_id, buyOrder.member_ref, buyOrder.member_rank ?? "newcomer", buyerDebit, day)

  const buyerAcc = cityAccount(buyOrder.city_id)
  const sellerAcc = cityAccount(sellOrder.city_id)
  debit(db, buyerAcc, buyerDebit)
  credit(db, ESCROW, buyerDebit)
  ledger(db, { idemKey: `escrow_in:${buyOrder.order_id}:${sellOrder.order_id}:${qty}:${t}`, type: "escrow_in", from: buyerAcc, to: ESCROW, amount: buyerDebit, refType: "order", refId: buyOrder.order_id, day, detail: `${sellOrder.order_id} x${qty}` })

  // Settle out of escrow.
  debit(db, ESCROW, buyerDebit)
  credit(db, sellerAcc, sellerNet)
  const feePot = buyerDebit - sellerNet // fee + both tariffs
  if (feePot > 0) credit(db, RESERVE_FEES, feePot)
  ledger(db, { idemKey: `settle:${buyOrder.order_id}:${sellOrder.order_id}:${qty}:${t}`, type: "trade_settle", from: ESCROW, to: sellerAcc, amount: sellerNet, refType: "order", refId: sellOrder.order_id, day, detail: `fee+tariffs=${feePot}` })
  if (feePot > 0) ledger(db, { idemKey: `fees:${buyOrder.order_id}:${sellOrder.order_id}:${qty}:${t}`, type: "fee", from: ESCROW, to: RESERVE_FEES, amount: feePot, refType: "order", refId: buyOrder.order_id, day })
  recordSpend(db, buyOrder.city_id, buyOrder.member_ref, day, buyerDebit)

  const deliveryId = newId("dlv")
  const tradeId = newId("trd")
  db.prepare(
    `INSERT INTO deliveries (delivery_id, trade_id, buyer_city, seller_city, item_id, quantity, state, created_at, updated_at)
     VALUES (?,?,?,?,?,?,'pending',?,?)`,
  ).run(deliveryId, tradeId, buyOrder.city_id, sellOrder.city_id, buyOrder.item_id, qty, t, t)
  db.prepare(
    `INSERT INTO trades (trade_id, buy_order_id, sell_order_id, buyer_city, seller_city, item_id, quantity, unit_price, total, fee, tariff, import_tariff, export_tariff, delivery_id, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  ).run(tradeId, buyOrder.order_id, sellOrder.order_id, buyOrder.city_id, sellOrder.city_id,
    buyOrder.item_id, qty, price, total, fee, importTariff + exportTariff, importTariff, exportTariff, deliveryId, t)
  db.prepare(
    `INSERT INTO price_points (item_id, day, trade_count, volume, total_cc, high, low, last)
     VALUES (?,?,1,?,?,?,?,?)
     ON CONFLICT(item_id, day) DO UPDATE SET
       trade_count = trade_count + 1,
       volume = volume + excluded.volume,
       total_cc = total_cc + excluded.total_cc,
       high = MAX(high, excluded.high),
       low = MIN(low, excluded.low),
       last = excluded.last`,
  ).run(buyOrder.item_id, day, qty, total, price, price, price)

  for (const o of [buyOrder, sellOrder]) {
    const filled = o.filled_quantity + qty
    const done = filled >= o.quantity
    const status = done ? "filled" : "partially_filled"
    db.prepare("UPDATE orders SET filled_quantity = ?, status = ?, updated_at = ? WHERE order_id = ?")
      .run(filled, status, t, o.order_id)
  }
  return { deliveryId, tradeId, buyerDebit, sellerNet, feePot }
}

export function cancelOrder(req, orderId, body) {
  const city = requireInstallation(req, { subredditId: body?.subredditId, cityId: body?.cityId })
  const db = getDb()
  const t = now()
  return txn(db, () => {
    const o = db.prepare("SELECT * FROM orders WHERE order_id = ?").get(orderId)
    if (!o) throw notFound("order not found")
    if (o.city_id !== city.city_id) throw new HttpError(403, "forbidden", "not your order")
    if (o.status !== "open" && o.status !== "partially_filled") throw conflict(`order is ${o.status}`)
    db.prepare("UPDATE orders SET status = 'cancelled', updated_at = ? WHERE order_id = ?").run(t, orderId)
    return { ok: true, orderId, cancelled: true, filledQuantity: o.filled_quantity, serverTime: t }
  })
}

export function myOrders(req, query = {}) {
  const city = requireInstallation(req, { subredditId: query.subredditId, cityId: query.cityId })
  const db = getDb()
  const status = query.status && ["open", "partially_filled", "filled", "cancelled", "expired", "failed"].includes(query.status) ? query.status : null
  const rows = db.prepare(
    `SELECT * FROM orders WHERE city_id = ? ${status ? "AND status = ?" : ""} ORDER BY created_at DESC LIMIT 200`,
  ).all(...(status ? [city.city_id, status] : [city.city_id]))
  return { ok: true, orders: rows.map((o) => orderView(db, o)), serverTime: now() }
}

// ---------------------------------------------------------------------------
// Order book / stats (public read-only)
// ---------------------------------------------------------------------------

export function orderBook(query = {}) {
  const itemId = validateItem(query.itemId)
  const db = getDb()
  const side = query.side === "sell" ? "sell" : "buy"
  const priceCol = side === "sell" ? "unit_price" : "max_unit_price"
  const rows = db.prepare(
    `SELECT ${priceCol} AS price, SUM(quantity - filled_quantity) AS quantity, COUNT(*) AS orders
     FROM orders WHERE item_id = ? AND side = ? AND status IN ('open','partially_filled')
     GROUP BY ${priceCol} ORDER BY ${side === "sell" ? "price ASC" : "price DESC"} LIMIT 50`,
  ).all(itemId, side)
  return { ok: true, itemId, side, levels: rows, serverTime: now() }
}

export function marketStats(query = {}) {
  const itemId = query.itemId ? validateItem(query.itemId) : null
  const db = getDb()
  const days = Math.min(Math.max(Number(query.days) || 30, 1), 365)
  const since = dayKey(now() - days * 86400_000)
  const rows = itemId
    ? db.prepare("SELECT * FROM price_points WHERE item_id = ? AND day >= ? ORDER BY day").all(itemId, since)
    : db.prepare("SELECT * FROM price_points WHERE day >= ? ORDER BY day, item_id").all(since)
  // Global price index: volume-weighted average of last prices across items.
  const idx = db.prepare(
    "SELECT SUM(volume) AS volume, SUM(total_cc) AS total FROM price_points WHERE day >= ?",
  ).get(since)
  return {
    ok: true,
    points: rows.map((r) => ({ itemId: r.item_id, day: r.day, trades: r.trade_count, volume: r.volume, avgPrice: r.volume ? Math.round(r.total_cc / r.volume) : null, high: r.high, low: r.low, last: r.last })),
    priceIndex: idx.volume ? Math.round(idx.total / idx.volume) : null,
    serverTime: now(),
  }
}

// ---------------------------------------------------------------------------
// Deliveries (cross-installation saga, Phase 2 scope; Phase 3 adds routes)
// ---------------------------------------------------------------------------

function deliveryView(d) {
  return {
    deliveryId: d.delivery_id,
    tradeId: d.trade_id,
    buyerCity: d.buyer_city,
    sellerCity: d.seller_city,
    itemId: d.item_id,
    quantity: d.quantity,
    state: d.state,
    routeId: d.route_id,
    createdAt: d.created_at,
    updatedAt: d.updated_at,
    ackedAt: d.acked_at,
  }
}

export function deliveries(req, query = {}) {
  const city = requireInstallation(req, { subredditId: query.subredditId, cityId: query.cityId })
  const db = getDb()
  const role = query.role === "seller" ? "seller" : "buyer"
  const col = role === "seller" ? "seller_city" : "buyer_city"
  const state = typeof query.state === "string" ? query.state : null
  const rows = db.prepare(
    `SELECT * FROM deliveries WHERE ${col} = ? ${state ? "AND state = ?" : ""} ORDER BY created_at DESC LIMIT 200`,
  ).all(...(state ? [city.city_id, state] : [city.city_id]))
  return { ok: true, deliveries: rows.map(deliveryView), serverTime: now() }
}

/**
 * Buyer installation acknowledges a delivery.
 *  - 'delivered': goods received -> state delivered (final).
 *  - 'failed': documented compensation — the trade is refunded: buyer gets
 *    back total+importTariff; seller's net and the fee/tariff pot are clawed
 *    back. If the seller can't cover its net, reserve:fees absorbs the
 *    shortfall (network guarantee, recorded in ledger detail). Conservation
 *    holds: every refund component is a ledgered account move.
 */
export function ackDelivery(req, deliveryId, body) {
  const city = requireInstallation(req, { subredditId: body?.subredditId, cityId: body?.cityId })
  const outcome = String(body.outcome ?? "")
  if (outcome !== "delivered" && outcome !== "failed") throw badRequest("outcome must be delivered or failed")
  const idemKey = String(body.idempotencyKey ?? "")
  if (!idemKey || idemKey.length > 128) throw badRequest("idempotencyKey required")
  const db = getDb()
  const t = now()
  const day = dayKey(t)

  return txn(db, () => {
    const dup = db.prepare("SELECT * FROM deliveries WHERE idempotency_key = ?").get(`ack:${idemKey}`)
    if (dup) return { ok: true, idempotent: true, delivery: deliveryView(dup) }
    const d = db.prepare("SELECT * FROM deliveries WHERE delivery_id = ?").get(deliveryId)
    if (!d) throw notFound("delivery not found")
    if (d.buyer_city !== city.city_id) throw new HttpError(403, "forbidden", "only the buyer city can ack")
    if (d.state !== "pending" && d.state !== "in_transit") throw conflict(`delivery is ${d.state}`)

    if (outcome === "delivered") {
      db.prepare("UPDATE deliveries SET state = 'delivered', idempotency_key = ?, acked_at = ?, updated_at = ? WHERE delivery_id = ?")
        .run(`ack:${idemKey}`, t, t, deliveryId)
      // Phase 4 reputation: verified fulfilment events only.
      repAdjust(db, d.seller_city, 2, "fulfilment", "delivery", deliveryId, null, t)
      repAdjust(db, d.buyer_city, 1, "successful_trade", "delivery", deliveryId, null, t)
      return { ok: true, idempotent: false, delivery: deliveryView(db.prepare("SELECT * FROM deliveries WHERE delivery_id = ?").get(deliveryId)) }
    }

    // ---- failed: refund the trade ----
    const refunded = refundDeliveryTxn(db, d, t)
    db.prepare("UPDATE deliveries SET state = 'failed', idempotency_key = ?, acked_at = ?, updated_at = ? WHERE delivery_id = ?")
      .run(`ack:${idemKey}`, t, t, deliveryId)
    return { ok: true, idempotent: false, refunded, delivery: deliveryView(db.prepare("SELECT * FROM deliveries WHERE delivery_id = ?").get(deliveryId)) }
  })
}

/**
 * Refunds a delivery's trade inside the caller's transaction. Exact amounts
 * come from the stored trade row; sources in order: seller clawback → fee pot
 * → unallocated reserve (network guarantee). Conservation holds because every
 * source is a real account debit. Returns the buyer's restored amount.
 * Exported for Phase 3 shipment-failure refunds.
 */
export function refundDeliveryTxn(db, d, t) {
  const day = dayKey(t)
  const deliveryId = d.delivery_id
  const trade = db.prepare("SELECT * FROM trades WHERE trade_id = ?").get(d.trade_id)
  if (!trade) throw notFound("trade not found")
  // buyer paid total+import_tariff; seller received total-export_tariff-fee;
  // reserve:fees got fee+both tariffs.
  const buyerDebit = trade.total + trade.import_tariff
  const sellerNet = trade.total - trade.export_tariff - trade.fee
  const buyerAcc = cityAccount(d.buyer_city)
  const sellerAcc = cityAccount(d.seller_city)
  let pot = 0
  const clawSeller = Math.min(balance(db, sellerAcc), sellerNet)
  if (clawSeller > 0) {
    debit(db, sellerAcc, clawSeller)
    pot += clawSeller
    ledger(db, { idemKey: `refund_seller:${deliveryId}`, type: "trade_refund", from: sellerAcc, to: buyerAcc, amount: clawSeller, refType: "delivery", refId: deliveryId, day, detail: "seller clawback" })
  }
  const fromFees = Math.min(balance(db, RESERVE_FEES), buyerDebit - pot)
  if (fromFees > 0) {
    debit(db, RESERVE_FEES, fromFees)
    pot += fromFees
    ledger(db, { idemKey: `refund_fees:${deliveryId}`, type: "trade_refund", from: RESERVE_FEES, to: buyerAcc, amount: fromFees, refType: "delivery", refId: deliveryId, day, detail: "fee-pot refund" })
  }
  const fromReserve = buyerDebit - pot
  if (fromReserve > 0) {
    if (balance(db, RESERVE_UNALLOCATED) < fromReserve) {
      throw conflict("refund guarantee fund exhausted", { shortfall: fromReserve })
    }
    debit(db, RESERVE_UNALLOCATED, fromReserve)
    pot += fromReserve
    ledger(db, { idemKey: `refund_reserve:${deliveryId}`, type: "trade_refund", from: RESERVE_UNALLOCATED, to: buyerAcc, amount: fromReserve, refType: "delivery", refId: deliveryId, day, detail: "network guarantee" })
  }
  credit(db, buyerAcc, pot)
  const shortfall = sellerNet - clawSeller
  if (shortfall > 0) {
    db.prepare("INSERT INTO admin_audit (actor, action, city_id, detail, created_at) VALUES (?,?,?,?,?)")
      .run("system", "refund_shortfall", d.seller_city, JSON.stringify({ deliveryId, shortfall }), t)
  }
  return pot
}

// ---------------------------------------------------------------------------
// Admin: issuance / allocation / burn
// ---------------------------------------------------------------------------

export function adminCc(req, body) {
  requireAdmin(req)
  const action = String(body.action ?? "")
  const amount = Number(body.amount)
  if (!Number.isInteger(amount) || amount <= 0) throw badRequest("amount must be a positive integer")
  const idemKey = String(body.idempotencyKey ?? `admin:${action}:${now()}:${Math.random()}`)
  const db = getDb()
  ensureBootstrap(db)
  const t = now()
  const day = dayKey(t)

  return txn(db, () => {
    if (db.prepare("SELECT id FROM ledger WHERE idem_key = ?").get(idemKey)) {
      return { ok: true, idempotent: true }
    }
    if (action === "issue") {
      credit(db, RESERVE_UNALLOCATED, amount)
      ledger(db, { idemKey, type: "issue", from: null, to: RESERVE_UNALLOCATED, amount, day, detail: "admin issuance" })
      const issued = Number(getConfig(db, "cc.total_issued", 0)) + amount
      setConfig(db, "cc.total_issued", issued)
      return { ok: true, action, amount, totalIssued: issued }
    }
    if (action === "allocate") {
      const cityId = String(body.cityId ?? "")
      cityRow(db, cityId)
      debit(db, RESERVE_UNALLOCATED, amount)
      credit(db, cityAccount(cityId), amount)
      ledger(db, { idemKey, type: "allocation", from: RESERVE_UNALLOCATED, to: cityAccount(cityId), amount, refType: "city", refId: cityId, day })
      return { ok: true, action, amount, cityId }
    }
    if (action === "burn") {
      const target = body.cityId ? cityAccount(String(body.cityId)) : String(body.account ?? "")
      if (!target.startsWith("city:") && !target.startsWith("reserve:")) throw badRequest("invalid burn target")
      debit(db, target, amount)
      credit(db, RESERVE_BURNED, amount)
      ledger(db, { idemKey, type: "burn", from: target, to: RESERVE_BURNED, amount, refType: "account", refId: target, day })
      return { ok: true, action, amount, account: target }
    }
    throw badRequest("action must be issue|allocate|burn")
  })
}

// ---------------------------------------------------------------------------
// Internals shared with sibling domain modules (transport, diplomacy, ...).
// Same-process only; not part of the HTTP surface.
// ---------------------------------------------------------------------------
export const econInternals = {
  balance,
  credit,
  debit,
  ledger,
  cityAccount,
  ensureBootstrap,
  assertSpendAllowed,
  recordSpend,
  cityRow,
  econRow,
  getConfig,
}
