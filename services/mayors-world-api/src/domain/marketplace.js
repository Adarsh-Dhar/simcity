import { getDb, txn } from "../db.js"
import { assertMutable, requireInstallation, requireMemberRef } from "../auth.js"
import { assertNotSanctioned } from "./sanctionState.js"
import { econInternals, economyConfig } from "./economy.js"
import { badRequest, conflict, dayKey, forbidden, HttpError, newId, notFound, now } from "../util.js"

/**
 * Global material marketplace.
 *
 * This is deliberately a listing/escrow market, separate from the CC order
 * book: the seller installation has already reserved the physical units in its
 * shared-city warehouse before calling createListing, and the buyer
 * installation adds them to its own warehouse before confirming delivery.
 * The service owns the atomic CC settlement and the pending-delivery/return
 * records that let both installations finish the saga safely.
 */

const { balance, credit, debit, ledger, cityAccount, ensureBootstrap, assertSpendAllowed, recordSpend, cityRow, econRow } = econInternals

const ITEM_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_\-]{0,63}$/
// Keep in sync with COMMUNITY_RANKS in lib/shared/reputation.ts (the service is plain JS).
const RANKS = ["newcomer", "resident", "contributor", "proven", "steward"]
const RANK_LABELS = {
  newcomer: "Newcomer",
  resident: "Resident",
  contributor: "Contributor",
  proven: "Proven Member",
  steward: "Community Steward",
}
/** Minimum rank for creating listings and making purchases; browsing stays open to all. */
const MARKETPLACE_MIN_TRADE_RANK = "proven"
const rankIndex = (rank) => RANKS.indexOf(rank)
const OPEN_STATUSES = ["open", "partially_filled"]

function nowMs() {
  return now()
}

function listingIdem(key) {
  return `mktlist:${key}`
}
function purchaseIdem(key) {
  return `mktbuy:${key}`
}
function cancelIdem(listingId, key) {
  return `mktcancel:${listingId}:${key}`
}
function deliveryConfirmIdem(deliveryId, key) {
  return `mktdlv:${deliveryId}:${key}`
}
function returnConfirmIdem(returnId, key) {
  return `mktrtn:${returnId}:${key}`
}

function validateIdemKey(value, field = "idempotencyKey") {
  const key = String(value ?? "")
  if (!key || key.length > 128) throw badRequest(`${field} required (max 128 chars)`)
  return key
}

function validateMaterialId(value) {
  const id = String(value ?? "")
  if (!ITEM_ID_RE.test(id)) throw badRequest("invalid materialId")
  return id
}

function validateQuantity(value) {
  const qty = Number(value)
  if (!Number.isInteger(qty) || qty <= 0 || qty > 1_000_000) throw badRequest("quantity must be an integer 1..1000000")
  return qty
}

function validateUnitPrice(value) {
  const price = Number(value)
  if (!Number.isInteger(price) || price <= 0 || price > 1_000_000_000) throw badRequest("unitPriceCc must be a positive integer")
  return price
}

function cleanText(value, max, fallback = "") {
  const text = String(value ?? "").trim().replace(/\s+/g, " ")
  return (text || fallback).slice(0, max)
}

/**
 * Parses the acting member's identity. Deliberately does NOT gate on rank:
 * cancellation and recovery must stay available to members whose rank later
 * drops below the trading threshold. Call assertTradeRank() for buy/sell only.
 */
function actorFromBody(body, city) {
  const memberRefValue = typeof body?.memberRef === "string" ? body.memberRef : null
  if (!memberRefValue) throw badRequest("memberRef required")
  requireMemberRef(memberRefValue, city.city_id)
  const rank = typeof body?.rank === "string" && RANKS.includes(body.rank) ? body.rank : "newcomer"
  const moderator = body?.moderator === true
  return { memberRef: memberRefValue, rank, moderator }
}

/**
 * Trading gate: only ranks at or above MARKETPLACE_MIN_TRADE_RANK may create
 * listings or purchase. Moderator status does not bypass this. Invoked inside
 * the transaction AFTER the idempotency replay check so retries of an
 * already-settled request are never blocked by a rank change.
 */
