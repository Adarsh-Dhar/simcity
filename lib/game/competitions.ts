/**
 * Design_Competitions (Req 27.1-27.8, 27.13). Pure logic: every function takes
 * a competition value and returns a new one, never mutating its input.
 *
 * A competition has two time boundaries. Before `submissionEndsAt` it is open
 * for submissions; from `submissionEndsAt` until `votingEndsAt` it is in the
 * voting phase; from `votingEndsAt` on it has ended and can be settled.
 */

export interface CompetitionConfig {
  /** A new competition starts every `periodMs`. */
  periodMs: number
  /** Length of the submission phase. */
  submissionMs: number
  /** Length of the voting phase that follows. `submissionMs + votingMs <= periodMs`. */
  votingMs: number
  /** Simoleons for ranks 1..n. Ranks beyond the list earn nothing (Req 27.7). */
  rewards: readonly number[]
}

const DAY = 86_400_000
export const COMPETITION_EPOCH_MS = 1_700_000_000_000 - (1_700_000_000_000 % 1000)
export const COMPETITION_CONFIG: CompetitionConfig = {
  periodMs: 7 * DAY,
  submissionMs: 3 * DAY,
  votingMs: 3 * DAY,
  rewards: [5000, 3000, 1500],
}

export interface CompetitionWindow {
  startsAt: number
  submissionEndsAt: number
  votingEndsAt: number
}

/** The window containing `now`; depends only on the config and `now`. */
export function competitionWindow(now: number, cfg: CompetitionConfig = COMPETITION_CONFIG): CompetitionWindow {
  const index = Math.floor((now - COMPETITION_EPOCH_MS) / cfg.periodMs)
  const startsAt = COMPETITION_EPOCH_MS + index * cfg.periodMs
  return { startsAt, submissionEndsAt: startsAt + cfg.submissionMs, votingEndsAt: startsAt + cfg.submissionMs + cfg.votingMs }
}

export interface Submission {
  playerId: string
  /** Snapshot of the Player's City at submission time (Req 27.1). */
  snapshot: unknown
  submittedAt: number
  /** Voter ids; a Set-like list with no repeats (Req 27.13). */
  voters: readonly string[]
}

export interface Competition {
  startsAt: number
  submissionEndsAt: number
  votingEndsAt: number
  submissions: readonly Submission[]
  /** Players already rewarded; guarantees exactly-once grants (Req 27.7). */
  rewarded: readonly string[]
  settled: boolean
}

export type CompetitionPhase = "open" | "voting" | "ended"

export function newCompetition(w: CompetitionWindow): Competition {
  return { ...w, submissions: [], rewarded: [], settled: false }
}

export function phaseAt(c: Pick<Competition, "startsAt" | "submissionEndsAt" | "votingEndsAt">, now: number): CompetitionPhase | "pending" {
  if (now < c.startsAt) return "pending"
  if (now < c.submissionEndsAt) return "open"
  if (now < c.votingEndsAt) return "voting"
  return "ended"
}

export type CompetitionError =
  | "competition_closed"
  | "duplicate_submission"
  | "voting_closed"
  | "self_vote"
  | "duplicate_vote"
  | "submission_not_found"
  | "already_settled"

export type CompetitionResult = { ok: true; competition: Competition } | { ok: false; error: CompetitionError }

/** Req 27.1-27.3: first submission while open is stored; others are rejected without change. */
export function submitEntry(c: Competition, playerId: string, snapshot: unknown, now: number): CompetitionResult {
  if (phaseAt(c, now) !== "open") return { ok: false, error: "competition_closed" }
  if (c.submissions.some((s) => s.playerId === playerId)) return { ok: false, error: "duplicate_submission" }
  const entry: Submission = { playerId, snapshot: structuredClone(snapshot), submittedAt: now, voters: [] }
  return { ok: true, competition: { ...c, submissions: [...c.submissions, entry] } }
}

/** Req 27.4-27.6: one vote per voter per submission, none on one's own entry, only while voting. */
export function castVote(c: Competition, voterId: string, submissionPlayerId: string, now: number): CompetitionResult {
  if (phaseAt(c, now) !== "voting") return { ok: false, error: "voting_closed" }
  const target = c.submissions.find((s) => s.playerId === submissionPlayerId)
  if (!target) return { ok: false, error: "submission_not_found" }
  if (voterId === submissionPlayerId) return { ok: false, error: "self_vote" }
  if (target.voters.includes(voterId)) return { ok: false, error: "duplicate_vote" }
  const submissions = c.submissions.map((s) => (s === target ? { ...s, voters: [...s.voters, voterId] } : s))
  return { ok: true, competition: { ...c, submissions } }
}

export interface RankedSubmission {
  rank: number
  playerId: string
  votes: number
  submittedAt: number
}

/** Votes descending, ties broken by earliest submission time, then player id for determinism (Req 27.7). */
export function rankSubmissions(subs: readonly Submission[]): RankedSubmission[] {
  return [...subs]
    .map((s) => ({ playerId: s.playerId, votes: s.voters.length, submittedAt: s.submittedAt }))
    .sort((a, b) => b.votes - a.votes || a.submittedAt - b.submittedAt || (a.playerId < b.playerId ? -1 : a.playerId > b.playerId ? 1 : 0))
    .map((s, i) => ({ rank: i + 1, ...s }))
}

export interface CompetitionReward {
  playerId: string
  rank: number
  simoleons: number
}

/** Rewards for the final ranking, skipping Players already rewarded. */
export function planCompetitionRewards(
  c: Pick<Competition, "submissions" | "rewarded">,
  cfg: CompetitionConfig = COMPETITION_CONFIG,
): CompetitionReward[] {
  return rankSubmissions(c.submissions)
    .slice(0, cfg.rewards.length)
    .filter((r) => !c.rewarded.includes(r.playerId) && cfg.rewards[r.rank - 1] > 0)
    .map((r) => ({ playerId: r.playerId, rank: r.rank, simoleons: cfg.rewards[r.rank - 1] }))
}

/**
 * Ends voting: grants each rewarded rank once and marks the competition settled.
 * Settling twice, or before voting ends, grants nothing. A competition with no
 * submissions closes with no rewards (Req 27.8).
 */
export function settleCompetition(
  c: Competition,
  now: number,
  cfg: CompetitionConfig = COMPETITION_CONFIG,
): { competition: Competition; rewards: CompetitionReward[] } {
  if (c.settled || phaseAt(c, now) !== "ended") return { competition: c, rewards: [] }
  const rewards = planCompetitionRewards(c, cfg)
  return {
    competition: { ...c, settled: true, rewarded: [...c.rewarded, ...rewards.map((r) => r.playerId)] },
    rewards,
  }
}

export function voteCount(c: Competition, submissionPlayerId: string): number {
  return c.submissions.find((s) => s.playerId === submissionPlayerId)?.voters.length ?? 0
}
