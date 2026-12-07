import { context, settings } from "@devvit/web/server"
import { docGet, docSet, docKey } from "./db"
import { buildCommunitySnapshot } from "./globalSnapshot"
import { COMMUNITY_CITY_ID } from "../shared/community"

/**
 * Client for the Mayor's World shared service (services/mayors-world-api).
 *
 * Configuration comes from Devvit app settings (never client code):
 *  - `mayors_world_api_url`   base URL, e.g. https://mw.example.com
 *  - `mayors_world_secret`    MW_GLOBAL_SECRET shared with the service
 *
 * Registration returns a per-city `installKey` which is stored in Redis and
 * sent as a bearer token on every subsequent call. If the service is not
 * configured or unreachable, every function degrades to `{ ok: false }` and
 * the local game is unaffected.
 */

export interface GlobalInstall {
  cityId: string
  subredditId: string
  subredditName: string
  installKey: string
  snapshotVersion: number
  registeredAt: number
}

const INSTALL_TABLE = "global_install"
const installKey = () => docKey(INSTALL_TABLE, "self")

export type GlobalResult<T> =
  | ({ ok: true } & T)
  | { ok: false; error: string; status?: number; details?: Record<string, unknown> }

async function globalConfig(): Promise<{ url: string; secret: string } | null> {
  try {
    const url = await settings.get<string>("mayors_world_api_url")
    const secret = await settings.get<string>("mayors_world_secret")
    if (!url || !secret) return null
    return { url: url.replace(/\/+$/, ""), secret }
  } catch {
    return null
  }
}

async function call<T = Record<string, unknown>>(
  path: string,
  opts: { method?: string; body?: unknown; token?: string; globalKey?: boolean } = {},
): Promise<GlobalResult<T>> {
  const cfg = await globalConfig()
  if (!cfg) return { ok: false, error: "global_not_configured" }
  const headers: Record<string, string> = { "content-type": "application/json" }
  if (opts.globalKey) headers["x-mw-key"] = cfg.secret
  if (opts.token) headers.authorization = `Bearer ${opts.token}`
  let res: Response
  try {
    res = await fetch(`${cfg.url}${path}`, {
      method: opts.method ?? (opts.body !== undefined ? "POST" : "GET"),
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal: AbortSignal.timeout(8000),
    })
  } catch {
    return { ok: false, error: "global_unreachable" }
  }
  let json: Record<string, unknown> = {}
  try {
    json = (await res.json()) as Record<string, unknown>
  } catch {
    return { ok: false, error: "global_bad_response", status: res.status }
  }
  if (!res.ok || json.ok !== true) {
    const { ok: _ok, error: _err, message: _msg, ...details } = json
    return { ok: false, error: String(json.error ?? "global_error"), status: res.status, details }
  }
  return { ok: true, ...(json as T) }
}

function subredditIdentity(): { subredditId: string; subredditName: string } | null {
  try {
    const id = context.subredditId
    const name = context.subredditName
    if (!id || !name) return null
    return { subredditId: String(id), subredditName: String(name) }
  } catch {
    return null
  }
}

/** memberRef asserted to the shared service; null when logged out. */
export function globalMemberRef(cityId: string): string | null {
  try {
    const uid = context.userId
    return uid ? `${cityId}:${uid}` : null
  } catch {
    return null
  }
}

async function saveInstall(patch: Partial<GlobalInstall>): Promise<GlobalInstall | null> {
  const cur = await getInstall()
  if (!cur) return null
  const next = { ...cur, ...patch }
  await docSet(INSTALL_TABLE, "self", next)
  return next
}

export async function getInstall(): Promise<GlobalInstall | null> {
  return (await docGet<GlobalInstall>(INSTALL_TABLE, "self")) ?? null
}

/**
 * Registers (or re-registers) this installation's community city with the
 * shared service. Idempotent: the service returns the same cityId for the
 * same subredditId and rotates the installKey.
 */
export async function ensureGlobalRegistration(now: number = Date.now()): Promise<GlobalResult<{ install: GlobalInstall }>> {
  const id = subredditIdentity()
  if (!id) return { ok: false, error: "no_subreddit_context" }
  const existing = await getInstall()
  if (existing && existing.subredditId === id.subredditId && existing.installKey) {
    return { ok: true, install: existing }
  }
  let appVersion = ""
  try {
    appVersion = context.appVersion ?? ""
  } catch {
    appVersion = ""
  }
  const r = await call<{ city: { cityId: string }; installKey: string }>("/v1/registry/register", {
    method: "POST",
    globalKey: true,
    body: { ...id, displayName: id.subredditName, appVersion },
  })
  if (!r.ok) return r
  const install: GlobalInstall = {
    cityId: r.city.cityId,
    subredditId: id.subredditId,
    subredditName: id.subredditName,
    installKey: r.installKey,
    snapshotVersion: 0,
    registeredAt: now,
  }
  await docSet(INSTALL_TABLE, "self", install)
  return { ok: true, install }
}

