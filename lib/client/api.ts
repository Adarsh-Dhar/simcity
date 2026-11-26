import type { CityState, GameEvent } from "../game/types"
import type { CityActionSchema } from "../server/cityActions"
import { ERROR_CODES } from "../shared/errorCodes"
import type { z } from "zod"
import { CONNECTION_LOST_ACTION_MESSAGE, getConnectionMonitor, type ConnectionMonitor } from "./connection"
import { serverClock, type ServerClock } from "./clock"

/**
 * Game_Client API wrapper. All City reads and writes go through here.
 *
 * - Every Action carries the last known `cityVersion` and an Idempotency_Key
 *   (Req 9.2, 10.7). Actions are sent one at a time so a queued Action never
 *   uses a stale version.
 * - A network error is retried once, within `retryDelayMs` (<= 3000 ms), with
 *   the same key (Req 11.6). If the retry also fails the Action is reported as
 *   failed and the held City is not touched (Req 11.7).
 * - While the connection is lost, new Actions are rejected locally without a
 *   request (Req 11.4).
 * - `version_conflict` replaces the held City with the one in the response
 *   before the call resolves (Req 11.10).
 * - Every response carrying `serverTime` updates the server clock (Req 9.6).
 *
 * Fetch, clock, timers, key generation and the connection monitor are
 * injectable.
 */

export type ActionRequestInput = z.input<typeof CityActionSchema>
export type ActionKind = ActionRequestInput["kind"]
export type ActionPayload<K extends ActionKind> = Extract<ActionRequestInput, { kind: K }>["payload"]

/** Client-only error codes (not sent by the server). */
export const CLIENT_ERRORS = {
  /** Request failed twice with a network error; the Action may or may not have been applied. */
  actionFailed: "action_failed",
  /** Rejected locally because the connection is lost. */
  connectionLost: "connection_lost",
  /** Response was not the expected JSON. */
  invalidResponse: "invalid_response",
} as const

export interface ApiFailure {
  ok: false
  /** Server ErrorCode, engine error code, or a CLIENT_ERRORS value. */
  error: string
  message?: string
  fields?: Record<string, string>
  status?: number
  /** Present on `version_conflict` and `city_exists`; the client City was already replaced with it. */
  city?: CityState
  cityVersion?: number
  serverTime?: number
  retryAfterSeconds?: number
}

export interface ActionSuccess {
  ok: true
  city: CityState
  cityVersion: number
  serverTime: number
  events: GameEvent[]
}

export type ActionResponse = ActionSuccess | ApiFailure

export interface CityLoaded {
  ok: true
  city: CityState
  cityVersion: number
  serverTime: number
}

export interface MigrateSuccess extends CityLoaded {
  messages?: unknown
}

export interface MarketOrderRequest {
  side: "buy" | "sell"
  itemId: string
  quantity: number
  unitPrice: number
  /** Global_Trade_HQ purchase of this Sell_Listing. */
  listingId?: string
}

export interface MarketOrderView {
  id: string
  itemId: string
  side: "buy" | "sell"
  quantity: number
  filledQuantity: number
  unitPrice: number
  status: "open" | "filled" | "cancelled" | "expired"
  expiresAt: number
}

export interface RegionListingView {
  id: string
  itemId: string
  quantity: number
  unitPrice: number
  expiresAt: number
}

export interface MarketOrderPlaced {
  ok: true
  order: MarketOrderView
  city: CityState
  cityVersion: number
  serverTime: number
}

