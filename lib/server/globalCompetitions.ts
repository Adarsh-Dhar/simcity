import { ensureGlobalRegistration, globalMemberRef, globalRankOverride, globalServiceCall, globalUserId, type GlobalResult } from "./global"
import { getRank } from "./reputation"

/**
 * Mayor's World Phase 5 — competitions client (verified metrics, live
 * leaderboards, seasons, design submissions/votes, challenges, leagues,
 * awards, world news). Rankings are computed by the shared service from
 * authoritative records; this module only proxies.
 */

interface CompContext {
  ok: true
  installKey: string
  subredditId: string
  cityId: string
  memberRef: string | null
  rank: string
}

async function compContext(opts: { requireMember?: boolean } = {}): Promise<CompContext | { ok: false; error: string }> {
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

function body(ctx: CompContext, extra: Record<string, unknown> = {}) {
  return {
    subredditId: ctx.subredditId,
    ...(ctx.memberRef ? { memberRef: ctx.memberRef, rank: ctx.rank } : {}),
    ...extra,
  }
}

async function cityCall(path: string, opts: { method?: string; body?: Record<string, unknown>; query?: Record<string, string | undefined> } = {}): Promise<GlobalResult<Record<string, unknown>>> {
  const ctx = await compContext({ requireMember: opts.method !== "GET" })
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
export const globalMetricDefs = () => globalServiceCall("/v1/metrics")
export const globalLeaderboard = (query: Record<string, string | undefined> = {}) => {
  const params = new URLSearchParams()
  for (const [k, v] of Object.entries(query)) if (v) params.set(k, v)
  const qs = params.toString()
  return globalServiceCall(`/v1/leaderboard${qs ? `?${qs}` : ""}`)
}
export const globalNews = (limit?: number) => globalServiceCall(`/v1/news${limit ? `?limit=${limit}` : ""}`)
export const globalAwardBoard = (limit?: number) => globalServiceCall(`/v1/awards${limit ? `?limit=${limit}` : ""}`)
export const globalCityAwards = (cityId: string) => globalServiceCall(`/v1/cities/${encodeURIComponent(cityId)}/awards`)
export const globalSeasons = (query: Record<string, string> = {}) => {
  const params = new URLSearchParams(query).toString()
  return globalServiceCall(`/v1/seasons${params ? `?${params}` : ""}`)
}
export const globalSeasonDetail = (seasonId: string) => globalServiceCall(`/v1/seasons/${encodeURIComponent(seasonId)}`)
export const globalSubmissions = (seasonId: string) => globalServiceCall(`/v1/seasons/${encodeURIComponent(seasonId)}/submissions`)
export const globalChallengeProgress = (seasonId: string) => globalServiceCall(`/v1/seasons/${encodeURIComponent(seasonId)}/challenge`)

// ---- authenticated writes ----
export const globalSubmitDesign = (seasonId: string, input: Record<string, unknown>) =>
  cityCall(`/v1/seasons/${encodeURIComponent(seasonId)}/submissions`, { body: input })
export const globalVoteDesign = (seasonId: string, submissionId: string) =>
  cityCall(`/v1/seasons/${encodeURIComponent(seasonId)}/vote`, { body: { submissionId } })
