import { MATERIAL_IDS } from "../game/config"
import { settle, storageFree } from "../game/engine"
import type { CityState } from "../game/types"
import { COMMUNITY_CITY_ID } from "../shared/community"
import {
  MARKETPLACE_ERRORS,
  MARKETPLACE_MIN_TRADE_RANK,
  MARKETPLACE_MIN_TRADE_RANK_LABEL,
  marketplaceCanTrade,
  type MarketplaceDelivery,
  type MarketplaceListing,
  type MarketplacePurchase,
  type MarketplaceReturn,
  type MarketplaceStats,
} from "../shared/marketplace"
import { RANK_LABEL } from "../shared/reputation"
import { commitCity, loadCity } from "./cities"
import { ensureCommunityCity, ensurePlayer, isModerator } from "./community"
import { docGet, docKey, docSet, getRedis, tableAll } from "./db"
import { ensureGlobalRegistration, globalRankOverride, globalServiceCall, globalUserId, type GlobalInstall, type GlobalResult } from "./global"
import { newIdempotencyKey } from "./idempotency"
import { writeLedger } from "./ledger"
import { getRank } from "./reputation"
import type { CommunityRank } from "../shared/reputation"

/**
 * Global material marketplace client + local warehouse saga.
 *
 * The shared service owns listings, CC settlement, pending deliveries and
 * cancellation returns. This installation owns the physical units: listing
 * creation deducts them from the ONE community city atomically, inbound
 * deliveries are added only when Storage_Capacity allows, and cancellation
 * returns are added back the same way. Every service write uses a stable
 * idempotency key so retries cannot charge, list or confirm twice.
 */

const ESCROW_TABLE = "global_marketplace_escrow"
const LISTING_MAP_TABLE = "global_marketplace_listing"
const DELIVERY_INBOX_TABLE = "global_marketplace_delivery_inbox"
const RETURN_INBOX_TABLE = "global_marketplace_return_inbox"
const MATERIAL_SET = new Set<string>(MATERIAL_IDS)

interface Actor {
  accountId: string
  username?: string
}

interface MarketContext {
  ok: true
  install: GlobalInstall
  subredditId: string
  cityId: string
  memberRef: string | null
  rank: CommunityRank
  moderator: boolean
}

interface EscrowDoc {
  requestKey: string
  state: "pending_publish" | "pending_restore" | "active" | "closed"
  listingId?: string
  materialId: string
  materialName: string
  category: string
  quantity: number
  unitPriceCc: number
  memberRef: string
  rank: CommunityRank
  moderator: boolean
  lastError?: string
  createdAt: number
  updatedAt: number
}

interface InboxDoc {
  refId: string
  state: "received" | "delivered" | "returned" | "failed"
  idemKey: string
  at: number
  updatedAt: number
}

type InventoryMap = Record<string, number>

async function marketplaceContext(opts: { requireMember?: boolean; actor?: Actor } = {}): Promise<MarketContext | { ok: false; error: string }> {
  const reg = await ensureGlobalRegistration()
  if (!reg.ok) return { ok: false, error: reg.error }
  const install = reg.install
  let memberRef: string | null = null
  let rank: CommunityRank = "newcomer"
  try {
    const uid = globalUserId()
    if (uid) {
      memberRef = `${install.cityId}:${uid}`
      rank = (globalRankOverride() as CommunityRank | null) ?? (await getRank(String(uid)))
    }
  } catch {
    // Rank lookup failed: keep the member ref but fail closed as a Newcomer
    // so trading gates reject while read-only flows still work.
    rank = "newcomer"
  }
  if (opts.requireMember && !memberRef) return { ok: false, error: "unauthenticated" }
  let moderator = false
  if (opts.actor?.username) {
    try {
      const player = await ensurePlayer(opts.actor.accountId, opts.actor.username)
      moderator = await isModerator(opts.actor.accountId, player.username)
    } catch {
      moderator = false
    }
  }
  return { ok: true, install, subredditId: install.subredditId, cityId: install.cityId, memberRef, rank, moderator }
}

function serviceBody(ctx: MarketContext, extra: Record<string, unknown> = {}) {
  return {
    subredditId: ctx.subredditId,
    ...(ctx.memberRef ? { memberRef: ctx.memberRef, rank: ctx.rank, moderator: ctx.moderator } : {}),
    ...extra,
  }
}

