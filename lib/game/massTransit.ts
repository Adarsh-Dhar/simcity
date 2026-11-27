// Mass_Transit_Rank, Rail_Tokens and Train_Pass (buildit-mechanics-parity-rebuild Req 5).
import { addCurrency, duplicateAction, withIdempotencyKey } from "./engine"
import { DELIVERY_AWARDS, MAX_RANK, RANK_THRESHOLDS, TRAIN_PASS_TIERS } from "./massTransit.catalogue"
import type { ActionResult, CityState, DeliveryTask } from "./types"

export type MassTransitState = NonNullable<CityState["massTransit"]>

const EMPTY: MassTransitState = { rankProgress: 0, rank: 1, railTokens: 0, passProgress: 0, passClaims: [] }

/** Rank reached by a cumulative progress value: one level per threshold reached, capped at MAX_RANK. */
export function rankForProgress(progress: number): number {
  let rank = 1
  for (const t of RANK_THRESHOLDS) if (progress >= t) rank++
  return Math.min(MAX_RANK, rank)
}

/** XP, Rail_Token and Train_Pass amounts for completing `task` at `rank`. */
export function deliveryAward(task: Pick<DeliveryTask, "requirements">, rank: number): { xp: number; railTokens: number; passProgress: number } {
  const n = task.requirements.length
  const calc = (a: { base: number; perRank: number; perRequirement: number }) => Math.max(0, Math.floor(a.base + a.perRank * rank + a.perRequirement * n))
  return { xp: calc(DELIVERY_AWARDS.xp), railTokens: calc(DELIVERY_AWARDS.railTokens), passProgress: calc(DELIVERY_AWARDS.passProgress) }
}

/** Credit XP, Rail_Tokens and Train_Pass progress for one completed Delivery_Task. Call once per completion. */
export function creditDelivery(city: CityState, task: Pick<DeliveryTask, "requirements">): CityState {
  const mt = city.massTransit ?? EMPTY
  const award = deliveryAward(task, mt.rank)
  const rankProgress = mt.rankProgress + award.xp
  return {
    ...city,
    massTransit: {
      ...mt,
      rankProgress,
      rank: Math.max(mt.rank, rankForProgress(rankProgress)),
      railTokens: mt.railTokens + award.railTokens,
      passProgress: mt.passProgress + award.passProgress,
    },
  }
}

/** Tiers (1-based) whose threshold is reached and that are not yet claimed. */
export function claimableTrainPassTiers(city: CityState): number[] {
  const mt = city.massTransit ?? EMPTY
  const out: number[] = []
  TRAIN_PASS_TIERS.forEach((t, i) => {
    if (mt.passProgress >= t.threshold && !mt.passClaims.includes(i + 1)) out.push(i + 1)
  })
  return out
}

/** Claim a Train_Pass tier reward exactly once; unavailable or already-claimed tiers leave the city unchanged. */
export function claimTrainPassTier(city: CityState, tier: number, now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const def = Number.isInteger(tier) ? TRAIN_PASS_TIERS[tier - 1] : undefined
  if (!def) return { ok: false, error: { code: "not_found", message: "Unknown Train_Pass tier." } }
  const mt = city.massTransit ?? EMPTY
  if (mt.passClaims.includes(tier) || mt.passProgress < def.threshold) {
    return { ok: false, error: { code: "invalid_state", message: "That Train_Pass reward is unavailable." } }
  }
  let state: CityState = {
    ...city,
    massTransit: { ...mt, passClaims: [...mt.passClaims, tier].sort((a, b) => a - b), railTokens: mt.railTokens + (def.reward.railTokens ?? 0) },
  }
  const reason = `Train_Pass tier ${tier}`
  if (def.reward.simoleons) state = addCurrency(state, "simoleons", def.reward.simoleons, reason, now).state
  if (def.reward.cityCash) state = addCurrency(state, "cityCash", def.reward.cityCash, reason, now).state
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey) }
}