export interface PriceStatsView {
  last: number
  dailyHigh: number
  dailyLow: number
  dailyVolume: number
  weeklyAverage: number
}
export interface DailyPointView {
  dayStart: number
  averagePrice: number | null
}
export interface MarketStatsResult {
  ok: true
  itemId: string
  stats: PriceStatsView
  /** 7 points, oldest first. */
  history: DailyPointView[]
  serverTime: number
}
// --- Visits types (Req 20) ---
export interface VisitBuildingView {
  id: string
  type: string
  x: number
  y: number
  rotation: number
  level: number
}
export interface VisitSnapshotView {
  cityId: string
  ownerId: string
  ownerName: string
  level: number
  population: number
  buildings: VisitBuildingView[]
}
// --- end Visits types ---
// --- Region_Map types (Req 19.3) ---
export interface RegionMapEntryView {
  cityId: string
  ownerName: string
  level: number
  population: number
}
export interface RegionMapView {
  regionId: string
  cityCount: number
  maxCities: number
  nextChangeAt: number | null
  cities: RegionMapEntryView[]
}
// --- end Region_Map types ---
// --- Leaderboards types (Req 21) ---
export type LeaderboardMetricId = "population" | "level" | "achievements" | "trade_volume"
export type LeaderboardScope = "all" | "region"
export interface LeaderboardEntryView {
  accountId: string
  value: number
  reachedAt: number
  rank: number
}
export interface LeaderboardView {
  metric: LeaderboardMetricId
  regionId: string | null
  top: LeaderboardEntryView[]
  own: LeaderboardEntryView | null
  serverTime: number
}
// --- end Leaderboards types ---
// --- Regional projects and events types (Req 22.7, 23.5) ---
export interface RegionProjectView {
  id: string
  required: Record<string, number>
  contributed: Record<string, number>
  /** accountId -> itemId -> quantity */
  contributors: Record<string, Record<string, number>>
  status: string
  deadline: number
  remainingSeconds: number
}
export interface RegionEventView {
  id: string
  name: string
  endsAt: number
  remainingSeconds: number
  ownScore: number
  ownRank: number | null
  top: { rank: number; accountId: string; score: number }[]
}
export interface ContributeResult {
  ok: true
  accepted: number
  completed: boolean
  project: RegionProjectView
}
// --- end Regional projects and events types ---
// --- Phase E types (Req 26, 27, 29, 30) ---
export interface SatelliteThemeView {
  id: string
  name: string
  outputMultipliers: Record<string, number>
}
export interface SatelliteView {
  id: string
  theme: string
  version: number
  city: CityState
}
export interface SatelliteLoaded {
  ok: true
  satellite: SatelliteView | null
  themes: SatelliteThemeView[]
  serverTime: number
}
export type TransferDirection = "to_satellite" | "to_main"
export interface TransferResult {
  ok: true
  city: CityState
  cityVersion: number
  satellite: CityState
  satelliteVersion: number
  serverTime: number
}
export interface CompetitionEntryView {
  rank: number
  accountId: string
  username: string
  votes: number
  votedByMe: boolean
  own: boolean
}
export interface CompetitionViewData {
  id: string
  phase: string
  startsAt: number
  submissionEndsAt: number
  votingEndsAt: number
  rewards: number[]
  ownSubmitted: boolean
  entries: CompetitionEntryView[]
  serverTime: number
}
export interface SeasonTierView {
  index: number
  threshold: number
  simoleons: number
  claimable: boolean
  claimed: boolean
}
export interface SeasonViewData {
  season: number
  endsAt: number
  remainingSeconds: number
  progress: number
  tiers: SeasonTierView[]
  serverTime: number
}
export interface ClubMemberViewData {
  accountId: string
  username: string
  role: string
  joinedAt: string
}
export interface ClubViewData {
  id: string
  name: string
  open: boolean
  memberCount: number
  members?: ClubMemberViewData[]
}
export type ClubCommand =
  | { action: "create"; name: string; open?: boolean }
  | { action: "join"; clubId: string }
  | { action: "invite"; accountId: string }
  | { action: "leave" }
  | { action: "transfer"; accountId: string }
  | { action: "setRole"; accountId: string; role: "officer" | "member" }
export interface ClubMessageData {
  /** Monotonic cursor, as a decimal string. */
  id: string
  accountId: string
  username: string
  text: string
  sentAt: string
}
export interface CityWarData {
  id: string
  startsAt: number
  endsAt: number
  active: boolean
  settled: boolean
  result: "win" | "tie" | null
  winnerClubId: string | null
  clubs: { clubId: string; name: string; score: number }[]
  ownClubId: string
  ownScore: number
  members: { accountId: string; username: string; clubId: string; points: number }[]
  rewards: { type: string; simoleons: number; status: "pending" | "granted" | "failed"; attempts: number }[]
}
// --- end Phase E types ---
export interface OkResponse {
  ok: true
  [key: string]: unknown
}

export interface Timers {
  setTimeout: (fn: () => void, ms: number) => unknown
}

export interface ApiClientOptions {
  fetch?: typeof fetch
  clock?: Pick<ServerClock, "sync">
  connection?: Pick<ConnectionMonitor, "isOnline" | "markLost">
  timers?: Timers
  /** Delay before the single retry. Clamped to at most 3000 ms. Default 1000. */
  retryDelayMs?: number
  newIdempotencyKey?: () => string
  /** Called whenever the held City is replaced from a server response. */
  onCity?: (city: CityState, cityVersion: number, serverTime: number) => void
}