function escrowBody(doc: EscrowDoc, subredditId: string) {
  return {
    subredditId,
    memberRef: doc.memberRef,
    rank: doc.rank,
    moderator: doc.moderator,
    materialId: doc.materialId,
    materialName: doc.materialName,
    category: doc.category,
    quantity: doc.quantity,
    unitPriceCc: doc.unitPriceCc,
    idempotencyKey: doc.requestKey,
  }
}

function isMaterialId(value: string): value is (typeof MATERIAL_IDS)[number] {
  return MATERIAL_SET.has(value)
}

function intInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max
}

// ---------------------------------------------------------------------------
// Community warehouse mutation (atomic city commit + ledger + optional doc)
// ---------------------------------------------------------------------------

async function mutateCommunityInventory(
  materialId: string,
  delta: number,
  reason: string,
  opts: {
    now?: number
    doc?: { table: string; id: string; value: unknown }
    precheck?: () => Promise<boolean>
  } = {},
): Promise<{ ok: true; city: CityState; cityVersion: number } | { ok: false; error: string; message?: string }> {
  const now = opts.now ?? Date.now()
  for (let attempt = 0; attempt < 5; attempt++) {
    if (opts.precheck && !(await opts.precheck())) return { ok: false, error: "conflict_precheck" }
    const loaded = await loadCity(COMMUNITY_CITY_ID)
    if (!loaded.ok) return { ok: false, error: loaded.error }
    const before = settle(loaded.city.state, now).state
    const inventory = { ...(before.inventory ?? {}) } as InventoryMap
    const held = inventory[materialId] ?? 0
    if (delta < 0 && held + delta < 0) return { ok: false, error: "insufficient_stock", message: "The shared warehouse does not have enough units." }
    if (delta > 0 && storageFree(before, now) < delta) return { ok: false, error: "storage_full", message: "The shared warehouse is full." }
    const nextHeld = held + delta
    if (nextHeld <= 0) delete inventory[materialId]
    else inventory[materialId] = nextHeld
    const next: CityState = { ...before, inventory: inventory as CityState["inventory"] }
    const committed = await commitCity(COMMUNITY_CITY_ID, next, loaded.city.version, {
      lastSettledAt: new Date(now),
      extra: async (txn) => {
        await writeLedger(txn, COMMUNITY_CITY_ID, COMMUNITY_CITY_ID, before, next, reason, now)
        if (opts.doc) await txn.set(docKey(opts.doc.table, opts.doc.id), JSON.stringify(opts.doc.value))
      },
    })
    if (committed.ok) return { ok: true, city: committed.city.state, cityVersion: committed.city.version }
    if (committed.error !== "version_conflict") return { ok: false, error: committed.error }
  }
  return { ok: false, error: "community_busy", message: "The shared city is busy. Try again." }
}

// ---------------------------------------------------------------------------
// Listing escrow
// ---------------------------------------------------------------------------

async function publishEscrow(doc: EscrowDoc): Promise<GlobalResult<{ listing?: MarketplaceListing }> & { listing?: MarketplaceListing }> {
  const reg = await ensureGlobalRegistration()
  if (!reg.ok) return reg
  const r = await globalServiceCall<{ listing?: MarketplaceListing }>("/v1/marketplace/listings", {
    method: "POST",
    token: reg.install.installKey,
    body: escrowBody(doc, reg.install.subredditId),
  })
  if (r.ok) {
    if (r.listing?.listingId) {
      const active: EscrowDoc = { ...doc, state: "active", listingId: r.listing.listingId, updatedAt: Date.now() }
      await docSet(ESCROW_TABLE, doc.requestKey, active)
      await docSet(LISTING_MAP_TABLE, r.listing.listingId, { requestKey: doc.requestKey, state: "active" })
      return { ...r, listing: r.listing }
    }
    return r
  }
  const status = r.status ?? 0
  if (status >= 400 && status < 500) {
    await restoreEscrow(doc, r.error ?? "service_rejected")
  }
  return r
}

