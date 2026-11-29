/**
 * Pure City_Wars rules (Req 30.1-30.10).
 *
 * A round pits two Clubs against each other for a fixed window. Qualifying
 * Actions add points to the acting member's score and to the Club's score in
 * the same step, so the Club score equals the sum of its member scores at all
 * times (30.10). The server (lib/server/cityWars.ts) applies the same rules to
 * database rows; Properties 27 and 28 exercise these functions directly.
 */

import type { CityState } from "./types"

export { CITY_WARS_CONFIG, ATTACK_ACTIONS, DISASTER_CARDS } from "./tuning"
export type { CombatCost, AttackActionDef, DisasterCardDef } from "./tuning"
import { CITY_WARS_CONFIG, ATTACK_ACTIONS, DISASTER_CARDS } from "./tuning"

const own = (o: object, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k)

/**
 * Points per combat Action kind (Attack_Action, defence action, Disaster_Card
 * ids). Every other kind, including building, upgrade and production Actions,
 * scores 0 (7.2, 7.3).
 */
export const CITY_WARS_POINTS: Readonly<Record<string, number>> = Object.freeze({
  ...Object.fromEntries(Object.values(ATTACK_ACTIONS).map((a) => [a.id, a.points])),
  ...Object.fromEntries(Object.values(DISASTER_CARDS).map((c) => [c.id, c.points])),
})

export function pointsFor(actionKind: string): number {
  return own(CITY_WARS_POINTS, actionKind) ? CITY_WARS_POINTS[actionKind] : 0
}

// ---------------------------------------------------------------------------
// Combat rules (7.4, 7.5, 7.8, 7.9, 7.10, 8.2, 8.5). Pure and deterministic.
// ---------------------------------------------------------------------------
export type CombatError =
  | "unknown_action"
  | "unknown_card"
  | "cooldown"
  | "unaffordable"
  | "no_target"
  | "not_owned"
  | "not_damaged"
  | "invalid_state"

export type CombatResult<T> = ({ readonly ok: true } & T) | { readonly ok: false; readonly error: CombatError }

/** Remaining cooldown in ms (0 when ready). `lastUsedAt` undefined means never used. */
export function cooldownRemaining(actionId: string, lastUsedAt: number | undefined, now: number): number {
  const def = own(ATTACK_ACTIONS, actionId) ? ATTACK_ACTIONS[actionId] : undefined
  if (!def || lastUsedAt === undefined) return 0
  return Math.max(0, lastUsedAt + def.cooldownMs - now)
}

/** Deducts an action's cost from the actor City (7.4). Does not check cooldown. */
export function chargeAttackCost(actor: CityState, actionId: string): CombatResult<{ state: CityState }> {
  if (!own(ATTACK_ACTIONS, actionId)) return { ok: false, error: "unknown_action" }
  const { cost } = ATTACK_ACTIONS[actionId]
  const s = cost.simoleons ?? 0
  const c = cost.cityCash ?? 0
  if (actor.simoleons < s || (actor.cityCash ?? 0) < c) return { ok: false, error: "unaffordable" }
  return { ok: true, state: { ...actor, simoleons: actor.simoleons - s, cityCash: (actor.cityCash ?? 0) - c } }
}

/** Points an incoming attack is worth after the target's defence (7.8). */
export function pointsAfterDefence(points: number, defenceActive: boolean): number {
  if (!defenceActive) return points
  return Math.floor((points * (100 - CITY_WARS_CONFIG.defenceReductionPercent)) / 100)
}

