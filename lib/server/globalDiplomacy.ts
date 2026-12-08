import { ensureGlobalRegistration, globalMemberRef, globalRankOverride, globalServiceCall, globalUserId, type GlobalResult } from "./global"
import { getRank } from "./reputation"

/**
 * Mayor's World Phase 4 — diplomacy client (treaties, relationships,
 * invitations, missions, violations, reputation). Same trust model as
 * globalTransport: installKey authenticates the installation; memberRef/rank
 * are asserted from local verified state. The shared service enforces
 * endpoint-city authorization and version-bound approvals.
 */

interface DiploContext {
  ok: true
  installKey: string
  subredditId: string
  cityId: string
  memberRef: string | null
  rank: string
}

async function diploContext(opts: { requireMember?: boolean } = {}): Promise<DiploContext | { ok: false; error: string }> {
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

function body(ctx: DiploContext, extra: Record<string, unknown> = {}) {
  return {
    subredditId: ctx.subredditId,
    ...(ctx.memberRef ? { memberRef: ctx.memberRef, rank: ctx.rank } : {}),
    ...extra,
  }
}

async function cityCall(path: string, opts: { method?: string; body?: Record<string, unknown>; query?: Record<string, string | undefined> } = {}): Promise<GlobalResult<Record<string, unknown>>> {
  const ctx = await diploContext({ requireMember: opts.method !== "GET" })
  if (!ctx.ok) return { ok: false, error: ctx.error }
  const method = opts.method ?? "POST"
  if (method === "GET") {
    const params = new URLSearchParams({ subredditId: ctx.subredditId })
    for (const [k, v] of Object.entries(opts.query ?? {})) if (v) params.set(k, v)
    return globalServiceCall(`${path}${path.includes("?") ? "&" : "?"}${params}`, { token: ctx.installKey })
  }
  return globalServiceCall(path, { method, token: ctx.installKey, body: body(ctx, opts.body ?? {}) })
}

// ---- reads ----
export const globalRelations = () => cityCall("/v1/diplomacy/relations", { method: "GET" })
export const globalRelationPair = (cityA: string, cityB: string) =>
  globalServiceCall(`/v1/diplomacy/relations/${encodeURIComponent(cityA)}/${encodeURIComponent(cityB)}`)
export const globalTreaties = (query: Record<string, string> = {}) => {
  const params = new URLSearchParams(query).toString()
  return globalServiceCall(`/v1/diplomacy/treaties${params ? `?${params}` : ""}`)
}
export const globalTreatyDetail = (treatyId: string) => globalServiceCall(`/v1/diplomacy/treaties/${encodeURIComponent(treatyId)}`)
export const globalInvitations = (query: Record<string, string> = {}) => cityCall("/v1/diplomacy/invitations", { method: "GET", query })
export const globalMissions = (query: Record<string, string> = {}) => cityCall("/v1/diplomacy/missions", { method: "GET", query })
export const globalViolations = (query: Record<string, string> = {}) => cityCall("/v1/diplomacy/violations", { method: "GET", query })
export const globalReputation = (cityId: string) => globalServiceCall(`/v1/diplomacy/reputation/${encodeURIComponent(cityId)}`)
export const globalReputationBoard = (limit?: number) =>
  globalServiceCall(`/v1/diplomacy/reputation${limit ? `?limit=${limit}` : ""}`)

// ---- treaties ----
export const globalProposeTreaty = (input: Record<string, unknown>) =>
  cityCall("/v1/diplomacy/treaties", { body: input })
export const globalDecideTreaty = (treatyId: string, decision: "approve" | "reject", version: number) =>
  cityCall(`/v1/diplomacy/treaties/${encodeURIComponent(treatyId)}/decide`, { body: { decision, version } })
export const globalReviseTreaty = (treatyId: string, input: Record<string, unknown>) =>
  cityCall(`/v1/diplomacy/treaties/${encodeURIComponent(treatyId)}/revise`, { body: input })
export const globalCommunityApproveTreaty = (treatyId: string, version: number) =>
  cityCall(`/v1/diplomacy/treaties/${encodeURIComponent(treatyId)}/community-approve`, { body: { version } })
export const globalWithdrawTreaty = (treatyId: string) =>
  cityCall(`/v1/diplomacy/treaties/${encodeURIComponent(treatyId)}/withdraw`, { body: {} })
export const globalCancelTreaty = (treatyId: string) =>
  cityCall(`/v1/diplomacy/treaties/${encodeURIComponent(treatyId)}/cancel`, { body: {} })

// ---- invitations / missions ----
export const globalInvite = (input: Record<string, unknown>) =>
  cityCall("/v1/diplomacy/invitations", { body: input })
export const globalRespondInvitation = (invitationId: string, accept: boolean) =>
  cityCall(`/v1/diplomacy/invitations/${encodeURIComponent(invitationId)}/respond`, { body: { accept } })
export const globalCancelInvitation = (invitationId: string) =>
  cityCall(`/v1/diplomacy/invitations/${encodeURIComponent(invitationId)}/cancel`, { body: {} })
export const globalUpdateMission = (missionId: string, action: "accept" | "complete" | "cancel") =>
  cityCall(`/v1/diplomacy/missions/${encodeURIComponent(missionId)}/status`, { body: { action } })

// ---- violations ----
export const globalReportViolation = (input: Record<string, unknown>) =>
  cityCall("/v1/diplomacy/violations", { body: input })
export const globalAppealViolation = (violationId: string) =>
  cityCall(`/v1/diplomacy/violations/${encodeURIComponent(violationId)}/appeal`, { body: {} })
