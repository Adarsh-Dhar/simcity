import { cityMeta } from "./cities"
import { docGet, getRedis } from "./db"
import { loadCity } from "./cities"
import type { CityState } from "../game/types"
import { ERROR_CODES } from "../shared/errorCodes"

/** Visit_Mode (Redis port): snapshots of other players' cities. */

export interface VisitBuilding {
  id: string
  type: string
  x: number
  y: number
  level?: number
}

export interface VisitSnapshot {
  cityId: string
  ownerId: string
  ownerName: string
  level: number
  population: number
  buildings: VisitBuilding[]
  roads?: unknown[]
  serverTime: number
}

export type VisitResult = { ok: true; snapshot: VisitSnapshot } | { ok: false; error: typeof ERROR_CODES.notFound }

export function toVisitSnapshot(cityId: string, ownerId: string, ownerName: string, state: CityState): VisitSnapshot {
  const s = state as unknown as Record<string, unknown>
  const buildings = (Array.isArray(s.buildings) ? s.buildings : []) as VisitBuilding[]
  return {
    cityId,
    ownerId,
    ownerName,
    level: Math.floor(Number(s.level ?? 1)),
    population: Math.floor(Number(s.population ?? 0)),
    buildings: buildings.map((b) => ({ id: b.id, type: b.type, x: b.x, y: b.y, level: b.level })),
    roads: Array.isArray(s.roads) ? (s.roads as unknown[]) : [],
    serverTime: Date.now(),
  }
}

export async function getVisitSnapshot(cityId: string): Promise<VisitResult> {
  const r = getRedis()
  const metas = await (await import("./cities")).allCityMeta(r)
  const meta = metas.find((m) => m.id === cityId)
  if (!meta) return { ok: false, error: ERROR_CODES.notFound }
  const loaded = await loadCity(meta.accountId, { redis: r })
  if (!loaded.ok) return { ok: false, error: ERROR_CODES.notFound }
  const { getAccount } = await import("./accounts")
  const account = await getAccount(meta.accountId, r)
  return { ok: true, snapshot: toVisitSnapshot(cityId, meta.accountId, account?.username ?? meta.username, loaded.city.state) }
}

export interface VisitListing {
  cityId: string
  ownerName: string
  level: number
  population: number
}

export async function getVisitListings(cityId: string, _now: number = Date.now()): Promise<VisitListing[]> {
  void cityId
  return []
}

export type GiftResult =
  | { ok: true; gifted: true }
  | { ok: false; error: typeof ERROR_CODES.notFound | typeof ERROR_CODES.invalidRequest | typeof ERROR_CODES.limitExceeded }

/** Friend gift: a small Simoleon gift between accepted friends, rate-limited per day. */
export async function giftFriend(visitorId: string, hostId: string, now: number = Date.now()): Promise<GiftResult> {
  const r = getRedis()
  const day = new Date(now).toISOString().slice(0, 10)
  const key = `gift:${visitorId}:${hostId}:${day}`
  if ((await r.get(key)) !== undefined) return { ok: false, error: ERROR_CODES.limitExceeded }
  const { commitCity, loadCity } = await import("./cities")
  const host = await loadCity(hostId, { redis: r })
  if (!host.ok) return { ok: false, error: ERROR_CODES.notFound }
  const GIFT = 100
  const next = { ...host.city.state, simoleons: Math.min(999_999_999, host.city.state.simoleons + GIFT) }
  const committed = await commitCity(hostId, next, host.city.version, {
    redis: r,
    extra: async (txn) => {
      await r.set(key, "1", { expireInSeconds: 48 * 3600 })
      void txn
    },
  })
  if (!committed.ok) return { ok: false, error: ERROR_CODES.invalidRequest }
  return { ok: true, gifted: true }
}
