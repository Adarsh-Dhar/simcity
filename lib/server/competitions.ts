import type { PoolClient } from "pg"
import {
  castVote,
  competitionWindow,
  phaseAt,
  rankSubmissions,
  settleCompetition,
  submitEntry,
  COMPETITION_CONFIG,
  type Competition,
  type CompetitionError,
  type CompetitionPhase,
} from "../game/competitions"
import { CURRENCY } from "../game/config"
import { ERROR_CODES, type ErrorCode } from "../shared/errorCodes"
import { writeAudit } from "./audit"
import { loadCity, updateCity } from "./cities"
import { query, withTransaction } from "./db"
import { writeLedger } from "./ledger"

/**
 * Design_Competitions persistence (Req 27.1-27.8). Every mutation runs in one
 * transaction under the competition row lock and delegates the rules to the
 * pure functions in `lib/game/competitions.ts`. Settlement grants rewards,
 * ledger and audit rows and marks the row settled in the same transaction, so
 * repeated or concurrent settlement grants each rank at most once.
 *
 * Lock order: competition row, then City rows in ascending account id.
 */
type Db = Pick<PoolClient, "query">

const ts = (n: string) => `to_timestamp(${n}::float8 / 1000.0)`
const ms = (col: string, alias: string) => `round(extract(epoch FROM ${col}) * 1000)::text AS ${alias}`

export type CompetitionFailure = { ok: false; error: ErrorCode; fields?: Record<string, string> }
const fail = (error: ErrorCode, fields?: Record<string, string>): CompetitionFailure => ({ ok: false, error, fields })

function mapError(e: CompetitionError): CompetitionFailure {
  switch (e) {
    case "duplicate_submission":
    case "duplicate_vote":
      return fail(ERROR_CODES.alreadyExists, { reason: e })
    case "submission_not_found":
      return fail(ERROR_CODES.notFound, { reason: e })
    default:
      return fail(ERROR_CODES.invalidRequest, { reason: e })
  }
}

interface CompetitionRow {
  id: string
  starts_ms: string
  submission_ends_ms: string
  voting_ends_ms: string
  rewarded_accounts: string[]
  settled: boolean
}
const COLUMNS = `id, ${ms("starts_at", "starts_ms")}, ${ms("submission_ends_at", "submission_ends_ms")},
  ${ms("voting_ends_at", "voting_ends_ms")}, rewarded_accounts, (settled_at IS NOT NULL) AS settled`

/** Creates the row for the window containing `now` (idempotent) and returns its id. */
export async function ensureCompetition(db: Db, now: number): Promise<string> {
  const w = competitionWindow(now)
  await db.query(
    `INSERT INTO design_competitions (starts_at, submission_ends_at, voting_ends_at)
     VALUES (${ts("$1")}, ${ts("$2")}, ${ts("$3")}) ON CONFLICT (starts_at) DO NOTHING`,
    [w.startsAt, w.submissionEndsAt, w.votingEndsAt],
  )
  const r = await db.query(`SELECT id FROM design_competitions WHERE starts_at = ${ts("$1")}`, [w.startsAt])
  return r.rows[0].id as string
}

/** Locks the row and loads it as a pure Competition (snapshots are not loaded). */
async function loadLocked(db: Db, id: string): Promise<{ row: CompetitionRow; competition: Competition } | null> {
  const res = await db.query(`SELECT ${COLUMNS} FROM design_competitions WHERE id = $1 FOR UPDATE`, [id])
  const row = res.rows[0] as CompetitionRow | undefined
  if (!row) return null
  const subs = await db.query(
    `SELECT account_id, ${ms("submitted_at", "submitted_ms")} FROM competition_submissions WHERE competition_id = $1`,
    [id],
  )
  const votes = await db.query(
    "SELECT submission_account_id, voter_account_id FROM competition_votes WHERE competition_id = $1 ORDER BY created_at, voter_account_id",
    [id],
  )
  const competition: Competition = {
    startsAt: Number(row.starts_ms),
    submissionEndsAt: Number(row.submission_ends_ms),
    votingEndsAt: Number(row.voting_ends_ms),
    settled: row.settled,
    rewarded: row.rewarded_accounts,
    submissions: subs.rows.map((s: { account_id: string; submitted_ms: string }) => ({
      playerId: s.account_id,
      snapshot: null,
      submittedAt: Number(s.submitted_ms),
      voters: votes.rows
        .filter((v: { submission_account_id: string }) => v.submission_account_id === s.account_id)
        .map((v: { voter_account_id: string }) => v.voter_account_id),
    })),
  }
  return { row, competition }
}

/** Req 27.1-27.3: stores a snapshot of the Player's City in the current competition. */
export async function submitDesign(
  accountId: string,
  now: number = Date.now(),
): Promise<{ ok: true; competitionId: string } | CompetitionFailure> {
  return withTransaction(async (client) => {
    const id = await ensureCompetition(client, now)
    const loaded = await loadLocked(client, id)
    if (!loaded) return fail(ERROR_CODES.notFound)
    const city = await loadCity(accountId, { db: client })
    if (!city.ok) return fail(city.error === ERROR_CODES.notFound ? ERROR_CODES.notFound : ERROR_CODES.invalidSave)
    const r = submitEntry(loaded.competition, accountId, city.city.state, now)
    if (!r.ok) return mapError(r.error)
    await client.query(
      `INSERT INTO competition_submissions (competition_id, account_id, snapshot, submitted_at)
       VALUES ($1, $2, $3::jsonb, ${ts("$4")})`,
      [id, accountId, JSON.stringify(city.city.state), now],
    )
    return { ok: true, competitionId: id } as const
  })
}

