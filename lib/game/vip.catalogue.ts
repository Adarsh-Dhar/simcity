// VIP Club catalogue (buildit-mechanics-parity-rebuild Req 14). Every export has a row in docs/parity-sources.md.
// EA states that eligible Webstore offers display their VIP point value and that points reset monthly,
// but it does not publish the per-offer values, the tier thresholds or the tier rewards. These are unsourced.

export interface VipReward {
  simoleons?: number
  cityCash?: number
}

export interface VipMonthlyTier {
  /** Monthly VIP points needed to reach the tier. */
  threshold: number
  reward: VipReward
}

/** Monthly tiers in ascending order of threshold. Points and rewards reset each UTC month. */
export const VIP_MONTHLY_TIERS: readonly VipMonthlyTier[] = [
  { threshold: 100, reward: { simoleons: 5_000 } },
  { threshold: 300, reward: { simoleons: 15_000, cityCash: 5 } },
  { threshold: 800, reward: { simoleons: 40_000, cityCash: 10 } },
  { threshold: 2_000, reward: { simoleons: 100_000, cityCash: 25 } },
  { threshold: 5_000, reward: { simoleons: 250_000, cityCash: 60 } },
]

/** VIP points per Eligible_Purchase, keyed by store item id. Items absent from this table earn nothing. */
export const VIP_PURCHASE_POINTS: Readonly<Record<string, number>> = {
  pass_premium: 100,
  pass_premium_plus: 250,
  bundle_starter: 30,
  bundle_explorer: 60,
}

/** Conversion of permanent VIP points to the current month's points: floor(permanent / divisor). */
export const VIP_PERMANENT_CONVERSION_DIVISOR = 10
