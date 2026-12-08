/**
 * Community treasury -> daily spending budget -> per-member allowance.
 * Types, tuning constants and the PURE allocation maths, shared by the server and the webview.
 * Must stay free of server-only imports.
 *
 *   dailyBudget = floor(treasury x spendRatePct / 100 / periodDays)      (frozen at first use each UTC day)
 *   rosterPool  = floor(pool x memberWeight / max(memberWeight, minTotalWeight))
 *   limit_i     = largest-remainder share of rosterPool by rank weight
 *
 * Remainder coins go to the largest fractional shares (higher rank first on ties), so the roster
 * uses its whole pool while sum(limits) can never exceed the budget.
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

const weightUnits = (rank: CommunityRank) => Math.round(SPEND_WEIGHT_BY_RANK[rank] * 2)
const NEWCOMER_UNITS = weightUnits("newcomer")

export interface RankShare {
  rank: CommunityRank
  count: number
  /** Smallest daily limit handed to a member of this rank today. */
  perMember: number
  /** Largest daily limit handed to a member of this rank today (differs only by rounding). */
  perMemberMax: number
  /** Sum of today's limits across this rank. */
  total: number
}

/** One UTC day's frozen allocation (`doc:alloc:{day}`). */
export interface DayAllocation {
  day: string
  treasuryAtOpen: number
  budget: number
  /** Spendable by members this day: budget minus the late-joiner reserve. */
  pool: number
  /** Portion of `pool` assigned to players present at day open. */
  rosterPool: number
  /** Portion of `pool` kept back for late joiners by `minTotalWeight`. */
  weightReserve: number
  /** Coins set aside for late joiners at day open: `budget - rosterPool`. */
  latePool: number
  /** Sum of day-open member weights (before `minTotalWeight`). */
  rosterWeight: number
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
  /** True for allowlisted users whose daily allowance is uncapped. */
  unlimited?: boolean
}

export interface TreasuryView {
  day: string
  treasury: number
  dailyBudget: number
  /** Coins assigned to players present when the day opened. */
  rosterAllocated: number
  /** Coins claimed by late joiners so far. */
  lateAllocated: number
  /** Coins still claimable by late joiners. */
  lateRemaining: number
  /** Coins set aside for late joiners at day open (`budget - rosterAllocated`). */
  latePool: number
  /** Coins no member or late joiner can claim (rounding/indivisible remainder). */
  unallocated: number
  /** Sum of every limit handed out so far (open roster + claimed late slots). */
  allocated: number
  spentToday: number
  /** Daily budget minus today's actual spend; the hard global cap. */
  remainingBudget: number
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
  const sumWeightUnits = members.reduce((n, m) => n + weightUnits(m.rank), 0)
  const minWeightUnits = Math.max(0, Math.round(cfg.minTotalWeight * 2))
  const totalWeightUnits = Math.max(sumWeightUnits, minWeightUnits)
  const totalWeight = totalWeightUnits / 2
  const rosterWeight = sumWeightUnits / 2

  // When the roster is smaller than minTotalWeight, only its proportional slice of `pool` is
  // assigned today; the rest joins `latePool` so late joiners can still use it.
  const rosterPool = sumWeightUnits > 0 ? Math.floor((pool * sumWeightUnits) / totalWeightUnits) : 0
  const weightReserve = pool - rosterPool

  const limits: Record<string, number> = {}
  if (sumWeightUnits > 0) {
    const shares = members.map((m) => {
      const numerator = rosterPool * weightUnits(m.rank)
      return { id: m.id, floor: Math.floor(numerator / sumWeightUnits), remainder: numerator % sumWeightUnits, units: weightUnits(m.rank) }
    })
    let leftover = rosterPool - shares.reduce((n, s) => n + s.floor, 0)
    shares.sort((a, b) => b.remainder - a.remainder || b.units - a.units || a.id.localeCompare(b.id))
    for (const share of shares) {
      limits[share.id] = share.floor + (leftover > 0 ? 1 : 0)
      leftover = Math.max(0, leftover - 1)
    }
  }

  const rosterAllocated = Object.values(limits).reduce((n, v) => n + v, 0)
  const latePool = budget - rosterAllocated
  const unit = totalWeightUnits > 0 ? Math.floor((pool * NEWCOMER_UNITS) / totalWeightUnits) : 0
  const unusedWeightSlots = Math.floor(Math.max(0, totalWeightUnits - sumWeightUnits) / NEWCOMER_UNITS)
  const reserveSlots = unit > 0 ? Math.floor(lateReserve / unit) : 0
  const lateSlots = unit > 0 ? Math.min(unusedWeightSlots + reserveSlots, Math.floor(latePool / unit)) : 0

  const byRank: RankShare[] = (Object.keys(SPEND_WEIGHT_BY_RANK) as CommunityRank[]).map((rank) => {
    const values = members.filter((m) => m.rank === rank).map((m) => limits[m.id] ?? 0)
    return {
      rank,
      count: values.length,
      perMember: values.length ? Math.min(...values) : 0,
      perMemberMax: values.length ? Math.max(...values) : 0,
      total: values.reduce((n, v) => n + v, 0),
    }
  })

  return {
    day,
    treasuryAtOpen: t,
    budget,
    pool,
    rosterPool,
    weightReserve,
    latePool,
    rosterWeight,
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

export const rosterAllocatedOf = (a: DayAllocation): number => Object.values(a.limits).reduce((n, v) => n + v, 0)

export const allocatedOf = (a: DayAllocation): number => rosterAllocatedOf(a) + a.lateClaimed.length * a.lateLimit

/** Late-pool coins still claimable by players who join after day open. */
export const lateRemainingOf = (a: DayAllocation): number => Math.max(0, (a.lateSlots - a.lateClaimed.length) * a.lateLimit)

/** Late-pool size at day open. Older allocation docs didn't store it, so derive it from the roster. */
export const latePoolOf = (a: DayAllocation): number => a.latePool ?? Math.max(0, a.budget - rosterAllocatedOf(a))

/** Coins inside the late pool that no fixed late-joiner slot can claim. */
export const unallocatedOf = (a: DayAllocation): number => Math.max(0, latePoolOf(a) - a.lateSlots * a.lateLimit)