function assertTradeRank(actor) {
  if (rankIndex(actor.rank) >= rankIndex(MARKETPLACE_MIN_TRADE_RANK)) return
  throw new HttpError(403, "marketplace_rank_required", "Reach Proven Member to buy or sell in the Global Marketplace.", {
    requiredRank: MARKETPLACE_MIN_TRADE_RANK,
    requiredRankLabel: RANK_LABELS[MARKETPLACE_MIN_TRADE_RANK],
    currentRank: actor.rank,
  })
}

function requestReplay(db, idemKey, kind, cityId) {
  const row = db.prepare("SELECT * FROM marketplace_requests WHERE idem_key = ?").get(idemKey)
  if (!row) return null
  if (row.kind !== kind || row.city_id !== cityId) throw conflict("idempotency_key_reuse", { idempotencyKey: "key_reused_with_different_content" })
  return { ...JSON.parse(row.response), idempotent: true }
}

function storeRequest(db, idemKey, kind, cityId, response, refId = null) {
  db.prepare(
    `INSERT INTO marketplace_requests (idem_key, kind, city_id, ref_id, response, created_at)
     VALUES (?,?,?,?,?,?)`,
  ).run(idemKey, kind, cityId, refId, JSON.stringify(response), nowMs())
}

function listingView(db, row) {
  const city = db.prepare("SELECT display_name, subreddit_name, subreddit_id, status FROM cities WHERE city_id = ?").get(row.seller_city)
  return {
    listingId: row.listing_id,
    sellerCityId: row.seller_city,
    sellerName: city?.display_name ?? city?.subreddit_name ?? row.seller_city,
    sellerSubreddit: city?.subreddit_name ?? null,
    sellerSubredditId: city?.subreddit_id ?? null,
    sellerStatus: city?.status ?? null,
    materialId: row.material_id,
    materialName: row.material_name,
    category: row.category,
    quantity: row.quantity,
    remaining: row.remaining,
    unitPriceCc: row.unit_price_cc,
    totalPriceCc: row.quantity * row.unit_price_cc,
    status: row.status,
    memberRef: row.member_ref,
    memberRank: row.member_rank,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    cancelledAt: row.cancelled_at,
  }
}

function purchaseView(db, row) {
  const listing = db.prepare("SELECT * FROM marketplace_listings WHERE listing_id = ?").get(row.listing_id)
  return {
    purchaseId: row.purchase_id,
    listingId: row.listing_id,
    buyerCityId: row.buyer_city,
    sellerCityId: row.seller_city,
    materialId: row.material_id,
    materialName: listing?.material_name ?? row.material_id,
    quantity: row.quantity,
    unitPriceCc: row.unit_price_cc,
    totalCc: row.total_cc,
    status: row.status,
    memberRef: row.member_ref,
    createdAt: row.created_at,
    deliveredAt: row.delivered_at,
  }
}

function deliveryView(db, row) {
  const purchase = db.prepare("SELECT * FROM marketplace_purchases WHERE purchase_id = ?").get(row.purchase_id)
  const listing = purchase ? db.prepare("SELECT * FROM marketplace_listings WHERE listing_id = ?").get(purchase.listing_id) : null
  return {
    deliveryId: row.delivery_id,
    purchaseId: row.purchase_id,
    listingId: purchase?.listing_id ?? null,
    buyerCityId: row.buyer_city,
    sellerCityId: row.seller_city,
    materialId: row.material_id,
    materialName: listing?.material_name ?? row.material_id,
    quantity: row.quantity,
    state: row.state,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deliveredAt: row.delivered_at,
  }
}

function returnView(db, row) {
  const listing = db.prepare("SELECT * FROM marketplace_listings WHERE listing_id = ?").get(row.listing_id)
  return {
    returnId: row.return_id,
    listingId: row.listing_id,
    sellerCityId: row.seller_city,
    materialId: row.material_id,
    materialName: listing?.material_name ?? row.material_id,
    quantity: row.quantity,
    state: row.state,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    returnedAt: row.returned_at,
  }
}

