import { docGet, docSet } from "./db"
import { ensureGlobalRegistration, globalRankOverride, globalServiceCall, globalUserId, type GlobalInstall, type GlobalResult } from "./global"
import { getRank } from "./reputation"
import type { CommunityRank } from "../shared/reputation"

/**
 * Mayor's World Phase 2 — CC economy client for the shared service.
 *
 * Every call is proxied through this installation's installKey; member
 * identity is asserted as `memberRef = "<cityId>:<devvitUserId>"` and the
 * member's rank is read from the LOCAL verified reputation model — the shared
 * service never trusts client-supplied rank/balance.
 *
 * Local durability (Redis docs, crash-safe retries):
 *  - `global_outbox`  keyed by idempotencyKey: record of each order/transfer
 *    submitted, so a retry after a crash replays the same key.
 *  - `global_inbox`   keyed by deliveryId: the local acknowledgement state of
 *    each inbound delivery claim; acks are idempotent on both sides.
 *
 * CC is integer minor units and is NEVER merged with local Simoleons/City
 * Cash — these functions only talk to the shared service.
 */

const OUTBOX_TABLE = "global_outbox"
const INBOX_TABLE = "global_delivery_inbox"

interface EconomyContext {
  ok: true
  install: GlobalInstall
  subredditId: string
  cityId: string
  memberRef: string | null
  rank: CommunityRank
}

async function economyContext(opts: { requireMember?: boolean } = {}): Promise<EconomyContext | { ok: false; error: string }> {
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
    memberRef = null
  }
  if (opts.requireMember && !memberRef) return { ok: false, error: "unauthenticated" }
  return { ok: true, install, subredditId: install.subredditId, cityId: install.cityId, memberRef, rank }
}

function body(subredditId: string, ctx: EconomyContext, extra: Record<string, unknown> = {}) {
  return {
    subredditId,
    ...(ctx.memberRef ? { memberRef: ctx.memberRef, rank: ctx.rank } : {}),
    ...extra,
  }
}

// ---------------------------------------------------------------------------
// Balance / treasury / transfers
// ---------------------------------------------------------------------------

export async function globalEconomyBalance(): Promise<GlobalResult<Record<string, unknown>>> {
  const ctx = await economyContext()
  if (!ctx.ok) return { ok: false, error: ctx.error }
  return globalServiceCall("/v1/economy/balance", {
    method: "POST",
    token: ctx.install.installKey,
    body: body(ctx.subredditId, ctx),
  })
}

export const globalTreasurySummary = () => globalServiceCall("/v1/economy/treasury")

/** City-to-city CC transfer. Idempotent via `idempotencyKey` (outbox-recorded). */
export async function globalTransfer(input: { toCityId: string; amount: number; idempotencyKey?: string }): Promise<GlobalResult<Record<string, unknown>>> {
  const ctx = await economyContext()
  if (!ctx.ok) return { ok: false, error: ctx.error }
  const idemKey = input.idempotencyKey ?? `xfer-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
  const r = await globalServiceCall("/v1/treasury/transfer", {
    method: "POST",
    token: ctx.install.installKey,
    body: body(ctx.subredditId, ctx, { toCityId: input.toCityId, amount: input.amount, idempotencyKey: idemKey }),
  })
  if (r.ok) {
    await docSet(OUTBOX_TABLE, idemKey, { kind: "transfer", refId: input.toCityId, amount: input.amount, at: Date.now() })
  }
  return r
}

// ---------------------------------------------------------------------------
// Marketplace orders
// ---------------------------------------------------------------------------

export interface GlobalOrderInput {
  side: "buy" | "sell"
  itemId: string
  quantity: number
  unitPrice?: number
  maxUnitPrice?: number
  idempotencyKey?: string
  expiresAt?: number
}

export async function globalPlaceOrder(input: GlobalOrderInput): Promise<GlobalResult<Record<string, unknown>>> {
  const ctx = await economyContext({ requireMember: true })
  if (!ctx.ok) return { ok: false, error: ctx.error }
  const idemKey = input.idempotencyKey ?? `ord-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
  const r = await globalServiceCall("/v1/market/orders", {
    method: "POST",
    token: ctx.install.installKey,
    body: body(ctx.subredditId, ctx, {
      side: input.side,
      itemId: input.itemId,
      quantity: input.quantity,
      ...(input.unitPrice != null ? { unitPrice: input.unitPrice } : {}),
      ...(input.maxUnitPrice != null ? { maxUnitPrice: input.maxUnitPrice } : {}),
      ...(input.expiresAt != null ? { expiresAt: input.expiresAt } : {}),
      idempotencyKey: idemKey,
    }),
  })
  if (r.ok) {
    const order = (r as { order?: { orderId?: string } }).order
    await docSet(OUTBOX_TABLE, idemKey, { kind: "order", refId: order?.orderId ?? null, side: input.side, itemId: input.itemId, at: Date.now() })
  }
  return r
}

