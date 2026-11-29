import type { PoolClient } from "pg"
import {
  applyAttackAction,
  applyMonsterDamage,
  applyMonsterStrike,
  monsterDamageOf,
  monsterStrikesDue,
  pickMonsterTarget,
  planMonsterRewards,
  spawnMonster,
  type MonsterStatus,
  applyDisasterCard,
  ATTACK_ACTIONS,
  chargeAttackCost,
  CITY_WARS_CONFIG,
  cooldownRemaining,
  decideOutcome,
  DISASTER_CARDS,
  defenceEndsAt,
  matchClubs,
  matchmakingEligibility,
  nextRetry,
  planRewards,
  pointsFor,
  repairBuilding,
  type DisasterEffect,
  type RewardType,
} from "../game/cityWars"
import { CURRENCY } from "../game/config"
import { settle } from "../game/engine"
import type { CityState } from "../game/types"
import { ERROR_CODES, type ErrorCode } from "../shared/errorCodes"
import { writeAudit } from "./audit"
import { loadCity, updateCity, type StoredCity } from "./cities"
import { query, withTransaction } from "./db"
import { checkReplay, IdempotencyMismatchError, recordApplied } from "./idempotency"
import { writeLedger } from "./ledger"

/**
 * City_Wars persistence (Req 30). Decisions come from lib/game/cityWars.ts.
 *
 * - Matchmaking runs once per window (`city_war_runs`) under an advisory lock.
 * - Scoring (`recordCityWarAction`) runs in the transaction of the accepted
 *   Action, so scores update well inside 5 s (30.3). It scores only while the
 *   round is active (30.4) and updates the member row and the Club row
 *   together, keeping Club score = sum of member scores (30.10).
 * - `settleDueRounds` ends rounds under the round row lock and inserts one
 *   reward row per (round, member, type); the primary key makes each reward
 *   exist at most once (30.9).
 * - `processDueRewards` grants each pending reward in its own transaction.
 *   A failed grant is rolled back, left ungranted and retried up to 3 times
 *   at 10 s intervals; after that it is marked `failed` and audited (30.8).
 *
 * Lock order: Action pipeline takes city row then round row; reward grants take
 * reward row then city row; settlement takes only the round row. No cycles.
 */
type Db = Pick<PoolClient, "query">

const ts = (n: string) => `to_timestamp(${n}::float8 / 1000.0)`
const ms = (col: string, alias: string) => `round(extract(epoch FROM ${col}) * 1000)::text AS ${alias}`

export type CityWarFailure = { ok: false; error: ErrorCode; fields?: Record<string, string> }

// ---------------------------------------------------------------------------
// Matchmaking (30.1, 30.2)
// ---------------------------------------------------------------------------
/** Runs matchmaking for the window containing `now` at most once. Returns the new round ids. */
export async function runMatchmaking(now: number = Date.now()): Promise<string[]> {
  const windowStart = Math.floor(now / CITY_WARS_CONFIG.matchmakingPeriodMs) * CITY_WARS_CONFIG.matchmakingPeriodMs
  await settleDueRounds(now)
  return withTransaction(async (client) => {
    await client.query(MATCHMAKING_LOCK)
    const run = await client.query(
      `INSERT INTO city_war_runs (window_start) VALUES (${ts("$1")}) ON CONFLICT DO NOTHING RETURNING window_start`,
      [windowStart],
    )
    if (run.rows.length === 0) return []
    // A Club inside the post-war cool-down (its latest round ended less than
    // `cooldownMs` ago) is not eligible for another match.
    const cooldownCutoff = now - CITY_WARS_CONFIG.cooldownMs
    const eligible = await client.query<{ id: string; name: string; n: number }>(
      `SELECT c.id, c.name, count(m.account_id)::int AS n
         FROM clubs c JOIN club_members m ON m.club_id = c.id
        WHERE EXISTS (SELECT 1 FROM city_war_pool p WHERE p.club_id = c.id)
          AND NOT EXISTS (SELECT 1 FROM city_war_round_clubs rc WHERE rc.club_id = c.id AND rc.active)
          AND NOT EXISTS (
            SELECT 1 FROM city_war_round_clubs rc2
              JOIN city_war_rounds r2 ON r2.id = rc2.round_id
             WHERE rc2.club_id = c.id AND r2.ends_at > ${ts("$1")}
          )
        GROUP BY c.id, c.name
       HAVING count(m.account_id) >= $2`,
      [cooldownCutoff, CITY_WARS_CONFIG.minMembers],
    )
    const names = new Map(eligible.rows.map((r) => [r.id, r.name]))
    const { pairs } = matchClubs(eligible.rows.map((r) => ({ id: r.id, memberCount: r.n })))
    const ids: string[] = []
    for (const [a, b] of pairs) {
      const r = await client.query<{ id: string }>(
        `INSERT INTO city_war_rounds (starts_at, attack_starts_at, ends_at) VALUES (${ts("$1")}, ${ts("$2")}, ${ts("$3")}) RETURNING id`,
        [now, now + CITY_WARS_CONFIG.preparationMs, now + CITY_WARS_CONFIG.roundDurationMs],
      )
      const id = r.rows[0].id
      for (const club of [a, b]) {
        await client.query("INSERT INTO city_war_round_clubs (round_id, club_id, club_name) VALUES ($1, $2, $3)", [
          id,
          club,
          names.get(club) ?? "",
        ])
      }
      await client.query("DELETE FROM city_war_pool WHERE club_id = ANY($1::uuid[])", [[a, b]])
      await spawnMonsterRow(client, id, now)
      ids.push(id)
    }
    return ids
  })
}

const MATCHMAKING_LOCK = "SELECT pg_advisory_xact_lock(hashtextextended('city-wars-matchmaking', 30))"

/** The caller's Club when the caller may manage matchmaking (owner or officer), else a failure. */
async function managedClub(client: Db, accountId: string): Promise<{ ok: true; clubId: string; members: number } | CityWarFailure> {
  const own = await client.query<{ club_id: string; role: string; n: number }>(
    `SELECT m.club_id, m.role, (SELECT count(*)::int FROM club_members x WHERE x.club_id = m.club_id) AS n
       FROM club_members m WHERE m.account_id = $1`,
    [accountId],
  )
  const row = own.rows[0]
  if (!row) return { ok: false, error: ERROR_CODES.notFound, fields: { club: "no_club" } }
  if (row.role !== "owner" && row.role !== "officer") return { ok: false, error: ERROR_CODES.forbidden }
  return { ok: true, clubId: row.club_id, members: row.n }
}

