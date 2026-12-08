/**
 * Activity ranking: types and tuning constants shared by the server and the client.
 * Must stay free of server-only imports (this file is bundled into the webview).
 *
 * What counts: a non-road building you placed (or upgraded) that STILL STANDS and is healthy
 * 24 hours later. Everything is verified by the server from the city state, never by the client.
 */
import { COMMUNITY_CONFIG } from "./community"

export const COMMUNITY_RANKS = ["newcomer", "resident", "contributor", "proven", "steward"] as const
export type CommunityRank = (typeof COMMUNITY_RANKS)[number]

export const RANK_LABEL: Record<CommunityRank, string> = {
  newcomer: "Newcomer",
  resident: "Resident",
  contributor: "Contributor",
  proven: "Proven Member",
  steward: "Community Steward",
}

export const rankIndex = (r: CommunityRank): number => COMMUNITY_RANKS.indexOf(r)

/** Levels per rank band on the city HUD: 1-20 Newcomer … 81-100 Community Steward. */
export const RANK_BAND_SIZE = 20

/** Mayor rank tag shown next to the city level, derived from level bands of {@link RANK_BAND_SIZE}. */
export function rankForCityLevel(level: number): CommunityRank {
  const band = Math.min(
    COMMUNITY_RANKS.length - 1,
    Math.max(0, Math.floor((Math.max(1, Math.floor(level)) - 1) / RANK_BAND_SIZE)),
  )
  return COMMUNITY_RANKS[band]
}

/** Building categories collapse into four activity buckets (roads never count). */
export const ACTIVITY_CATEGORIES = ["housing", "commerce", "industry", "services"] as const
export type ActivityCategory = (typeof ACTIVITY_CATEGORIES)[number]

export type TaskKind = "build" | "upgrade"

const DAY_MS = 24 * 60 * 60 * 1000

export const REPUTATION_CONFIG = {
  dayMs: DAY_MS,
  /** A task is judged this long after it was created. */
  verifyDelayMs: DAY_MS,
  /** Rolling window used for the 30-day score and "active days". */
  windowDays: 30,
  points: { build: 10, upgrade: 5 } satisfies Record<TaskKind, number>,
  /** Most points one player can earn for tasks created on one UTC day. */
  dailyCap: 50,
  /** The reliability multiplier only applies once a player has this many judged tasks. */
  minResolvedForMultiplier: 5,
  /** Voting eligibility: Resident+ and this many active days in the last N days. */
  votingMinActiveDays: 3,
  votingWindowDays: 14,
  /** Due tasks judged per batch, and batches per job run. */
  taskBatch: 500,
  maxBatches: 4,
  /** Players refreshed per page, and the job's time budget. */
  refreshPage: 200,
  jobBudgetMs: 20_000,
  /** Weekly boards are kept this long after the week they cover. */
  weeklyBoardTtlSeconds: 21 * 24 * 60 * 60,
} as const

export interface RankRequirement {
  verified: number
  /** Days since the player's first verified task. */
  daysSinceFirst: number
  /** Active days in the last 30. */
  activeDays: number
  /** verified / (verified + rejected), 0..1. */
  acceptance: number
  /** Distinct activity categories with at least one verified task. */
  categories: number
}

export const RANK_REQUIREMENTS: Record<Exclude<CommunityRank, "newcomer">, RankRequirement> = {
  resident: { verified: 3, daysSinceFirst: 7, activeDays: 3, acceptance: 0.7, categories: 1 },
  contributor: { verified: 10, daysSinceFirst: 14, activeDays: 6, acceptance: 0.8, categories: 2 },
  proven: { verified: 25, daysSinceFirst: 30, activeDays: 10, acceptance: 0.9, categories: 3 },
  steward: { verified: 40, daysSinceFirst: 60, activeDays: 15, acceptance: 0.95, categories: 3 },
}

/** Daily work orders per rank (Newcomer matches the base community setting). */
export const WORK_ORDERS_BY_RANK: Record<CommunityRank, number> = {
  newcomer: COMMUNITY_CONFIG.dailyWorkOrders,
  resident: 4,
  contributor: 5,
  proven: 6,
  steward: 8,
}

export interface RankProgressItem {
  label: string
  have: number
  need: number
  met: boolean
}

export interface ActivityProfile {
  playerId: string
  username: string
  rank: CommunityRank
  /** Raw points in the rolling 30-day window and all time (after the daily cap). */
  points30: number
  pointsAll: number
  /** Leaderboard score: points x reliability multiplier. */
  score30: number
  verified: number
  rejected: number
  /** Tasks created but not yet judged. */
  pending: number
  /** verified / judged, or null before any task has been judged. */
  acceptance: number | null
  activeDays30: number
  categories: ActivityCategory[]
  firstActiveAt: number | null
  nextRank: CommunityRank | null
  progress: RankProgressItem[]
  /** True when the next rank also needs a moderator appointment (Steward). */
  needsAppointment: boolean
  frozen: boolean
  votingEligible: boolean
}

export type LeaderboardBoard = "30d" | "week" | "all" | "newcomers"
export const LEADERBOARD_BOARDS: readonly LeaderboardBoard[] = ["30d", "week", "all", "newcomers"]

export interface ActivityLeaderRow {
  playerId: string
  username: string
  rank: CommunityRank
  score: number
}

export type ModAction =
  | { action: "appoint_steward"; playerId: string }
  | { action: "revoke_steward"; playerId: string }
  | { action: "set_rank"; playerId: string; rank: CommunityRank | null }
  | { action: "freeze"; playerId: string; frozen: boolean }