function hashSeed(seed: string | number): number {
  const s = String(seed)
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function rngFor(seed: string | number): () => number {
  let a = hashSeed(seed)
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export interface AttackOutcome {
  /** Target City after damage. */
  readonly state: CityState
  /** Points added to the actor's Club score, after defence reduction. */
  readonly points: number
  /** Ids of the damaged buildings, in hit order. */
  readonly damaged: readonly string[]
}

/**
 * Applies an "attack" Attack_Action to the target City. Deterministic in
 * (target state, action, seed): victims are chosen by a seeded shuffle of the
 * target's non-road buildings sorted by id. Defence actions are not applied
 * here (they have no target damage); use `defenceEndsAt`.
 */
export function applyAttackAction(
  target: CityState,
  actionId: string,
  seed: string | number,
  defenceActive = false,
): CombatResult<AttackOutcome> {
  if (!own(ATTACK_ACTIONS, actionId)) return { ok: false, error: "unknown_action" }
  const def = ATTACK_ACTIONS[actionId]
  if (def.kind !== "attack") return { ok: false, error: "invalid_state" }
  const pool = target.buildings
    .filter((b) => b.type !== "road" && b.status === "active")
    .map((b) => b.id)
    .sort()
  if (pool.length === 0) return { ok: false, error: "no_target" }
  const rand = rngFor(seed)
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[pool[i], pool[j]] = [pool[j], pool[i]]
  }
  const damaged = pool.slice(0, Math.min(def.hits, pool.length))
  const map: Record<string, number> = { ...(target.damagedBuildings ?? {}) }
  for (const id of damaged) map[id] = Math.min(CITY_WARS_CONFIG.maxBuildingDamage, (map[id] ?? 0) + def.damage)
  return {
    ok: true,
    state: { ...target, damagedBuildings: map },
    points: pointsAfterDefence(def.points, defenceActive),
    damaged,
  }
}

/** When a defence action used at `now` stops protecting; undefined for non-defence ids. */
export function defenceEndsAt(actionId: string, now: number): number | undefined {
  if (!own(ATTACK_ACTIONS, actionId)) return undefined
  const def = ATTACK_ACTIONS[actionId]
  return def.kind === "defence" ? now + def.durationMs : undefined
}

export const isDefenceActive = (endsAt: number | undefined, now: number): boolean => endsAt !== undefined && now < endsAt

/** Simoleons to repair `damage` points on one building (7.9). */
export function repairCost(damage: number): number {
  return Math.max(0, Math.ceil(damage)) * CITY_WARS_CONFIG.repairCostPerDamagePoint
}

/** Repairs one damaged building for its cost. */
export function repairBuilding(city: CityState, buildingId: string): CombatResult<{ state: CityState; cost: number }> {
  const damage = city.damagedBuildings?.[buildingId]
  if (!damage || damage <= 0) return { ok: false, error: "not_damaged" }
  const cost = repairCost(damage)
  if (city.simoleons < cost) return { ok: false, error: "unaffordable" }
  const { [buildingId]: _removed, ...rest } = city.damagedBuildings ?? {}
  return { ok: true, cost, state: { ...city, simoleons: city.simoleons - cost, damagedBuildings: rest } }
}

export interface DisasterEffect {
  readonly cardId: string
  readonly startedAt: number
  readonly endsAt: number
  readonly productionMultiplier: number
  readonly incomeMultiplier: number
}

/**
 * Plays a Disaster_Card owned `owned` times: the caller consumes one copy on
 * success (8.2, 8.3). The effect lasts the card's duration from `now`.
 */
export function applyDisasterCard(cardId: string, owned: number, now: number): CombatResult<{ effect: DisasterEffect; points: number; remaining: number }> {
  if (!own(DISASTER_CARDS, cardId)) return { ok: false, error: "unknown_card" }
  if (!(owned >= 1)) return { ok: false, error: "not_owned" }
  const c = DISASTER_CARDS[cardId]
  return {
    ok: true,
    points: c.points,
    remaining: owned - 1,
    effect: { cardId, startedAt: now, endsAt: now + c.durationMs, productionMultiplier: c.productionMultiplier, incomeMultiplier: c.incomeMultiplier },
  }
}

/** Combined multipliers from effects active at `now`; 1/1 once all have ended (8.5). */
export function activeDisasterMultipliers(effects: readonly DisasterEffect[], now: number): { production: number; income: number } {
  let production = 1
  let income = 1
  for (const e of effects) {
    if (now >= e.startedAt && now < e.endsAt) {
      production *= e.productionMultiplier
      income *= e.incomeMultiplier
    }
  }
  return { production, income }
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
  /** Start of the attack phase: `startsAt + preparationMs`. Scoring runs in [attackStartsAt, endsAt). */
  readonly attackStartsAt: number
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
    attackStartsAt: startsAt + CITY_WARS_CONFIG.preparationMs,
    endsAt: startsAt + CITY_WARS_CONFIG.roundDurationMs,
    settled: false,
    clubScores: { [clubA]: 0, [clubB]: 0 },
    memberScores: {},
    granted: [],
  }
}

/** True while the attack phase runs: the only window in which Actions score. */
export const isRoundActive = (r: WarRound, now: number): boolean => !r.settled && now >= r.attackStartsAt && now < r.endsAt

/** True during the preparation phase: matched but not yet attackable. */
export const isRoundPreparing = (r: WarRound, now: number): boolean => !r.settled && now >= r.startsAt && now < r.attackStartsAt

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

export type RewardType = "participation" | "winner" | "monster"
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

// ---------------------------------------------------------------------------
// Monster_Trouble (9.1-9.5, 9.7). Pure and deterministic.
// ---------------------------------------------------------------------------
export type MonsterStatus = "alive" | "defeated" | "undefeated"

export interface MonsterState {
  readonly maxHealth: number
  readonly health: number
  readonly status: MonsterStatus
  /** Damage dealt per Account (full action damage, even when it overkills). */
  readonly contributions: Readonly<Record<string, number>>
}