/**
 * Puts the caller's Club into the matching pool (6.2-6.6). Rejects a Club below
 * the member minimum or already in an active round. Joining twice is a no-op.
 */
export async function joinMatchmaking(accountId: string): Promise<{ ok: true } | CityWarFailure> {
  return withTransaction(async (client) => {
    await client.query(MATCHMAKING_LOCK)
    const club = await managedClub(client, accountId)
    if (!club.ok) return club
    const active = await client.query("SELECT 1 FROM city_war_round_clubs WHERE club_id = $1 AND active", [club.clubId])
    const cooldown = await client.query(
      `SELECT 1 FROM city_war_round_clubs rc
         JOIN city_war_rounds r ON r.id = rc.round_id
        WHERE rc.club_id = $1 AND r.ends_at > ${ts("$2")} LIMIT 1`,
      [club.clubId, Date.now() - CITY_WARS_CONFIG.cooldownMs],
    )
    const gate = matchmakingEligibility(club.members, active.rows.length > 0, cooldown.rows.length > 0)
    if (!gate.ok) {
      return gate.reason === "already_in_round"
        ? { ok: false as const, error: ERROR_CODES.alreadyExists, fields: { club: "already_in_round" } }
        : gate.reason === "cooldown"
          ? { ok: false as const, error: ERROR_CODES.invalidRequest, fields: { club: "cooldown" } }
          : {
              ok: false as const,
              error: ERROR_CODES.invalidRequest,
              fields: { members: `min_${CITY_WARS_CONFIG.minMembers}` },
            }
    }
    await client.query("INSERT INTO city_war_pool (club_id) VALUES ($1) ON CONFLICT DO NOTHING", [club.clubId])
    return { ok: true as const }
  })
}

/** Removes the caller's Club from the matching pool (6.7). Safe to repeat. */
export async function cancelMatchmaking(accountId: string): Promise<{ ok: true } | CityWarFailure> {
  return withTransaction(async (client) => {
    await client.query(MATCHMAKING_LOCK)
    const club = await managedClub(client, accountId)
    if (!club.ok) return club
    await client.query("DELETE FROM city_war_pool WHERE club_id = $1", [club.clubId])
    return { ok: true as const }
  })
}

/** True when the caller's Club is searching (in the pool). */
export async function isSearching(accountId: string): Promise<boolean> {
  const r = await query(
    "SELECT 1 FROM city_war_pool p JOIN club_members m ON m.club_id = p.club_id WHERE m.account_id = $1",
    [accountId],
  )
  return r.rows.length > 0
}

// ---------------------------------------------------------------------------
// Scoring (30.3, 30.4, 30.10)
// ---------------------------------------------------------------------------
/**
 * Adds the points of a qualifying Action to the member's score and the Club's
 * score if the member's Club is in an active round at `now`. Call with the
 * Action's transaction client.
 */
export async function recordCityWarAction(db: Db, accountId: string, actionKind: string, now: number = Date.now()): Promise<void> {
  const pts = pointsFor(actionKind)
  if (pts <= 0) return
  const found = await db.query<{ round_id: string; club_id: string }>(
    `SELECT rc.round_id, rc.club_id
       FROM club_members m
       JOIN city_war_round_clubs rc ON rc.club_id = m.club_id AND rc.active
       JOIN city_war_rounds r ON r.id = rc.round_id
      WHERE m.account_id = $1 AND r.attack_starts_at <= ${ts("$2")} AND r.ends_at > ${ts("$2")}`,
    [accountId, now],
  )
  const row = found.rows[0]
  if (!row) return
  const locked = await db.query(
    `SELECT 1 FROM city_war_rounds WHERE id = $1 AND settled_at IS NULL AND ends_at > ${ts("$2")} FOR UPDATE`,
    [row.round_id, now],
  )
  if (locked.rows.length === 0) return
  const upsert = await db.query(
    `INSERT INTO city_war_scores (round_id, account_id, club_id, points) VALUES ($1, $2, $3, $4)
     ON CONFLICT (round_id, account_id) DO UPDATE SET points = city_war_scores.points + EXCLUDED.points
       WHERE city_war_scores.club_id = EXCLUDED.club_id`,
    [row.round_id, accountId, row.club_id, pts],
  )
  if ((upsert.rowCount ?? 0) === 0) return // member scored for the other Club already
  await db.query("UPDATE city_war_round_clubs SET score = score + $3 WHERE round_id = $1 AND club_id = $2", [
    row.round_id,
    row.club_id,
    pts,
  ])
}

