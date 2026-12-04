import { randomUUID } from "node:crypto"
import { BUILDING_BY_ID } from "../game/config"
import {
  claimTrackReward,
  DESIGN_CHALLENGE,
  emptyPlayerState,
  grantedRewardBuildings,
  isChallengeActive,
  isChallengeError,
  LEAGUES,
  leagueReward,
  nextLeague,
  OBJECTIVE_POOL,
  rankParticipants,
  recordObjectiveProgress,
  REWARD_TRACK,
  scheduleChallenge,
  settleLeague,
  unlockedBlueprintDesigns,
  type ChallengePlayerState,
  type DesignChallenge,
  type LeagueId,
  type ObjectiveDef,
  type ObjectiveMetric,
  type TrackReward,
} from "../game/designChallenges"
import { simulate } from "../game/engine"
import type { CityState } from "../game/types"
import { ERROR_CODES, type ErrorCode } from "../shared/errorCodes"
import { writeAudit } from "./audit"
import { loadCity } from "./cities"
import { docGet, docSet, getRedis, tableAll, type RedisLike, type TxLike } from "./db"
import { addDesignClaim, listDesignClaims } from "./designClaims"
import { checkReplay, IdempotencyMismatchError, recordApplied } from "./idempotency"

/**
 * Design_Challenge orchestration (Req 14), Redis port.
 * Challenges:  `doc:design_challenge:{id}` -> {id, startsAt, endsAt, objectives, settled}
 * Accounts:    `doc:dc_account:{accountId}` -> {league, designCurrency}
 * Progress:    `doc:dc_progress:{challengeId}:{accountId}` -> {objectives}
 * Claims:      `doc:designclaims:{accountId}` (see designClaims.ts)
 */

export interface ObjectiveView extends ObjectiveDef {
  progress: number
  completed: boolean
}

export interface DesignChallengeView {
  id: string
  startsAt: number
  endsAt: number
  objectives: ObjectiveView[]
}

export interface DesignChallengeBody {
  challenge: DesignChallengeView
  designCurrency: number
  league: LeagueId
  leagues: { id: LeagueId; name: string; rewardDesignCurrency: number }[]
  track: (TrackReward & { claimed: boolean })[]
  unlockedDesigns: string[]
  serverTime: number
}

export type DesignChallengeOutcome =
  | { ok: true; replayed: boolean; body: DesignChallengeBody }
  | { ok: false; error: ErrorCode; fields?: Record<string, string> }

const fail = (error: ErrorCode, fields?: Record<string, string>): DesignChallengeOutcome => ({
  ok: false,
  error,
  ...(fields ? { fields } : {}),
})

interface ChallengeDoc extends DesignChallenge {
  settled: boolean
}

interface AccountDoc {
  league: LeagueId
  designCurrency: number
}

interface ProgressDoc {
  objectives: Record<string, { progress: number; baseline: number; completedAt?: number }>
}

const CHALLENGES_TABLE = "design_challenge"
const ACCOUNTS_TABLE = "dc_account"
const PROGRESS_TABLE = "dc_progress"

async function allChallenges(r: RedisLike = getRedis()): Promise<ChallengeDoc[]> {
  return tableAll<ChallengeDoc>(CHALLENGES_TABLE, r)
}