/** The one monster of a round, at full configured health (9.1). */
export function spawnMonster(maxHealth: number = CITY_WARS_CONFIG.monsterHealth): MonsterState {
  return { maxHealth, health: maxHealth, status: "alive", contributions: {} }
}

/** Damage a defence action deals to the monster; 0 for attacks and unknown ids. */
export function monsterDamageOf(actionId: string): number {
  if (!own(ATTACK_ACTIONS, actionId)) return 0
  const def = ATTACK_ACTIONS[actionId]
  return def.kind === "defence" ? (def.monsterDamage ?? 0) : 0
}

/**
 * Applies `damage` by `accountId` (9.2). Health drops by `damage` and floors at
 * 0; the contribution grows by `damage`. Reaching 0 marks the monster defeated.
 * A monster that is not alive, or non-positive damage, returns the same state.
 */
export function applyMonsterDamage(m: MonsterState, accountId: string, damage: number): MonsterState {
  if (m.status !== "alive" || !(damage > 0)) return m
  const dealt = Math.floor(damage)
  if (dealt <= 0) return m
  const health = Math.max(0, m.health - dealt)
  return {
    ...m,
    health,
    status: health === 0 ? "defeated" : "alive",
    contributions: { ...m.contributions, [accountId]: (m.contributions[accountId] ?? 0) + dealt },
  }
}

/** Round close: an alive monster becomes undefeated (9.5). Other states are unchanged. */
export function closeMonsterRound(m: MonsterState): MonsterState {
  return m.status === "alive" ? { ...m, status: "undefeated" } : m
}

/**
 * Victory rewards when the monster is defeated (9.4): each contributor receives
 * floor(pool * share of total damage). Nothing unless the monster is defeated,
 * so an undefeated monster yields no victory reward (9.5). Sorted by account id.
 */
export function planMonsterRewards(
  m: Pick<MonsterState, "status" | "contributions">,
  pool: number = CITY_WARS_CONFIG.monsterVictoryPool,
): { accountId: string; simoleons: number }[] {
  if (m.status !== "defeated") return []
  const ids = Object.keys(m.contributions).sort()
  const total = ids.reduce((s, id) => s + m.contributions[id], 0)
  if (!(total > 0)) return []
  return ids
    .map((accountId) => ({ accountId, simoleons: Math.floor((pool * m.contributions[accountId]) / total) }))
    .filter((r) => r.simoleons > 0)
}

/** Number of strikes due since `lastAttackAt`, capped per sweep (9.3). */
export function monsterStrikesDue(lastAttackAt: number, now: number): number {
  const due = Math.floor((now - lastAttackAt) / CITY_WARS_CONFIG.monsterAttackIntervalMs)
  return Math.max(0, Math.min(due, CITY_WARS_CONFIG.monsterMaxStrikesPerSweep))
}

/** Picks one participating City uniformly at random, deterministic in (seed, ids). */
export function pickMonsterTarget<T extends string>(participants: readonly T[], seed: string | number): T | undefined {
  if (participants.length === 0) return undefined
  const sorted = [...participants].sort()
  return sorted[Math.floor(rngFor(seed)() * sorted.length)]
}

/** The monster's damage effect on one City: one random active non-road building gains damage. */
export function applyMonsterStrike(target: CityState, seed: string | number): CombatResult<{ state: CityState; damaged: string }> {
  const pool = target.buildings
    .filter((b) => b.type !== "road" && b.status === "active")
    .map((b) => b.id)
    .sort()
  if (pool.length === 0) return { ok: false, error: "no_target" }
  const id = pool[Math.floor(rngFor(seed)() * pool.length)]
  const map: Record<string, number> = { ...(target.damagedBuildings ?? {}) }
  map[id] = Math.min(CITY_WARS_CONFIG.maxBuildingDamage, (map[id] ?? 0) + CITY_WARS_CONFIG.monsterStrikeDamage)
  return { ok: true, state: { ...target, damagedBuildings: map }, damaged: id }
}

/** Why a Club may not enter matchmaking (6.5, 6.6). */
export type MatchmakingRejection = "too_few_members" | "already_in_round" | "cooldown"

/** Eligibility gate for a matchmaking request: the member minimum and one active round per Club. */
export function matchmakingEligibility(
  memberCount: number,
  inActiveRound: boolean,
  inCooldown = false,
  minMembers: number = CITY_WARS_CONFIG.minMembers,
): { ok: true } | { ok: false; reason: MatchmakingRejection } {
  if (inActiveRound) return { ok: false, reason: "already_in_round" }
  if (inCooldown) return { ok: false, reason: "cooldown" }
  if (memberCount < minMembers) return { ok: false, reason: "too_few_members" }
  return { ok: true }
}