// ---------------------------------------------------------------------------
// Round end (30.5-30.7, 30.9)
// ---------------------------------------------------------------------------
/** Ends every due round: names the winner or tie and queues rewards. Safe to repeat and to run concurrently. */
export async function settleDueRounds(now: number = Date.now()): Promise<number> {
  const due = await query<{ id: string }>(
    `SELECT id FROM city_war_rounds WHERE settled_at IS NULL AND ends_at <= ${ts("$1")} ORDER BY ends_at, id`,
    [now],
  )
  let n = 0
  for (const { id } of due.rows) {
    n += await withTransaction(async (client) => {
      const locked = await client.query(
        `SELECT 1 FROM city_war_rounds WHERE id = $1 AND settled_at IS NULL AND ends_at <= ${ts("$2")} FOR UPDATE`,
        [id, now],
      )
      if (locked.rows.length === 0) return 0
      const clubs = await client.query<{ club_id: string; score: number }>(
        "SELECT club_id, score FROM city_war_round_clubs WHERE round_id = $1 ORDER BY club_id",
        [id],
      )
      const scores = await client.query<{ account_id: string; club_id: string; points: number }>(
        "SELECT account_id, club_id, points FROM city_war_scores WHERE round_id = $1",
        [id],
      )
      const [a, b] = clubs.rows
      const clubScores = Object.fromEntries(clubs.rows.map((c) => [c.club_id, c.score]))
      const memberScores = Object.fromEntries(scores.rows.map((s) => [s.account_id, { clubId: s.club_id, points: s.points }]))
      const view = { clubA: a.club_id, clubB: b.club_id, clubScores, memberScores }
      const outcome = decideOutcome(view)
      const existing = await client.query<{ account_id: string; reward_type: RewardType }>(
        "SELECT account_id, reward_type FROM city_war_rewards WHERE round_id = $1",
        [id],
      )
      const plan = planRewards(view, existing.rows.map((r) => `${r.reward_type}:${r.account_id}`))
      for (const g of plan) {
        await client.query(
          `INSERT INTO city_war_rewards (round_id, account_id, reward_type, simoleons, next_attempt_at)
           VALUES ($1, $2, $3, $4, ${ts("$5")}) ON CONFLICT DO NOTHING`,
          [id, g.accountId, g.type, g.simoleons, now],
        )
      }
      await client.query(
        `UPDATE city_war_rounds SET settled_at = ${ts("$2")}, winner_club_id = $3, is_tie = $4 WHERE id = $1`,
        [id, now, outcome.kind === "win" ? outcome.winner : null, outcome.kind === "tie"],
      )
      await client.query("UPDATE city_war_round_clubs SET active = false WHERE round_id = $1", [id])
      await client.query("UPDATE city_war_monster SET status = $2 WHERE round_id = $1 AND status = 'alive'", [id, "undefeated" satisfies MonsterStatus])
      await writeAudit(client, null, "city_war_settled", {
        roundId: id,
        clubScores,
        winnerClubId: outcome.kind === "win" ? outcome.winner : null,
        tie: outcome.kind === "tie",
        rewardsQueued: plan.length,
      })
      return 1
    })
  }
  return n
}

// ---------------------------------------------------------------------------
// Reward grants with retry (30.8, 30.9)
// ---------------------------------------------------------------------------
interface RewardRow {
  round_id: string
  account_id: string
  reward_type: RewardType
  simoleons: number
  attempts: number
}
const DUE_REWARD = `status = 'pending' AND next_attempt_at <= ${ts("$1")}`

class RewardGrantError extends Error {}

async function grantOne(round: string, accountId: string, type: RewardType, now: number): Promise<"granted" | "skipped"> {
  return withTransaction(async (client) => {
    const res = await client.query<RewardRow>(
      `SELECT round_id, account_id, reward_type, simoleons, attempts FROM city_war_rewards
        WHERE round_id = $2 AND account_id = $3 AND reward_type = $4 AND ${DUE_REWARD}
        FOR UPDATE SKIP LOCKED`,
      [now, round, accountId, type],
    )
    const row = res.rows[0]
    if (!row) return "skipped"
    const loaded = await loadCity(accountId, { db: client, forUpdate: true })
    if (!loaded.ok) throw new RewardGrantError(`city_${loaded.error}`)
    const before = loaded.city.state
    const after = { ...before, simoleons: Math.min(CURRENCY.cap, before.simoleons + row.simoleons) }
    const updated = await updateCity(accountId, after, loaded.city.version, { db: client })
    if (!updated.ok) throw new RewardGrantError(`city_update_${updated.error}`)
    await writeLedger(client, accountId, loaded.city.id, before, after, `city_war_${type}_reward`)
    await writeAudit(client, accountId, `city_war_${type}_reward`, { roundId: round, simoleons: row.simoleons })
    await client.query(
      `UPDATE city_war_rewards SET status = 'granted', granted_at = ${ts("$4")}, last_error = NULL
        WHERE round_id = $1 AND account_id = $2 AND reward_type = $3`,
      [round, accountId, type, now],
    )
    return "granted"
  })
}

/** Records a failed grant: schedules the next retry, or marks the reward failed and audits it. */
async function recordGrantFailure(round: string, accountId: string, type: RewardType, now: number, err: unknown): Promise<void> {
  const message = (err instanceof Error ? err.message : String(err)).slice(0, 200)
  await withTransaction(async (client) => {
    const res = await client.query<{ attempts: number }>(
      `SELECT attempts FROM city_war_rewards
        WHERE round_id = $1 AND account_id = $2 AND reward_type = $3 AND status = 'pending' FOR UPDATE`,
      [round, accountId, type],
    )
    if (res.rows.length === 0) return
    const next = nextRetry(res.rows[0].attempts, now)
    if (next.status === "failed") {
      await client.query(
        `UPDATE city_war_rewards SET status = 'failed', attempts = $4, last_error = $5
          WHERE round_id = $1 AND account_id = $2 AND reward_type = $3`,
        [round, accountId, type, next.attempts, message],
      )
      await writeAudit(client, accountId, "city_war_reward_failed", { roundId: round, rewardType: type, attempts: next.attempts, error: message })
    } else {
      await client.query(
        `UPDATE city_war_rewards SET attempts = $4, next_attempt_at = ${ts("$6")}, last_error = $5
          WHERE round_id = $1 AND account_id = $2 AND reward_type = $3`,
        [round, accountId, type, next.attempts, message, next.nextAttemptAt],
      )
    }
  })
}

/** Attempts every reward that is pending and due. Returns the number granted. Safe to repeat and to run concurrently. */
export async function processDueRewards(now: number = Date.now()): Promise<number> {
  const due = await query<{ round_id: string; account_id: string; reward_type: RewardType }>(
    `SELECT round_id, account_id, reward_type FROM city_war_rewards WHERE ${DUE_REWARD} ORDER BY round_id, account_id, reward_type`,
    [now],
  )
  let granted = 0
  for (const r of due.rows) {
    try {
      if ((await grantOne(r.round_id, r.account_id, r.reward_type, now)) === "granted") granted++
    } catch (err) {
      await recordGrantFailure(r.round_id, r.account_id, r.reward_type, now, err)
    }
  }
  return granted
}

/** Settles due rounds, grants due rewards and runs matchmaking if its window has not run. */
export async function sweepCityWars(now: number = Date.now()): Promise<void> {
  await settleDueRounds(now)
  await processMonsterStrikes(now)
  await processDueRewards(now)
  await runMatchmaking(now)
}