async function restoreEscrow(doc: EscrowDoc, reason: string): Promise<{ ok: boolean; error?: string }> {
  const current = await docGet<EscrowDoc>(ESCROW_TABLE, doc.requestKey)
  if (!current || current.state === "active" || current.state === "closed") return { ok: true }
  const restored = await mutateCommunityInventory(doc.materialId, doc.quantity, "global_marketplace_restore", {
    doc: {
      table: ESCROW_TABLE,
      id: doc.requestKey,
      value: { ...current, state: "closed", lastError: reason, updatedAt: Date.now() } satisfies EscrowDoc,
    },
    precheck: async () => {
      const cur = await docGet<EscrowDoc>(ESCROW_TABLE, doc.requestKey)
      return !!cur && cur.state !== "active" && cur.state !== "closed"
    },
  })
  if (!restored.ok) {
    if (restored.error === "conflict_precheck") return { ok: true }
    await docSet(ESCROW_TABLE, doc.requestKey, { ...current, state: "pending_restore", lastError: restored.error, updatedAt: Date.now() } satisfies EscrowDoc)
    return { ok: false, error: restored.error }
  }
  await docSet(ESCROW_TABLE, doc.requestKey, { ...current, state: "closed", lastError: reason, updatedAt: Date.now() } satisfies EscrowDoc)
  return { ok: true }
}

async function resumeEscrow(doc: EscrowDoc): Promise<GlobalResult<{ listing?: MarketplaceListing }> & { listing?: MarketplaceListing; city?: CityState; cityVersion?: number }> {
  if (doc.state === "pending_restore") {
    const restored = await restoreEscrow(doc, doc.lastError ?? "retry")
    return restored.ok ? { ok: true, listing: undefined } : { ok: false, error: restored.error ?? "restore_failed" }
  }
  return publishEscrow(doc)
}

export interface CreateMarketplaceListingInput {
  materialId: string
  materialName?: string
  category?: string
  quantity: number
  unitPriceCc: number
  idempotencyKey?: string
}

export async function globalMarketplaceCreateListing(
  input: CreateMarketplaceListingInput,
  actor: Actor,
): Promise<GlobalResult<{ listing?: MarketplaceListing; city?: CityState; cityVersion?: number; idempotent?: boolean; serverTime?: number }>> {
  if (!isMaterialId(input.materialId)) return { ok: false, error: "invalid_material" }
  if (!intInRange(input.quantity, 1, 1_000_000)) return { ok: false, error: "invalid_quantity" }
  if (!intInRange(input.unitPriceCc, 1, 1_000_000_000)) return { ok: false, error: "invalid_price" }
  const requestKey = input.idempotencyKey ?? newIdempotencyKey()
  const prior = await docGet<EscrowDoc>(ESCROW_TABLE, requestKey)
  if (prior) {
    if (prior.state === "active" && prior.listingId) {
      const detail = await globalMarketplaceListing(prior.listingId)
      return detail.ok ? { ok: true, listing: detail.listing, idempotent: true } : detail
    }
    return resumeEscrow(prior)
  }

  const ctx = await marketplaceContext({ requireMember: true, actor })
  if (!ctx.ok) return ctx
  if (!marketplaceCanTrade(ctx.rank)) {
    return {
      ok: false,
      error: MARKETPLACE_ERRORS.rankRequired,
      status: 403,
      details: {
        requiredRank: MARKETPLACE_MIN_TRADE_RANK,
        requiredRankLabel: MARKETPLACE_MIN_TRADE_RANK_LABEL,
        currentRank: ctx.rank,
        message: `Reach ${RANK_LABEL[MARKETPLACE_MIN_TRADE_RANK]} to buy or sell in the Global Marketplace.`,
      },
    }
  }
  await ensureCommunityCity()
  const now = Date.now()
  const materialName = (input.materialName ?? input.materialId).trim().slice(0, 80) || input.materialId
  const category = (input.category ?? "materials").trim().slice(0, 40) || "materials"
  const doc: EscrowDoc = {
    requestKey,
    state: "pending_publish",
    materialId: input.materialId,
    materialName,
    category,
    quantity: input.quantity,
    unitPriceCc: input.unitPriceCc,
    memberRef: ctx.memberRef!,
    rank: ctx.rank,
    moderator: ctx.moderator,
    createdAt: now,
    updatedAt: now,
  }
  const reserved = await mutateCommunityInventory(input.materialId, -input.quantity, "global_marketplace_list", {
    now,
    doc: { table: ESCROW_TABLE, id: requestKey, value: doc },
    precheck: async () => !(await docGet<EscrowDoc>(ESCROW_TABLE, requestKey)),
  })
  if (!reserved.ok) {
    if (reserved.error === "conflict_precheck") {
      const existing = await docGet<EscrowDoc>(ESCROW_TABLE, requestKey)
      if (existing) return resumeEscrow(existing)
    }
    return { ok: false, error: reserved.error }
  }
  const published = await publishEscrow(doc)
  if (!published.ok) return published
  return { ok: true, listing: published.listing, city: reserved.city, cityVersion: reserved.cityVersion, serverTime: Date.now() }
}

