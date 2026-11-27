// Mass_Transit_Rank, Rail_Token and Train_Pass numbers (buildit-mechanics-parity-rebuild Req 5).
//
// Every number here is an unsourced placeholder; see docs/parity-sources.md ("Mass Transit catalogue").

/** Cumulative rank progress needed to reach rank `index + 2`: RANK_THRESHOLDS[0] reaches rank 2. */
export const RANK_THRESHOLDS: readonly number[] = [100, 300, 700, 1_400, 2_500, 4_200, 6_600, 10_000, 15_000]
/** Highest Mass_Transit_Rank (thresholds + 1). */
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