// ---------------------------------------------------------------------------
// Read
// ---------------------------------------------------------------------------
export interface CityWarClubView {
  clubId: string
  name: string
  score: number
}
export interface CityWarView {
  id: string
  startsAt: number
  /** Start of the attack phase (preparation is [startsAt, attackStartsAt)). */
  attackStartsAt: number
  endsAt: number
  /** "preparing" | "attack" | "ended" for an unsettled round. */
  phase: "preparing" | "attack" | "ended"
  active: boolean
  settled: boolean
  /** "win" or "tie" once settled. */
  result: "win" | "tie" | null
  winnerClubId: string | null
  clubs: CityWarClubView[]
  ownClubId: string
  ownScore: number
  /** Own members' scores, highest first. */
  members: { accountId: string; username: string; clubId: string; points: number }[]
  /** Members of the rival Club (attack targets), by username. */
  rivals: { accountId: string; username: string; clubId: string }[]
  rewards: { type: RewardType; simoleons: number; status: "pending" | "granted" | "failed"; attempts: number }[]
  /** The round's monster, or null when the round has none (rounds created before Monster_Trouble). */
  monster: MonsterView | null
}
export type CityWarResult = { ok: true; war: CityWarView | null; serverTime: number } | CityWarFailure

/**
 * The caller's current round (running or awaiting its end), else the latest
 * settled one, else null (Club unmatched or no Club). Sweeps first.
 */
export async function getCityWar(accountId: string, now: number = Date.now()): Promise<CityWarResult> {
  await sweepCityWars(now)
  const own = await query<{ club_id: string }>("SELECT club_id FROM club_members WHERE account_id = $1", [accountId])
  const clubId = own.rows[0]?.club_id
  if (!clubId) return { ok: false, error: ERROR_CODES.notFound, fields: { club: "no_club" } }
  const r = await query<{ id: string; starts_ms: string; attack_ms: string; ends_ms: string; settled: boolean; winner_club_id: string | null; is_tie: boolean }>(
    `SELECT r.id, ${ms("r.starts_at", "starts_ms")}, ${ms("r.attack_starts_at", "attack_ms")}, ${ms("r.ends_at", "ends_ms")}, (r.settled_at IS NOT NULL) AS settled,
            r.winner_club_id, r.is_tie
       FROM city_war_rounds r JOIN city_war_round_clubs rc ON rc.round_id = r.id
      WHERE rc.club_id = $1
      ORDER BY r.settled_at IS NOT NULL, r.starts_at DESC, r.id LIMIT 1`,
    [clubId],
  )
  const round = r.rows[0]
  if (!round) return { ok: true, war: null, serverTime: now }
  const clubs = await query<{ club_id: string; club_name: string; score: number }>(
    "SELECT club_id, club_name, score FROM city_war_round_clubs WHERE round_id = $1 ORDER BY club_id",
    [round.id],
  )
  const members = await query<{ account_id: string; username: string; club_id: string; points: number }>(
    `SELECT s.account_id, a.username, s.club_id, s.points FROM city_war_scores s JOIN accounts a ON a.id = s.account_id
      WHERE s.round_id = $1 AND s.club_id = $2 ORDER BY s.points DESC, s.account_id`,
    [round.id, clubId],
  )
  const rivalClub = clubs.rows.find((c) => c.club_id !== clubId)?.club_id
  const rivalMembers = rivalClub
    ? await query<{ account_id: string; username: string }>(
        `SELECT m.account_id, a.username FROM club_members m JOIN accounts a ON a.id = m.account_id
          WHERE m.club_id = $1 ORDER BY a.username, m.account_id`,
        [rivalClub],
      )
    : { rows: [] as { account_id: string; username: string }[] }
  const rewards = await query<{ reward_type: RewardType; simoleons: number; status: "pending" | "granted" | "failed"; attempts: number }>(
    "SELECT reward_type, simoleons, status, attempts FROM city_war_rewards WHERE round_id = $1 AND account_id = $2 ORDER BY reward_type",
    [round.id, accountId],
  )
  const monster = await readMonster({ query }, round.id)
  const startsAt = Number(round.starts_ms)
  const attackStartsAt = Number(round.attack_ms)
  const endsAt = Number(round.ends_ms)
  const phase = round.settled || now >= endsAt ? "ended" : now >= attackStartsAt ? "attack" : "preparing"
  return {
    ok: true,
    serverTime: now,
    war: {
      id: round.id,
      startsAt,
      attackStartsAt,
      endsAt,
      phase,
      active: !round.settled && now >= attackStartsAt && now < endsAt,
      settled: round.settled,
      result: !round.settled ? null : round.is_tie ? "tie" : "win",
      winnerClubId: round.winner_club_id,
      clubs: clubs.rows.map((c) => ({ clubId: c.club_id, name: c.club_name, score: c.score })),
      ownClubId: clubId,
      ownScore: clubs.rows.find((c) => c.club_id === clubId)?.score ?? 0,
      members: members.rows.map((m) => ({ accountId: m.account_id, username: m.username, clubId: m.club_id, points: m.points })),
      rivals: rivalMembers.rows.map((m) => ({ accountId: m.account_id, username: m.username, clubId: rivalClub as string })),
      rewards: rewards.rows.map((x) => ({ type: x.reward_type, simoleons: x.simoleons, status: x.status, attempts: x.attempts })),
      monster,
    },
  }
}

// ---------------------------------------------------------------------------
// Combat orchestration (Req 7.1, 7.4-7.7, 7.9, 8.2, 8.3, 8.5)
// ---------------------------------------------------------------------------
/**
 * Attack, disaster play and repair each run in one transaction:
 *
 *   lock City rows in ascending City id -> replay check -> version check
 *   (actor City) -> lock the round row -> rival, round and cooldown checks
 *   -> engine rule -> writes -> idempotency key.
 *
 * Every rejection returns before the first write, so a rejected request
 * changes nothing and does not consume its Idempotency_Key. Lock order matches
 * the Action pipeline: City rows, then the round row.
 */
export interface CombatSuccess {
  ok: true
  city: CityState
  cityVersion: number
  serverTime: number
  /** Points added to the actor's Club (0 for repair). */
  points: number
  damaged?: string[]
  effect?: DisasterEffect
  repaired?: { buildingId: string; cost: number }
  monster?: MonsterView
}
export type CombatOutcome = CombatSuccess | CityWarFailure