/** Req 27.4-27.6: records one vote on the submission of `submissionAccountId`. */
export async function voteOnSubmission(
  accountId: string,
  submissionAccountId: string,
  now: number = Date.now(),
): Promise<{ ok: true; votes: number } | CompetitionFailure> {
  return withTransaction(async (client) => {
    const id = await ensureCompetition(client, now)
    const loaded = await loadLocked(client, id)
    if (!loaded) return fail(ERROR_CODES.notFound)
    const r = castVote(loaded.competition, accountId, submissionAccountId, now)
    if (!r.ok) return mapError(r.error)
    await client.query(
      "INSERT INTO competition_votes (competition_id, submission_account_id, voter_account_id) VALUES ($1, $2, $3)",
      [id, submissionAccountId, accountId],
    )
    const votes = r.competition.submissions.find((s) => s.playerId === submissionAccountId)?.voters.length ?? 0
    return { ok: true, votes } as const
  })
}

/** Settles every ended, unsettled competition. Returns the number settled. Safe to repeat and to run concurrently. */
export async function settleDueCompetitions(now: number = Date.now()): Promise<number> {
  const due = await query<{ id: string }>(
    `SELECT id FROM design_competitions WHERE settled_at IS NULL AND voting_ends_at <= ${ts("$1")} ORDER BY voting_ends_at, id`,
    [now],
  )
  let n = 0
  for (const { id } of due.rows) {
    n += await withTransaction(async (client) => {
      const loaded = await loadLocked(client, id)
      if (!loaded || loaded.competition.settled) return 0
      const { competition, rewards } = settleCompetition(loaded.competition, now)
      if (!competition.settled) return 0
      const granted: Record<string, number> = {}
      for (const r of [...rewards].sort((a, b) => (a.playerId < b.playerId ? -1 : 1))) {
        const city = await loadCity(r.playerId, { db: client, forUpdate: true })
        if (!city.ok) continue // no City to credit
        const before = city.city.state
        const after = { ...before, simoleons: Math.min(CURRENCY.cap, before.simoleons + r.simoleons) }
        const updated = await updateCity(r.playerId, after, city.city.version, { db: client })
        if (!updated.ok) throw new Error(`city update rejected: ${updated.error}`)
        await writeLedger(client, r.playerId, city.city.id, before, after, "competition_reward")
        await writeAudit(client, r.playerId, "competition_reward", { competitionId: id, rank: r.rank, simoleons: r.simoleons })
        granted[r.playerId] = r.simoleons
      }
      await client.query(
        "UPDATE design_competitions SET rewarded_accounts = $2::jsonb, settled_at = to_timestamp($3::float8 / 1000.0) WHERE id = $1",
        [id, JSON.stringify(competition.rewarded), now],
      )
      await writeAudit(client, null, "competition_settled", { competitionId: id, granted })
      return 1
    })
  }
  return n
}

export interface CompetitionView {
  id: string
  phase: CompetitionPhase | "pending"
  startsAt: number
  submissionEndsAt: number
  votingEndsAt: number
  rewards: readonly number[]
  ownSubmitted: boolean
  entries: { rank: number; accountId: string; username: string; votes: number; votedByMe: boolean; own: boolean }[]
  serverTime: number
}

/** Current competition with the ranked entries (settles due competitions first). */
export async function getCurrentCompetition(accountId: string, now: number = Date.now()): Promise<CompetitionView> {
  await settleDueCompetitions(now)
  const id = await withTransaction((client) => ensureCompetition(client, now))
  const loaded = await withTransaction((client) => loadLocked(client, id))
  if (!loaded) throw new Error("competition missing")
  const c = loaded.competition
  const names = await query<{ id: string; username: string }>(
    "SELECT id, username FROM accounts WHERE id = ANY($1::uuid[])",
    [c.submissions.map((s) => s.playerId)],
  )
  const nameOf = new Map(names.rows.map((r) => [r.id, r.username]))
  const byId = new Map(c.submissions.map((s) => [s.playerId, s]))
  return {
    id,
    phase: phaseAt(c, now),
    startsAt: c.startsAt,
    submissionEndsAt: c.submissionEndsAt,
    votingEndsAt: c.votingEndsAt,
    rewards: COMPETITION_CONFIG.rewards,
    ownSubmitted: byId.has(accountId),
    entries: rankSubmissions(c.submissions).map((r) => ({
      rank: r.rank,
      accountId: r.playerId,
      username: nameOf.get(r.playerId) ?? "",
      votes: r.votes,
      votedByMe: byId.get(r.playerId)?.voters.includes(accountId) ?? false,
      own: r.playerId === accountId,
    })),
    serverTime: now,
  }
}

/** The stored snapshot of one entry in the current competition, or null. */
export async function getSubmissionSnapshot(submissionAccountId: string, now: number = Date.now()): Promise<unknown | null> {
  const w = competitionWindow(now)
  const r = await query<{ snapshot: unknown }>(
    `SELECT s.snapshot FROM competition_submissions s JOIN design_competitions c ON c.id = s.competition_id
      WHERE c.starts_at = ${ts("$1")} AND s.account_id = $2`,
    [w.startsAt, submissionAccountId],
  )
  return r.rows[0]?.snapshot ?? null
}
