/**
 * Community treasury -> daily spending budget -> per-member allowance.
 * Types, tuning constants and the PURE allocation maths, shared by the server and the webview.
 * Must stay free of server-only imports.
 *
 *   dailyBudget = floor(treasury x spendRatePct / 100 / periodDays)      (frozen at first use each UTC day)
 *   limit_i     = floor(pool x weight_i / max(sum(weights), minTotalWeight))
 *
 * Every division floors, so sum(limits) can never exceed the budget; the remainder stays in the treasury.
 */
import type { CommunityRank } from "./reputation"

export const TREASURY_CONFIG = {
  /** Share of the treasury the community may spend over `periodDays`. */
  spendRatePct: 20,
  periodDays: 30,
  /** Unused allowance carries over, capped at this many days of the member's own daily limit. */
  rolloverDays: 2,
  /** Spending may never take the treasury below this share of its day-open value. */
  reservePct: 80,
  /** Share of the daily budget held back for players who first show up after the day opened. */
  lateReservePct: 10,
  /** Smallest weight total used as the divisor, so a tiny community can't hand one member the whole budget. */
  minTotalWeight: 10,
  /** A player counts as eligible for a day's allocation when active within this many days. */
  activeWindowDays: 30,
} as const
export type TreasuryConfig = { [K in keyof typeof TREASURY_CONFIG]: number }

export const SPEND_WEIGHT_BY_RANK: Record<CommunityRank, number> = {
  newcomer: 1,
  resident: 1.5,
  contributor: 2,
  proven: 3,
  steward: 4,
}

export interface RankShare {
  rank: CommunityRank
  count: number
  /** Daily limit of one member of this rank. */
  perMember: number
}

/** One UTC day's frozen allocation (`doc:alloc:{day}`). */
export interface DayAllocation {
  day: string
  treasuryAtOpen: number
  budget: number
  /** Spendable by members this day: budget minus the late-joiner reserve. */
  pool: number
  /** Divisor actually used: max(sum of weights, minTotalWeight). */
  totalWeight: number
  /** Players present at day open. */
  limits: Record<string, number>
  /** Limit given to a player who first appears after the day opened (one newcomer share). */
  lateLimit: number
  /** How many such players may claim `lateLimit`. */
  lateSlots: number
  lateClaimed: string[]
  /** Spend that would push the treasury below this is refused. */
  floor: number
  byRank: RankShare[]
}

/** A player's own running allowance, stored on the player document. */
export interface PlayerAllowance {
  date: string
  limit: number
  /** Unused allowance rolled in from yesterday. */
  carry: number
  spent: number
}

export interface AllowanceView {
  limit: number
  carry: number
  spent: number
  remaining: number
}

export interface TreasuryView {
  day: string
  treasury: number
  dailyBudget: number
  /** Sum of every limit handed out so far (open roster + claimed late slots). */
  allocated: number
  spentToday: number
  reserveFloor: number
  spendRatePct: number
  periodDays: number
  rolloverDays: number
  byRank: RankShare[]
}

export const EMPTY_ALLOWANCE: AllowanceView = { limit: 0, carry: 0, spent: 0, remaining: 0 }

export const remainingOf = (a: Pick<PlayerAllowance, "limit" | "carry" | "spent">): number =>
  Math.max(0, a.limit + a.carry - a.spent)

export const toAllowanceView = (a: PlayerAllowance): AllowanceView => ({
  limit: a.limit,
  carry: a.carry,
  spent: a.spent,
  remaining: remainingOf(a),
})

export function dailyBudgetOf(treasury: number, cfg: TreasuryConfig = TREASURY_CONFIG): number {
  return Math.max(0, Math.floor((Math.max(0, treasury) * cfg.spendRatePct) / 100 / cfg.periodDays))
}

export function computeAllocation(
  day: string,
  treasury: number,
  members: { id: string; rank: CommunityRank }[],
  cfg: TreasuryConfig = TREASURY_CONFIG,
): DayAllocation {
  const t = Math.max(0, Math.floor(treasury))
  const budget = dailyBudgetOf(t, cfg)
  const lateReserve = Math.floor((budget * cfg.lateReservePct) / 100)
  const pool = budget - lateReserve
  const sumWeight = members.reduce((n, m) => n + SPEND_WEIGHT_BY_RANK[m.rank], 0)
  const totalWeight = Math.max(sumWeight, cfg.minTotalWeight)

  const limits: Record<string, number> = {}
  const counts = new Map<CommunityRank, number>()
  for (const m of members) {
    limits[m.id] = Math.floor((pool * SPEND_WEIGHT_BY_RANK[m.rank]) / totalWeight)
    counts.set(m.rank, (counts.get(m.rank) ?? 0) + 1)
  }

  const unit = Math.floor(pool / totalWeight) // what a newcomer-weight claimant gets
  // Unused weight (small communities) plus the reserve can be claimed by late joiners, never more than the budget.
  const lateSlots = unit > 0 ? Math.floor(totalWeight - sumWeight) + Math.floor(lateReserve / unit) : 0

  const byRank: RankShare[] = (Object.keys(SPEND_WEIGHT_BY_RANK) as CommunityRank[]).map((rank) => ({
    rank,
    count: counts.get(rank) ?? 0,
    perMember: Math.floor((pool * SPEND_WEIGHT_BY_RANK[rank]) / totalWeight),
  }))

  return {
    day,
    treasuryAtOpen: t,
    budget,
    pool,
    totalWeight,
    limits,
    lateLimit: unit,
    lateSlots,
    lateClaimed: [],
    floor: Math.floor((t * cfg.reservePct) / 100),
    byRank,
  }
}

const DAY_MS = 24 * 60 * 60 * 1000
const prevDay = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) - DAY_MS).toISOString().slice(0, 10)

/**
 * Moves a player's allowance onto `day`. Same day: only the limit is refreshed. Next day: unused allowance
 * carries over up to `rolloverDays` of today's limit. Anything older than yesterday expires.
 */
export function rollAllowance(prev: PlayerAllowance | undefined, day: string, limit: number, cfg: TreasuryConfig = TREASURY_CONFIG): PlayerAllowance {
  if (prev && prev.date === day) return { ...prev, limit }
  const carry = prev && prev.date === prevDay(day) ? Math.min(remainingOf(prev), limit * cfg.rolloverDays) : 0
  return { date: day, limit, carry, spent: 0 }
}

/** The limit a player has on a given day, without claiming anything. */
export function limitFor(alloc: DayAllocation, playerId: string): number {
  const own = alloc.limits[playerId]
  if (own !== undefined) return own
  if (alloc.lateClaimed.includes(playerId)) return alloc.lateLimit
  return alloc.lateClaimed.length < alloc.lateSlots ? alloc.lateLimit : 0
}

export const allocatedOf = (a: DayAllocation): number =>
  Object.values(a.limits).reduce((n, v) => n + v, 0) + a.lateClaimed.length * a.lateLimit