interface CombatBase {
  accountId: string
  /** Version of the actor's City the client based the request on. */
  cityVersion: number
  idempotencyKey: string
  /** Hash of the normalized request content. */
  requestHash: string
  clock?: () => number
}
export interface AttackInput extends CombatBase {
  actionId: string
  /** Account id of the rival member; ignored for defence actions. */
  targetAccountId?: string
}
export interface DisasterInput extends CombatBase {
  cardId: string
  targetAccountId: string
}
export interface RepairInput extends CombatBase {
  buildingId: string
}

const cwFail = (error: ErrorCode, fields?: Record<string, string>): CityWarFailure => ({ ok: false, error, fields })
const NOT_ACTIVE = (): CityWarFailure => cwFail(ERROR_CODES.invalidRequest, { round: "not_active" })

interface CombatCtx {
  client: PoolClient
  now: number
  actor: StoredCity
  /** Actor City settled to `now`. */
  actorState: CityState
  target: StoredCity | null
  targetState: CityState | null
}

async function lockCities(client: PoolClient, accountIds: string[]): Promise<Map<string, StoredCity> | null> {
  const found = await client.query<{ id: string; account_id: string }>(
    "SELECT id, account_id FROM cities WHERE account_id = ANY($1::uuid[]) ORDER BY id",
    [accountIds],
  )
  if (found.rows.length !== accountIds.length) return null
  const out = new Map<string, StoredCity>()
  for (const row of found.rows) {
    const loaded = await loadCity(row.account_id, { db: client, forUpdate: true })
    if (!loaded.ok) return null
    out.set(row.account_id, loaded.city)
  }
  return out
}

async function runCombat(
  base: CombatBase,
  targetAccountId: string | null,
  fn: (ctx: CombatCtx) => Promise<CombatOutcome>,
): Promise<CombatOutcome> {
  const now = (base.clock ?? Date.now)()
  return withTransaction(async (client) => {
    const ids = [...new Set([base.accountId, ...(targetAccountId ? [targetAccountId] : [])])]
    const cities = await lockCities(client, ids)
    if (!cities) return cwFail(ERROR_CODES.notFound)
    const actor = cities.get(base.accountId)!
    try {
      const replay = await checkReplay(base.accountId, base.idempotencyKey, base.requestHash, client)
      if (replay) return replay.result as CombatOutcome
    } catch (e) {
      if (e instanceof IdempotencyMismatchError) {
        return cwFail(ERROR_CODES.invalidRequest, { idempotencyKey: "reused_with_different_content" })
      }
      throw e
    }
    if (actor.version !== base.cityVersion) return cwFail(ERROR_CODES.versionConflict)
    const target = targetAccountId ? (cities.get(targetAccountId) ?? null) : null
    const result = await fn({
      client,
      now,
      actor,
      actorState: settle(actor.state, now).state,
      target,
      targetState: target ? settle(target.state, now).state : null,
    })
    if (result.ok) await recordApplied(base.accountId, base.idempotencyKey, base.requestHash, result, client)
    return result
  })
}

/** The actor's active round (row locked), or null. `rivalClubId` is the other Club in the round. */
async function lockActiveRound(
  client: PoolClient,
  accountId: string,
  now: number,
): Promise<{ roundId: string; clubId: string; rivalClubId: string } | null> {
  const found = await client.query<{ round_id: string; club_id: string; rival: string | null }>(
    `SELECT rc.round_id, rc.club_id,
            (SELECT o.club_id FROM city_war_round_clubs o WHERE o.round_id = rc.round_id AND o.club_id <> rc.club_id) AS rival
       FROM club_members m
       JOIN city_war_round_clubs rc ON rc.club_id = m.club_id AND rc.active
       JOIN city_war_rounds r ON r.id = rc.round_id
      WHERE m.account_id = $1 AND r.settled_at IS NULL AND r.attack_starts_at <= ${ts("$2")} AND r.ends_at > ${ts("$2")}`,
    [accountId, now],
  )
  const row = found.rows[0]
  if (!row || !row.rival) return null
  const locked = await client.query(
    `SELECT 1 FROM city_war_rounds WHERE id = $1 AND settled_at IS NULL AND ends_at > ${ts("$2")} FOR UPDATE`,
    [row.round_id, now],
  )
  if (locked.rows.length === 0) return null
  return { roundId: row.round_id, clubId: row.club_id, rivalClubId: row.rival }
}

async function isClubMember(client: PoolClient, accountId: string, clubId: string): Promise<boolean> {
  const r = await client.query("SELECT 1 FROM club_members WHERE account_id = $1 AND club_id = $2", [accountId, clubId])
  return r.rows.length > 0
}

async function addRoundPoints(client: PoolClient, roundId: string, accountId: string, clubId: string, pts: number): Promise<void> {
  if (pts <= 0) return
  const upsert = await client.query(
    `INSERT INTO city_war_scores (round_id, account_id, club_id, points) VALUES ($1, $2, $3, $4)
     ON CONFLICT (round_id, account_id) DO UPDATE SET points = city_war_scores.points + EXCLUDED.points
       WHERE city_war_scores.club_id = EXCLUDED.club_id`,
    [roundId, accountId, clubId, pts],
  )
  if ((upsert.rowCount ?? 0) === 0) return
  await client.query("UPDATE city_war_round_clubs SET score = score + $3 WHERE round_id = $1 AND club_id = $2", [roundId, clubId, pts])
}

/** Writes `next` over a locked City with a ledger entry; returns the stored result. */
async function saveCity(client: PoolClient, stored: StoredCity, next: CityState, now: number, reason: string) {
  const updated = await updateCity(stored.accountId, next, stored.version, { db: client, lastSettledAt: new Date(now) })
  if (!updated.ok) throw new Error(`city update rejected: ${updated.error}`) // cannot happen while the row is locked
  await writeLedger(client, stored.accountId, stored.id, stored.state, next, reason)
  return updated.city
}

function success(city: StoredCity, now: number, extra: Omit<CombatSuccess, "ok" | "city" | "cityVersion" | "serverTime">): CombatSuccess {
  return { ok: true, city: city.state, cityVersion: city.version, serverTime: now, ...extra }
}

