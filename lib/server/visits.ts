import { CURRENCY } from "../game/config"
import { GIFT_REWARD_SIMOLEONS, utcDay } from "../game/friends"
import type { CityState } from "../game/types"
import { ERROR_CODES } from "../shared/errorCodes"
import { writeAudit } from "./audit"
import { deserializeCity, loadCity, updateCity } from "./cities"
import { query, withTransaction } from "./db"
import { writeLedger } from "./ledger"

/** Visits (Req 20.1-20.4) and the daily Friend gift (Req 20.10, 20.11). */

export interface VisitBuilding {
  readonly id: string
  readonly type: string
  readonly x: number
  readonly y: number
  readonly rotation: number
  readonly level: number
}
/** Read-only view of a City: buildings, level, Population and the owner's lighting preferences. No inventory, balances or Session data. */
export interface VisitSnapshot {
  readonly cityId: string
  readonly ownerId: string
  readonly ownerName: string
  readonly level: number
  readonly population: number
  readonly buildings: VisitBuilding[]
  /** Owner's time-of-day setting; visitors see the lighting the owner selected (Meteorology Center). */
  readonly timeOfDay?: CityState["timeOfDay"]
  /** Owner's per-Region Time_Setting hours. */
  readonly regionTimeSettings?: CityState["regionTimeSettings"]
  /** Owner's Region theme id, used to pick the Region whose lighting applies. */
  readonly satelliteTheme?: string
}
export type VisitResult = { ok: true; snapshot: VisitSnapshot } | { ok: false; error: typeof ERROR_CODES.notFound }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Projects a stored City onto the visitor-safe fields. */
export function toVisitSnapshot(cityId: string, ownerId: string, ownerName: string, state: CityState): VisitSnapshot {
  return {
    cityId,
    ownerId,
    ownerName,
    level: Math.floor(Number(state.level ?? 1)),
    population: Math.floor(Number(state.population ?? 0)),
    buildings: (state.buildings ?? []).map((b) => ({
      id: b.id,
      type: b.type,
      x: b.x,
      y: b.y,
      rotation: b.rotation,
      level: b.level,
    })),
    // Lighting preferences are public (visitors see the owner's selected time); include them
    // only when set so the snapshot stays minimal for cities that never used the feature.
    ...(state.timeOfDay ? { timeOfDay: state.timeOfDay } : {}),
    ...(state.regionTimeSettings && Object.keys(state.regionTimeSettings).length > 0
      ? { regionTimeSettings: state.regionTimeSettings }
      : {}),
    ...(state.satelliteTheme ? { satelliteTheme: state.satelliteTheme } : {}),
  }
}

export async function getVisitSnapshot(cityId: string): Promise<VisitResult> {
  if (!UUID.test(cityId)) return { ok: false, error: ERROR_CODES.notFound }
  const r = await query<{ account_id: string; username: string; state: unknown; schema_version: number }>(
    `SELECT c.account_id, a.username, c.state, c.schema_version
       FROM cities c JOIN accounts a ON a.id = c.account_id
      WHERE c.id = $1`,
    [cityId],
  )
  const row = r.rows[0]
  if (!row) return { ok: false, error: ERROR_CODES.notFound }
  return { ok: true, snapshot: toVisitSnapshot(cityId, row.account_id, row.username, deserializeCity(row)) }
}

/** One open Sell_Listing of the visited Account (Req 5.5). */
export interface VisitListing {
  readonly id: string
  readonly itemId: string
  readonly quantity: number
  readonly unitPrice: number
  readonly expiresAt: number
}

/** Open Sell_Listings of the visited City's Account: goods, remaining quantity and price only. */
export async function getVisitListings(cityId: string, now: number = Date.now()): Promise<VisitListing[]> {
  if (!UUID.test(cityId)) return []
  const r = await query<{ id: string; item_id: string; remaining: string; unit_price: string; expires_ms: string }>(
    `SELECT o.id, o.item_id, (o.quantity - o.filled_quantity)::text AS remaining, o.unit_price::text AS unit_price,
            floor(extract(epoch FROM o.expires_at) * 1000)::text AS expires_ms
       FROM market_orders o JOIN cities c ON c.account_id = o.account_id
      WHERE c.id = $1 AND o.side = 'sell' AND o.status = 'open' AND o.quantity > o.filled_quantity
        AND o.expires_at > to_timestamp($2::double precision / 1000.0)
      ORDER BY o.unit_price, o.created_at, o.id LIMIT 100`,
    [cityId, now],
  )
  return r.rows.map((row) => ({
    id: row.id,
    itemId: row.item_id,
    quantity: Number(row.remaining),
    unitPrice: Number(row.unit_price),
    expiresAt: Number(row.expires_ms),
  }))
}

export type GiftResult =
  | { ok: true; reward: number; city: CityState; cityVersion: number; serverTime: number }
  | { ok: false; error: typeof ERROR_CODES.giftUnavailable | typeof ERROR_CODES.invalidRequest }

/**
 * Credits GIFT_REWARD_SIMOLEONS to the visitor and the host once per Friend per
 * UTC day. Any other attempt (not a Friend, already gifted today, no City)
 * returns `gift_unavailable` and credits nothing.
 */
export async function giftFriend(visitorId: string, hostId: string, now: number = Date.now()): Promise<GiftResult> {
  if (visitorId === hostId) return { ok: false, error: ERROR_CODES.giftUnavailable }
  return withTransaction(async (client) => {
    // City rows are locked in ascending account id order to avoid deadlocks.
    const ids = [visitorId, hostId].sort()
    const cities = new Map<string, Awaited<ReturnType<typeof loadCity>>>()
    for (const id of ids) cities.set(id, await loadCity(id, { db: client, forUpdate: true }))
    const mine = cities.get(visitorId)
    const theirs = cities.get(hostId)
    if (!mine?.ok || !theirs?.ok) return { ok: false, error: ERROR_CODES.giftUnavailable } as const
    const friend = await client.query(
      "SELECT 1 FROM friends WHERE account_id = $1 AND friend_account_id = $2 AND status = 'accepted'",
      [visitorId, hostId],
    )
    if (friend.rows.length === 0) return { ok: false, error: ERROR_CODES.giftUnavailable } as const
    const ins = await client.query(
      `INSERT INTO friend_gifts (visitor_account_id, host_account_id, gift_day) VALUES ($1, $2, $3)
       ON CONFLICT DO NOTHING`,
      [visitorId, hostId, utcDay(now)],
    )
    if ((ins.rowCount ?? 0) === 0) return { ok: false, error: ERROR_CODES.giftUnavailable } as const
    const credit = (s: CityState): CityState => ({ ...s, simoleons: Math.min(CURRENCY.cap, s.simoleons + GIFT_REWARD_SIMOLEONS) })
    let own: { state: CityState; version: number } | undefined
    for (const [accountId, stored] of [
      [visitorId, mine.city],
      [hostId, theirs.city],
    ] as const) {
      const next = credit(stored.state)
      const updated = await updateCity(accountId, next, stored.version, { db: client })
      if (!updated.ok) throw new Error(`city update rejected: ${updated.error}`)
      await writeLedger(client, accountId, stored.id, stored.state, next, "friend_gift")
      if (accountId === visitorId) own = { state: updated.city.state, version: updated.city.version }
    }
    await writeAudit(client, visitorId, "friend_gift", { hostId, reward: GIFT_REWARD_SIMOLEONS })
    return { ok: true, reward: GIFT_REWARD_SIMOLEONS, city: own!.state, cityVersion: own!.version, serverTime: now } as const
  })
}
