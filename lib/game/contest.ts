// Weekly Assignments and Contest of Mayors (buildit-parity-gap-closure M5, Req 9). Pure module; no DB.

import { addPassPoints, type PassProgress } from "./mayorsPass"
import { CONTEST } from "./tuning"
import { randInt, rngFor } from "./rng"

const DAY_MS = 24 * 60 * 60 * 1000
export const CONTEST_WEEK_MS = 7 * DAY_MS
/** Contest_Week 0 starts on Monday 1970-01-05 00:00 UTC. All weeks share this epoch and length. */
export const CONTEST_EPOCH_MS = 4 * DAY_MS

export const MIN_LEAGUE = 0
export const MAX_LEAGUE = CONTEST.leagueCount - 1

export interface AssignmentTemplate {
  readonly id: string
  readonly name: string
  /** Target at league 0 before the per-week jitter. */
  readonly baseTarget: number
  readonly contestPoints: number
  readonly passPoints: number
}

export const ASSIGNMENT_TEMPLATES: readonly AssignmentTemplate[] = [
  { id: "collect_income", name: "Collect Income", baseTarget: 20, contestPoints: 10, passPoints: 20 },
  { id: "produce_items", name: "Produce Items", baseTarget: 40, contestPoints: 12, passPoints: 20 },
  { id: "ship_orders", name: "Ship Orders", baseTarget: 10, contestPoints: 15, passPoints: 25 },
  { id: "build_buildings", name: "Build Buildings", baseTarget: 5, contestPoints: 15, passPoints: 25 },
  { id: "upgrade_buildings", name: "Upgrade Buildings", baseTarget: 4, contestPoints: 12, passPoints: 20 },
  { id: "trade_market", name: "Trade on the Market", baseTarget: 8, contestPoints: 10, passPoints: 15 },
  { id: "serve_citizens", name: "Serve Citizens", baseTarget: 30, contestPoints: 8, passPoints: 15 },
  { id: "complete_contracts", name: "Complete Contracts", baseTarget: 6, contestPoints: 14, passPoints: 20 },
]

/**
 * Festival of Lights expanded weekly Assignment templates (Req 14.8). Kept apart from
 * ASSIGNMENT_TEMPLATES so `assignmentsForWeek` stays unchanged. Original names; unsourced numbers.
 */
export const FESTIVAL_OF_LIGHTS_ASSIGNMENTS: readonly AssignmentTemplate[] = [
  { id: "light_lanterns", name: "Light Lanterns", baseTarget: 12, contestPoints: 12, passPoints: 20 },
  { id: "host_glow_parade", name: "Host a Glow Parade", baseTarget: 3, contestPoints: 15, passPoints: 25 },
  { id: "decorate_canals", name: "Decorate the Canals", baseTarget: 6, contestPoints: 12, passPoints: 20 },
  { id: "visit_harbor_lights", name: "Visit Harbor Lights", baseTarget: 10, contestPoints: 10, passPoints: 15 },
]

export interface Assignment {
  readonly templateId: string
  readonly name: string
  readonly target: number
  readonly contestPoints: number
  readonly passPoints: number
}

/** Contest_Week index containing `now`. */
export function weekIndexAt(now: number): number {
  return Math.floor((now - CONTEST_EPOCH_MS) / CONTEST_WEEK_MS)
}

/** Window of a Contest_Week; endsAt(n) === startsAt(n + 1) by construction. */
export function weekWindow(weekIndex: number): { startsAt: number; endsAt: number } {
  return {
    startsAt: CONTEST_EPOCH_MS + weekIndex * CONTEST_WEEK_MS,
    endsAt: CONTEST_EPOCH_MS + (weekIndex + 1) * CONTEST_WEEK_MS,
  }
}

function clampLeague(league: number): number {
  return Math.min(MAX_LEAGUE, Math.max(MIN_LEAGUE, Math.trunc(league)))
}

/**
 * Exactly `CONTEST.assignmentsPerWeek` distinct templates. Deterministic in (weekIndex, league).
 * The template set depends on the week only, so every league sees the same templates and a higher
 * league always has a strictly higher target per template. The league-seeded rng adds a jitter
 * smaller than one league step (baseTarget), so it never breaks that ordering.
 */
export function assignmentsForWeek(weekIndex: number, league: number): Assignment[] {
  const lg = clampLeague(league)
  const pickRng = rngFor(`contest|${weekIndex}`)
  const pool = ASSIGNMENT_TEMPLATES.slice()
  // Fisher-Yates shuffle, then take the first N.
  for (let i = pool.length - 1; i > 0; i--) {
    const j = randInt(pickRng, 0, i)
    const tmp = pool[i]
    pool[i] = pool[j]
    pool[j] = tmp
  }
  const jitterRng = rngFor(`contest|${weekIndex}|${lg}`)
  return pool.slice(0, Math.min(CONTEST.assignmentsPerWeek, pool.length)).map((t) => {
    const jitter = randInt(jitterRng, 0, Math.max(0, Math.floor(t.baseTarget / 2) - 1))
    return {
      templateId: t.id,
      name: t.name,
      target: t.baseTarget * (lg + 1) + jitter,
      contestPoints: t.contestPoints,
      passPoints: t.passPoints,
    }
  })
}

/**
 * League after a Contest_Week. `rank` is 1-based (1 = best) within the league of `totalInLeague` players.
 * Top ceil(total * promotionFraction) are promoted (max league 5); the same number of lowest ranks, never
 * overlapping the promoted group, are demoted (min league 0); the rest stay.
 */