/** Rival checks shared by attacks and disaster plays (7.6, 7.7). */
async function resolveRivalTarget(ctx: CombatCtx, targetAccountId: string) {
  if (targetAccountId === ctx.actor.accountId) return cwFail(ERROR_CODES.invalidRequest, { target: "self" })
  const round = await lockActiveRound(ctx.client, ctx.actor.accountId, ctx.now)
  if (!round) return NOT_ACTIVE()
  if (!ctx.target || !(await isClubMember(ctx.client, targetAccountId, round.rivalClubId))) {
    return cwFail(ERROR_CODES.forbidden, { target: "not_rival" })
  }
  return round
}

/** Performs an Attack_Action on a rival member, or a defence action on the actor's own City. */
export async function performAttack(input: AttackInput): Promise<CombatOutcome> {
  const def = Object.prototype.hasOwnProperty.call(ATTACK_ACTIONS, input.actionId) ? ATTACK_ACTIONS[input.actionId] : undefined
  if (!def) return cwFail(ERROR_CODES.invalidRequest, { actionId: "unknown" })
  if (def.kind === "attack" && !input.targetAccountId) return cwFail(ERROR_CODES.invalidRequest, { targetAccountId: "required" })
  const targetId = def.kind === "attack" ? input.targetAccountId! : null
  return runCombat(input, targetId, async (ctx) => {
    const { client, now, actor } = ctx
    let round: { roundId: string; clubId: string; rivalClubId: string }
    if (def.kind === "attack") {
      const r = await resolveRivalTarget(ctx, targetId!)
      if ("ok" in r) return r
      round = r
    } else {
      const r = await lockActiveRound(client, actor.accountId, now)
      if (!r) return NOT_ACTIVE()
      round = r
    }
    const cd = await client.query<{ available_ms: string }>(
      `SELECT round(extract(epoch FROM available_at) * 1000)::text AS available_ms
         FROM city_war_attack_cooldowns WHERE round_id = $1 AND account_id = $2 AND action_id = $3`,
      [round.roundId, actor.accountId, def.id],
    )
    const lastUsed = cd.rows[0] ? Number(cd.rows[0].available_ms) - def.cooldownMs : undefined
    if (cooldownRemaining(def.id, lastUsed, now) > 0) return cwFail(ERROR_CODES.invalidRequest, { action: "cooldown" })
    const charged = chargeAttackCost(ctx.actorState, def.id)
    if (!charged.ok) return cwFail(ERROR_CODES.insufficientFunds)

    let points = def.points
    let damaged: string[] | undefined
    let targetNext: CityState | null = null
    if (def.kind === "attack") {
      const defence = await client.query(
        `SELECT 1 FROM city_war_disaster_effects
          WHERE round_id = $1 AND city_id = $2 AND ends_at > ${ts("$3")}
            AND card_id = ANY($4::text[]) LIMIT 1`,
        [round.roundId, ctx.target!.id, now, Object.values(ATTACK_ACTIONS).filter((a) => a.kind === "defence").map((a) => a.id)],
      )
      const seed = `${round.roundId}:${actor.accountId}:${input.idempotencyKey}`
      const hit = applyAttackAction(ctx.targetState!, def.id, seed, defence.rows.length > 0)
      if (!hit.ok) return cwFail(ERROR_CODES.invalidRequest, { target: hit.error })
      points = hit.points
      damaged = [...hit.damaged]
      targetNext = hit.state
    }

    const actorCity = await saveCity(client, actor, charged.state, now, def.id)
    if (targetNext) {
      await saveCity(client, ctx.target!, targetNext, now, `${def.id}_damage`)
      for (const id of damaged!) {
        await client.query(
          `INSERT INTO city_war_damage (round_id, city_id, building_id, damage) VALUES ($1, $2, $3, $4)
           ON CONFLICT (round_id, city_id, building_id) DO UPDATE SET damage = EXCLUDED.damage, applied_at = now()`,
          [round.roundId, ctx.target!.id, id, targetNext.damagedBuildings?.[id] ?? 0],
        )
      }
    } else {
      const ends = defenceEndsAt(def.id, now)!
      await client.query(
        `INSERT INTO city_war_disaster_effects (round_id, city_id, card_id, started_at, ends_at)
         VALUES ($1, $2, $3, ${ts("$4")}, ${ts("$5")})`,
        [round.roundId, actor.id, def.id, now, ends],
      )
    }
    await client.query(
      `INSERT INTO city_war_attack_cooldowns (round_id, account_id, action_id, available_at)
       VALUES ($1, $2, $3, ${ts("$4")})
       ON CONFLICT (round_id, account_id, action_id) DO UPDATE SET available_at = EXCLUDED.available_at`,
      [round.roundId, actor.accountId, def.id, now + def.cooldownMs],
    )
    await addRoundPoints(client, round.roundId, actor.accountId, round.clubId, points)
    await writeAudit(client, actor.accountId, "city_war_attack", {
      roundId: round.roundId,
      actionId: def.id,
      targetAccountId: targetId,
      points,
      damaged: damaged ?? [],
    })
    return success(actorCity, now, { points, damaged })
  })
}

/** Plays an owned Disaster_Card on a rival member's City (8.2, 8.3). */
export async function playDisasterCard(input: DisasterInput): Promise<CombatOutcome> {
  if (!Object.prototype.hasOwnProperty.call(DISASTER_CARDS, input.cardId)) {
    return cwFail(ERROR_CODES.invalidRequest, { cardId: "unknown" })
  }
  return runCombat(input, input.targetAccountId, async (ctx) => {
    const { client, now, actor } = ctx
    const round = await resolveRivalTarget(ctx, input.targetAccountId)
    if ("ok" in round) return round
    const owned = ctx.actorState.disasterCards?.[input.cardId] ?? 0
    const played = applyDisasterCard(input.cardId, owned, now)
    if (!played.ok) return cwFail(ERROR_CODES.invalidRequest, { cardId: played.error })
    const next: CityState = { ...ctx.actorState, disasterCards: { ...ctx.actorState.disasterCards, [input.cardId]: played.remaining } }
    const actorCity = await saveCity(client, actor, next, now, `disaster_${input.cardId}`)
    await client.query(
      `INSERT INTO city_war_disaster_effects (round_id, city_id, card_id, started_at, ends_at)
       VALUES ($1, $2, $3, ${ts("$4")}, ${ts("$5")})`,
      [round.roundId, ctx.target!.id, input.cardId, played.effect.startedAt, played.effect.endsAt],
    )
    await addRoundPoints(client, round.roundId, actor.accountId, round.clubId, played.points)
    await writeAudit(client, actor.accountId, "city_war_disaster", {
      roundId: round.roundId,
      cardId: input.cardId,
      targetAccountId: input.targetAccountId,
      points: played.points,
    })
    return success(actorCity, now, { points: played.points, effect: played.effect })
  })
}

