import { ensureGlobalRegistration, globalMemberRef, globalRankOverride, globalServiceCall, globalUserId, type GlobalResult } from "./global"
import { getRank } from "./reputation"

/**
 * Mayor's World Phase 4 — international projects client. Same trust model as
 * globalTransport: installKey authenticates; memberRef/rank asserted locally.
 * CC funding moves through the shared service's escrow ledger only.
 */

interface ProjectContext {
  ok: true
  installKey: string
  subredditId: string
  cityId: string
  memberRef: string | null
  rank: string
}

async function projectContext(opts: { requireMember?: boolean } = {}): Promise<ProjectContext | { ok: false; error: string }> {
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

function body(ctx: ProjectContext, extra: Record<string, unknown> = {}) {
  return {
    subredditId: ctx.subredditId,
    ...(ctx.memberRef ? { memberRef: ctx.memberRef, rank: ctx.rank } : {}),
    ...extra,
  }
}

async function cityCall(path: string, opts: { method?: string; body?: Record<string, unknown>; query?: Record<string, string | undefined> } = {}): Promise<GlobalResult<Record<string, unknown>>> {
  const ctx = await projectContext({ requireMember: opts.method !== "GET" })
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
export const globalProjectTemplates = () => globalServiceCall("/v1/projects/templates")
export const globalProjects = (query: Record<string, string> = {}) => {
  const params = new URLSearchParams(query).toString()
  return globalServiceCall(`/v1/projects${params ? `?${params}` : ""}`)
}
export const globalProjectDetail = (projectId: string) => globalServiceCall(`/v1/projects/${encodeURIComponent(projectId)}`)
export const globalProjectContributors = (projectId: string) => globalServiceCall(`/v1/projects/${encodeURIComponent(projectId)}/contributors`)
export const globalContributorBoard = (limit?: number) => globalServiceCall(`/v1/projects/contributors${limit ? `?limit=${limit}` : ""}`)

// ---- lifecycle ----
export const globalProposeProject = (input: Record<string, unknown>) =>
  cityCall("/v1/projects", { body: input })
export const globalRespondProject = (projectId: string, response: "approve" | "decline") =>
  cityCall(`/v1/projects/${encodeURIComponent(projectId)}/respond`, { body: { response } })
export const globalContributeProject = (projectId: string, input: Record<string, unknown>) =>
  cityCall(`/v1/projects/${encodeURIComponent(projectId)}/contribute`, { body: input })
export const globalWithdrawContribution = (projectId: string, contributionId: string) =>
  cityCall(`/v1/projects/${encodeURIComponent(projectId)}/withdraw`, { body: { contributionId } })
export const globalCancelProject = (projectId: string) =>
  cityCall(`/v1/projects/${encodeURIComponent(projectId)}/cancel`, { body: {} })
export const globalDispatchMaterial = (projectId: string, deliveryId: string) =>
  cityCall(`/v1/projects/${encodeURIComponent(projectId)}/materials/${encodeURIComponent(deliveryId)}/dispatch`, { body: {} })
export const globalAckMaterial = (projectId: string, deliveryId: string, outcome: "delivered" | "failed") =>
  cityCall(`/v1/projects/${encodeURIComponent(projectId)}/materials/${encodeURIComponent(deliveryId)}/ack`, { body: { outcome } })