function listingRow(db, listingId) {
  const row = db.prepare("SELECT * FROM marketplace_listings WHERE listing_id = ?").get(listingId)
  if (!row) throw notFound("listing not found")
  return row
}

function checkTradeRestrictions(db, buyerCityId, sellerCityId, materialId) {
  const networkRestricted = economyConfig(db).networkRestricted
  const buyerEcon = econRow(db, buyerCityId)
  const sellerEcon = econRow(db, sellerCityId)
  const buyerRestricted = [...networkRestricted, ...JSON.parse(buyerEcon.restricted_goods ?? "[]")]
  if (buyerRestricted.includes(materialId)) throw new HttpError(403, "restricted_good", "this material cannot be imported")
  if (networkRestricted.includes(materialId)) throw new HttpError(403, "restricted_good", "this material cannot be exported")
  void sellerEcon
}

// ---------------------------------------------------------------------------
// Listings
// ---------------------------------------------------------------------------

export function createListing(req, body) {
  const city = requireInstallation(req, { subredditId: body?.subredditId, cityId: body?.cityId })
  assertMutable(city)
  assertNotSanctioned(city.city_id, "restrict_trade")
  const actor = actorFromBody(body, city)
  const materialId = validateMaterialId(body?.materialId)
  const materialName = cleanText(body?.materialName, 80, materialId)
  const category = cleanText(body?.category, 40, "materials")
  const quantity = validateQuantity(body?.quantity)
  const unitPriceCc = validateUnitPrice(body?.unitPriceCc)
  const idemKey = validateIdemKey(body?.idempotencyKey)
  const db = getDb()
  ensureBootstrap(db)
  const t = nowMs()

  return txn(db, () => {
    const replay = requestReplay(db, listingIdem(idemKey), "create_listing", city.city_id)
    if (replay) return replay
    assertTradeRank(actor)
    checkTradeRestrictions(db, city.city_id, city.city_id, materialId)
    const listingId = newId("mkl")
    db.prepare(
      `INSERT INTO marketplace_listings
        (listing_id, seller_city, material_id, material_name, category, quantity, remaining,
         unit_price_cc, status, member_ref, member_rank, idem_key, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,'open',?,?,?,?,?)`,
    ).run(listingId, city.city_id, materialId, materialName, category, quantity, quantity,
      unitPriceCc, actor.memberRef, actor.rank, listingIdem(idemKey), t, t)
    const row = listingRow(db, listingId)
    const response = { ok: true, idempotent: false, listing: listingView(db, row), serverTime: t }
    storeRequest(db, listingIdem(idemKey), "create_listing", city.city_id, response, listingId)
    return response
  })
}

export function listListings(query = {}) {
  const db = getDb()
  const limit = Math.min(Math.max(Number(query.limit) || 50, 1), 200)
  const offset = Math.max(Number(query.offset) || 0, 0)
  const materialId = query.materialId ? validateMaterialId(query.materialId) : null
  const category = query.category ? cleanText(query.category, 40) : null
  const cityId = query.cityId ? String(query.cityId) : null
  const search = cleanText(query.search, 80)
  const clauses = ["l.status = 'open'", "l.remaining > 0"]
  const params = []
  if (materialId) {
    clauses.push("l.material_id = ?")
    params.push(materialId)
  }
  if (category) {
    clauses.push("l.category = ?")
    params.push(category)
  }
  if (cityId) {
    clauses.push("l.seller_city = ?")
    params.push(cityId)
  }
  if (search) {
    clauses.push("(l.material_id LIKE ? OR l.material_name LIKE ? OR c.display_name LIKE ? OR c.subreddit_name LIKE ?)")
    const like = `%${search}%`
    params.push(like, like, like, like)
  }
  const rows = db.prepare(
    `SELECT l.* FROM marketplace_listings l
     JOIN cities c ON c.city_id = l.seller_city
     WHERE ${clauses.join(" AND ")}
     ORDER BY l.created_at DESC, l.listing_id ASC
     LIMIT ? OFFSET ?`,
  ).all(...params, limit, offset)
  return {
    ok: true,
    listings: rows.map((r) => listingView(db, r)),
    limit,
    offset,
    serverTime: now(),
  }
}