/** Repairs one damaged building of the actor's own City for its cost (7.9). Allowed outside rounds. */
export async function repairWarDamage(input: RepairInput): Promise<CombatOutcome> {
  return runCombat(input, null, async (ctx) => {
    const { client, now, actor } = ctx
    const repaired = repairBuilding(ctx.actorState, input.buildingId)
    if (!repaired.ok) {
      return repaired.error === "unaffordable"
        ? cwFail(ERROR_CODES.insufficientFunds)
        : cwFail(ERROR_CODES.invalidRequest, { buildingId: repaired.error })
    }
    const actorCity = await saveCity(client, actor, repaired.state, now, "city_war_repair")
    await client.query("DELETE FROM city_war_damage WHERE city_id = $1 AND building_id = $2", [actor.id, input.buildingId])
    await writeAudit(client, actor.accountId, "city_war_repair", { buildingId: input.buildingId, cost: repaired.cost })
    return success(actorCity, now, { points: 0, repaired: { buildingId: input.buildingId, cost: repaired.cost } })
  })
}

// ---------------------------------------------------------------------------
// Monster_Trouble (Req 9.1-9.5, 9.7)
// ---------------------------------------------------------------------------
/**
 * One monster per round (`city_war_monster.round_id` is the primary key).
 * Spawned at matchmaking, or lazily for rounds that predate it. Contributions
 * and defeat are written in the attack's transaction under the round row lock,
 * so the victory rewards are queued exactly once: `city_war_rewards` keeps one
 * row per (round, account, 'monster'). Round close marks an alive monster
 * undefeated and queues no monster reward (9.5).
 */
export interface MonsterView {
  maxHealth: number
  health: number
  status: MonsterStatus
  /** Damage dealt per Account, highest first. */
  contributions: { accountId: string; username: string; damage: number }[]
}

type LooseDb = { query: (text: string, values?: unknown[]) => Promise<{ rows: any[] }> } // eslint-disable-line @typescript-eslint/no-explicit-any

async function spawnMonsterRow(db: Db, roundId: string, now: number): Promise<void> {
  const m = spawnMonster()
  await db.query(
    `INSERT INTO city_war_monster (round_id, max_health, health, last_attack_at)
     VALUES ($1, $2, $3, ${ts("$4")}) ON CONFLICT (round_id) DO NOTHING`,
    [roundId, m.maxHealth, m.health, now],
  )
}

async function readMonster(db: LooseDb, roundId: string): Promise<MonsterView | null> {
  const m = await db.query("SELECT max_health, health, status FROM city_war_monster WHERE round_id = $1", [roundId])
  if (m.rows.length === 0) return null
  const c = await db.query(
    `SELECT mc.account_id, a.username, mc.damage_dealt FROM city_war_monster_contributions mc
       JOIN accounts a ON a.id = mc.account_id WHERE mc.round_id = $1 ORDER BY mc.damage_dealt DESC, mc.account_id`,
    [roundId],
  )
  return {
    maxHealth: m.rows[0].max_health,
    health: m.rows[0].health,
    status: m.rows[0].status,
    contributions: c.rows.map((r) => ({ accountId: r.account_id, username: r.username, damage: r.damage_dealt })),
  }
}

export interface MonsterAttackInput extends CombatBase {
  /** A defence action id with a monster damage value. */
  actionId: string
}

/** A defence action against the monster: reduces its health and credits the Player (9.2, 9.4). */
export async function attackMonster(input: MonsterAttackInput): Promise<CombatOutcome> {
  const def = Object.prototype.hasOwnProperty.call(ATTACK_ACTIONS, input.actionId) ? ATTACK_ACTIONS[input.actionId] : undefined
  if (!def) return cwFail(ERROR_CODES.invalidRequest, { actionId: "unknown" })
  const damage = monsterDamageOf(def.id)
  if (damage <= 0) return cwFail(ERROR_CODES.invalidRequest, { actionId: "not_a_monster_action" })
  return runCombat(input, null, async (ctx) => {
    const { client, now, actor } = ctx
    const round = await lockActiveRound(client, actor.accountId, now)
    if (!round) return NOT_ACTIVE()
    await spawnMonsterRow(client, round.roundId, now)
    const row = await client.query<{ max_health: number; health: number; status: MonsterStatus }>(
      "SELECT max_health, health, status FROM city_war_monster WHERE round_id = $1 FOR UPDATE",
      [round.roundId],
    )
    const stored = row.rows[0]
    if (stored.status !== "alive") return cwFail(ERROR_CODES.invalidRequest, { monster: "not_alive" })

    const cooldownId = `monster:${def.id}`
    const cd = await client.query<{ available_ms: string }>(
      `SELECT round(extract(epoch FROM available_at) * 1000)::text AS available_ms
         FROM city_war_attack_cooldowns WHERE round_id = $1 AND account_id = $2 AND action_id = $3`,
      [round.roundId, actor.accountId, cooldownId],
    )
    const lastUsed = cd.rows[0] ? Number(cd.rows[0].available_ms) - def.cooldownMs : undefined
    if (cooldownRemaining(def.id, lastUsed, now) > 0) return cwFail(ERROR_CODES.invalidRequest, { action: "cooldown" })
    const charged = chargeAttackCost(ctx.actorState, def.id)
    if (!charged.ok) return cwFail(ERROR_CODES.insufficientFunds)

    const contribRows = await client.query<{ account_id: string; damage_dealt: number }>(
      "SELECT account_id, damage_dealt FROM city_war_monster_contributions WHERE round_id = $1",
      [round.roundId],
    )
    const before = {
      maxHealth: stored.max_health,
      health: stored.health,
      status: stored.status,
      contributions: Object.fromEntries(contribRows.rows.map((r) => [r.account_id, r.damage_dealt])),
    }
    const after = applyMonsterDamage(before, actor.accountId, damage)

    const actorCity = await saveCity(client, actor, charged.state, now, `monster_${def.id}`)
    await client.query(
      `INSERT INTO city_war_monster_contributions (round_id, account_id, damage_dealt) VALUES ($1, $2, $3)
       ON CONFLICT (round_id, account_id) DO UPDATE SET damage_dealt = city_war_monster_contributions.damage_dealt + EXCLUDED.damage_dealt`,
      [round.roundId, actor.accountId, damage],
    )
    await client.query(
      `UPDATE city_war_monster SET health = $2, status = $3, defeated_at = CASE WHEN $3 = 'defeated' THEN ${ts("$4")} ELSE NULL END
        WHERE round_id = $1`,
      [round.roundId, after.health, after.status, now],
    )
    await client.query(
      `INSERT INTO city_war_attack_cooldowns (round_id, account_id, action_id, available_at)
       VALUES ($1, $2, $3, ${ts("$4")})
       ON CONFLICT (round_id, account_id, action_id) DO UPDATE SET available_at = EXCLUDED.available_at`,
      [round.roundId, actor.accountId, cooldownId, now + def.cooldownMs],
    )
    await addRoundPoints(client, round.roundId, actor.accountId, round.clubId, def.points)

    let rewardsQueued = 0
    if (after.status === "defeated") {
      for (const g of planMonsterRewards(after)) {
        const ins = await client.query(
          `INSERT INTO city_war_rewards (round_id, account_id, reward_type, simoleons, next_attempt_at)
           VALUES ($1, $2, 'monster', $3, ${ts("$4")}) ON CONFLICT DO NOTHING`,
          [round.roundId, g.accountId, g.simoleons, now],
        )
        rewardsQueued += ins.rowCount ?? 0
      }
    }
    await writeAudit(client, actor.accountId, "city_war_monster_attack", {
      roundId: round.roundId,
      actionId: def.id,
      damage,
      health: after.health,
      defeated: after.status === "defeated",
      rewardsQueued,
    })
    return success(actorCity, now, { points: def.points, monster: (await readMonster(client, round.roundId)) ?? undefined })
  })
}

