import { VIP_MONTHLY_TIERS, claimVipTier, currentVip, nextVipTier, vipTimeRemaining } from "../game/vip"
import { ERROR_CODES } from "../shared/errorCodes"
import { withTransaction } from "./db"
import { loadCity } from "./cities"
import { mutateStore, storeFail, type MutationInput, type StoreOutcome } from "./store"
import type { CityState } from "../game/types"

/**
 * VIP Club orchestration (Req 14.1, 14.4, 14.8, 14.9). Monthly points live in `city.vip`. They are awarded by
 * `addEligiblePurchasePoints` inside the purchase transactions (`purchaseItem`, `purchaseMayorsPass`). A month
 * rollover and a claim run inside `mutateStore`, so the City row lock, the reward grant, the points reset and the
 * ledger rows commit together. `rolloverVipMonth` is idempotent per month, so a repeated call delivers nothing.
 */

const tierId = (i: number) => `tier_${i}`

/** The panel view for `now` (Req 14.1, 14.9): monthly points, tier states, next tier and time remaining. */
export function vipView(city: CityState, now: number) {
  const vip = currentVip(city, now)
  const next = nextVipTier(vip.monthlyPoints)
  const remaining = vipTimeRemaining(now)
  return {
    simulated: true,
    points: vip.monthlyPoints,
    monthKey: vip.monthKey,
    nextTier: next ? { id: tierId(next.tier), threshold: next.threshold, reward: next.reward, pointsNeeded: next.pointsNeeded } : null,
    timeRemaining: remaining,
    milestones: VIP_MONTHLY_TIERS.map((t, i) => {
      const claimed = vip.claimedThisMonth.includes(i)
      return { id: tierId(i), points: t.threshold, reward: t.reward, claimed, claimable: !claimed && vip.monthlyPoints >= t.threshold }
    }),
  }
}

/** The Account's monthly VIP points, tier states, next tier and time remaining (Req 14.9). Read only. */
export async function getVipClub(accountId: string, clock: () => number = Date.now): Promise<StoreOutcome> {
  return withTransaction(async (client): Promise<StoreOutcome> => {
    const loaded = await loadCity(accountId, { db: client })
    if (!loaded.ok) return storeFail(loaded.error)
    const now = clock()
    return {
      ok: true,
      replayed: false,
      body: { city: loaded.city.state, cityVersion: loaded.city.version, serverTime: now, vip: vipView(loaded.city.state, now) },
    }
  })
}

/**
 * Rolls over an ended month (delivering unclaimed reached tier rewards), then claims one tier of the current
 * month once; a repeated claim is rejected and grants nothing (Req 14.4, 14.7, 14.8).
 */
export function claimVipMilestone(input: MutationInput & { milestoneId: string }): Promise<StoreOutcome> {
  return mutateStore(input, async (_db, stored, now) => {
    const match = /^tier_(\d+)$/.exec(input.milestoneId)
    const tier = match ? Number(match[1]) : -1
    const claim = claimVipTier(stored.state, tier, now, input.idempotencyKey)
    if (!claim.ok) {
      return storeFail(claim.code === "unknown_tier" ? ERROR_CODES.notFound : ERROR_CODES.invalidRequest, { claim: claim.code })
    }
    return {
      ok: true,
      state: claim.city,
      reason: `vip_claim:${input.milestoneId}`,
      lines: [],
      audit: { type: "vip_claim", details: { milestoneId: input.milestoneId, reward: claim.reward, autoDelivered: claim.autoDelivered } },
      extra: () => ({ reward: claim.reward, autoDelivered: claim.autoDelivered, vip: vipView(claim.city, now) }),
    }
  })
}
