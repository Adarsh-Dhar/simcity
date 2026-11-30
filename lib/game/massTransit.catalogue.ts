// Mass_Transit_Rank, Rail_Token and Train_Pass numbers (buildit-mechanics-parity-rebuild Req 5).
//
// Every number here is an unsourced placeholder; see docs/parity-sources.md ("Mass Transit catalogue").

/**
 * Cumulative rank progress needed to reach rank `index + 2`: RANK_THRESHOLDS[0] reaches rank 2.
 * Values are the 44 community-observed cumulative point thresholds for ranks 2-45
 * (pack buildit-supplemental-2026-11-30/trains/mass_transit_rank_ladder.csv,
 * community_reference_user_observations) — they replace the previous invented
 * placeholders. Rank-3 reward conflict (1st Class Car vs 1st Class Sleeper)
 * is unresolved and does not affect these thresholds.
 */
export const RANK_THRESHOLDS: readonly number[] = [
  200, 600, 1200, 1800, 2600, 3200, 3700, 4200, 4800, 5300,
  7000, 7600, 8300, 8900, 9600, 10200, 10800, 11500, 12100, 12800,
  16800, 17600, 18400, 19200, 20000, 20800, 21600, 22400, 23200, 24000,
  33000, 34100, 35200, 36200, 37300, 38400, 39400, 40500, 41600, 42600,
  43700, 44800, 45800, 46900,
]
/** Highest Mass_Transit_Rank (thresholds + 1 = 45). */
export const MAX_RANK = RANK_THRESHOLDS.length + 1

/** Per-task award amounts: base + perRank * rank + perRequirement * requirementCount (non-negative integers). */
export const DELIVERY_AWARDS = {
  xp: { base: 10, perRank: 5, perRequirement: 10 },
  railTokens: { base: 1, perRank: 1, perRequirement: 1 },
  passProgress: { base: 5, perRank: 2, perRequirement: 5 },
} as const

export interface TrainPassTierDef {
  /** Cumulative Train_Pass progress at which the tier becomes claimable. */
  threshold: number
  reward: { simoleons?: number; cityCash?: number; railTokens?: number }
}

/** Train_Pass tiers, tier 1 first. */
export const TRAIN_PASS_TIERS: readonly TrainPassTierDef[] = [
  { threshold: 20, reward: { simoleons: 1_000 } },
  { threshold: 60, reward: { railTokens: 5 } },
  { threshold: 120, reward: { simoleons: 4_000 } },
  { threshold: 200, reward: { cityCash: 2 } },
  { threshold: 300, reward: { railTokens: 15 } },
  { threshold: 430, reward: { simoleons: 10_000 } },
  { threshold: 600, reward: { cityCash: 5 } },
  { threshold: 800, reward: { railTokens: 30 } },
]