/**
 * Applies due monster strikes (9.3). Per alive monster in a running round, up
 * to `monsterMaxStrikesPerSweep` strikes per interval elapsed since the last
 * strike; each hits one random participating City. Returns the strikes applied.
 * Lock order: City rows, then the round row, then the monster row.
 */
export async function processMonsterStrikes(now: number = Date.now()): Promise<number> {
  const interval = CITY_WARS_CONFIG.monsterAttackIntervalMs
  const due = await query<{ round_id: string; last_ms: string }>(
    `SELECT m.round_id, ${ms("m.last_attack_at", "last_ms")}
       FROM city_war_monster m JOIN city_war_rounds r ON r.id = m.round_id
      WHERE m.status = 'alive' AND r.settled_at IS NULL AND r.attack_starts_at <= ${ts("$1")} AND r.ends_at > ${ts("$1")}
        AND m.last_attack_at <= ${ts("$2")}
      ORDER BY m.round_id`,
    [now, now - interval],
  )
  let applied = 0
  for (const { round_id, last_ms } of due.rows) applied += await strikeOnce(round_id, Number(last_ms), now)
  return applied
}

async function strikeOnce(roundId: string, last: number, now: number): Promise<number> {
  const n = monsterStrikesDue(last, now)
  if (n === 0) return 0
  return withTransaction(async (client) => {
    const members = await client.query<{ account_id: string }>(
      `SELECT DISTINCT m.account_id FROM city_war_round_clubs rc
         JOIN club_members m ON m.club_id = rc.club_id
         JOIN cities c ON c.account_id = m.account_id
        WHERE rc.round_id = $1 ORDER BY m.account_id`,
      [roundId],
    )
    const ids = members.rows.map((r) => r.account_id)
    const ticks = Array.from({ length: n }, (_, i) => last + (i + 1) * CITY_WARS_CONFIG.monsterAttackIntervalMs)
    const picks = ticks.map((t) => pickMonsterTarget(ids, `${roundId}:${t}`))
    const targets = [...new Set(picks.filter((p): p is string => p !== undefined))]
    const cities = targets.length > 0 ? await lockCities(client, targets) : new Map<string, StoredCity>()
    if (!cities) return 0
    const round = await client.query(
      `SELECT 1 FROM city_war_rounds WHERE id = $1 AND settled_at IS NULL AND ends_at > ${ts("$2")} FOR UPDATE`,
      [roundId, now],
    )
    if (round.rows.length === 0) return 0
    const monster = await client.query(
      `SELECT 1 FROM city_war_monster WHERE round_id = $1 AND status = 'alive' AND last_attack_at = ${ts("$2")} FOR UPDATE`,
      [roundId, last],
    )
    if (monster.rows.length === 0) return 0 // another sweep got there first, or the monster fell
    const current = new Map(cities)
    const states = new Map<string, CityState>()
    let hits = 0
    for (let i = 0; i < ticks.length; i++) {
      const target = picks[i]
      if (!target) continue
      const stored = current.get(target)!
      const base = states.get(target) ?? settle(stored.state, now).state
      const hit = applyMonsterStrike(base, `${roundId}:${ticks[i]}:strike`)
      if (!hit.ok) continue
      const saved = await saveCity(client, stored, hit.state, now, "monster_strike")
      current.set(target, saved)
      states.set(target, hit.state)
      await client.query(
        `INSERT INTO city_war_damage (round_id, city_id, building_id, damage) VALUES ($1, $2, $3, $4)
         ON CONFLICT (round_id, city_id, building_id) DO UPDATE SET damage = EXCLUDED.damage, applied_at = now()`,
        [roundId, stored.id, hit.damaged, hit.state.damagedBuildings?.[hit.damaged] ?? 0],
      )
      hits++
    }
    await client.query(`UPDATE city_war_monster SET last_attack_at = ${ts("$2")} WHERE round_id = $1`, [
      roundId,
      last + n * CITY_WARS_CONFIG.monsterAttackIntervalMs,
    ])
    await writeAudit(client, null, "city_war_monster_strike", { roundId, strikes: n, hits })
    return hits
  })
}
