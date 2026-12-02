/**
 * Pure Leaderboard ranking (Req 21.5, 21.9, 21.10). Players are ordered by
 * metric value descending, then by the earliest time the metric reached its
 * current value, then by the lowest Account id. The comparison is a strict
 * total order over distinct Account ids.
 */
export const LEADERBOARD_METRICS = [
  "population",
  "level",
  "achievements",
  "trade_volume",
  "exports",
  "wealth",
  "buildings",
  "weekly_trade_volume",
] as const
export type LeaderboardMetric = (typeof LEADERBOARD_METRICS)[number]
export const LEADERBOARD_TOP_N = 100

export interface LeaderboardInput {
  accountId: string
  value: number
  /** Time (ms) the metric first reached `value`. */
  reachedAt: number
}
export interface RankedEntry extends LeaderboardInput {
  /** 1-based, unique per Account. */
  rank: number
}

function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

export function compareEntries(a: LeaderboardInput, b: LeaderboardInput): number {
  if (a.value !== b.value) return b.value - a.value
  if (a.reachedAt !== b.reachedAt) return a.reachedAt - b.reachedAt
  return compareStrings(a.accountId, b.accountId)
}

/** Ranks every entry 1..n. Duplicate Account ids keep only the first occurrence. */
export function rankEntries(entries: readonly LeaderboardInput[]): RankedEntry[] {
  const seen = new Set<string>()
  const unique = entries.filter((e) => (seen.has(e.accountId) ? false : (seen.add(e.accountId), true)))
  return unique.sort(compareEntries).map((e, i) => ({ ...e, rank: i + 1 }))
}

export interface LeaderboardView {
  top: RankedEntry[]
  /** The caller's own entry, whether or not it is in `top`; null if not on the board. */
  own: RankedEntry | null
}

/** Top `limit` entries plus the caller's own rank and value (Req 21.2-21.4). */
export function buildLeaderboard(
  entries: readonly LeaderboardInput[],
  accountId: string,
  limit: number = LEADERBOARD_TOP_N,
): LeaderboardView {
  const ranked = rankEntries(entries)
  return { top: ranked.slice(0, limit), own: ranked.find((e) => e.accountId === accountId) ?? null }
}
