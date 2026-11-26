/**
 * Seasons (Req 27.9-27.12, 27.14). Pure logic over one Player's Season state.
 * Seasons run on a fixed cycle, so the Season number at a Server_Time depends
 * only on the config and that time.
 */

export interface SeasonTier {
  /** Progress needed to reach the tier. Ascending across tiers. */
  threshold: number
  simoleons: number
}

export interface SeasonConfig {
  lengthMs: number
  /** Season progress per qualifying Action kind. Other kinds do not qualify. */
  points: Readonly<Record<string, number>>
  tiers: readonly SeasonTier[]
}

const DAY = 86_400_000
export const SEASON_EPOCH_MS = 1_700_000_000_000 - (1_700_000_000_000 % 1000)
export const SEASON_CONFIG: SeasonConfig = {
  lengthMs: 28 * DAY,
  points: { placeBuilding: 5, upgradeBuilding: 8, expandPlot: 12, collectTaxes: 1 },
  tiers: [
    { threshold: 50, simoleons: 500 },
    { threshold: 150, simoleons: 1500 },
    { threshold: 400, simoleons: 4000 },
  ],
}

/** Season number (0-based) containing `now`. */
export function seasonAt(now: number, cfg: SeasonConfig = SEASON_CONFIG): number {
  return Math.floor((now - SEASON_EPOCH_MS) / cfg.lengthMs)
}

export function seasonEnd(season: number, cfg: SeasonConfig = SEASON_CONFIG): number {
  return SEASON_EPOCH_MS + (season + 1) * cfg.lengthMs
}

export interface SeasonProgress {
  season: number
  progress: number
  /** Indexes into `tiers` that have been claimed. */
  claimed: readonly number[]
}

export const emptyProgress = (season: number): SeasonProgress => ({ season, progress: 0, claimed: [] })

/** Req 27.9: adds the Config value for the Action; non-qualifying Actions change nothing. */
export function addProgress(p: SeasonProgress, actionKind: string, cfg: SeasonConfig = SEASON_CONFIG): SeasonProgress {
  const pts = cfg.points[actionKind]
  if (!(pts > 0)) return p
  return { ...p, progress: p.progress + pts }
}

/** Req 27.10: every reached, unclaimed tier index, ascending (includes all tiers crossed at once). */
export function claimableTiers(p: SeasonProgress, cfg: SeasonConfig = SEASON_CONFIG): number[] {
  const out: number[] = []
  cfg.tiers.forEach((t, i) => {
    if (p.progress >= t.threshold && !p.claimed.includes(i)) out.push(i)
  })
  return out
}

export type ClaimError = "tier_not_reached" | "tier_already_claimed" | "unknown_tier"
export type ClaimResult =
  | { ok: true; progress: SeasonProgress; simoleons: number }
  | { ok: false; error: ClaimError }

/** Req 27.10, 27.11: grants a reached tier once; otherwise rejects with a reason and no reward. */
export function claimTier(p: SeasonProgress, tier: number, cfg: SeasonConfig = SEASON_CONFIG): ClaimResult {
  const t = cfg.tiers[tier]
  if (!t) return { ok: false, error: "unknown_tier" }
  if (p.claimed.includes(tier)) return { ok: false, error: "tier_already_claimed" }
  if (p.progress < t.threshold) return { ok: false, error: "tier_not_reached" }
  return { ok: true, progress: { ...p, claimed: [...p.claimed, tier] }, simoleons: t.simoleons }
}

/**
 * Req 27.12: moves a Player to `currentSeason`. Unclaimed rewards of an older
 * Season are forfeited (returned for the audit log) and progress restarts at zero.
 */
export function rolloverProgress(
  p: SeasonProgress,
  currentSeason: number,
  cfg: SeasonConfig = SEASON_CONFIG,
): { progress: SeasonProgress; forfeited: number[] } {
  if (p.season >= currentSeason) return { progress: p, forfeited: [] }
  return { progress: emptyProgress(currentSeason), forfeited: claimableTiers(p, cfg) }
}