/** Settles every ended, unsettled challenge: Leagues move by exact top/bottom 20 percent. */
async function settleEnded(now: number): Promise<void> {
  const r = getRedis()
  const ended = (await allChallenges(r))
    .filter((c) => !c.settled && c.endsAt <= now)
    .sort((a, b) => a.endsAt - b.endsAt)
  for (const challenge of ended) {
    const progressDocs = (await tableAll<ProgressDoc>(PROGRESS_TABLE, r))
    // Progress docs are keyed `${challengeId}:${accountId}`; filter by prefix.
    const scores = new Map<string, number>()
    const { tableAll: allDocs } = await import("./db")
    void allDocs
    // tableAll returns values only; ids are embedded in doc keys — store accountId inside progress docs instead.
    for (const p of progressDocs) {
      const pid = (p as ProgressDoc & { _key?: string })._key
      void pid
    }
    // Fallback: progress docs carry accountId/challengeId fields (see syncProgress writes).
    const rows = await tableAll<ProgressDoc & { challengeId: string; accountId: string; granted: number }>(PROGRESS_TABLE, r)
    const participants = rows
      .filter((p) => p.challengeId === challenge.id)
      .map((p) => ({ accountId: p.accountId, score: p.granted }))
      .filter((p) => p.score > 0)
    const accountIds = participants.map((p) => p.accountId)
    const leagueOf = new Map<string, LeagueId>()
    for (const id of accountIds) {
      const acc = await docGet<AccountDoc>(ACCOUNTS_TABLE, id, r)
      if (acc) leagueOf.set(id, acc.league)
    }
    for (const league of LEAGUES) {
      const group = participants.filter((p) => leagueOf.get(p.accountId) === league.id).map((p) => ({ accountId: p.accountId, score: p.score }))
      if (!group.length) continue
      const result = settleLeague(group)
      const promoted = new Set(result.promoted)
      const demoted = new Set(result.demoted)
      for (const member of group) {
        const outcome = promoted.has(member.accountId) ? "promoted" : demoted.has(member.accountId) ? "demoted" : "stay"
        const next = nextLeague(league.id, outcome)
        const acc = (await docGet<AccountDoc>(ACCOUNTS_TABLE, member.accountId, r)) ?? { league: league.id, designCurrency: 0 }
        acc.league = next
        acc.designCurrency += leagueReward(league.id)
        await docSet(ACCOUNTS_TABLE, member.accountId, acc, r)
      }
    }
    challenge.settled = true
    await docSet(CHALLENGES_TABLE, challenge.id, challenge, r)
    await writeAudit(r, null, "design_challenge_settled", { challengeId: challenge.id, participants: participants.length }, now)
  }
}

/** Returns the active challenge, scheduling this window's challenge when none exists. */
async function ensureActive(now: number): Promise<DesignChallenge> {
  const r = getRedis()
  await settleEnded(now)
  const active = (await allChallenges(r))
    .filter((c) => c.startsAt <= now && c.endsAt > now)
    .sort((a, b) => b.startsAt - a.startsAt)[0]
  if (active) {
    return { id: active.id, startsAt: active.startsAt, endsAt: active.endsAt, objectives: active.objectives }
  }
  const startsAt = Math.floor(now / DESIGN_CHALLENGE.durationMs) * DESIGN_CHALLENGE.durationMs
  const scheduled = scheduleChallenge(randomUUID(), startsAt)
  const doc: ChallengeDoc = { ...scheduled, settled: false }
  await docSet(CHALLENGES_TABLE, scheduled.id, doc, r)
  return scheduled
}

async function lockAccount(accountId: string): Promise<{ league: LeagueId; state: ChallengePlayerState }> {
  const r = getRedis()
  const claims = await listDesignClaims(accountId, r)
  const acc = (await docGet<AccountDoc>(ACCOUNTS_TABLE, accountId, r)) ?? { league: "bronze" as LeagueId, designCurrency: 0 }
  await docSet(ACCOUNTS_TABLE, accountId, acc, r)
  return {
    league: acc.league,
    state: {
      ...emptyPlayerState(),
      designCurrency: acc.designCurrency,
      claimedRewards: claims.map((c) => c.rewardId),
    },
  }
}

