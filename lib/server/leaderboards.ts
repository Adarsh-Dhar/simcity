import { LEADERBOARD_TOP_N, rankEntries, type LeaderboardMetric, type RankedEntry } from "../game/leaderboard"
import { cityMeta, type CityMeta } from "./cities"
import { getRedis, type RedisLike } from "./db"

/**
 * Leaderboards (Req 21). Metric values are derived from City metadata rows
 * (population, level, achievements, wealth, buildings) plus accumulated
 * trade-volume docs. `refreshLeaderboards` rebuilds the `z:lb:{metric}`
 * sorted sets; reads refresh when older than `REFRESH_INTERVAL_MS`.
 */
export const REFRESH_INTERVAL_MS = 15_000

const lbKey = (metric: string) => `z:lb:${metric}`
const lbTimeKey = (metric: string) => `tbl:lbtime:${metric}`
const refreshKey = "key:lbrefresh"
const TRADE_VOL_TABLE = "trade_volume"

interface TradeVolume {
  total: number
  weekly: number
  exports: number
}

async function tradeVolume(accountId: string, r: RedisLike): Promise<TradeVolume> {
  const { docGet } = await import("./db")
  return (await docGet<TradeVolume>(TRADE_VOL_TABLE, accountId, r)) ?? { total: 0, weekly: 0, exports: 0 }
}

/** Records trade volume for leaderboard metrics (called by market fills). */
export async function recordTradeVolume(
  accountId: string,
  amount: number,
  kind: "buy" | "sell",
  r: RedisLike = getRedis(),
): Promise<void> {
  const { docGet, docSet } = await import("./db")
  const cur = (await docGet<TradeVolume>(TRADE_VOL_TABLE, accountId, r)) ?? { total: 0, weekly: 0, exports: 0 }
  cur.total += amount
  cur.weekly += amount
  if (kind === "sell") cur.exports += amount
  await docSet(TRADE_VOL_TABLE, accountId, cur, r)
}

async function metricValue(meta: CityMeta, metric: LeaderboardMetric, r: RedisLike): Promise<number> {
  switch (metric) {
    case "population":
      return Math.max(0, meta.population)
    case "level":
      return Math.max(0, meta.level)
    case "achievements":
      return meta.achievements
    case "wealth":
      return Math.max(0, meta.simoleons)
    case "buildings":
      return meta.buildings
    case "trade_volume":
    case "exports":
    case "weekly_trade_volume": {
      const v = await tradeVolume(meta.accountId, r)
      return metric === "exports" ? Math.floor(v.exports) : metric === "weekly_trade_volume" ? Math.floor(v.weekly) : Math.floor(v.total)
    }
    default:
      return 0
  }
}

/**
 * Recomputes metric values when the last refresh is older than `maxAgeMs`
 * (0 forces a refresh). Returns whether it ran.
 */
export async function refreshLeaderboards(maxAgeMs: number = REFRESH_INTERVAL_MS): Promise<boolean> {
  const r = getRedis()
  const lastRaw = await r.get(refreshKey)
  const last = lastRaw ? Number(lastRaw) : 0
  const now = Date.now()
  if (maxAgeMs > 0 && now - last < maxAgeMs) return false
  const { allCityMeta } = await import("./cities")
  const metas = await allCityMeta(r)
  const metrics: LeaderboardMetric[] = ["population", "level", "achievements", "trade_volume", "exports", "wealth", "buildings", "weekly_trade_volume"]
  for (const metric of metrics) {
    const key = lbKey(metric)
    const timeKey = lbTimeKey(metric)
    const timeFields: Record<string, string> = {}
    const members = []
    for (const meta of metas) {
      const value = await metricValue(meta, metric, r)
      if (value <= 0) continue
      members.push({ member: meta.accountId, score: value })
      timeFields[meta.accountId] = String(now)
    }
    await r.del(key)
    if (members.length > 0) await r.zAdd(key, ...members)
    if (Object.keys(timeFields).length > 0) await r.hSet(timeKey, timeFields)
  }
  await r.set(refreshKey, String(now))
  return true
}

export interface LeaderboardEntry extends RankedEntry {}
export interface LeaderboardResult {
  metric: LeaderboardMetric
  /** Region the board is limited to; null for all Regions. */
  regionId: string | null
  /** True when the board only lists the caller and their accepted Friends. */
  friendsOnly: boolean
  top: LeaderboardEntry[]
  own: LeaderboardEntry | null
  serverTime: number
}

async function friendSet(accountId: string, r: RedisLike): Promise<Set<string> | null> {
  const { tableAll } = await import("./db")
  const friends = await tableAll<{ accountId: string; friendId: string; status: string }>("friends", r)
  const set = new Set<string>([accountId])
  for (const f of friends) {
    if (f.status !== "accepted") continue
    if (f.accountId === accountId) set.add(f.friendId)
    if (f.friendId === accountId) set.add(f.accountId)
  }
  return set
}

/** Top 100 of a Leaderboard plus the caller's own rank and value (Req 21.2-21.4). */
export async function getLeaderboard(
  metric: LeaderboardMetric,
  regionId: string | null,
  accountId: string,
  friendsOnly = false,
): Promise<LeaderboardResult> {
  const r = getRedis()
  await refreshLeaderboards()
  const allowed = friendsOnly ? await friendSet(accountId, r) : null
  const all = await r.zRange(lbKey(metric), 0, -1, { reverse: true })
  const times = await r.hGetAll(lbTimeKey(metric))
  const entries = all
    .filter((e) => allowed === null || allowed.has(e.member))
    .map((e) => ({ accountId: e.member, value: e.score, reachedAt: Number(times[e.member] ?? 0) }))
  const top = rankEntries(entries.slice(0, LEADERBOARD_TOP_N))
  let own = top.find((e) => e.accountId === accountId) ?? null
  if (!own) {
    const idx = entries.findIndex((e) => e.accountId === accountId)
    if (idx >= 0) own = { ...entries[idx], rank: idx + 1 }
  }
  return { metric, regionId, friendsOnly, top, own, serverTime: Date.now() }
}

/** The Region the Account's City belongs to, or null. */
export async function accountRegion(accountId: string): Promise<string | null> {
  const meta = await cityMeta(accountId)
  return meta?.regionId ?? null
}