export async function globalMarketplaceCancelListing(
  listingId: string,
  idempotencyKey: string | undefined,
  actor: Actor,
): Promise<GlobalResult<Record<string, unknown>>> {
  const ctx = await marketplaceContext({ requireMember: true, actor })
  if (!ctx.ok) return ctx
  const key = idempotencyKey ?? newIdempotencyKey()
  const r = await globalServiceCall<Record<string, unknown>>(`/v1/marketplace/listings/${encodeURIComponent(listingId)}/cancel`, {
    method: "POST",
    token: ctx.install.installKey,
    body: serviceBody(ctx, { idempotencyKey: key }),
  })
  if (r.ok) {
    const map = await docGet<{ requestKey: string; state: string }>(LISTING_MAP_TABLE, listingId)
    if (map?.requestKey) {
      const escrow = await docGet<EscrowDoc>(ESCROW_TABLE, map.requestKey)
      if (escrow) await docSet(ESCROW_TABLE, map.requestKey, { ...escrow, state: "closed", updatedAt: Date.now() })
    }
    // Speed up the return saga; the scheduler remains the durable retry path.
    await processMarketplaceReturns().catch(() => undefined)
  }
  return r
}

export async function globalMarketplacePurchase(
  listingId: string,
  input: { quantity: number; idempotencyKey?: string },
  actor: Actor,
): Promise<GlobalResult<Record<string, unknown>>> {
  const ctx = await marketplaceContext({ requireMember: true, actor })
  if (!ctx.ok) return ctx
  if (!intInRange(input.quantity, 1, 1_000_000)) return { ok: false, error: "invalid_quantity" }
  const key = input.idempotencyKey ?? newIdempotencyKey()
  const r = await globalServiceCall<Record<string, unknown>>(`/v1/marketplace/listings/${encodeURIComponent(listingId)}/purchase`, {
    method: "POST",
    token: ctx.install.installKey,
    body: serviceBody(ctx, { quantity: input.quantity, idempotencyKey: key }),
  })
  if (r.ok) await processMarketplaceDeliveries().catch(() => undefined)
  return r
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

function queryString(params: Record<string, string | number | undefined>): string {
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "") q.set(k, String(v))
  const s = q.toString()
  return s ? `?${s}` : ""
}

export const globalMarketplaceListings = (query: { search?: string; materialId?: string; category?: string; cityId?: string; limit?: number; offset?: number } = {}) =>
  globalServiceCall<{ listings: MarketplaceListing[] }>(`/v1/marketplace/listings${queryString({ ...query })}`)

export const globalMarketplaceListing = (listingId: string) =>
  globalServiceCall<{ listing: MarketplaceListing }>(`/v1/marketplace/listings/${encodeURIComponent(listingId)}`)

export const globalMarketplaceStats = (query: { materialId?: string } = {}) =>
  globalServiceCall<Record<string, unknown>>(`/v1/marketplace/stats${queryString({ ...query })}`)

export const globalMarketplacePriceHistory = (query: { materialId?: string; days?: number } = {}) =>
  globalServiceCall(`/v1/marketplace/history/prices${queryString({ ...query })}`)

async function authedGet(path: string): Promise<GlobalResult<Record<string, unknown>>> {
  const ctx = await marketplaceContext()
  if (!ctx.ok) return ctx
  const params = new URLSearchParams({ subredditId: ctx.subredditId })
  const sep = path.includes("?") ? "&" : "?"
  return globalServiceCall(`${path}${sep}${params}`, { token: ctx.install.installKey })
}

export const globalMarketplaceMyListings = (status?: string) =>
  authedGet(`/v1/marketplace/my-listings${queryString({ status })}`)

export const globalMarketplaceMyPurchases = (role: "buyer" | "seller" = "buyer") =>
  authedGet(`/v1/marketplace/my-purchases${queryString({ role })}`)

