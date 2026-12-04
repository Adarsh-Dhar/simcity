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
import { loadCity, commitCity } from "./cities"
import { docGet, docSet, getRedis, tableAll, type RedisLike } from "./db"
import { writeLedger } from "./ledger"
import { getAccount } from "./accounts"

/**
 * Design_Competitions persistence (Req 27.1-27.8), Redis port.
 * Each competition window is one doc `doc:competition:{id}` holding the full
 * Competition state (submissions carry their snapshots and voter lists).
 */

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

interface CompetitionDoc extends Competition {
  id: string
}

const TABLE = "competition"

async function allCompetitions(r: RedisLike = getRedis()): Promise<CompetitionDoc[]> {
  return tableAll<CompetitionDoc>(TABLE, r)
}

function docFrom(c: Competition, id: string): CompetitionDoc {
  return { ...c, id }
}

/** Creates the doc for the window containing `now` (idempotent) and returns its id. */
export async function ensureCompetition(_db: unknown, now: number): Promise<string> {
  const r = getRedis()
  const w = competitionWindow(now)
  const id = `comp:${w.startsAt}`
  const existing = await docGet<CompetitionDoc>(TABLE, id, r)
  if (existing) return id
  await docSet(TABLE, id, docFrom({
    startsAt: w.startsAt,
    submissionEndsAt: w.submissionEndsAt,
    votingEndsAt: w.votingEndsAt,
    settled: false,
    rewarded: [],
    submissions: [],
  }, id), r)
  return id
}

async function loadDoc(id: string): Promise<CompetitionDoc | null> {
  return (await docGet<CompetitionDoc>(TABLE, id, getRedis())) ?? null
}

async function saveDoc(doc: CompetitionDoc): Promise<void> {
  await docSet(TABLE, doc.id, doc, getRedis())
}

function toCompetition(doc: CompetitionDoc): Competition {
  return {
    startsAt: doc.startsAt,
    submissionEndsAt: doc.submissionEndsAt,
    votingEndsAt: doc.votingEndsAt,
    settled: doc.settled,
    rewarded: doc.rewarded,
    submissions: doc.submissions,
  }
}

/** Req 27.1-27.3: stores a snapshot of the Player's City in the current competition. */
export async function submitDesign(
  accountId: string,
  now: number = Date.now(),
): Promise<{ ok: true; competitionId: string } | CompetitionFailure> {
  const r = getRedis()
  const id = await ensureCompetition(r, now)
  const doc = await loadDoc(id)
  if (!doc) return fail(ERROR_CODES.notFound)
  const city = await loadCity(accountId, { redis: r })
  if (!city.ok) return fail(city.error === ERROR_CODES.notFound ? ERROR_CODES.notFound : ERROR_CODES.invalidSave)
  const competition = toCompetition(doc)
  const res = submitEntry(competition, accountId, city.city.state, now)
  if (!res.ok) return mapError(res.error)
  doc.submissions = res.competition.submissions
  await saveDoc(doc)
  return { ok: true, competitionId: id }
}

/** Req 27.4-27.6: records one vote on the submission of `submissionAccountId`. */
export async function voteOnSubmission(
  accountId: string,
  submissionAccountId: string,
  now: number = Date.now(),
): Promise<{ ok: true; votes: number } | CompetitionFailure> {
  const r = getRedis()
  const id = await ensureCompetition(r, now)
  const doc = await loadDoc(id)
  if (!doc) return fail(ERROR_CODES.notFound)
  const competition = toCompetition(doc)
  const res = castVote(competition, accountId, submissionAccountId, now)
  if (!res.ok) return mapError(res.error)
  doc.submissions = res.competition.submissions
  await saveDoc(doc)
  const votes = doc.submissions.find((s) => s.playerId === submissionAccountId)?.voters.length ?? 0
  return { ok: true, votes }
}

/** Settles every ended, unsettled competition. Returns the number settled. Safe to repeat. */
export async function settleDueCompetitions(now: number = Date.now()): Promise<number> {
  const r = getRedis()
  let n = 0
  for (const doc of await allCompetitions(r)) {
    if (doc.settled || doc.votingEndsAt > now) continue
    const competition = toCompetition(doc)
    const { competition: settledComp, rewards } = settleCompetition(competition, now)
    if (!settledComp.settled) continue
    const granted: Record<string, number> = {}
    for (const reward of [...rewards].sort((a, b) => (a.playerId < b.playerId ? -1 : 1))) {
      const city = await loadCity(reward.playerId, { redis: r })
      if (!city.ok) continue
      const before = city.city.state
      const after = { ...before, simoleons: Math.min(CURRENCY.cap, before.simoleons + reward.simoleons) }
      const committed = await commitCity(reward.playerId, after, city.city.version, {
        redis: r,
        extra: async (txn) => {
          await writeLedger(txn, reward.playerId, city.city.id, before, after, "competition_reward", now)
          await writeAudit(txn, reward.playerId, "competition_reward", { competitionId: doc.id, rank: reward.rank, simoleons: reward.simoleons }, now)
        },
      })
      if (committed.ok) granted[reward.playerId] = reward.simoleons
    }
    doc.settled = true
    doc.rewarded = settledComp.rewarded
    await saveDoc(doc)
    await writeAudit(r, null, "competition_settled", { competitionId: doc.id, granted }, now)
    n++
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
  const r = getRedis()
  const id = await ensureCompetition(r, now)
  const doc = await loadDoc(id)
  if (!doc) throw new Error("competition missing")
  const c = toCompetition(doc)
  const byId = new Map(c.submissions.map((s) => [s.playerId, s]))
  const entries = []
  for (const sub of rankSubmissions(c.submissions)) {
    const account = await getAccount(sub.playerId, r)
    entries.push({
      rank: sub.rank,
      accountId: sub.playerId,
      username: account?.username ?? "",
      votes: sub.votes,
      votedByMe: byId.get(sub.playerId)?.voters.includes(accountId) ?? false,
      own: sub.playerId === accountId,
    })
  }
  return {
    id,
    phase: phaseAt(c, now),
    startsAt: c.startsAt,
    submissionEndsAt: c.submissionEndsAt,
    votingEndsAt: c.votingEndsAt,
    rewards: COMPETITION_CONFIG.rewards,
    ownSubmitted: byId.has(accountId),
    entries,
    serverTime: now,
  }
}

/** The stored snapshot of one entry in the current competition, or null. */
export async function getSubmissionSnapshot(submissionAccountId: string, now: number = Date.now()): Promise<unknown | null> {
  const w = competitionWindow(now)
  const doc = await docGet<CompetitionDoc>(TABLE, `comp:${w.startsAt}`, getRedis())
  return doc?.submissions.find((s) => s.playerId === submissionAccountId)?.snapshot ?? null
}