export function nextLeague(currentLeague: number, rank: number, totalInLeague: number): number {
  const lg = clampLeague(currentLeague)
  if (totalInLeague <= 0 || rank < 1 || rank > totalInLeague) return lg
  const promoteCount = Math.ceil(totalInLeague * CONTEST.promotionFraction)
  const demoteCount = Math.min(promoteCount, totalInLeague - promoteCount)
  if (rank <= promoteCount) return Math.min(MAX_LEAGUE, lg + 1)
  if (rank > totalInLeague - demoteCount) return Math.max(MIN_LEAGUE, lg - 1)
  return lg
}

/** League reward in contest points-equivalent City_Cash style currency; grows with league. */
export function leagueReward(league: number): number {
  return 100 * (clampLeague(league) + 1)
}

export interface ContestStanding {
  readonly accountId: string
  readonly league: number
  /** Contest points earned this week. */
  readonly points: number
  /** Assignment progress this week, by template id. */
  readonly progress: Readonly<Record<string, number>>
  /** Last Contest_Week already settled for this row (idempotency stamp). */
  readonly settledWeekIndex: number | null
  /** Cumulative League rewards granted. */
  readonly rewardsGranted: number
}

/**
 * Settles the Contest_Week that ended before `now` (weekIndexAt(now) - 1). Rows already stamped with that
 * week (or later) are returned unchanged, so a second call is a no-op. Ranks are by points descending,
 * ties broken by accountId. Grants the League reward (of the league played) and resets progress.
 */
export function settleContestWeek(accounts: ContestStanding[], now: number): ContestStanding[] {
  const endedWeek = weekIndexAt(now) - 1
  const pending = accounts.filter((a) => a.settledWeekIndex == null || a.settledWeekIndex < endedWeek)
  const byLeague = new Map<number, ContestStanding[]>()
  for (const a of pending) {
    const lg = clampLeague(a.league)
    const list = byLeague.get(lg)
    if (list) list.push(a)
    else byLeague.set(lg, [a])
  }
  const settled = new Map<string, ContestStanding>()
  for (const [lg, list] of byLeague) {
    const ranked = list
      .slice()
      .sort((x, y) => y.points - x.points || (x.accountId < y.accountId ? -1 : x.accountId > y.accountId ? 1 : 0))
    ranked.forEach((a, i) => {
      settled.set(a.accountId, {
        accountId: a.accountId,
        league: nextLeague(lg, i + 1, ranked.length),
        points: 0,
        progress: {},
        settledWeekIndex: endedWeek,
        rewardsGranted: a.rewardsGranted + leagueReward(lg),
      })
    })
  }
  return accounts.map((a) => settled.get(a.accountId) ?? a)
}

/**
 * Per-Account Assignment claim state for one Contest_Week (Req 9.10-9.12). Optional fields on the
 * stored state; a missing or stale `weekIndex` means nothing has been claimed or granted this week.
 */
export interface AssignmentClaimState {
  readonly pass: PassProgress
  /** Contest_Week the two fields below belong to. */
  readonly weekIndex?: number
  /** Assignment ids claimed this week. */
  readonly claimedAssignmentIds?: readonly string[]
  /** Mayor's Pass points granted from Assignments this week; never exceeds CONTEST.weeklyPassPointCap. */
  readonly assignmentPassPointsGrantedThisWeek?: number
}

export type AssignmentClaimResult =
  | {
      ok: true
      state: AssignmentClaimState
      /** Pass points actually granted after the weekly cap. */
      passPointsGranted: number
      /** Contest points earned for the caller to add to the standing. */
      contestPointsGranted: number
    }
  | { ok: false; code: "already_claimed" | "not_complete" | "invalid_assignment"; message: string }

/**
 * Claims one Assignment. Granted once per week per id; Pass points are `min(remainingCap, passPoints)`
 * and go through `addPassPoints`, so the weekly total never exceeds the cap in any claim order.
 */
export function claimAssignment(
  state: AssignmentClaimState,
  assignment: Assignment,
  progress: number,
  weekIndex: number,
): AssignmentClaimResult {
  if (!assignment || !assignment.templateId) return { ok: false, code: "invalid_assignment", message: "That Assignment does not exist." }
  const sameWeek = state.weekIndex === weekIndex
  const claimed = sameWeek ? (state.claimedAssignmentIds ?? []) : []
  const granted = sameWeek ? (state.assignmentPassPointsGrantedThisWeek ?? 0) : 0
  if (claimed.includes(assignment.templateId)) return { ok: false, code: "already_claimed", message: "That Assignment was already claimed." }
  if (!(progress >= assignment.target)) return { ok: false, code: "not_complete", message: "That Assignment is not complete yet." }
  const remaining = Math.max(0, CONTEST.weeklyPassPointCap - granted)
  const passPointsGranted = Math.min(remaining, Math.max(0, Math.floor(assignment.passPoints)))
  return {
    ok: true,
    state: {
      pass: addPassPoints(state.pass, passPointsGranted),
      weekIndex,
      claimedAssignmentIds: [...claimed, assignment.templateId],
      assignmentPassPointsGrantedThisWeek: granted + passPointsGranted,
    },
    passPointsGranted,
    contestPointsGranted: assignment.contestPoints,
  }
}
