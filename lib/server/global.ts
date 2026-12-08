import { context, settings } from "@devvit/web/server"
import { docGet, docSet, docKey, getRedis } from "./db"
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
  /** Last time ensureGlobalPresence ran a heartbeat/publish check. */
  lastPresenceAt?: number
}

const INSTALL_TABLE = "global_install"
const installKey = () => docKey(INSTALL_TABLE, "self")

export type GlobalResult<T> =
  | ({ ok: true } & T)
  | { ok: false; error: string; status?: number; details?: Record<string, unknown> }

/** process.env access that is safe inside the Devvit sandbox (no process). */
function env(name: string): string | undefined {
  try {
    return typeof process !== "undefined" ? process.env?.[name] : undefined
  } catch {
    return undefined
  }
}

/** Public base URL of the shared service (no secret). Lets the WebView client
 *  read public endpoints directly while Reddit's domain approval is pending. */
export async function globalPublicApiUrl(): Promise<string | null> {
  const cfg = await globalConfig()
  return cfg?.url ?? null
}

async function globalConfig(): Promise<{ url: string; secret: string } | null> {
  try {
    const url = await settings.get<string>("mayors_world_api_url")
    const secret = await settings.get<string>("mayors_world_secret")
    if (url && secret) return { url: url.replace(/\/+$/, ""), secret }
  } catch {
    // outside Devvit (local dev server) settings are unavailable
  }
  const url = env("MAYORS_WORLD_API_URL")
  const secret = env("MAYORS_WORLD_SECRET")
  if (!url || !secret) return null
  return { url: url.replace(/\/+$/, ""), secret }
}

// A host the sandbox has already rejected with PERMISSION_DENIED stays denied
// until Reddit approves the domain request, so remember it and stop fetching —
// otherwise every global read logs the same gRPC error forever.
const DENIED_HOST_TTL_S = 6 * 60 * 60

function hostOf(url: string): string {
  try {
    return new URL(url).hostname
  } catch {
    return url
  }
}

function isPermissionDenied(e: unknown): boolean {
  const msg = e instanceof Error ? `${e.message} ${String((e as { details?: unknown }).details ?? "")}` : String(e)
  return /PERMISSION_DENIED|is not allowed|domain:.*not allowed/i.test(msg)
}

async function fetchDenied(host: string): Promise<boolean> {
  try {
    return (await getRedis().get(`global_fetch_denied:${host}`)) !== undefined
  } catch {
    return false
  }
}

async function markFetchDenied(host: string): Promise<void> {
  try {
    await getRedis().set(`global_fetch_denied:${host}`, "1", { expireInSeconds: DENIED_HOST_TTL_S })
  } catch {
    // Redis unavailable: the next call simply retries the fetch.
  }
}

async function call<T = Record<string, unknown>>(
  path: string,
  opts: { method?: string; body?: unknown; token?: string; globalKey?: boolean } = {},
): Promise<GlobalResult<T>> {
  const cfg = await globalConfig()
  if (!cfg) return { ok: false, error: "global_not_configured" }
  const host = hostOf(cfg.url)
  if (await fetchDenied(host)) return { ok: false, error: "global_domain_denied" }
  const headers: Record<string, string> = { "content-type": "application/json" }
  if (opts.globalKey) headers["x-mw-key"] = cfg.secret
  if (opts.token) headers.authorization = `Bearer ${opts.token}`
  let res: Response
  try {
    res = await fetch(`${cfg.url}${path}`, {
      method: opts.method ?? (opts.body !== undefined ? "POST" : "GET"),
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    })
  } catch (e) {
    if (isPermissionDenied(e)) {
      await markFetchDenied(host)
      console.warn(`global fetch denied for ${host}: domain not approved yet; suppressing further attempts`)
    } else {
      console.error(`global fetch failed ${opts.method ?? "GET"} ${cfg.url}${path}:`, e)
    }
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
    if (id && name) return { subredditId: String(id), subredditName: String(name) }
  } catch {
    // outside Devvit there is no subreddit context
  }
  const id = env("DEV_SUBREDDIT_ID")
  const name = env("DEV_SUBREDDIT_NAME")
  return id && name ? { subredditId: id, subredditName: name } : null
}

/**
 * Reddit user id, or — only when local two-city dev mode is opted into via
 * DEV_SUBREDDIT_ID (see scripts/dev-two-cities.sh) — the dev account id.
 * Returns null for logged-out users in production.
 */
export function globalUserId(): string | null {
  try {
    const uid = context.userId
    if (uid) return String(uid)
  } catch {
    // outside Devvit there is no reddit user context
  }
  if (!env("DEV_SUBREDDIT_ID")) return null
  return env("DEV_ACCOUNT_ID") ?? "dev-mayor"
}

/** Dev-only reputation override for local two-city testing. */
export function globalRankOverride(): string | null {
  return env("DEV_SUBREDDIT_ID") ? (env("DEV_GLOBAL_RANK") ?? null) : null
}

/** memberRef asserted to the shared service; null when logged out. */
export function globalMemberRef(cityId: string): string | null {
  const uid = globalUserId()
  return uid ? `${cityId}:${uid}` : null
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

/**
 * Best-effort presence: register + heartbeat + first snapshot so this
 * installation shows up online and visitable in the directory. Called from
 * global reads; never throws and must not block the response.
 */
export async function ensureGlobalPresence(now: number = Date.now()): Promise<void> {
  try {
    const existing = await getInstall()
    // Presence checks are cheap but not free; at most once per 10 minutes.
    if (existing?.lastPresenceAt && now - existing.lastPresenceAt < 10 * 60 * 1000) return
    await saveInstall({ lastPresenceAt: now })
    const hb = await globalHeartbeat()
    if (!hb.ok) return
    await saveInstall({ lastPresenceAt: now })
    const install = await getInstall()
    if (install && install.snapshotVersion === 0) await publishGlobalSnapshot(now)
  } catch {
    // presence is best-effort
  }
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
