/**
 * Pure City_Wars rules (Req 30.1-30.10).
 *
 * A round pits two Clubs against each other for a fixed window. Qualifying
 * Actions add points to the acting member's score and to the Club's score in
 * the same step, so the Club score equals the sum of its member scores at all
 * times (30.10). The server (lib/server/cityWars.ts) applies the same rules to
 * database rows; Properties 27 and 28 exercise these functions directly.
 */

export const CITY_WARS_CONFIG = {
  /** Matched Clubs' member counts differ by at most this many (30.1). */
  maxMemberDifference: 5,
  roundDurationMs: 24 * 3_600_000,
  /** Matchmaking runs once per window of this length (Server_Time aligned). */
  matchmakingPeriodMs: 3_600_000,
  participationReward: 200,
  winnerReward: 500,
  /** Retries after the first failed grant (30.8). */
  maxRetries: 3,
  retryIntervalMs: 10_000,
} as const

/** Points per qualifying Action kind. Kinds not listed do not qualify (30.3). */
export const CITY_WARS_POINTS: Readonly<Record<string, number>> = {
  placeBuilding: 10,
  upgradeBuilding: 15,
  expandPlot: 25,
  startProductionJob: 5,
  startFactoryJob: 8,
  startCraftJob: 8,
  collectBuildingOutput: 3,
}

export function pointsFor(actionKind: string): number {
  return Object.prototype.hasOwnProperty.call(CITY_WARS_POINTS, actionKind) ? CITY_WARS_POINTS[actionKind] : 0
}

// ---------------------------------------------------------------------------
// Matchmaking (30.1, 30.2)
// ---------------------------------------------------------------------------
export interface EligibleClub {
  readonly id: string
  readonly memberCount: number
}
export interface MatchmakingResult {
  readonly pairs: readonly (readonly [string, string])[]
  /** Clubs left without a round; they stay eligible for the next run. */
  readonly unmatched: readonly string[]
}

/**
 * Pairs each Club with at most one other whose member count differs by at most
 * `maxMemberDifference`. Deterministic: Clubs are visited in (memberCount, id)
 * order and take the closest unpaired partner (ties by id). Each Club appears
 * in at most one pair, and no two unmatched Clubs are within range of each other.
 */
