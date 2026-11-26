import type { PoolClient } from "pg"
import {
  CITY_WARS_CONFIG,
  decideOutcome,
  matchClubs,
  nextRetry,
  planRewards,
  pointsFor,
  type RewardType,
} from "../game/cityWars"
import { CURRENCY } from "../game/config"
import { ERROR_CODES, type ErrorCode } from "../shared/errorCodes"
import { writeAudit } from "./audit"
import { loadCity, updateCity } from "./cities"
import { query, withTransaction } from "./db"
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
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended('city-wars-matchmaking', 30))")
    const run = await client.query(
      `INSERT INTO city_war_runs (window_start) VALUES (${ts("$1")}) ON CONFLICT DO NOTHING RETURNING window_start`,
      [windowStart],
    )
    if (run.rows.length === 0) return []
    const eligible = await client.query<{ id: string; name: string; n: number }>(
      `SELECT c.id, c.name, count(m.account_id)::int AS n
         FROM clubs c JOIN club_members m ON m.club_id = c.id
        WHERE NOT EXISTS (SELECT 1 FROM city_war_round_clubs rc WHERE rc.club_id = c.id AND rc.active)
        GROUP BY c.id, c.name`,
    )
    const names = new Map(eligible.rows.map((r) => [r.id, r.name]))
    const { pairs } = matchClubs(eligible.rows.map((r) => ({ id: r.id, memberCount: r.n })))
    const ids: string[] = []
    for (const [a, b] of pairs) {
      const r = await client.query<{ id: string }>(
        `INSERT INTO city_war_rounds (starts_at, ends_at) VALUES (${ts("$1")}, ${ts("$2")}) RETURNING id`,
        [now, now + CITY_WARS_CONFIG.roundDurationMs],
      )
      const id = r.rows[0].id
      for (const club of [a, b]) {
        await client.query("INSERT INTO city_war_round_clubs (round_id, club_id, club_name) VALUES ($1, $2, $3)", [
          id,
          club,
          names.get(club) ?? "",
        ])
      }
      ids.push(id)
    }
    return ids
  })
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
      WHERE m.account_id = $1 AND r.starts_at <= ${ts("$2")} AND r.ends_at > ${ts("$2")}`,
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
  endsAt: number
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
  rewards: { type: RewardType; simoleons: number; status: "pending" | "granted" | "failed"; attempts: number }[]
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
  const r = await query<{ id: string; starts_ms: string; ends_ms: string; settled: boolean; winner_club_id: string | null; is_tie: boolean }>(
    `SELECT r.id, ${ms("r.starts_at", "starts_ms")}, ${ms("r.ends_at", "ends_ms")}, (r.settled_at IS NOT NULL) AS settled,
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
  const rewards = await query<{ reward_type: RewardType; simoleons: number; status: "pending" | "granted" | "failed"; attempts: number }>(
    "SELECT reward_type, simoleons, status, attempts FROM city_war_rewards WHERE round_id = $1 AND account_id = $2 ORDER BY reward_type",
    [round.id, accountId],
  )
  const startsAt = Number(round.starts_ms)
  const endsAt = Number(round.ends_ms)
  return {
    ok: true,
    serverTime: now,
    war: {
      id: round.id,
      startsAt,
      endsAt,
      active: !round.settled && now >= startsAt && now < endsAt,
      settled: round.settled,
      result: !round.settled ? null : round.is_tie ? "tie" : "win",
      winnerClubId: round.winner_club_id,
      clubs: clubs.rows.map((c) => ({ clubId: c.club_id, name: c.club_name, score: c.score })),
      ownClubId: clubId,
      ownScore: clubs.rows.find((c) => c.club_id === clubId)?.score ?? 0,
      members: members.rows.map((m) => ({ accountId: m.account_id, username: m.username, clubId: m.club_id, points: m.points })),
      rewards: rewards.rows.map((x) => ({ type: x.reward_type, simoleons: x.simoleons, status: x.status, attempts: x.attempts })),
    },
  }
}