/** Current value of a metric from the City; counters are measured against a per-challenge baseline. */
function metricValue(city: CityState, metric: ObjectiveMetric): { value: number; counter: boolean } {
  const defs = city.buildings.map((b) => BUILDING_BY_ID.get(b.type))
  const count = (cat: string) => defs.filter((d) => d?.category === cat).length
  switch (metric) {
    case "buildings_placed":
      return { value: Math.floor(city.achievements["ach_builder"]?.metric ?? city.buildings.length), counter: true }
    case "roads_laid":
      return { value: Math.floor(city.achievements["ach_roads"]?.metric ?? count("road")), counter: true }
    case "items_crafted":
      return { value: Math.floor(city.achievements["ach_crafter"]?.metric ?? 0), counter: true }
    case "decor_placed":
      return { value: count("park"), counter: true }
    case "services_built":
      return { value: count("service"), counter: true }
    case "upgrades_done":
      return { value: city.buildings.reduce((n, b) => n + Math.max(0, (b.level ?? 1) - 1), 0), counter: true }
    case "population_reached":
      return { value: Math.floor(city.population), counter: false }
    case "happiness_reached":
      return { value: Math.floor(simulate(city).happiness), counter: false }
  }
}

/** Reads progress docs, then applies the City's current metrics (monotonic, one-time grants). */
async function syncProgress(
  accountId: string,
  challenge: DesignChallenge,
  city: CityState,
  state: ChallengePlayerState,
  now: number,
): Promise<ChallengePlayerState> {
  const r = getRedis()
  const key = `${challenge.id}:${accountId}`
  const stored = (await docGet<ProgressDoc & { accountId: string; challengeId: string; granted: number }>(PROGRESS_TABLE, key, r))
  let next: ChallengePlayerState = {
    ...state,
    objectives: Object.fromEntries(
      Object.entries(stored?.objectives ?? {}).map(([id, o]) => [
        id,
        o.completedAt !== undefined ? { progress: o.progress, completedAt: o.completedAt } : { progress: o.progress },
      ]),
    ),
  }
  let grantedTotal = stored?.granted ?? 0
  for (const def of challenge.objectives) {
    const { value, counter } = metricValue(city, def.metric)
    const prior = stored?.objectives[def.id]
    const baseline = prior ? prior.baseline : counter ? value : 0
    if (prior?.completedAt !== undefined) continue
    const result = recordObjectiveProgress(challenge, next, def.id, value - baseline, now)
    if (isChallengeError(result)) continue
    next = result.state
    const entry = next.objectives[def.id]
    const objectives = { ...(stored?.objectives ?? {}), [def.id]: { progress: entry.progress, baseline, completedAt: entry.completedAt } }
    grantedTotal += result.granted
    await docSet(PROGRESS_TABLE, key, { objectives, accountId, challengeId: challenge.id, granted: grantedTotal } satisfies ProgressDoc & { accountId: string; challengeId: string; granted: number }, r)
    if (result.granted > 0) {
      const acc = (await docGet<AccountDoc>(ACCOUNTS_TABLE, accountId, r)) ?? { league: "bronze" as LeagueId, designCurrency: 0 }
      acc.designCurrency += result.granted
      await docSet(ACCOUNTS_TABLE, accountId, acc, r)
      await writeAudit(r, accountId, "design_objective_completed", { challengeId: challenge.id, objectiveId: def.id, granted: result.granted }, now)
    }
    if (stored) stored.objectives = objectives
  }
  return next
}

function buildBody(
  challenge: DesignChallenge,
  state: ChallengePlayerState,
  league: LeagueId,
  now: number,
): DesignChallengeBody {
  return {
    challenge: {
      id: challenge.id,
      startsAt: challenge.startsAt,
      endsAt: challenge.endsAt,
      objectives: challenge.objectives.map((o) => {
        const p = state.objectives[o.id]
        return { ...o, progress: p?.progress ?? 0, completed: p?.completedAt !== undefined }
      }),
    },
    designCurrency: state.designCurrency,
    league,
    leagues: LEAGUES.map((l) => ({ ...l })),
    track: REWARD_TRACK.map((r) => ({ ...r, claimed: state.claimedRewards.includes(r.id) })),
    unlockedDesigns: unlockedBlueprintDesigns(state.claimedRewards),
    serverTime: now,
  }
}