export const globalMarketplaceMySales = () => globalMarketplaceMyPurchases("seller")

export const globalMarketplaceHistory = (role?: "buyer" | "seller" | "all", materialId?: string) =>
  authedGet(`/v1/marketplace/history${queryString({ role, materialId })}`)

export const globalMarketplaceDeliveries = (role: "buyer" | "seller" = "buyer", state?: string) =>
  authedGet(`/v1/marketplace/deliveries${queryString({ role, state })}`)

export const globalMarketplaceReturns = (state?: string) =>
  authedGet(`/v1/marketplace/returns${queryString({ state })}`)

// ---------------------------------------------------------------------------
// Delivery / return saga
// ---------------------------------------------------------------------------

async function confirmService(path: string, idemKey: string): Promise<GlobalResult<Record<string, unknown>>> {
  const reg = await ensureGlobalRegistration()
  if (!reg.ok) return reg
  return globalServiceCall(path, {
    method: "POST",
    token: reg.install.installKey,
    body: { subredditId: reg.install.subredditId, idempotencyKey: idemKey },
  })
}

async function receiveDelivery(delivery: MarketplaceDelivery): Promise<string> {
  const inboxKey = delivery.deliveryId
  const prior = await docGet<InboxDoc>(DELIVERY_INBOX_TABLE, inboxKey)
  if (prior?.state === "delivered" || prior?.state === "failed") return prior.state
  if (!prior || prior.state !== "received") {
    if (!isMaterialId(delivery.materialId)) {
      await docSet(DELIVERY_INBOX_TABLE, inboxKey, { refId: delivery.purchaseId, state: "failed", idemKey: `mkt-dlv-${delivery.deliveryId}`, at: Date.now(), updatedAt: Date.now() } satisfies InboxDoc)
      return "unsupported_material"
    }
    const received = await mutateCommunityInventory(delivery.materialId, delivery.quantity, "global_marketplace_delivery", {
      doc: {
        table: DELIVERY_INBOX_TABLE,
        id: inboxKey,
        value: { refId: delivery.purchaseId, state: "received", idemKey: `mkt-dlv-${delivery.deliveryId}`, at: Date.now(), updatedAt: Date.now() } satisfies InboxDoc,
      },
      precheck: async () => {
        const cur = await docGet<InboxDoc>(DELIVERY_INBOX_TABLE, inboxKey)
        return !cur || (cur.state !== "received" && cur.state !== "delivered")
      },
    })
    if (!received.ok) return received.error
  }
  const confirm = await confirmService(`/v1/marketplace/deliveries/${encodeURIComponent(delivery.deliveryId)}/confirm`, `mkt-dlv-${delivery.deliveryId}`)
  if (confirm.ok) {
    await docSet(DELIVERY_INBOX_TABLE, inboxKey, { refId: delivery.purchaseId, state: "delivered", idemKey: `mkt-dlv-${delivery.deliveryId}`, at: Date.now(), updatedAt: Date.now() } satisfies InboxDoc)
    return "delivered"
  }
  if (confirm.status === 404) {
    await docSet(DELIVERY_INBOX_TABLE, inboxKey, { refId: delivery.purchaseId, state: "failed", idemKey: `mkt-dlv-${delivery.deliveryId}`, at: Date.now(), updatedAt: Date.now() } satisfies InboxDoc)
    return "missing"
  }
  return confirm.error
}