export function listingDetail(listingId) {
  const db = getDb()
  const row = listingRow(db, listingId)
  return { ok: true, listing: listingView(db, row), serverTime: now() }
}

export function myListings(req, query = {}) {
  const city = requireInstallation(req, { subredditId: query.subredditId, cityId: query.cityId })
  const db = getDb()
  const status = typeof query.status === "string" ? query.status : null
  const rows = db.prepare(
    `SELECT * FROM marketplace_listings WHERE seller_city = ? ${status ? "AND status = ?" : ""}
     ORDER BY created_at DESC LIMIT 200`,
  ).all(...(status ? [city.city_id, status] : [city.city_id]))
  return { ok: true, listings: rows.map((r) => listingView(db, r)), serverTime: now() }
}

export function cancelListing(req, listingId, body) {
  const city = requireInstallation(req, { subredditId: body?.subredditId, cityId: body?.cityId })
  assertMutable(city)
  assertNotSanctioned(city.city_id, "restrict_trade")
  const actor = actorFromBody(body, city)
  const idemKey = validateIdemKey(body?.idempotencyKey)
  const db = getDb()
  const t = nowMs()

  return txn(db, () => {
    const key = cancelIdem(listingId, idemKey)
    const replay = requestReplay(db, key, "cancel_listing", city.city_id)
    if (replay) return replay
    const listing = listingRow(db, listingId)
    if (listing.seller_city !== city.city_id) throw forbidden("not your listing")
    if (listing.status !== "open") throw new HttpError(409, "listing_unavailable", `listing is ${listing.status}`)
    const returnQty = listing.remaining
    db.prepare("UPDATE marketplace_listings SET status = 'cancelled', remaining = 0, updated_at = ?, cancelled_at = ? WHERE listing_id = ?")
      .run(t, t, listingId)
    let ret = null
    if (returnQty > 0) {
      const returnId = newId("mkr")
      db.prepare(
        `INSERT INTO marketplace_returns (return_id, listing_id, seller_city, material_id, quantity, state, created_at, updated_at)
         VALUES (?,?,?,?,?, 'pending', ?, ?)`,
      ).run(returnId, listingId, city.city_id, listing.material_id, returnQty, t, t)
      ret = returnView(db, db.prepare("SELECT * FROM marketplace_returns WHERE return_id = ?").get(returnId))
    }
    const updated = listingRow(db, listingId)
    const response = { ok: true, idempotent: false, listing: listingView(db, updated), return: ret, serverTime: t }
    storeRequest(db, key, "cancel_listing", city.city_id, response, listingId)
    return response
  })
}

// ---------------------------------------------------------------------------
// Purchases / settlement
// ---------------------------------------------------------------------------

