import { settle } from "../game/engine"
import { COMMUNITY_CITY_ID, COMMUNITY_KEYS } from "../shared/community"
import {
  TREASURY_CONFIG,
  allocatedOf,
  computeAllocation,
  limitFor,
  rollAllowance,
  type DayAllocation,
  type PlayerAllowance,
  type TreasuryConfig,
  type TreasuryView,
} from "../shared/treasury"
import { loadCity } from "./cities"
import { docGet, docKey, getRedis, type RedisLike, type TxLike } from "./db"
import { dayKey, getRank } from "./reputation"

/**
 * Community treasury -> daily spending allowance.
 *
 *  - The first request of each UTC day freezes that day's budget and member limits into `doc:alloc:{day}`
 *    (lazy, so correctness never depends on the cron; the 00:00 job only pre-warms it).
 *  - A member's running allowance (limit, carry-over, spent) lives on their PlayerDoc, so it commits under
 *    the same `rev` guard as the wallet and work orders. This module never writes it.
 *  - The only shared mutable state is the late-joiner claim list (WATCHed) and a per-day spend counter.
 */

const ALLOC_TABLE = "alloc"
const allocKey = (day: string) => docKey(ALLOC_TABLE, day)
const spentKey = (day: string) => `key:alloc:spent:${day}`
const DAY_MS = 24 * 60 * 60 * 1000
const KEEP_SECONDS = 40 * 24 * 60 * 60

async function currentTreasury(now: number, r: RedisLike): Promise<number> {
  const loaded = await loadCity(COMMUNITY_CITY_ID, { redis: r })
  // Never freeze a day's budget against a missing city: that would zero everyone's allowance until tomorrow.
  if (!loaded.ok) throw new Error("community city not found")
  return Math.floor(settle(loaded.city.state, now).state.simoleons)
}

/** Players active in the window. `z:seen` wins; players that predate it fall back to their join time. */
async function eligibleMembers(now: number, r: RedisLike, cfg: TreasuryConfig) {
  const cutoff = now - cfg.activeWindowDays * DAY_MS
  const players = await r.zRange(COMMUNITY_KEYS.players, 0, -1, { by: "rank" })
  const out: { id: string; rank: Awaited<ReturnType<typeof getRank>> }[] = []
  for (const row of players) {
    const seen = await r.zScore(COMMUNITY_KEYS.seen, row.member)
    if ((seen ?? row.score) >= cutoff) out.push({ id: row.member, rank: await getRank(row.member, r) })
  }
  return out
}

export async function getDayAllocation(day: string, r: RedisLike = getRedis()): Promise<DayAllocation | undefined> {
  return docGet<DayAllocation>(ALLOC_TABLE, day, r)
}

/** Returns today's frozen allocation, creating it on first use. Race-safe: concurrent callers converge on one document. */
export async function ensureDayAllocation(
  now: number,
  r: RedisLike = getRedis(),
  treasury?: number,
  cfg: TreasuryConfig = TREASURY_CONFIG,
): Promise<DayAllocation> {
  const day = dayKey(now)
  const key = allocKey(day)
  for (let attempt = 0; attempt < 5; attempt++) {
    const existing = await getDayAllocation(day, r)
    if (existing) return existing
    const alloc = computeAllocation(day, treasury ?? (await currentTreasury(now, r)), await eligibleMembers(now, r, cfg), cfg)
    const txn = await r.watch(key)
    if ((await r.get(key)) !== undefined) {
      await txn.discard().catch(() => undefined)
      continue
    }
    await txn.multi()
    await txn.set(key, JSON.stringify(alloc))
    await txn.expire(key, KEEP_SECONDS)
    const res = await txn.exec()
    if (res !== null && res !== undefined) return alloc
  }
  const final = await getDayAllocation(day, r)
  if (!final) throw new Error("could not open the day's allocation")
  return final
}

/** Reserves one late-joiner slot for `playerId` (no-op when they're on the roster or no slots are left). */
async function claimLateSlot(day: string, playerId: string, r: RedisLike): Promise<DayAllocation | undefined> {
  const key = allocKey(day)
  for (let attempt = 0; attempt < 5; attempt++) {
    const txn = await r.watch(key)
    const raw = await r.get(key)
    if (raw === undefined) {
      await txn.discard().catch(() => undefined)
      return undefined
    }
    const alloc = JSON.parse(raw) as DayAllocation
    if (alloc.limits[playerId] !== undefined || alloc.lateClaimed.includes(playerId) || alloc.lateClaimed.length >= alloc.lateSlots) {
      await txn.discard().catch(() => undefined)
      return alloc
    }
    const next: DayAllocation = { ...alloc, lateClaimed: [...alloc.lateClaimed, playerId] }
    await txn.multi()
    await txn.set(key, JSON.stringify(next))
    const res = await txn.exec()
    if (res !== null && res !== undefined) return next
  }
  return getDayAllocation(day, r)
}

export interface AllowanceOptions {
  /** Take a late-joiner slot if the player isn't on today's roster. Only acting players should claim. */
  claim: boolean
  /** Treasury to open the day with if nobody has yet (saves a city load when the caller has it). */
  treasury?: number
  cfg?: TreasuryConfig
}

/** Today's allocation plus this player's allowance rolled onto today. Pure read unless `claim` takes a slot. */
export async function currentAllowance(
  playerId: string,
  prev: PlayerAllowance | undefined,
  now: number,
  r: RedisLike = getRedis(),
  opts: AllowanceOptions = { claim: false },
): Promise<{ alloc: DayAllocation; allowance: PlayerAllowance }> {
  const cfg = opts.cfg ?? TREASURY_CONFIG
  let alloc = await ensureDayAllocation(now, r, opts.treasury, cfg)
  if (opts.claim && alloc.limits[playerId] === undefined && limitFor(alloc, playerId) > 0) {
    alloc = (await claimLateSlot(alloc.day, playerId, r)) ?? alloc
  }
  return { alloc, allowance: rollAllowance(prev, alloc.day, limitFor(alloc, playerId), cfg) }
}

/** Adds to the day's total-spent counter inside the action's own transaction. */
export async function spendInTxn(txn: Pick<TxLike, "incrBy" | "expire">, day: string, amount: number): Promise<void> {
  await txn.incrBy(spentKey(day), Math.ceil(amount))
  await txn.expire(spentKey(day), KEEP_SECONDS)
}

export async function getTreasuryView(now: number = Date.now(), r: RedisLike = getRedis()): Promise<TreasuryView> {
  const treasury = await currentTreasury(now, r)
  const alloc = await ensureDayAllocation(now, r, treasury)
  const cfg = TREASURY_CONFIG
  return {
    day: alloc.day,
    treasury,
    dailyBudget: alloc.budget,
    allocated: allocatedOf(alloc),
    spentToday: Number((await r.get(spentKey(alloc.day))) ?? 0) || 0,
    reserveFloor: alloc.floor,
    spendRatePct: cfg.spendRatePct,
    periodDays: cfg.periodDays,
    rolloverDays: cfg.rolloverDays,
    byRank: alloc.byRank,
  }
}
