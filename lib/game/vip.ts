// VIP Club rules (buildit-parity-gap-closure Req 14.5 to 14.7). Pure functions only.
// VIP points accrue as City Cash spent times VIP_RATE; each milestone reward is granted once.
import { addCurrency } from "./engine"
import type { CityState } from "./types"
import { VIP_RATE } from "./tuning"

export { VIP_RATE }

export interface VipMilestone {
  id: string
  /** VIP points needed to claim. */
  points: number
  reward: { simoleons?: number; cityCash?: number }
}

/** Milestones in ascending order of points. Values are unsourced placeholders. */
export const VIP_MILESTONES: readonly VipMilestone[] = [
  { id: "vip_1", points: 500, reward: { simoleons: 5_000 } },
  { id: "vip_2", points: 2_000, reward: { simoleons: 15_000, cityCash: 5 } },
  { id: "vip_3", points: 5_000, reward: { simoleons: 40_000, cityCash: 10 } },
  { id: "vip_4", points: 12_000, reward: { simoleons: 100_000, cityCash: 25 } },
  { id: "vip_5", points: 30_000, reward: { simoleons: 250_000, cityCash: 60 } },
]

/** VIP points earned by spending `cityCashSpent` City Cash; non-positive or invalid spends earn nothing. */
export function vipPointsForSpend(cityCashSpent: number): number {
  if (!Number.isFinite(cityCashSpent) || cityCashSpent <= 0) return 0
  return Math.floor(cityCashSpent) * VIP_RATE
}

export type VipClaimCheck =
  | { ok: true; milestone: VipMilestone }
  | { ok: false; code: "unknown_milestone" | "already_claimed" | "not_reached" }

/** Whether `milestoneId` can be claimed with `points` and the already claimed ids. */
export function checkVipClaim(points: number, claimed: readonly string[], milestoneId: string): VipClaimCheck {
  const milestone = VIP_MILESTONES.find((m) => m.id === milestoneId)
  if (!milestone) return { ok: false, code: "unknown_milestone" }
  if (claimed.includes(milestoneId)) return { ok: false, code: "already_claimed" }
  if (points < milestone.points) return { ok: false, code: "not_reached" }
  return { ok: true, milestone }
}

/** Grants the milestone reward to the City. */
export function applyVipReward(city: CityState, milestone: VipMilestone, now: number, idempotencyKey?: string): CityState {
  let state = city
  if (milestone.reward.simoleons) state = addCurrency(state, "simoleons", milestone.reward.simoleons, "VIP Club reward", now, idempotencyKey, "currency_award").state
  if (milestone.reward.cityCash) state = addCurrency(state, "cityCash", milestone.reward.cityCash, "VIP Club reward", now, idempotencyKey, "currency_award").state
  return state
}