export function purchaseListing(req, listingId, body) {
  const buyer = requireInstallation(req, { subredditId: body?.subredditId, cityId: body?.cityId })
  assertMutable(buyer)
  assertNotSanctioned(buyer.city_id, "restrict_trade")
  const actor = actorFromBody(body, buyer)
  const quantity = validateQuantity(body?.quantity)
  const idemKey = validateIdemKey(body?.idempotencyKey)
  const db = getDb()
  ensureBootstrap(db)
  const day = dayKey()
  const t = nowMs()

  return txn(db, () => {
    const key = purchaseIdem(idemKey)
    const replay = requestReplay(db, key, "purchase", buyer.city_id)
    if (replay) return replay
    assertTradeRank(actor)

    const listing = listingRow(db, listingId)
    if (listing.status !== "open" || listing.remaining <= 0) {
      throw new HttpError(409, "listing_unavailable", `listing is ${listing.status}`)
    }
    if (listing.remaining < quantity) {
      throw new HttpError(409, "insufficient_stock", "listing has insufficient remaining quantity", { remaining: listing.remaining })
    }
    if (listing.seller_city === buyer.city_id) throw badRequest("cannot purchase own listing")
    const seller = cityRow(db, listing.seller_city)
    assertMutable(seller)
    assertNotSanctioned(seller.city_id, "restrict_trade")
    checkTradeRestrictions(db, buyer.city_id, seller.city_id, listing.material_id)

    const total = quantity * listing.unit_price_cc
    if (balance(db, cityAccount(buyer.city_id)) < total) {
      throw new HttpError(409, "insufficient_cc", "buyer city treasury has insufficient CC", { required: total })
    }
    assertSpendAllowed(db, buyer.city_id, actor.memberRef, actor.rank, total, day)

    const purchaseId = newId("mkp")
    const deliveryId = newId("mkd")
    const buyerAcc = cityAccount(buyer.city_id)
    const sellerAcc = cityAccount(seller.city_id)

    debit(db, buyerAcc, total)
    credit(db, sellerAcc, total)
    ledger(db, {
      idemKey: `marketplace:${purchaseId}`,
      type: "marketplace_purchase",
      from: buyerAcc,
      to: sellerAcc,
      amount: total,
      refType: "marketplace_purchase",
      refId: purchaseId,
      day,
      detail: `${listing.material_id} x${quantity} @ ${listing.unit_price_cc}`,
    })
    recordSpend(db, buyer.city_id, actor.memberRef, day, total)

    const remaining = listing.remaining - quantity
    const status = remaining === 0 ? "sold_out" : "open"
    db.prepare("UPDATE marketplace_listings SET remaining = ?, status = ?, updated_at = ? WHERE listing_id = ?")
      .run(remaining, status, t, listingId)
    db.prepare(
      `INSERT INTO marketplace_purchases
        (purchase_id, listing_id, buyer_city, seller_city, material_id, quantity, unit_price_cc,
         total_cc, status, member_ref, idem_key, created_at, delivered_at)
       VALUES (?,?,?,?,?,?,?,?, 'paid', ?,?,?,NULL)`,
    ).run(purchaseId, listingId, buyer.city_id, seller.city_id, listing.material_id, quantity,
      listing.unit_price_cc, total, actor.memberRef, key, t)
    db.prepare(
      `INSERT INTO marketplace_deliveries
        (delivery_id, purchase_id, buyer_city, seller_city, material_id, quantity, state, created_at, updated_at)
       VALUES (?,?,?,?,?,?,'pending',?,?)`,
    ).run(deliveryId, purchaseId, buyer.city_id, seller.city_id, listing.material_id, quantity, t, t)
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
    ).run(listing.material_id, day, quantity, total, listing.unit_price_cc, listing.unit_price_cc, listing.unit_price_cc)

    const response = {
      ok: true,
      idempotent: false,
      purchase: purchaseView(db, db.prepare("SELECT * FROM marketplace_purchases WHERE purchase_id = ?").get(purchaseId)),
      delivery: deliveryView(db, db.prepare("SELECT * FROM marketplace_deliveries WHERE delivery_id = ?").get(deliveryId)),
      listing: listingView(db, listingRow(db, listingId)),
      buyerBalanceCc: balance(db, buyerAcc),
      sellerBalanceCc: balance(db, sellerAcc),
      serverTime: t,
    }
    storeRequest(db, key, "purchase", buyer.city_id, response, purchaseId)
    return response
  })
}

export function myPurchases(req, query = {}) {
  const city = requireInstallation(req, { subredditId: query.subredditId, cityId: query.cityId })
  const db = getDb()
  const role = query.role === "seller" ? "seller" : "buyer"
  const col = role === "seller" ? "seller_city" : "buyer_city"
  const rows = db.prepare(
    `SELECT * FROM marketplace_purchases WHERE ${col} = ? ORDER BY created_at DESC LIMIT 200`,
  ).all(city.city_id)
  return { ok: true, purchases: rows.map((r) => purchaseView(db, r)), serverTime: now() }
}

export function mySales(req, query = {}) {
  return myPurchases(req, { ...query, role: "seller" })
}

