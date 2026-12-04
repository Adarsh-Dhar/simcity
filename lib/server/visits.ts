import { cityMeta } from "./cities"
import { docGet, getRedis } from "./db"
import { loadCity, commitCity } from "./cities"
import { areFriends } from "./friends"
import { GIFT_REWARD_SIMOLEONS, utcDay } from "../game/friends"
import { CURRENCY } from "../game/config"
import type { CityState } from "../game/types"
import { ERROR_CODES } from "../shared/errorCodes"

/** Visit_Mode (Redis port): snapshots of other players' cities. */

export interface VisitBuilding {
  id: string
  type: string
  x: number
  y: number
  level?: number
  rotation?: number
}

export interface VisitSnapshot {
  cityId: string
  ownerId: string
  ownerName: string
  level: number
  population: number
  buildings: VisitBuilding[]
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
    buildings: buildings.map((b) => ({ id: b.id, type: b.type, x: b.x, y: b.y, level: b.level, rotation: b.rotation })),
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
  | { ok: true; gifted: true; reward: number; city: CityState; cityVersion: number; serverTime: number }
  | { ok: false; error: typeof ERROR_CODES.notFound | typeof ERROR_CODES.invalidRequest | typeof ERROR_CODES.limitExceeded }

/** Friend gift: Simoleons to both sides once per UTC day between accepted friends (Req 20.10, 20.11). */
export async function giftFriend(visitorId: string, hostId: string, now: number = Date.now()): Promise<GiftResult> {
  const r = getRedis()
  if (visitorId === hostId) return { ok: false, error: ERROR_CODES.invalidRequest }
  if (!(await areFriends(visitorId, hostId, r))) return { ok: false, error: ERROR_CODES.notFound }
  const key = `gift:${visitorId}:${hostId}:${utcDay(now)}`
  if ((await r.get(key)) !== undefined) return { ok: false, error: ERROR_CODES.limitExceeded }
  const visitor = await loadCity(visitorId, { redis: r })
  const host = await loadCity(hostId, { redis: r })
  if (!visitor.ok || !host.ok) return { ok: false, error: ERROR_CODES.notFound }
  const credit = (state: CityState): CityState => ({ ...state, simoleons: Math.min(CURRENCY.cap, state.simoleons + GIFT_REWARD_SIMOLEONS) })
  const vNext = credit(visitor.city.state)
  const hNext = credit(host.city.state)
  // The visitor commit carries the once-per-day marker so a retry cannot double-gift.
  const vCommitted = await commitCity(visitorId, vNext, visitor.city.version, {
    redis: r,
    extra: async (txn) => {
      await r.set(key, "1", { expireInSeconds: 48 * 3600 })
      void txn
    },
  })
  if (!vCommitted.ok) return { ok: false, error: ERROR_CODES.invalidRequest }
  await commitCity(hostId, hNext, host.city.version, { redis: r })
  return { ok: true, gifted: true, reward: GIFT_REWARD_SIMOLEONS, city: vNext, cityVersion: visitor.city.version + 1, serverTime: now }
}