async function receiveReturn(ret: MarketplaceReturn): Promise<string> {
  const inboxKey = ret.returnId
  const prior = await docGet<InboxDoc>(RETURN_INBOX_TABLE, inboxKey)
  if (prior?.state === "returned" || prior?.state === "failed") return prior.state
  if (!prior || prior.state !== "received") {
    if (!isMaterialId(ret.materialId)) {
      await docSet(RETURN_INBOX_TABLE, inboxKey, { refId: ret.listingId, state: "failed", idemKey: `mkt-rtn-${ret.returnId}`, at: Date.now(), updatedAt: Date.now() } satisfies InboxDoc)
      return "unsupported_material"
    }
    const received = await mutateCommunityInventory(ret.materialId, ret.quantity, "global_marketplace_return", {
      doc: {
        table: RETURN_INBOX_TABLE,
        id: inboxKey,
        value: { refId: ret.listingId, state: "received", idemKey: `mkt-rtn-${ret.returnId}`, at: Date.now(), updatedAt: Date.now() } satisfies InboxDoc,
      },
      precheck: async () => {
        const cur = await docGet<InboxDoc>(RETURN_INBOX_TABLE, inboxKey)
        return !cur || (cur.state !== "received" && cur.state !== "returned")
      },
    })
    if (!received.ok) return received.error
  }
  const confirm = await confirmService(`/v1/marketplace/returns/${encodeURIComponent(ret.returnId)}/confirm`, `mkt-rtn-${ret.returnId}`)
  if (confirm.ok) {
    await docSet(RETURN_INBOX_TABLE, inboxKey, { refId: ret.listingId, state: "returned", idemKey: `mkt-rtn-${ret.returnId}`, at: Date.now(), updatedAt: Date.now() } satisfies InboxDoc)
    return "returned"
  }
  if (confirm.status === 404) {
    await docSet(RETURN_INBOX_TABLE, inboxKey, { refId: ret.listingId, state: "failed", idemKey: `mkt-rtn-${ret.returnId}`, at: Date.now(), updatedAt: Date.now() } satisfies InboxDoc)
    return "missing"
  }
  return confirm.error
}

export async function processMarketplaceDeliveries(): Promise<{ ok: boolean; processed: number; results: Record<string, number> }> {
  const reg = await ensureGlobalRegistration()
  if (!reg.ok) return { ok: false, processed: 0, results: { error: 1 } }
  const r = await globalServiceCall<{ deliveries?: MarketplaceDelivery[] }>(
    `/v1/marketplace/deliveries?subredditId=${encodeURIComponent(reg.install.subredditId)}&role=buyer&state=pending`,
    { token: reg.install.installKey },
  )
  if (!r.ok) return { ok: false, processed: 0, results: { error: 1 } }
  const results: Record<string, number> = {}
  for (const d of r.deliveries ?? []) {
    const outcome = await receiveDelivery(d)
    results[outcome] = (results[outcome] ?? 0) + 1
  }
  return { ok: true, processed: r.deliveries?.length ?? 0, results }
}

export async function processMarketplaceReturns(): Promise<{ ok: boolean; processed: number; results: Record<string, number> }> {
  const reg = await ensureGlobalRegistration()
  if (!reg.ok) return { ok: false, processed: 0, results: { error: 1 } }
  const r = await globalServiceCall<{ returns?: MarketplaceReturn[] }>(
    `/v1/marketplace/returns?subredditId=${encodeURIComponent(reg.install.subredditId)}&state=pending`,
    { token: reg.install.installKey },
  )
  if (!r.ok) return { ok: false, processed: 0, results: { error: 1 } }
  const results: Record<string, number> = {}
  for (const ret of r.returns ?? []) {
    const outcome = await receiveReturn(ret)
    results[outcome] = (results[outcome] ?? 0) + 1
  }
  return { ok: true, processed: r.returns?.length ?? 0, results }
}

export async function processPendingMarketplaceEscrows(): Promise<{ ok: boolean; processed: number; results: Record<string, number> }> {
  const escrows = await tableAll<EscrowDoc>(ESCROW_TABLE)
  const results: Record<string, number> = {}
  for (const doc of escrows.filter((d) => d.state === "pending_publish" || d.state === "pending_restore")) {
    const outcome = doc.state === "pending_restore" ? await restoreEscrow(doc, doc.lastError ?? "retry") : await publishEscrow(doc)
    const key = outcome.ok ? "ok" : outcome.error ?? "error"
    results[key] = (results[key] ?? 0) + 1
  }
  return { ok: true, processed: escrows.length, results }
}

export async function processMarketplaceSaga(): Promise<Record<string, unknown>> {
  const escrows = await processPendingMarketplaceEscrows().catch((e) => ({ ok: false, processed: 0, results: { error: 1 }, message: String(e) }))
  const deliveries = await processMarketplaceDeliveries().catch((e) => ({ ok: false, processed: 0, results: { error: 1 }, message: String(e) }))
  const returns = await processMarketplaceReturns().catch((e) => ({ ok: false, processed: 0, results: { error: 1 }, message: String(e) }))
  return { escrows, deliveries, returns }
}

export type { MarketplaceDelivery, MarketplaceListing, MarketplacePurchase, MarketplaceReturn, MarketplaceStats }
export { getRedis }