export async function globalHeartbeat(): Promise<GlobalResult<Record<string, never>>> {
  const install = await ensureGlobalRegistration()
  if (!install.ok) return install
  return call("/v1/heartbeat", {
    method: "POST",
    token: install.install.installKey,
    body: { subredditId: install.install.subredditId },
  })
}

/** Publishes the allowlisted community-city snapshot. Version is monotonic. */
export async function publishGlobalSnapshot(now: number = Date.now()): Promise<GlobalResult<{ snapshotVersion: number }>> {
  const install = await ensureGlobalRegistration(now)
  if (!install.ok) return install
  const payload = await buildCommunitySnapshot(now)
  if (!payload) return { ok: false, error: "community_city_missing" }
  const version = install.install.snapshotVersion + 1
  const r = await call<{ snapshotVersion: number }>("/v1/snapshot", {
    method: "PUT",
    token: install.install.installKey,
    body: { subredditId: install.install.subredditId, version, schemaVersion: payload.schemaVersion, payload },
  })
  if (r.ok) await saveInstall({ snapshotVersion: version })
  return r.ok ? { ok: true, snapshotVersion: version } : r
}

// ---------------------------------------------------------------------------
// Public reads (proxied for the client; the service is the source of truth)
// ---------------------------------------------------------------------------

/** Raw signed call to the shared service; exported for the economy module. */
export const globalServiceCall = call

export const globalDirectory = (query: Record<string, string>) =>
  call<{ cities: unknown[]; total: number }>(`/v1/cities?${new URLSearchParams(query)}`)

export const globalProfile = (cityId: string) =>
  call(`/v1/cities/${encodeURIComponent(cityId)}`)

export const globalSnapshot = (cityId: string) =>
  call(`/v1/cities/${encodeURIComponent(cityId)}/snapshot`)

export const globalCompare = (cityIds: string[]) =>
  call(`/v1/compare?cities=${encodeURIComponent(cityIds.join(","))}`)

/** Records a visit start; attributes it to the member when logged in. */
export async function globalVisitStart(cityId: string): Promise<GlobalResult<Record<string, never>>> {
  const install = await ensureGlobalRegistration()
  if (!install.ok) return install
  const ref = globalMemberRef(install.install.cityId)
  const body: Record<string, unknown> = {}
  if (ref) {
    body.homeCityId = install.install.cityId
    body.memberRef = ref
  }
  return call(`/v1/cities/${encodeURIComponent(cityId)}/visit`, {
    method: "POST",
    token: install.install.installKey,
    body,
  })
}

// ---------------------------------------------------------------------------
// Member social (bookmarks / follows / reviews)
// ---------------------------------------------------------------------------

async function memberCall(path: string, opts: { method?: string; body?: Record<string, unknown> } = {}) {
  const install = await ensureGlobalRegistration()
  if (!install.ok) return install
  const ref = globalMemberRef(install.install.cityId)
  if (!ref) return { ok: false as const, error: "unauthenticated" }
  const method = opts.method ?? "POST"
  if (method === "GET") {
    const params = new URLSearchParams({ subredditId: install.install.subredditId, memberRef: ref })
    return call(`${path}${path.includes("?") ? "&" : "?"}${params}`, { method: "GET", token: install.install.installKey })
  }
  const body = { ...(opts.body ?? {}), subredditId: install.install.subredditId, memberRef: ref }
  return call(path, { method, token: install.install.installKey, body })
}

export const globalSetBookmark = (cityId: string, save: boolean, username: string) =>
  memberCall(`/v1/cities/${encodeURIComponent(cityId)}/bookmark`, { method: "PUT", body: { save, username } })

export const globalListBookmarks = () => memberCall("/v1/me/bookmarks", { method: "GET" })

export const globalSetFollow = (cityId: string, follow: boolean, username: string) =>
  memberCall(`/v1/cities/${encodeURIComponent(cityId)}/follow`, { method: "PUT", body: { follow, username } })

export const globalListFollowing = () => memberCall("/v1/me/following", { method: "GET" })

export const globalUpsertReview = (cityId: string, review: { rating: number; title?: string; body?: string }, username: string) =>
  memberCall(`/v1/cities/${encodeURIComponent(cityId)}/review`, { method: "PUT", body: { ...review, username } })

export const globalDeleteReview = (cityId: string) =>
  memberCall(`/v1/cities/${encodeURIComponent(cityId)}/review`, { method: "DELETE" })

export const globalListReviews = (cityId: string, query: Record<string, string> = {}) =>
  call(`/v1/cities/${encodeURIComponent(cityId)}/reviews?${new URLSearchParams(query)}`)

export { COMMUNITY_CITY_ID }
