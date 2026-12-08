import { ensureGlobalRegistration, globalMemberRef, globalRankOverride, globalServiceCall, globalUserId, type GlobalResult } from "./global"
import { getRank } from "./reputation"

/**
 * Mayor's World Phase 6 — governance client (constitution, council,
 * proposals/votes, rules, treasury ops, disputes, sanctions, world events).
 * The shared service owns all state and enforcement; this module only
 * proxies authenticated city calls and public reads. Admin/scheduler
 * endpoints (seat appointment, dispute decisions, event lifecycle) are
 * service-ops only and intentionally not exposed here.
 */

interface GovContext {
  ok: true
  installKey: string
  subredditId: string
  cityId: string
  memberRef: string | null
  rank: string
}

async function govContext(opts: { requireMember?: boolean } = {}): Promise<GovContext | { ok: false; error: string }> {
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

function body(ctx: GovContext, extra: Record<string, unknown> = {}) {
  return {
    subredditId: ctx.subredditId,
    ...(ctx.memberRef ? { memberRef: ctx.memberRef, rank: ctx.rank } : {}),
    ...extra,
  }
}

async function cityCall(path: string, opts: { method?: string; body?: Record<string, unknown>; query?: Record<string, string | undefined> } = {}): Promise<GlobalResult<Record<string, unknown>>> {
  const ctx = await govContext({ requireMember: opts.method !== "GET" })
  if (!ctx.ok) return { ok: false, error: ctx.error }
  const method = opts.method ?? "POST"
  if (method === "GET") {
    const params = new URLSearchParams({ subredditId: ctx.subredditId })
    for (const [k, v] of Object.entries(opts.query ?? {})) if (v) params.set(k, v)
    return globalServiceCall(`${path}${path.includes("?") ? "&" : "?"}${params}`, { token: ctx.installKey })
  }
  return globalServiceCall(path, { method, token: ctx.installKey, body: body(ctx, opts.body ?? {}) })
}

// ---- public reads: constitution / council / proposals / rules / audits ----
export const globalConstitution = () => globalServiceCall("/v1/governance/constitution")
export const globalCouncil = () => globalServiceCall("/v1/governance/council")
export const globalGovProposals = (query: Record<string, string> = {}) => {
  const params = new URLSearchParams(query).toString()
  return globalServiceCall(`/v1/governance/proposals${params ? `?${params}` : ""}`)
}
export const globalGovProposal = (proposalId: string) => globalServiceCall(`/v1/governance/proposals/${encodeURIComponent(proposalId)}`)
export const globalGovRules = (query: Record<string, string> = {}) => {
  const params = new URLSearchParams(query).toString()
  return globalServiceCall(`/v1/governance/rules${params ? `?${params}` : ""}`)
}
export const globalTreasuryOps = () => globalServiceCall("/v1/governance/treasury-ops")
export const globalAuditReport = (kind: string, query: Record<string, string> = {}) => {
  const params = new URLSearchParams(query).toString()
  return globalServiceCall(`/v1/governance/audit/${encodeURIComponent(kind)}${params ? `?${params}` : ""}`)
}
export const globalAuditHistory = () => globalServiceCall("/v1/governance/audit")

// ---- council writes ----
export const globalProposeGov = (input: Record<string, unknown>) =>
  cityCall("/v1/governance/proposals", { body: input })
export const globalVoteGov = (proposalId: string, vote: "yes" | "no" | "abstain") =>
  cityCall(`/v1/governance/proposals/${encodeURIComponent(proposalId)}/vote`, { body: { vote } })
export const globalProposeTreasuryOp = (input: Record<string, unknown>) =>
  cityCall("/v1/governance/treasury-ops", { body: input })
export const globalDecideTreasuryOp = (opId: string, approve: boolean) =>
  cityCall(`/v1/governance/treasury-ops/${encodeURIComponent(opId)}/decide`, { body: { approve } })

// ---- disputes ----
export const globalMyDisputes = (query: Record<string, string | undefined> = {}) =>
  cityCall("/v1/disputes", { method: "GET", query })
export const globalDisputeDetail = (disputeId: string) =>
  cityCall(`/v1/disputes/${encodeURIComponent(disputeId)}`, { method: "GET" })
export const globalPublicDispute = (disputeId: string) =>
  globalServiceCall(`/v1/disputes/${encodeURIComponent(disputeId)}/public`)
export const globalOpenDispute = (input: Record<string, unknown>) =>
  cityCall("/v1/disputes", { body: input })
export const globalRespondDispute = (disputeId: string, input: Record<string, unknown>) =>
  cityCall(`/v1/disputes/${encodeURIComponent(disputeId)}/respond`, { body: input })
export const globalAppealDispute = (disputeId: string, input: Record<string, unknown>) =>
  cityCall(`/v1/disputes/${encodeURIComponent(disputeId)}/appeal`, { body: input })
export const globalSanctions = (query: Record<string, string> = {}) => {
  const params = new URLSearchParams(query).toString()
  return globalServiceCall(`/v1/sanctions${params ? `?${params}` : ""}`)
}

// ---- world events ----
export const globalEvents = (query: Record<string, string> = {}) => {
  const params = new URLSearchParams(query).toString()
  return globalServiceCall(`/v1/events${params ? `?${params}` : ""}`)
}
export const globalEventDetail = (eventId: string) => globalServiceCall(`/v1/events/${encodeURIComponent(eventId)}`)
export const globalParticipateEvent = (eventId: string, input: Record<string, unknown> = {}) =>
  cityCall(`/v1/events/${encodeURIComponent(eventId)}/participate`, { body: input })