export function tradeHistory(req, query = {}) {
  const city = requireInstallation(req, { subredditId: query.subredditId, cityId: query.cityId })
  const db = getDb()
  const role = query.role === "seller" ? "seller" : query.role === "buyer" ? "buyer" : "all"
  const clauses = []
  const params = []
  if (role === "buyer") {
    clauses.push("buyer_city = ?")
    params.push(city.city_id)
  } else if (role === "seller") {
    clauses.push("seller_city = ?")
    params.push(city.city_id)
  } else {
    clauses.push("(buyer_city = ? OR seller_city = ?)")
    params.push(city.city_id, city.city_id)
  }
  if (query.materialId) {
    clauses.push("material_id = ?")
    params.push(validateMaterialId(query.materialId))
  }
  const rows = db.prepare(
    `SELECT * FROM marketplace_purchases ${clauses.length ? `WHERE ${clauses.join(" AND ")}` : ""}
     ORDER BY created_at DESC LIMIT 200`,
  ).all(...params)
  return { ok: true, purchases: rows.map((r) => purchaseView(db, r)), serverTime: now() }
}

// ---------------------------------------------------------------------------
// Deliveries and cancellation returns (cross-installation saga)
// ---------------------------------------------------------------------------

export function marketplaceDeliveries(req, query = {}) {
  const city = requireInstallation(req, { subredditId: query.subredditId, cityId: query.cityId })
  const db = getDb()
  const role = query.role === "seller" ? "seller" : "buyer"
  const col = role === "seller" ? "seller_city" : "buyer_city"
  const state = typeof query.state === "string" ? query.state : null
  const rows = db.prepare(
    `SELECT * FROM marketplace_deliveries WHERE ${col} = ? ${state ? "AND state = ?" : ""}
     ORDER BY created_at DESC LIMIT 200`,
  ).all(...(state ? [city.city_id, state] : [city.city_id]))
  return { ok: true, deliveries: rows.map((r) => deliveryView(db, r)), serverTime: now() }
}

export function marketplaceReturns(req, query = {}) {
  const city = requireInstallation(req, { subredditId: query.subredditId, cityId: query.cityId })
  const db = getDb()
  const state = typeof query.state === "string" ? query.state : null
  const rows = db.prepare(
    `SELECT * FROM marketplace_returns WHERE seller_city = ? ${state ? "AND state = ?" : ""}
     ORDER BY created_at DESC LIMIT 200`,
  ).all(...(state ? [city.city_id, state] : [city.city_id]))
  return { ok: true, returns: rows.map((r) => returnView(db, r)), serverTime: now() }
}

export function confirmDelivery(req, deliveryId, body) {
  const city = requireInstallation(req, { subredditId: body?.subredditId, cityId: body?.cityId })
  const idemKey = validateIdemKey(body?.idempotencyKey)
  const db = getDb()
  const t = nowMs()
  return txn(db, () => {
    const key = deliveryConfirmIdem(deliveryId, idemKey)
    const replay = requestReplay(db, key, "confirm_delivery", city.city_id)
    if (replay) return replay
    const delivery = db.prepare("SELECT * FROM marketplace_deliveries WHERE delivery_id = ?").get(deliveryId)
    if (!delivery) throw notFound("delivery not found")
    if (delivery.buyer_city !== city.city_id) throw forbidden("not your delivery")
    if (delivery.state !== "pending") {
      const response = { ok: true, idempotent: true, delivery: deliveryView(db, delivery), serverTime: t }
      return response
    }
    db.prepare("UPDATE marketplace_deliveries SET state = 'delivered', updated_at = ?, delivered_at = ? WHERE delivery_id = ?")
      .run(t, t, deliveryId)
    db.prepare("UPDATE marketplace_purchases SET status = 'delivered', delivered_at = ? WHERE purchase_id = ?")
      .run(t, delivery.purchase_id)
    const updated = db.prepare("SELECT * FROM marketplace_deliveries WHERE delivery_id = ?").get(deliveryId)
    const response = { ok: true, idempotent: false, delivery: deliveryView(db, updated), serverTime: t }
    storeRequest(db, key, "confirm_delivery", city.city_id, response, deliveryId)
    return response
  })
}