/** The current Design_Challenge with the Account's progress, currency, League and track (Req 14.1, 14.2). */
export async function getDesignChallenge(accountId: string, clock: () => number = Date.now): Promise<DesignChallengeOutcome> {
  const loaded = await loadCity(accountId)
  if (!loaded.ok) return fail(loaded.error)
  const now = clock()
  const challenge = await ensureActive(now)
  const { state: locked, league } = await lockAccount(accountId)
  const synced = await syncProgress(accountId, challenge, loaded.city.state, locked, now)
  const account = await lockAccount(accountId)
  return { ok: true, replayed: false, body: buildBody(challenge, { ...synced, designCurrency: account.state.designCurrency }, account.league, now) }
}

export interface ClaimRewardInput {
  accountId: string
  rewardId: string
  idempotencyKey: string
  requestHash: string
  clock?: () => number
}

/** Claims a reward-track entry: deducts exactly its cost and records the claim, or changes nothing (Req 14.6, 14.9). */
export async function claimChallengeReward(input: ClaimRewardInput): Promise<DesignChallengeOutcome> {
  const clock = input.clock ?? Date.now
  const r = getRedis()
  const loaded = await loadCity(input.accountId, { redis: r })
  if (!loaded.ok) return fail(loaded.error)
  const { state: first, league } = await lockAccount(input.accountId)
  let replay
  try {
    replay = await checkReplay(input.accountId, input.idempotencyKey, input.requestHash, r)
  } catch (e) {
    if (e instanceof IdempotencyMismatchError) return fail(ERROR_CODES.invalidRequest, { idempotencyKey: "key_reused_with_different_content" })
    throw e
  }
  if (replay) return { ok: true, replayed: true, body: replay.result as DesignChallengeBody }

  const now = clock()
  const challenge = await ensureActive(now)
  const synced = await syncProgress(input.accountId, challenge, loaded.city.state, first, now)
  const fresh = await lockAccount(input.accountId)
  const state: ChallengePlayerState = { ...synced, designCurrency: fresh.state.designCurrency, claimedRewards: fresh.state.claimedRewards }

  const claimed = claimTrackReward(state, input.rewardId)
  if (isChallengeError(claimed)) {
    if (claimed.code === "unknown_reward") return fail(ERROR_CODES.notFound, { rewardId: "unknown_reward" })
    if (claimed.code === "already_claimed") return fail(ERROR_CODES.invalidRequest, { rewardId: "already_claimed" })
    return fail(ERROR_CODES.insufficientFunds, { designCurrency: String(claimed.code === "insufficient_currency" ? claimed.missing : 0) })
  }
  // designClaims.addDesignClaim is idempotent per rewardId.
  const before = await listDesignClaims(input.accountId, r)
  if (before.some((c) => c.rewardId === input.rewardId)) return fail(ERROR_CODES.invalidRequest, { rewardId: "already_claimed" })
  await addDesignClaim(input.accountId, input.rewardId, now, r)
  const acc = (await docGet<AccountDoc>(ACCOUNTS_TABLE, input.accountId, r)) ?? { league: "bronze" as LeagueId, designCurrency: 0 }
  acc.designCurrency -= claimed.reward.cost
  await docSet(ACCOUNTS_TABLE, input.accountId, acc, r)
  await writeAudit(r, input.accountId, "design_reward_claimed", { rewardId: input.rewardId, cost: claimed.reward.cost }, now)
  const body = buildBody(challenge, claimed.state, fresh.league, now)
  await recordApplied(input.accountId, input.idempotencyKey, input.requestHash, body, r)
  return { ok: true, replayed: false, body }
}

export { grantedRewardBuildings, isChallengeActive }
export type { TxLike }
