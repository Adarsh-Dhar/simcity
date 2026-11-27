// Mayor's Pass catalogue (buildit-mechanics-parity-rebuild Req 12). Every export has a row in docs/parity-sources.md.
// EA publishes season lengths of 3 to 6 weeks, but this repository holds no sourced start/end dates, tier
// thresholds or per-tier rewards, so the calendar below is unsourced (placeholder windows, TUNE). The tier
// thresholds and rewards reuse the existing `MAYORS_PASS_THRESHOLDS` and `MAYORS_PASS_REWARDS` tables of config.ts.

import { MAYORS_PASS_REWARDS, MAYORS_PASS_THRESHOLDS, PASS_TRACKS, type PassReward, type PassTrackId } from "./config"

export interface PassTierDef {
  /** 1-based tier number. */
  tier: number
  /** Cumulative season points needed to reach the tier. */
  threshold: number
  /** The reward of this tier on each Pass_Track. */
  rewards: Readonly<Record<PassTrackId, PassReward>>
}

export interface PassSeasonDef {
  id: string
  /** Start instant, inclusive, ISO 8601 in UTC. */
  startsAtUtc: string
  /** End instant, exclusive, ISO 8601 in UTC. */
  endsAtUtc: string
  tiers: readonly PassTierDef[]
}

function buildTiers(): readonly PassTierDef[] {
  return MAYORS_PASS_THRESHOLDS.map((threshold, i): PassTierDef => ({
    tier: i + 1,
    threshold,
    rewards: Object.fromEntries(PASS_TRACKS.map((track) => [track, MAYORS_PASS_REWARDS[track][i] ?? {}])) as Record<PassTrackId, PassReward>,
  }))
}

/** Seasons in ascending order of start; windows do not overlap. Gaps between seasons are allowed. */
export const SEASON_CALENDAR: readonly PassSeasonDef[] = [
  { id: "season_2026_10", startsAtUtc: "2026-10-05T00:00:00.000Z", endsAtUtc: "2026-11-02T00:00:00.000Z", tiers: buildTiers() },
  { id: "season_2026_11", startsAtUtc: "2026-11-02T00:00:00.000Z", endsAtUtc: "2026-12-14T00:00:00.000Z", tiers: buildTiers() },
  { id: "season_2027_01", startsAtUtc: "2027-01-04T00:00:00.000Z", endsAtUtc: "2027-02-01T00:00:00.000Z", tiers: buildTiers() },
]

/** Pass points one player may earn per pass week; awards above it are discarded. */
export const PASS_WEEKLY_POINT_CAP = 500

/** Length of one pass week, counted from the season start. */
export const PASS_WEEK_MS = 7 * 24 * 60 * 60 * 1000