export function confirmReturn(req, returnId, body) {
  const city = requireInstallation(req, { subredditId: body?.subredditId, cityId: body?.cityId })
  const idemKey = validateIdemKey(body?.idempotencyKey)
  const db = getDb()
  const t = nowMs()
  return txn(db, () => {
    const key = returnConfirmIdem(returnId, idemKey)
    const replay = requestReplay(db, key, "confirm_return", city.city_id)
    if (replay) return replay
    const ret = db.prepare("SELECT * FROM marketplace_returns WHERE return_id = ?").get(returnId)
    if (!ret) throw notFound("return not found")
    if (ret.seller_city !== city.city_id) throw forbidden("not your return")
    if (ret.state !== "pending") {
      return { ok: true, idempotent: true, return: returnView(db, ret), serverTime: t }
    }
    db.prepare("UPDATE marketplace_returns SET state = 'returned', updated_at = ?, returned_at = ? WHERE return_id = ?")
      .run(t, t, returnId)
    const updated = db.prepare("SELECT * FROM marketplace_returns WHERE return_id = ?").get(returnId)
    const response = { ok: true, idempotent: false, return: returnView(db, updated), serverTime: t }
    storeRequest(db, key, "confirm_return", city.city_id, response, returnId)
    return response
  })
}

// ---------------------------------------------------------------------------
// Public history / price history
// ---------------------------------------------------------------------------

export function publicPriceHistory(query = {}) {
  const db = getDb()
  const materialId = query.materialId ? validateMaterialId(query.materialId) : null
  const days = Math.min(Math.max(Number(query.days) || 30, 1), 365)
  const since = dayKey(now() - days * 86400_000)
  const rows = materialId
    ? db.prepare(
        `SELECT material_id, created_at FROM marketplace_purchases WHERE material_id = ? AND created_at >= ? ORDER BY created_at DESC LIMIT 500`,
      ).all(materialId, since)
    : db.prepare(
        `SELECT material_id, created_at FROM marketplace_purchases WHERE created_at >= ? ORDER BY created_at DESC LIMIT 1000`,
      ).all(since)
  const byDay = new Map()
  for (const r of rows) {
    const day = new Date(r.created_at).toISOString().slice(0, 10)
    const key = `${r.material_id}:${day}`
    const cur = byDay.get(key) ?? { materialId: r.material_id, day, purchases: 0, quantity: 0, totalCc: 0 }
    cur.purchases += 1
    // quantity/total need purchase row; refetch is unnecessary for stats because
    // price_points already carries the aggregate.
    byDay.set(key, cur)
  }
  const points = db.prepare(
    `SELECT * FROM price_points WHERE ${materialId ? "item_id = ? AND " : ""}day >= ? ORDER BY day, item_id`,
  ).all(...(materialId ? [materialId, since] : [since]))
  return {
    ok: true,
    points: points.map((p) => ({
      materialId: p.item_id,
      day: p.day,
      purchases: p.trade_count,
      volume: p.volume,
      totalCc: p.total_cc,
      avgPriceCc: p.volume ? Math.round(p.total_cc / p.volume) : null,
      high: p.high,
      low: p.low,
      last: p.last,
    })),
    serverTime: now(),
  }
}

export function marketplaceStats(query = {}) {
  const db = getDb()
  const materialId = query.materialId ? validateMaterialId(query.materialId) : null
  const where = materialId ? "WHERE material_id = ?" : ""
  const params = materialId ? [materialId] : []
  const totals = db.prepare(
    `SELECT COUNT(*) AS purchases, COALESCE(SUM(quantity),0) AS volume, COALESCE(SUM(total_cc),0) AS totalCc
     FROM marketplace_purchases ${where}`,
  ).get(...params)
  const open = db.prepare(
    `SELECT COUNT(*) AS listings, COALESCE(SUM(remaining),0) AS remaining FROM marketplace_listings
     WHERE status = 'open' AND remaining > 0 ${materialId ? "AND material_id = ?" : ""}`,
  ).get(...(materialId ? [materialId] : []))
  return {
    ok: true,
    purchases: totals.purchases,
    volume: totals.volume,
    totalCc: totals.totalCc,
    avgPriceCc: totals.volume ? Math.round(totals.totalCc / totals.volume) : null,
    openListings: open.listings,
    openVolume: open.remaining,
    serverTime: now(),
  }
}