export function matchClubs(
  clubs: readonly EligibleClub[],
  maxDiff: number = CITY_WARS_CONFIG.maxMemberDifference,
): MatchmakingResult {
  const seen = new Set<string>()
  const sorted = clubs
    .filter((c) => (seen.has(c.id) ? false : (seen.add(c.id), true)))
    .sort((a, b) => a.memberCount - b.memberCount || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  const taken = new Set<string>()
  const pairs: [string, string][] = []
  for (const c of sorted) {
    if (taken.has(c.id)) continue
    let best: EligibleClub | null = null
    for (const o of sorted) {
      if (o.id === c.id || taken.has(o.id)) continue
      const d = Math.abs(o.memberCount - c.memberCount)
      if (d > maxDiff) continue
      if (best === null || d < Math.abs(best.memberCount - c.memberCount)) best = o
    }
    if (best) {
      taken.add(c.id)
      taken.add(best.id)
      pairs.push([c.id, best.id])
    }
  }
  return { pairs, unmatched: sorted.filter((c) => !taken.has(c.id)).map((c) => c.id) }
}

// ---------------------------------------------------------------------------
// Round state and scoring (30.3, 30.4, 30.10)
// ---------------------------------------------------------------------------
export interface WarRound {
  readonly clubA: string
  readonly clubB: string
  readonly startsAt: number
  readonly endsAt: number
  readonly settled: boolean
  readonly clubScores: Readonly<Record<string, number>>
  /** Per member: the Club they scored for and their points. */
  readonly memberScores: Readonly<Record<string, { readonly clubId: string; readonly points: number }>>
  /** Reward keys ("participation:<accountId>", "winner:<accountId>") already granted. */
  readonly granted: readonly string[]
}

export function newRound(clubA: string, clubB: string, startsAt: number): WarRound {
  return {
    clubA,
    clubB,
    startsAt,
    endsAt: startsAt + CITY_WARS_CONFIG.roundDurationMs,
    settled: false,
    clubScores: { [clubA]: 0, [clubB]: 0 },
    memberScores: {},
    granted: [],
  }
}

export const isRoundActive = (r: WarRound, now: number): boolean => !r.settled && now >= r.startsAt && now < r.endsAt

/** Sum of the member scores recorded for a Club. */
export function sumMemberScores(r: WarRound, clubId: string): number {
  let s = 0
  for (const m of Object.values(r.memberScores)) if (m.clubId === clubId) s += m.points
  return s
}

/**
 * Applies one Action by a member of `clubId`. Outside the active window, for
 * non-qualifying kinds, or for a Club not in the round, the round is returned
 * unchanged (same reference).
 */
export function applyAction(r: WarRound, accountId: string, clubId: string, actionKind: string, now: number): WarRound {
  const pts = pointsFor(actionKind)
  if (pts <= 0 || !isRoundActive(r, now)) return r
  if (clubId !== r.clubA && clubId !== r.clubB) return r
  const prev = r.memberScores[accountId]
  if (prev && prev.clubId !== clubId) return r
  return {
    ...r,
    clubScores: { ...r.clubScores, [clubId]: (r.clubScores[clubId] ?? 0) + pts },
    memberScores: { ...r.memberScores, [accountId]: { clubId, points: (prev?.points ?? 0) + pts } },
  }
}

// ---------------------------------------------------------------------------
// Result and rewards (30.5-30.9)
// ---------------------------------------------------------------------------
export type RoundOutcome = { readonly kind: "win"; readonly winner: string; readonly loser: string } | { readonly kind: "tie" }

/** Higher Club score wins; equal scores tie (30.5). */
export function decideOutcome(r: Pick<WarRound, "clubA" | "clubB" | "clubScores">): RoundOutcome {
  const a = r.clubScores[r.clubA] ?? 0
  const b = r.clubScores[r.clubB] ?? 0
  if (a === b) return { kind: "tie" }
  return a > b ? { kind: "win", winner: r.clubA, loser: r.clubB } : { kind: "win", winner: r.clubB, loser: r.clubA }
}

export type RewardType = "participation" | "winner"
export interface RewardGrant {
  readonly accountId: string
  readonly type: RewardType
  readonly simoleons: number
}
export const rewardKey = (type: RewardType, accountId: string): string => `${type}:${accountId}`

/**
 * Rewards still owed for a finished round: one participation reward per member
 * with a score above zero, plus one winner reward per such member of the
 * winning Club; none for a tie (30.6, 30.7). Keys in `granted` are skipped, so
 * repeated planning never yields a type twice for a member (30.9).
 */
export function planRewards(
  r: Pick<WarRound, "clubA" | "clubB" | "clubScores" | "memberScores">,
  granted: readonly string[] = [],
): RewardGrant[] {
  const done = new Set(granted)
  const outcome = decideOutcome(r)
  const out: RewardGrant[] = []
  for (const accountId of Object.keys(r.memberScores).sort()) {
    const m = r.memberScores[accountId]
    if (!(m.points > 0)) continue
    if (!done.has(rewardKey("participation", accountId))) {
      out.push({ accountId, type: "participation", simoleons: CITY_WARS_CONFIG.participationReward })
    }
    if (outcome.kind === "win" && outcome.winner === m.clubId && !done.has(rewardKey("winner", accountId))) {
      out.push({ accountId, type: "winner", simoleons: CITY_WARS_CONFIG.winnerReward })
    }
  }
  return out
}

/**
 * Round-end processing: settles a round whose end time has passed and records
 * the owed rewards as granted. Processing again, at any time, grants nothing
 * more (30.9). A round not yet ended is returned unchanged.
 */
export function processRoundEnd(r: WarRound, now: number): { round: WarRound; grants: RewardGrant[] } {
  if (now < r.endsAt) return { round: r, grants: [] }
  const grants = planRewards(r, r.granted)
  const round: WarRound = r.settled && grants.length === 0
    ? r
    : { ...r, settled: true, granted: [...r.granted, ...grants.map((g) => rewardKey(g.type, g.accountId))] }
  return { round, grants }
}

/** Retry state after a failed grant (30.8). `attempts` counts failures so far. */
export function nextRetry(
  attempts: number,
  now: number,
): { status: "pending"; attempts: number; nextAttemptAt: number } | { status: "failed"; attempts: number } {
  const failures = attempts + 1
  // First attempt plus `maxRetries` retries.
  if (failures > CITY_WARS_CONFIG.maxRetries) return { status: "failed", attempts: failures }
  return { status: "pending", attempts: failures, nextAttemptAt: now + CITY_WARS_CONFIG.retryIntervalMs }
}
