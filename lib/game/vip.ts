// VIP Club rules (buildit-mechanics-parity-rebuild Req 14). Pure functions only.
// Points are earned per Eligible_Purchase and reset each UTC month. A tier reward is granted once per month,
// either by a claim or automatically when the month ends.
import { addCurrency } from "./engine"
import type { CityState } from "./types"
import { VIP_MONTHLY_TIERS, VIP_PERMANENT_CONVERSION_DIVISOR, VIP_PURCHASE_POINTS, type VipMonthlyTier, type VipReward } from "./vip.catalogue"

export { VIP_MONTHLY_TIERS }
export type { VipMonthlyTier, VipReward }

type VipState = NonNullable<CityState["vip"]>

/** A reward delivered automatically at month end (Req 14.4). The caller records it with the player. */
export interface VipDelivery {
  /** The VIP_Month that ended ("YYYY-MM"). */
  month: string
  /** Index into `VIP_MONTHLY_TIERS`. */
  tier: number
  reward: VipReward
}

/** The UTC VIP_Month of `now` as "YYYY-MM". */
export function vipMonthKey(now: number): string {
  const d = new Date(now)
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`
}

/** VIP points for an Eligible_Purchase; undefined when the purchase is not eligible (Req 14.2). */
export function eligiblePurchasePoints(purchaseId: string): number | undefined {
  return Object.hasOwn(VIP_PURCHASE_POINTS, purchaseId) ? VIP_PURCHASE_POINTS[purchaseId] : undefined
}

function freshVip(month: string): VipState {
  return { monthlyPoints: 0, monthKey: month, claimedThisMonth: [], lastRolloverMonth: month }
}

/** The tier indices whose threshold `points` reaches. */
function reachedTiers(points: number): number[] {
  const out: number[] = []
  VIP_MONTHLY_TIERS.forEach((t, i) => {
    if (points >= t.threshold) out.push(i)
  })
  return out
}

function grant(city: CityState, reward: VipReward, now: number, key: string): CityState {
  let state = city
  if (reward.simoleons) state = addCurrency(state, "simoleons", reward.simoleons, "VIP Club reward", now, key, "currency_award").state
  if (reward.cityCash) state = addCurrency(state, "cityCash", reward.cityCash, "VIP Club reward", now, key, "currency_award").state
  return state
}

/**
 * Ends any earlier VIP_Month: delivers each reached but unclaimed tier reward, resets points to 0 and starts the
 * month of `now`. Idempotent per month: it does nothing once `lastRolloverMonth` equals the month of `now`, or when
 * the stored month is not earlier than it (Req 14.3, 14.4, 14.8).
 */
export function rolloverVipMonth(city: CityState, now: number): { city: CityState; autoDelivered: VipDelivery[] } {
  const month = vipMonthKey(now)
  const vip = city.vip
  if (!vip) return { city: { ...city, vip: freshVip(month) }, autoDelivered: [] }
  if (vip.lastRolloverMonth === month || vip.monthKey >= month) return { city, autoDelivered: [] }
  let state = city
  const autoDelivered: VipDelivery[] = []
  for (const tier of reachedTiers(vip.monthlyPoints)) {
    if (vip.claimedThisMonth.includes(tier)) continue
    const reward = VIP_MONTHLY_TIERS[tier].reward
    state = grant(state, reward, now, `vip-rollover:${vip.monthKey}:${tier}`)
    autoDelivered.push({ month: vip.monthKey, tier, reward })
  }
  return { city: { ...state, vip: freshVip(month) }, autoDelivered }
}

/** The city's VIP state for the month of `now`; an earlier month's points do not carry over. */
export function currentVip(city: CityState, now: number): VipState {
  const month = vipMonthKey(now)
  const vip = city.vip
  return vip && vip.monthKey >= month ? vip : { monthlyPoints: 0, monthKey: month, claimedThisMonth: [], lastRolloverMonth: vip?.lastRolloverMonth }
}

/**
 * Adds the points of an Eligible_Purchase to the current month (Req 14.1). A purchase that is not eligible leaves the
 * city unchanged (Req 14.2). Any ended month is rolled over first. Returns the points added.
 */
export function addEligiblePurchasePoints(city: CityState, purchaseId: string, now: number): { city: CityState; autoDelivered: VipDelivery[]; added: number } {
  const points = eligiblePurchasePoints(purchaseId)
  if (points === undefined) return { city, autoDelivered: [], added: 0 }
  const rolled = rolloverVipMonth(city, now)
  const vip = rolled.city.vip as VipState
  return { city: { ...rolled.city, vip: { ...vip, monthlyPoints: vip.monthlyPoints + points } }, autoDelivered: rolled.autoDelivered, added: points }
}

export type VipClaimCheck =
  | { ok: true; tier: number; reward: VipReward }
  | { ok: false; code: "unknown_tier" | "already_claimed" | "not_reached" }

/** Whether tier `tier` can be claimed with `points` this month and the already claimed tier indices (Req 14.6, 14.7). */
export function checkVipTierClaim(points: number, claimed: readonly number[], tier: number): VipClaimCheck {
  if (!Number.isInteger(tier) || tier < 0 || tier >= VIP_MONTHLY_TIERS.length) return { ok: false, code: "unknown_tier" }
  if (claimed.includes(tier)) return { ok: false, code: "already_claimed" }
  if (points < VIP_MONTHLY_TIERS[tier].threshold) return { ok: false, code: "not_reached" }
  return { ok: true, tier, reward: VIP_MONTHLY_TIERS[tier].reward }
}

export type VipClaimResult =
  | { ok: true; city: CityState; autoDelivered: VipDelivery[]; reward: VipReward }
  | { ok: false; code: "unknown_tier" | "already_claimed" | "not_reached" }

/** Claims a tier of the current month once. A rejected claim returns no city, so balances and points stay unchanged. */
export function claimVipTier(city: CityState, tier: number, now: number, idempotencyKey?: string): VipClaimResult {
  const rolled = rolloverVipMonth(city, now)
  const vip = rolled.city.vip as VipState
  const check = checkVipTierClaim(vip.monthlyPoints, vip.claimedThisMonth, tier)
  if (!check.ok) return check
  const state = grant(rolled.city, check.reward, now, idempotencyKey ?? `vip-claim:${vip.monthKey}:${tier}`)
  return {
    ok: true,
    city: { ...state, vip: { ...vip, claimedThisMonth: [...vip.claimedThisMonth, tier] } },
    autoDelivered: rolled.autoDelivered,
    reward: check.reward,
  }
}

/** The lowest tier above `points` and the points still needed; undefined at the highest tier (Req 14.9). */
export function nextVipTier(points: number): { tier: number; threshold: number; reward: VipReward; pointsNeeded: number } | undefined {
  const tier = VIP_MONTHLY_TIERS.findIndex((t) => points < t.threshold)
  if (tier < 0) return undefined
  const { threshold, reward } = VIP_MONTHLY_TIERS[tier]
  return { tier, threshold, reward, pointsNeeded: threshold - points }
}

/** Time until the VIP_Month of `now` ends, in whole days, hours and minutes (Req 14.9). */
export function vipTimeRemaining(now: number): { ms: number; days: number; hours: number; minutes: number } {
  const d = new Date(now)
  const ms = Math.max(0, Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) - now)
  const totalMinutes = Math.floor(ms / 60_000)
  return { ms, days: Math.floor(totalMinutes / 1_440), hours: Math.floor((totalMinutes % 1_440) / 60), minutes: totalMinutes % 60 }
}

/**
 * One-time migration of permanent VIP points to the current month's points (Req 14.10, 14.11). Guarded by
 * `vipMigratedAt`: a second run returns the city unchanged. `permanentPoints` is kept unchanged by the caller for the
 * Change_Log; it is returned so the conversion can be recorded.
 */
export function convertPermanentVipPoints(
  city: CityState,
  permanentPoints: number,
  now: number,
): { city: CityState; convertedPoints: number; permanentPoints: number } {
  if (city.vipMigratedAt !== undefined) return { city, convertedPoints: 0, permanentPoints }
  const safe = Number.isFinite(permanentPoints) && permanentPoints > 0 ? Math.floor(permanentPoints) : 0
  const convertedPoints = Math.floor(safe / VIP_PERMANENT_CONVERSION_DIVISOR)
  const month = vipMonthKey(now)
  const existing = city.vip && city.vip.monthKey === month ? city.vip : freshVip(month)
  return {
    city: { ...city, vip: { ...existing, monthlyPoints: convertedPoints }, vipMigratedAt: now },
    convertedPoints,
    permanentPoints: safe,
  }
}
