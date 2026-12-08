import { ensureGlobalRegistration, globalMemberRef, globalRankOverride, globalServiceCall, globalUserId, type GlobalResult } from "./global"
import { getRank } from "./reputation"

/**
 * Mayor's World Phase 3 — global transport client (routes, proposals,
 * shipments). Same trust model as globalEconomy: the installation's installKey
 * authenticates; memberRef/rank are asserted from local verified state.
 * All money movements happen in the shared service's CC ledger.
 */

interface TransportContext {
  ok: true
  installKey: string
  subredditId: string
  cityId: string
  memberRef: string | null
  rank: string
}

async function transportContext(opts: { requireMember?: boolean } = {}): Promise<TransportContext | { ok: false; error: string }> {
  const reg = await ensureGlobalRegistration()
  if (!reg.ok) return { ok: false, error: reg.error }
  const install = reg.install
  const memberRef = globalMemberRef(install.cityId)
  if (opts.requireMember && !memberRef) return { ok: false, error: "unauthenticated" }
  let rank = "newcomer"
  if (memberRef) {
    try {
      const uid = globalUserId()
      if (uid) rank = globalRankOverride() ?? (await getRank(String(uid)))
    } catch {
      rank = "newcomer"
    }
  }
  return { ok: true, installKey: install.installKey, subredditId: install.subredditId, cityId: install.cityId, memberRef, rank }
}

function body(ctx: TransportContext, extra: Record<string, unknown> = {}) {
  return {
    subredditId: ctx.subredditId,
    ...(ctx.memberRef ? { memberRef: ctx.memberRef, rank: ctx.rank } : {}),
    ...extra,
  }
}

async function cityCall(path: string, opts: { method?: string; body?: Record<string, unknown>; query?: Record<string, string | undefined> } = {}): Promise<GlobalResult<Record<string, unknown>>> {
  const ctx = await transportContext()
  if (!ctx.ok) return { ok: false, error: ctx.error }
  const method = opts.method ?? "POST"
  if (method === "GET") {
    const params = new URLSearchParams({ subredditId: ctx.subredditId })
    for (const [k, v] of Object.entries(opts.query ?? {})) if (v) params.set(k, v)
    return globalServiceCall(`${path}${path.includes("?") ? "&" : "?"}${params}`, { token: ctx.installKey })
  }
  return globalServiceCall(path, { method, token: ctx.installKey, body: body(ctx, opts.body ?? {}) })
}

// ---- public reads ----
export const globalListRoutes = (query: Record<string, string> = {}) => {
  const params = new URLSearchParams(query).toString()
  return globalServiceCall(`/v1/routes${params ? `?${params}` : ""}`)
}
export const globalRouteGraph = () => globalServiceCall("/v1/routes/graph")
export const globalRouteDetail = (routeId: string) => globalServiceCall(`/v1/routes/${encodeURIComponent(routeId)}`)
export const globalListProposals = (query: Record<string, string> = {}) => {
  const params = new URLSearchParams(query).toString()
  return globalServiceCall(`/v1/routes/proposals${params ? `?${params}` : ""}`)
}
export const globalProposalDetail = (proposalId: string) => globalServiceCall(`/v1/routes/proposals/${encodeURIComponent(proposalId)}`)

// ---- proposals ----
export const globalProposeRoute = (input: {
  toCityId: string
  mode: string
  capacity: number
  durationMs: number
  buildMs?: number
  costCc: number
  maintenanceFeeCc?: number
  maintenanceIntervalMs?: number
  idempotencyKey?: string
}) => cityCall("/v1/routes/propose", { body: { ...input } })

export const globalReviseProposal = (proposalId: string, input: Record<string, unknown>, idempotencyKey?: string) =>
  cityCall(`/v1/routes/proposals/${encodeURIComponent(proposalId)}/revise`, { body: { ...input, idempotencyKey } })

export const globalDecideProposal = (proposalId: string, decision: "approve" | "reject", version: number) =>
  cityCall(`/v1/routes/proposals/${encodeURIComponent(proposalId)}/decide`, { body: { decision, version } })

export const globalWithdrawProposal = (proposalId: string) =>
  cityCall(`/v1/routes/proposals/${encodeURIComponent(proposalId)}/withdraw`, { body: {} })

export const globalContribute = (proposalId: string, amount: number, idempotencyKey?: string) =>
  cityCall(`/v1/routes/proposals/${encodeURIComponent(proposalId)}/contribute`, { body: { amount, idempotencyKey } })

// ---- route lifecycle ----
export const globalSetRouteStatus = (routeId: string, action: "disrupt" | "restore" | "retire", reason?: string) =>
  cityCall(`/v1/routes/${encodeURIComponent(routeId)}/status`, { body: { action, ...(reason ? { reason } : {}) } })

export const globalPayMaintenance = (routeId: string, amount: number, idempotencyKey?: string) =>
  cityCall(`/v1/routes/${encodeURIComponent(routeId)}/maintain`, { body: { amount, idempotencyKey } })

// ---- shipments ----
export const globalListShipments = (query: { role?: "buyer" | "seller"; state?: string } = {}) =>
  cityCall("/v1/shipments", { method: "GET", query })

export const globalProposeShipment = (deliveryId: string) =>
  cityCall("/v1/shipments", { body: { deliveryId } })

export const globalCancelShipment = (shipmentId: string) =>
  cityCall(`/v1/shipments/${encodeURIComponent(shipmentId)}/cancel`, { body: {} })
