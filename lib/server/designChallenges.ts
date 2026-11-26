import { randomUUID } from "node:crypto"
import type { PoolClient } from "pg"
import { BUILDING_BY_ID } from "../game/config"
import {
  claimTrackReward,
  DESIGN_CHALLENGE,
  emptyPlayerState,
  isChallengeError,
  leagueReward,
  LEAGUES,
  nextLeague,
  OBJECTIVE_POOL,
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
import { withTransaction } from "./db"
import { checkReplay, IdempotencyMismatchError, recordApplied } from "./idempotency"

/**
 * Design_Challenge orchestration (Req 14). Challenges run on fixed weekly
 * windows. Rows are created lazily; when a challenge has ended, its League
 * results are settled in the same transaction as the request that noticed it
 * (Req 14.8). The per-Account `design_challenge_accounts` row is the lock that
 * serializes progress grants and reward claims, so Design_Currency is granted
 * once per objective and a claim is all-or-nothing (Req 14.5, 14.6).
 */

type Db = PoolClient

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
  /** Blueprint designs granted into the Build_Menu unlock set (Req 14.9). */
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

// ---------------------------------------------------------------------------
// challenge rows

async function loadObjectives(db: Db, challengeId: string): Promise<ObjectiveDef[]> {
  const res = await db.query(
    "SELECT objective_id, target, design_currency_reward FROM design_challenge_objectives WHERE challenge_id = $1 ORDER BY objective_id",
    [challengeId],
  )
  const byId = new Map<string, ObjectiveDef>()
  for (const o of OBJECTIVE_POOL) byId.set(o.id, o)
  return (res.rows as { objective_id: string; target: number; design_currency_reward: number }[]).map((r) => {
    const known = byId.get(r.objective_id)
    return {
      id: r.objective_id,
      name: known?.name ?? r.objective_id,
      metric: (known?.metric ?? "buildings_placed") as ObjectiveMetric,
      target: r.target,
      designCurrencyReward: r.design_currency_reward,
    }
  })
}

/** Settles every ended, unsettled challenge: Leagues move by exact top/bottom 20 percent. */
async function settleEnded(db: Db, now: number): Promise<void> {
  const ended = await db.query(
    "SELECT id FROM design_challenges WHERE settled_at IS NULL AND ends_at <= to_timestamp($1::float8 / 1000.0) ORDER BY ends_at FOR UPDATE",
    [now],
  )
  for (const row of ended.rows as { id: string }[]) {
    const challengeId = row.id
    const scores = await db.query(
      `SELECT p.account_id, sum(o.design_currency_reward)::int AS score
         FROM design_challenge_progress p
         JOIN design_challenge_objectives o ON o.challenge_id = p.challenge_id AND o.objective_id = p.objective_id
        WHERE p.challenge_id = $1 AND p.completed_at IS NOT NULL
        GROUP BY p.account_id
        ORDER BY p.account_id`,
      [challengeId],
    )
    const participants = scores.rows as { account_id: string; score: number }[]
    const accountIds = participants.map((p) => p.account_id)
    const leagueOf = new Map<string, LeagueId>()
    if (accountIds.length) {
      await db.query(
        "INSERT INTO design_challenge_accounts (account_id) SELECT unnest($1::uuid[]) ON CONFLICT (account_id) DO NOTHING",
        [accountIds],
      )
      const locked = await db.query(
        "SELECT account_id, league FROM design_challenge_accounts WHERE account_id = ANY($1::uuid[]) ORDER BY account_id FOR UPDATE",
        [accountIds],
      )
      for (const r of locked.rows as { account_id: string; league: LeagueId }[]) leagueOf.set(r.account_id, r.league)
    }
    let moved = 0
    for (const league of LEAGUES) {
      const group = participants
        .filter((p) => leagueOf.get(p.account_id) === league.id)
        .map((p) => ({ accountId: p.account_id, score: p.score }))
      if (!group.length) continue
      const result = settleLeague(group)
      const promoted = new Set(result.promoted)
      const demoted = new Set(result.demoted)
      for (const member of group) {
        const outcome = promoted.has(member.accountId) ? "promoted" : demoted.has(member.accountId) ? "demoted" : "stay"
        const next = nextLeague(league.id, outcome)
        await db.query(
          "UPDATE design_challenge_accounts SET league = $2, design_currency = design_currency + $3 WHERE account_id = $1",
          [member.accountId, next, leagueReward(league.id)],
        )
        if (next !== league.id) moved++
      }
    }
    await db.query("UPDATE design_challenges SET settled_at = to_timestamp($2::float8 / 1000.0) WHERE id = $1", [challengeId, now])
    await writeAudit(db, null, "design_challenge_settled", { challengeId, participants: participants.length, moved })
  }
}

/** Returns the active challenge, scheduling this window's challenge when none exists. */
async function ensureActive(db: Db, now: number): Promise<DesignChallenge> {
  await db.query("SELECT pg_advisory_xact_lock(hashtext('design_challenges'))")
  await settleEnded(db, now)
  const active = await db.query(
    `SELECT id, (extract(epoch FROM starts_at) * 1000)::float8 AS s, (extract(epoch FROM ends_at) * 1000)::float8 AS e
       FROM design_challenges
      WHERE starts_at <= to_timestamp($1::float8 / 1000.0) AND ends_at > to_timestamp($1::float8 / 1000.0)
      ORDER BY starts_at DESC LIMIT 1`,
    [now],
  )
  const row = active.rows[0] as { id: string; s: number; e: number } | undefined
  if (row) {
    return { id: row.id, startsAt: Math.round(row.s), endsAt: Math.round(row.e), objectives: await loadObjectives(db, row.id) }
  }
  const startsAt = Math.floor(now / DESIGN_CHALLENGE.durationMs) * DESIGN_CHALLENGE.durationMs
  const scheduled = scheduleChallenge(randomUUID(), startsAt)
  await db.query(
    "INSERT INTO design_challenges (id, starts_at, ends_at) VALUES ($1, to_timestamp($2::float8 / 1000.0), to_timestamp($3::float8 / 1000.0))",
    [scheduled.id, scheduled.startsAt, scheduled.endsAt],
  )
  for (const o of scheduled.objectives) {
    await db.query(
      "INSERT INTO design_challenge_objectives (challenge_id, objective_id, target, design_currency_reward) VALUES ($1, $2, $3, $4)",
      [scheduled.id, o.id, o.target, o.designCurrencyReward],
    )
  }
  return scheduled
}

// ---------------------------------------------------------------------------
// player state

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

interface AccountRow {
  league: LeagueId
  design_currency: number
}

async function lockAccount(db: Db, accountId: string): Promise<{ league: LeagueId; state: ChallengePlayerState }> {
  await db.query("INSERT INTO design_challenge_accounts (account_id) VALUES ($1) ON CONFLICT (account_id) DO NOTHING", [accountId])
  const res = await db.query("SELECT league, design_currency FROM design_challenge_accounts WHERE account_id = $1 FOR UPDATE", [accountId])
  const row = res.rows[0] as AccountRow
  const claims = await db.query("SELECT reward_id FROM design_challenge_track_claims WHERE account_id = $1 ORDER BY claimed_at, reward_id", [accountId])
  return {
    league: row.league,
    state: {
      ...emptyPlayerState(),
      designCurrency: row.design_currency,
      claimedRewards: (claims.rows as { reward_id: string }[]).map((r) => r.reward_id),
    },
  }
}

/** Reads progress rows, then applies the City's current metrics (monotonic, one-time grants). */
async function syncProgress(
  db: Db,
  accountId: string,
  challenge: DesignChallenge,
  city: CityState,
  state: ChallengePlayerState,
  now: number,
): Promise<ChallengePlayerState> {
  const rows = await db.query(
    "SELECT objective_id, progress, baseline, completed_at FROM design_challenge_progress WHERE challenge_id = $1 AND account_id = $2",
    [challenge.id, accountId],
  )
  const stored = new Map(
    (rows.rows as { objective_id: string; progress: number; baseline: number; completed_at: Date | null }[]).map((r) => [r.objective_id, r]),
  )
  let next: ChallengePlayerState = {
    ...state,
    objectives: Object.fromEntries(
      [...stored.entries()].map(([id, r]) => [id, r.completed_at ? { progress: r.progress, completedAt: r.completed_at.getTime() } : { progress: r.progress }]),
    ),
  }
  for (const def of challenge.objectives) {
    const { value, counter } = metricValue(city, def.metric)
    const prior = stored.get(def.id)
    const baseline = prior ? prior.baseline : counter ? value : 0
    if (prior?.completed_at) continue
    const result = recordObjectiveProgress(challenge, next, def.id, value - baseline, now)
    if (isChallengeError(result)) continue
    next = result.state
    const entry = next.objectives[def.id]
    if (!prior) {
      await db.query(
        `INSERT INTO design_challenge_progress (challenge_id, account_id, objective_id, progress, baseline, completed_at)
         VALUES ($1, $2, $3, $4, $5, CASE WHEN $6::boolean THEN to_timestamp($7::float8 / 1000.0) END)`,
        [challenge.id, accountId, def.id, entry.progress, baseline, result.completed, now],
      )
    } else if (entry.progress !== prior.progress || result.completed) {
      await db.query(
        `UPDATE design_challenge_progress
            SET progress = $4, completed_at = CASE WHEN $5::boolean THEN to_timestamp($6::float8 / 1000.0) END
          WHERE challenge_id = $1 AND account_id = $2 AND objective_id = $3 AND completed_at IS NULL`,
        [challenge.id, accountId, def.id, entry.progress, result.completed, now],
      )
    }
    if (result.granted > 0) {
      await db.query("UPDATE design_challenge_accounts SET design_currency = design_currency + $2 WHERE account_id = $1", [accountId, result.granted])
      await writeAudit(db, accountId, "design_objective_completed", { challengeId: challenge.id, objectiveId: def.id, granted: result.granted })
    }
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

// ---------------------------------------------------------------------------
// public operations

/** The current Design_Challenge with the Account's progress, currency, League and track (Req 14.1, 14.2). */
export async function getDesignChallenge(accountId: string, clock: () => number = Date.now): Promise<DesignChallengeOutcome> {
  return withTransaction(async (client): Promise<DesignChallengeOutcome> => {
    const loaded = await loadCity(accountId, { db: client })
    if (!loaded.ok) return fail(loaded.error)
    const now = clock()
    const challenge = await ensureActive(client, now)
    const { state: locked } = await lockAccount(client, accountId)
    const synced = await syncProgress(client, accountId, challenge, loaded.city.state, locked, now)
    const account = await lockAccount(client, accountId)
    return { ok: true, replayed: false, body: buildBody(challenge, { ...synced, designCurrency: account.state.designCurrency }, account.league, now) }
  })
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
  return withTransaction(async (client): Promise<DesignChallengeOutcome> => {
    const loaded = await loadCity(input.accountId, { db: client })
    if (!loaded.ok) return fail(loaded.error)
    const { state: first } = await lockAccount(client, input.accountId)
    let replay
    try {
      replay = await checkReplay(input.accountId, input.idempotencyKey, input.requestHash, client)
    } catch (e) {
      if (e instanceof IdempotencyMismatchError) return fail(ERROR_CODES.invalidRequest, { idempotencyKey: "key_reused_with_different_content" })
      throw e
    }
    if (replay) return { ok: true, replayed: true, body: replay.result as DesignChallengeBody }

    const now = clock()
    const challenge = await ensureActive(client, now)
    const synced = await syncProgress(client, input.accountId, challenge, loaded.city.state, first, now)
    const fresh = await lockAccount(client, input.accountId)
    const state: ChallengePlayerState = { ...synced, designCurrency: fresh.state.designCurrency, claimedRewards: fresh.state.claimedRewards }

    const claimed = claimTrackReward(state, input.rewardId)
    if (isChallengeError(claimed)) {
      if (claimed.code === "unknown_reward") return fail(ERROR_CODES.notFound, { rewardId: "unknown_reward" })
      if (claimed.code === "already_claimed") return fail(ERROR_CODES.invalidRequest, { rewardId: "already_claimed" })
      return fail(ERROR_CODES.insufficientFunds, { designCurrency: String(claimed.code === "insufficient_currency" ? claimed.missing : 0) })
    }
    const ins = await client.query(
      "INSERT INTO design_challenge_track_claims (account_id, reward_id) VALUES ($1, $2) ON CONFLICT DO NOTHING",
      [input.accountId, input.rewardId],
    )
    if (ins.rowCount !== 1) return fail(ERROR_CODES.invalidRequest, { rewardId: "already_claimed" })
    const spent = await client.query(
      "UPDATE design_challenge_accounts SET design_currency = design_currency - $2 WHERE account_id = $1 AND design_currency >= $2",
      [input.accountId, claimed.reward.cost],
    )
    if (spent.rowCount !== 1) throw new Error("design currency debit rejected")
    await writeAudit(client, input.accountId, "design_reward_claimed", { rewardId: input.rewardId, cost: claimed.reward.cost })
    const body = buildBody(challenge, claimed.state, fresh.league, now)
    await recordApplied(input.accountId, input.idempotencyKey, input.requestHash, body, client)
    return { ok: true, replayed: false, body }
  })
}