export async function globalCancelOrder(orderId: string, idempotencyKey?: string): Promise<GlobalResult<Record<string, unknown>>> {
  const ctx = await economyContext()
  if (!ctx.ok) return { ok: false, error: ctx.error }
  return globalServiceCall(`/v1/market/orders/${encodeURIComponent(orderId)}/cancel`, {
    method: "POST",
    token: ctx.install.installKey,
    body: body(ctx.subredditId, ctx, { idempotencyKey: idempotencyKey ?? `cancel-${orderId}-${Date.now()}` }),
  })
}

export async function globalMyOrders(status?: string): Promise<GlobalResult<Record<string, unknown>>> {
  const ctx = await economyContext()
  if (!ctx.ok) return { ok: false, error: ctx.error }
  const params = new URLSearchParams({ subredditId: ctx.subredditId })
  if (status) params.set("status", status)
  return globalServiceCall(`/v1/market/my-orders?${params}`, { token: ctx.install.installKey })
}

export const globalOrderBook = (itemId: string, side: "buy" | "sell") =>
  globalServiceCall(`/v1/market/book?itemId=${encodeURIComponent(itemId)}&side=${side}`)

export const globalMarketStats = (itemId?: string, days?: number) => {
  const params = new URLSearchParams()
  if (itemId) params.set("itemId", itemId)
  if (days) params.set("days", String(days))
  const q = params.toString()
  return globalServiceCall(`/v1/market/stats${q ? `?${q}` : ""}`)
}

// ---------------------------------------------------------------------------
// Deliveries (cross-installation saga)
// ---------------------------------------------------------------------------

export async function globalDeliveries(role: "buyer" | "seller" = "buyer", state?: string): Promise<GlobalResult<Record<string, unknown>>> {
  const ctx = await economyContext()
  if (!ctx.ok) return { ok: false, error: ctx.error }
  const params = new URLSearchParams({ subredditId: ctx.subredditId, role })
  if (state) params.set("state", state)
  return globalServiceCall(`/v1/deliveries?${params}`, { token: ctx.install.installKey })
}

interface InboxDoc {
  deliveryId: string
  state: string
  outcome?: string
  idemKey: string
  ackedAt: number
}

/**
 * Acknowledges a delivery claim. Idempotent locally (inbox doc) AND on the
 * shared service (ack:<key> ledger dedupe) — a crash between the two retries
 * safely because both sides dedupe on the same key.
 */
export async function globalAckDelivery(deliveryId: string, outcome: "delivered" | "failed", idempotencyKey?: string): Promise<GlobalResult<Record<string, unknown>>> {
  const ctx = await economyContext()
  if (!ctx.ok) return { ok: false, error: ctx.error }
  const idemKey = idempotencyKey ?? `ack-${deliveryId}-${Date.now()}`
  const prior = await docGet<InboxDoc>(INBOX_TABLE, deliveryId)
  if (prior && prior.idemKey === idemKey) {
    return { ok: true, idempotent: true, delivery: { deliveryId, state: prior.state } }
  }
  const r = await globalServiceCall(`/v1/deliveries/${encodeURIComponent(deliveryId)}/ack`, {
    method: "POST",
    token: ctx.install.installKey,
    body: body(ctx.subredditId, ctx, { outcome, idempotencyKey: idemKey }),
  })
  if (r.ok) {
    const state = outcome === "delivered" ? "delivered" : "failed"
    await docSet(INBOX_TABLE, deliveryId, { deliveryId, state, outcome, idemKey, ackedAt: Date.now() } satisfies InboxDoc)
  }
  return r
}