export const MAX_RETRY_DELAY_MS = 3000

export function defaultIdempotencyKey(): string {
  const c = (globalThis as { crypto?: Crypto }).crypto
  if (c?.randomUUID) return c.randomUUID()
  // Matches the server pattern ^[A-Za-z0-9._:-]{8,128}$
  return `k-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
}

type Json = Record<string, unknown>

export interface ApiClient {
  /** GET /api/city. Replaces the held City on success. */
  loadCity(): Promise<CityLoaded | ApiFailure>
  /** Sends one Action. `idempotencyKey` may be supplied to reuse a key across user-driven retries. */
  sendAction<K extends ActionKind>(kind: K, payload: ActionPayload<K>, idempotencyKey?: string): Promise<ActionResponse>
  /** POST /api/city/migrate. Replaces the held City on success or `city_exists`. */
  migrate(save: { v?: number; city: Record<string, unknown> }): Promise<MigrateSuccess | ApiFailure>
  register(input: { username: string; email: string; password: string }): Promise<OkResponse | ApiFailure>
  login(input: { identifier: string; password: string }): Promise<OkResponse | ApiFailure>
  logout(): Promise<OkResponse | ApiFailure>
  changePassword(input: { currentPassword: string; newPassword: string }): Promise<OkResponse | ApiFailure>
  /** POST /api/market/orders. Replaces the held City on success. */
  placeOrder(input: MarketOrderRequest): Promise<MarketOrderPlaced | ApiFailure>
  /** DELETE /api/market/orders. Replaces the held City on success. */
  cancelOrder(orderId: string): Promise<MarketOrderPlaced | ApiFailure>
  /** GET /api/market/orders: the Player's own orders, newest first. */
  listOrders(status?: MarketOrderView["status"]): Promise<{ ok: true; orders: MarketOrderView[] } | ApiFailure>
  /** GET /api/market/orders?scope=region: other Players' open Sell_Listings. */
  listRegionListings(): Promise<{ ok: true; listings: RegionListingView[] } | ApiFailure>
  /** GET /api/market/stats/:itemId: Price_Statistics and the 7-day daily series. */
  getMarketStats(itemId: string): Promise<MarketStatsResult | ApiFailure>
  // --- Region_Map (Req 19.3) ---
  /** GET /api/region: the Region_Map of the Player's Region. */
  getRegion(): Promise<{ ok: true; region: RegionMapView; serverTime: number } | ApiFailure>
  // --- end Region_Map ---
  // --- Leaderboards (Req 21) ---
  /** GET /api/leaderboards/:metric?scope=: top 100 and the Player's own entry. */
  getLeaderboard(metric: LeaderboardMetricId, scope: LeaderboardScope): Promise<({ ok: true } & LeaderboardView) | ApiFailure>
  // --- end Leaderboards ---
  // --- Visits (Req 20) ---
  /** GET /api/visits/:cityId: read-only snapshot of a City. */
  getVisit(cityId: string): Promise<{ ok: true; snapshot: VisitSnapshotView } | ApiFailure>
  /** POST /api/friends/gift: daily gift to a Friend; replaces the held City on success. */
  giftFriend(accountId: string): Promise<{ ok: true; reward: number } | ApiFailure>
  // --- end Visits ---
  // --- Regional projects and events (Req 22.7, 23.5) ---
  /** GET /api/region/projects: active Regional_Projects of the Region. */
  getRegionProjects(): Promise<{ ok: true; projects: RegionProjectView[]; serverTime: number } | ApiFailure>
  /** POST /api/region/projects/:id/contribute; replaces the held City on success. */
  contributeToProject(projectId: string, itemId: string, quantity: number): Promise<ContributeResult | ApiFailure>
  /** GET /api/region/events: active Regional_Events with own score and top 10. */
  getRegionEvents(): Promise<{ ok: true; events: RegionEventView[]; serverTime: number } | ApiFailure>
  // --- end Regional projects and events ---
  // --- Satellite city and transfers (Req 26.1, 26.6) ---
  /** GET /api/city/satellite: the Satellite_City (if any) and the Themed_Regions on offer. */
  getSatellite(): Promise<SatelliteLoaded | ApiFailure>
  /** POST /api/city/satellite: founds the Satellite_City in a Themed_Region. */
  createSatellite(themeId: string): Promise<{ ok: true; satellite: SatelliteView; serverTime: number } | ApiFailure>
  /** POST /api/city/transfer: moves items between the City and its Satellite_City; replaces the held City on success or version_conflict. */
  transferItems(direction: TransferDirection, items: Record<string, number>, idempotencyKey?: string): Promise<TransferResult | ApiFailure>
  // --- end Satellite city and transfers ---
  // --- Competitions and Season track (Req 27.1, 27.9) ---
  /** GET /api/competitions: the current Design_Competition with ranked entries. */
  getCompetition(): Promise<{ ok: true; competition: CompetitionViewData } | ApiFailure>
  /** POST /api/competitions: submits a snapshot of the Player's City. */
  submitDesign(): Promise<{ ok: true; competitionId: string } | ApiFailure>
  /** POST /api/competitions/votes: one vote on another Player's submission. */
  voteForDesign(submissionAccountId: string): Promise<{ ok: true; votes: number } | ApiFailure>
  /** GET /api/seasons: current Season, own progress and tier states. */
  getSeason(): Promise<{ ok: true; season: SeasonViewData } | ApiFailure>
  /** POST /api/seasons/claim: claims a reached tier once. Reload the City afterwards to see the reward. */
  claimSeasonTier(tier: number): Promise<{ ok: true; simoleons: number } | ApiFailure>
  // --- end Competitions and Season track ---
  // --- Clubs and chat (Req 29.7) ---
  /** GET /api/clubs: the Player's Club (with members) and joinable Clubs. */
  getClubs(): Promise<{ ok: true; club: ClubViewData | null; joinable: ClubViewData[] } | ApiFailure>
  /** POST /api/clubs: create, join, invite, leave, transfer or setRole. */
  clubCommand(command: ClubCommand): Promise<OkResponse | ApiFailure>
  /** DELETE /api/clubs: removes a member of lower role. */
  removeClubMember(accountId: string): Promise<OkResponse | ApiFailure>
  /** GET /api/clubs/chat[?since=cursor]: history (no cursor) or messages after the cursor. */
  getClubChat(since?: string): Promise<{ ok: true; messages: ClubMessageData[] } | ApiFailure>
  /** POST /api/clubs/chat: sends a message to the Player's Club. */
  sendClubChat(text: string): Promise<{ ok: true; message: ClubMessageData } | ApiFailure>
  // --- end Clubs and chat ---
  // --- City_Wars (Req 30.3) ---
  /** GET /api/city-wars: the Club's current or latest round. */
  getCityWar(): Promise<{ ok: true; war: CityWarData | null; serverTime: number } | ApiFailure>
  // --- end City_Wars ---
  getCity(): CityState | null
  getCityVersion(): number | null
  /** Sets the held City (for example after a restore handler loads it). */
  setCity(city: CityState, cityVersion: number): void
}

class NetworkError extends Error {}

export function createApiClient(options: ApiClientOptions = {}): ApiClient {
  const doFetch: typeof fetch = options.fetch ?? ((...a) => fetch(...a))
  const clock = options.clock ?? serverClock
  const connection = options.connection ?? lazyConnection()
  const timers: Timers = options.timers ?? { setTimeout: (fn, ms) => setTimeout(fn, ms) }
  const retryDelay = Math.max(0, Math.min(MAX_RETRY_DELAY_MS, options.retryDelayMs ?? 1000))
  const newKey = options.newIdempotencyKey ?? defaultIdempotencyKey

  let city: CityState | null = null
  let cityVersion: number | null = null
  let queue: Promise<unknown> = Promise.resolve()

  const sleep = (ms: number) => new Promise<void>((resolve) => timers.setTimeout(resolve, ms))

  function adopt(c: CityState, v: number, serverTime: number | undefined) {
    city = c
    cityVersion = v
    if (typeof serverTime === "number") clock.sync(serverTime)
    if (typeof serverTime === "number") options.onCity?.(c, v, serverTime)
  }

  /** One request. Throws NetworkError when no HTTP response arrives. */
  async function request(method: "GET" | "POST" | "DELETE", url: string, body?: unknown): Promise<{ status: number; json: Json | null; retryAfter?: number }> {
    let res: Response
    try {
      res = await doFetch(url, {
        method,
        credentials: "same-origin",
        cache: "no-store",
        headers: body === undefined ? undefined : { "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
    } catch {
      throw new NetworkError("network error")
    }
    let json: Json | null = null
    try {
      const parsed: unknown = await res.json()
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) json = parsed as Json
    } catch {
      json = null
    }
    const ra = Number(res.headers?.get?.("Retry-After"))
    return { status: res.status, json, retryAfter: Number.isFinite(ra) && ra > 0 ? ra : undefined }
  }

  function failure(r: { status: number; json: Json | null; retryAfter?: number }): ApiFailure {
    const j = r.json
    if (!j) return { ok: false, error: CLIENT_ERRORS.invalidResponse, status: r.status }
    const f: ApiFailure = { ok: false, error: typeof j.error === "string" ? j.error : CLIENT_ERRORS.invalidResponse, status: r.status }
    if (typeof j.message === "string") f.message = j.message
    if (j.fields && typeof j.fields === "object") f.fields = j.fields as Record<string, string>
    if (typeof j.serverTime === "number") f.serverTime = j.serverTime
    if (typeof j.cityVersion === "number") f.cityVersion = j.cityVersion
    if (j.city && typeof j.city === "object") f.city = j.city as CityState
    if (r.retryAfter !== undefined) f.retryAfterSeconds = r.retryAfter
    return f
  }

  /** Plain request without retry or connection gating; network errors mark the connection lost. */
  async function simple(method: "GET" | "POST" | "DELETE", url: string, body?: unknown): Promise<{ status: number; json: Json | null; retryAfter?: number } | ApiFailure> {
    try {
      return await request(method, url, body)
    } catch {
      connection.markLost()
      return { ok: false, error: CLIENT_ERRORS.connectionLost, message: CONNECTION_LOST_ACTION_MESSAGE }
    }
  }

  function isFailure(x: unknown): x is ApiFailure {
    return !!x && typeof x === "object" && (x as ApiFailure).ok === false
  }

  async function generic(method: "GET" | "POST" | "DELETE", url: string, body?: unknown): Promise<OkResponse | ApiFailure> {
    const r = await simple(method, url, body)
    if (isFailure(r)) return r
    if (r.json?.ok === true) return r.json as OkResponse
    return failure(r)
  }

  function adoptOrderResponse(r: { status: number; json: Json | null; retryAfter?: number } | ApiFailure): MarketOrderPlaced | ApiFailure {
    if (isFailure(r)) return r
    const j = r.json
    if (j?.ok === true && j.order && j.city && typeof j.cityVersion === "number") {
      const serverTime = typeof j.serverTime === "number" ? j.serverTime : undefined
      adopt(j.city as CityState, j.cityVersion, serverTime)
      return { ok: true, order: j.order as MarketOrderView, city: j.city as CityState, cityVersion: j.cityVersion, serverTime: serverTime ?? 0 }
    }
    return failure(r)
  }

  async function runAction(kind: string, payload: unknown, key: string): Promise<ActionResponse> {
    if (!connection.isOnline()) {
      return { ok: false, error: CLIENT_ERRORS.connectionLost, message: CONNECTION_LOST_ACTION_MESSAGE }
    }
    if (cityVersion === null) return { ok: false, error: ERROR_CODES.notFound, message: "City not loaded" }
    const body = { kind, payload, cityVersion, idempotencyKey: key }

    let res: { status: number; json: Json | null; retryAfter?: number }
    try {
      res = await request("POST", "/api/city/action", body)
    } catch {
      await sleep(retryDelay)
      try {
        // Same body, same key: the server returns the stored result if the first attempt committed (Req 10.7).
        res = await request("POST", "/api/city/action", body)
      } catch {
        connection.markLost()
        return {
          ok: false,
          error: CLIENT_ERRORS.actionFailed,
          message: "The action failed because the server could not be reached.",
        }
      }
    }

    const j = res.json
    if (j?.ok === true && j.city && typeof j.cityVersion === "number") {
      const serverTime = typeof j.serverTime === "number" ? j.serverTime : undefined
      adopt(j.city as CityState, j.cityVersion, serverTime)
      return {
        ok: true,
        city: j.city as CityState,
        cityVersion: j.cityVersion,
        serverTime: serverTime ?? 0,
        events: Array.isArray(j.events) ? (j.events as GameEvent[]) : [],
      }
    }
    const f = failure(res)
    if (f.error === ERROR_CODES.versionConflict && f.city && typeof f.cityVersion === "number") {
      adopt(f.city, f.cityVersion, f.serverTime)
    } else if (f.serverTime !== undefined) {
      clock.sync(f.serverTime)
    }
    return f
  }

  return {
    async loadCity() {
      const r = await simple("GET", "/api/city")
      if (isFailure(r)) return r
      const j = r.json
      if (j?.ok === true && j.city && typeof j.cityVersion === "number" && typeof j.serverTime === "number") {
        adopt(j.city as CityState, j.cityVersion, j.serverTime)
        return { ok: true, city: j.city as CityState, cityVersion: j.cityVersion, serverTime: j.serverTime }
      }
      return failure(r)
    },

    sendAction(kind, payload, idempotencyKey) {
      const key = idempotencyKey ?? newKey()
      const next = queue.then(() => runAction(kind, payload, key))
      queue = next.catch(() => undefined)
      return next
    },

    async migrate(save) {
      const r = await simple("POST", "/api/city/migrate", { save })
      if (isFailure(r)) return r
      const j = r.json
      if (j?.ok === true && j.city && typeof j.cityVersion === "number" && typeof j.serverTime === "number") {
        adopt(j.city as CityState, j.cityVersion, j.serverTime)
        return { ok: true, city: j.city as CityState, cityVersion: j.cityVersion, serverTime: j.serverTime, messages: j.messages }
      }
      const f = failure(r)
      if (f.error === ERROR_CODES.cityExists && f.city && typeof f.cityVersion === "number") {
        adopt(f.city, f.cityVersion, f.serverTime)
      }
      return f
    },

    register: (input) => generic("POST", "/api/auth/register", input),
    login: (input) => generic("POST", "/api/auth/login", input),
    async logout() {
      const r = await generic("POST", "/api/auth/logout", {})
      if (r.ok) {
        city = null
        cityVersion = null
      }
      return r
    },
    changePassword: (input) => generic("POST", "/api/auth/password", input),

    async placeOrder(input) {
      const r = await simple("POST", "/api/market/orders", input)
      return adoptOrderResponse(r)
    },
    async cancelOrder(orderId) {
      const r = await simple("DELETE", "/api/market/orders", { orderId })
      return adoptOrderResponse(r)
    },
    async listOrders(status) {
      const r = await simple("GET", status ? `/api/market/orders?status=${status}` : "/api/market/orders")
      if (isFailure(r)) return r
      if (r.json?.ok === true && Array.isArray(r.json.orders)) return { ok: true, orders: r.json.orders as MarketOrderView[] }
      return failure(r)
    },
    async listRegionListings() {
      const r = await simple("GET", "/api/market/orders?scope=region")
      if (isFailure(r)) return r
      if (r.json?.ok === true && Array.isArray(r.json.listings)) return { ok: true, listings: r.json.listings as RegionListingView[] }
      return failure(r)
    },

    async getMarketStats(itemId) {
      const r = await simple("GET", `/api/market/stats/${encodeURIComponent(itemId)}`)
      if (isFailure(r)) return r
      const j = r.json
      if (j?.ok === true && j.stats && typeof j.stats === "object" && Array.isArray(j.history)) {
        return {
          ok: true,
          itemId: typeof j.itemId === "string" ? j.itemId : itemId,
          stats: j.stats as PriceStatsView,
          history: j.history as DailyPointView[],
          serverTime: typeof j.serverTime === "number" ? j.serverTime : 0,
        }
      }
      return failure(r)
    },
    // --- Region_Map (Req 19.3) ---
    async getRegion() {
      const r = await simple("GET", "/api/region")
      if (isFailure(r)) return r
      const j = r.json
      if (j?.ok === true && j.region && typeof j.region === "object") {
        return { ok: true, region: j.region as RegionMapView, serverTime: typeof j.serverTime === "number" ? j.serverTime : 0 }
      }
      return failure(r)
    },
    // --- end Region_Map ---
    // --- Leaderboards (Req 21) ---
    async getLeaderboard(metric, scope) {
      const r = await simple("GET", `/api/leaderboards/${encodeURIComponent(metric)}?scope=${scope}`)
      if (isFailure(r)) return r
      const j = r.json
      if (j?.ok === true && Array.isArray(j.top)) {
        return {
          ok: true,
          metric,
          regionId: typeof j.regionId === "string" ? j.regionId : null,
          top: j.top as LeaderboardEntryView[],
          own: j.own && typeof j.own === "object" ? (j.own as LeaderboardEntryView) : null,
          serverTime: typeof j.serverTime === "number" ? j.serverTime : 0,
        }
      }
      return failure(r)
    },
    // --- end Leaderboards ---
    // --- Visits (Req 20) ---
    async getVisit(cityId) {
      const r = await simple("GET", `/api/visits/${encodeURIComponent(cityId)}`)
      if (isFailure(r)) return r
      if (r.json?.ok === true && r.json.snapshot && typeof r.json.snapshot === "object") {
        return { ok: true, snapshot: r.json.snapshot as VisitSnapshotView }
      }
      return failure(r)
    },
    async giftFriend(accountId) {
      const r = await simple("POST", "/api/friends/gift", { accountId })
      if (isFailure(r)) return r
      const j = r.json
      if (j?.ok === true && j.city && typeof j.cityVersion === "number" && typeof j.reward === "number") {
        adopt(j.city as CityState, j.cityVersion, typeof j.serverTime === "number" ? j.serverTime : undefined)
        return { ok: true, reward: j.reward }
      }
      return failure(r)
    },
    // --- end Visits ---
    // --- Regional projects and events (Req 22.7, 23.5) ---
    async getRegionProjects() {
      const r = await simple("GET", "/api/region/projects")
      if (isFailure(r)) return r
      const j = r.json
      if (j?.ok === true && Array.isArray(j.projects)) {
        const serverTime = typeof j.serverTime === "number" ? j.serverTime : 0
        if (serverTime) clock.sync(serverTime)
        return { ok: true, projects: j.projects as RegionProjectView[], serverTime }
      }
      return failure(r)
    },
    async contributeToProject(projectId, itemId, quantity) {
      const r = await simple("POST", `/api/region/projects/${encodeURIComponent(projectId)}/contribute`, { itemId, quantity })
      if (isFailure(r)) return r
      const j = r.json
      if (j?.ok === true && typeof j.accepted === "number" && j.project && typeof j.project === "object") {
        if (j.city && typeof j.cityVersion === "number") {
          adopt(j.city as CityState, j.cityVersion, typeof j.serverTime === "number" ? j.serverTime : undefined)
        }
        return { ok: true, accepted: j.accepted, completed: j.completed === true, project: j.project as RegionProjectView }
      }
      return failure(r)
    },
    async getRegionEvents() {
      const r = await simple("GET", "/api/region/events")
      if (isFailure(r)) return r
      const j = r.json
      if (j?.ok === true && Array.isArray(j.events)) {
        const serverTime = typeof j.serverTime === "number" ? j.serverTime : 0
        if (serverTime) clock.sync(serverTime)
        return { ok: true, events: j.events as RegionEventView[], serverTime }
      }
      return failure(r)
    },
    // --- end Regional projects and events ---
    // --- Satellite city and transfers (Req 26.1, 26.6) ---
    async getSatellite() {
      const r = await simple("GET", "/api/city/satellite")
      if (isFailure(r)) return r
      const j = r.json
      if (j?.ok === true && Array.isArray(j.themes)) {
        return {
          ok: true,
          satellite: j.satellite && typeof j.satellite === "object" ? (j.satellite as SatelliteView) : null,
          themes: j.themes as SatelliteThemeView[],
          serverTime: typeof j.serverTime === "number" ? j.serverTime : 0,
        }
      }
      return failure(r)
    },
    async createSatellite(themeId) {
      const r = await simple("POST", "/api/city/satellite", { themeId })
      if (isFailure(r)) return r
      const j = r.json
      if (j?.ok === true && j.satellite && typeof j.satellite === "object") {
        return { ok: true, satellite: j.satellite as SatelliteView, serverTime: typeof j.serverTime === "number" ? j.serverTime : 0 }
      }
      return failure(r)
    },
    async transferItems(direction, items, idempotencyKey) {
      if (!connection.isOnline()) return { ok: false, error: CLIENT_ERRORS.connectionLost, message: CONNECTION_LOST_ACTION_MESSAGE }
      if (cityVersion === null) return { ok: false, error: ERROR_CODES.notFound, message: "City not loaded" }
      const r = await simple("POST", "/api/city/transfer", { direction, items, cityVersion, idempotencyKey: idempotencyKey ?? newKey() })
      if (isFailure(r)) return r
      const j = r.json
      if (j?.ok === true && j.city && j.satellite && typeof j.cityVersion === "number" && typeof j.satelliteVersion === "number") {
        const serverTime = typeof j.serverTime === "number" ? j.serverTime : 0
        adopt(j.city as CityState, j.cityVersion, serverTime || undefined)
        return { ok: true, city: j.city as CityState, cityVersion: j.cityVersion, satellite: j.satellite as CityState, satelliteVersion: j.satelliteVersion, serverTime }
      }
      const f = failure(r)
      if (f.error === ERROR_CODES.versionConflict && j && j.city && typeof j.cityVersion === "number") {
        adopt(j.city as CityState, j.cityVersion, typeof j.serverTime === "number" ? j.serverTime : undefined)
      }
      return f
    },
    // --- end Satellite city and transfers ---
    // --- Competitions and Season track (Req 27.1, 27.9) ---
    async getCompetition() {
      const r = await simple("GET", "/api/competitions")
      if (isFailure(r)) return r
      if (r.json?.ok === true && r.json.competition && typeof r.json.competition === "object") {
        return { ok: true, competition: r.json.competition as CompetitionViewData }
      }
      return failure(r)
    },
    async submitDesign() {
      const r = await generic("POST", "/api/competitions", {})
      return r.ok && typeof r.competitionId === "string" ? { ok: true, competitionId: r.competitionId } : r.ok ? { ok: false, error: CLIENT_ERRORS.invalidResponse } : r
    },
    async voteForDesign(submissionAccountId) {
      const r = await generic("POST", "/api/competitions/votes", { submissionAccountId })
      return r.ok && typeof r.votes === "number" ? { ok: true, votes: r.votes } : r.ok ? { ok: false, error: CLIENT_ERRORS.invalidResponse } : r
    },
    async getSeason() {
      const r = await simple("GET", "/api/seasons")
      if (isFailure(r)) return r
      if (r.json?.ok === true && r.json.season && typeof r.json.season === "object") {
        return { ok: true, season: r.json.season as SeasonViewData }
      }
      return failure(r)
    },
    async claimSeasonTier(tier) {
      const r = await generic("POST", "/api/seasons/claim", { tier })
      return r.ok && typeof r.simoleons === "number" ? { ok: true, simoleons: r.simoleons } : r.ok ? { ok: false, error: CLIENT_ERRORS.invalidResponse } : r
    },
    // --- end Competitions and Season track ---
    // --- Clubs and chat (Req 29.7) ---
    async getClubs() {
      const r = await simple("GET", "/api/clubs")
      if (isFailure(r)) return r
      const j = r.json
      if (j?.ok === true) {
        return {
          ok: true,
          club: j.club && typeof j.club === "object" ? (j.club as ClubViewData) : null,
          joinable: Array.isArray(j.joinable) ? (j.joinable as ClubViewData[]) : [],
        }
      }
      return failure(r)
    },
    clubCommand: (command) => generic("POST", "/api/clubs", command),
    removeClubMember: (accountId) => generic("DELETE", "/api/clubs", { accountId }),
    async getClubChat(since) {
      const r = await simple("GET", since ? `/api/clubs/chat?since=${encodeURIComponent(since)}` : "/api/clubs/chat")
      if (isFailure(r)) return r
      if (r.json?.ok === true && Array.isArray(r.json.messages)) return { ok: true, messages: r.json.messages as ClubMessageData[] }
      return failure(r)
    },
    async sendClubChat(text) {
      const r = await simple("POST", "/api/clubs/chat", { text })
      if (isFailure(r)) return r
      if (r.json?.ok === true && r.json.message && typeof r.json.message === "object") return { ok: true, message: r.json.message as ClubMessageData }
      return failure(r)
    },
    // --- end Clubs and chat ---
    // --- City_Wars (Req 30.3) ---
    async getCityWar() {
      const r = await simple("GET", "/api/city-wars")
      if (isFailure(r)) return r
      const j = r.json
      if (j?.ok === true) {
        return { ok: true, war: j.war && typeof j.war === "object" ? (j.war as CityWarData) : null, serverTime: typeof j.serverTime === "number" ? j.serverTime : 0 }
      }
      return failure(r)
    },
    // --- end City_Wars ---
    getCity: () => city,
    getCityVersion: () => cityVersion,
    setCity(c, v) {
      city = c
      cityVersion = v
    },
  }
}

function lazyConnection(): Pick<ConnectionMonitor, "isOnline" | "markLost"> {
  return {
    isOnline: () => getConnectionMonitor().isOnline(),
    markLost: () => getConnectionMonitor().markLost(),
  }
}

/** Shared client for the app. */
export const api: ApiClient = createApiClient()
