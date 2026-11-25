// Achievements (Req 15). A metric only ever grows; a tier is "ready to claim"
// when metric >= threshold and the tier index is not in claimedTiers.

import { ACHIEVEMENTS, ACHIEVEMENT_ACTION_AMOUNTS, CITY_CASH_REWARDS, SPECIAL_ITEMS, type AchievementMetric, type SpecialItemId } from "./config"
import { addCurrency, addSpecialItem, duplicateAction, gainXp, withIdempotencyKey } from "./engine"
import type { ActionResult, AchievementProgress, CityState } from "./types"

function progressOf(state: CityState, id: string): AchievementProgress {
  return state.achievements[id] ?? { id, metric: 0, claimedTiers: [] }
}

/**
 * Raise every Achievement tracking `metric`. Adds `count` times the Config's
 * per-action amount. Non-positive or non-finite amounts are ignored, so a
 * metric never decreases. All crossed tiers become claimable implicitly
 * (metric >= threshold).
 */
export function bumpAchievement(state: CityState, metric: AchievementMetric, count = 1): CityState {
  const amount = Math.floor(count * ACHIEVEMENT_ACTION_AMOUNTS[metric])
  if (!Number.isFinite(amount) || amount <= 0) return state
  let achievements = state.achievements
  for (const def of ACHIEVEMENTS) {
    if (def.metric !== metric) continue
    const current = progressOf(state, def.id)
    achievements = { ...achievements, [def.id]: { ...current, metric: current.metric + amount } }
  }
  return achievements === state.achievements ? state : { ...state, achievements }
}

/** Raise a metric to at least `value` (for derived metrics such as Population). Never lowers it. */
export function raiseAchievementMetric(state: CityState, metric: AchievementMetric, value: number): CityState {
  if (!Number.isFinite(value)) return state
  let achievements = state.achievements
  for (const def of ACHIEVEMENTS) {
    if (def.metric !== metric) continue
    const current = progressOf(state, def.id)
    const next = Math.floor(value)
    if (next <= current.metric) continue
    achievements = { ...achievements, [def.id]: { ...current, metric: next } }
  }
  return achievements === state.achievements ? state : { ...state, achievements }
}

export function claimAchievementTier(city: CityState, achievementId: string, tierIndex: number, now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const def = ACHIEVEMENTS.find((a) => a.id === achievementId)
  if (!def) return { ok: false, error: { code: "not_found", message: "Achievement not found." } }
  if (!Number.isInteger(tierIndex) || tierIndex < 0 || tierIndex >= def.tiers.length) {
    return { ok: false, error: { code: "not_found", message: "Achievement tier not found." } }
  }
  const progress = progressOf(city, def.id)
  if (progress.claimedTiers.includes(tierIndex)) return { ok: false, error: { code: "already_settled", message: "Reward already claimed." } }
  if (progress.metric < def.tiers[tierIndex]) return { ok: false, error: { code: "invalid_state", message: "That tier hasn't been reached yet." } }

  const reward = def.rewards[tierIndex] ?? {}
  const items = Object.entries(reward.specialItems ?? {}) as [SpecialItemId, number][]
  for (const [id, qty] of items) {
    if ((city.specialItems[id] ?? 0) + qty > SPECIAL_ITEMS[id].maxHeld) {
      return { ok: false, error: { code: "storage_full", message: `No room for ${SPECIAL_ITEMS[id].name}.` } }
    }
  }

  const reason = `Achievement: ${def.name} tier ${tierIndex + 1}`
  let state: CityState = {
    ...city,
    achievements: { ...city.achievements, [def.id]: { ...progress, claimedTiers: [...progress.claimedTiers, tierIndex].sort((a, b) => a - b) } },
  }
  if (reward.simoleons) state = addCurrency(state, "simoleons", reward.simoleons, reason, now, idempotencyKey, "currency_award").state
  const cityCash = (reward.cityCash ?? 0) + CITY_CASH_REWARDS.achievementTier
  if (cityCash > 0) state = addCurrency(state, "cityCash", cityCash, reason, now, idempotencyKey, "currency_award").state
  for (const [id, qty] of items) if (qty > 0) state = addSpecialItem(state, id, qty, reason, now, idempotencyKey).state
  const { state: xpState, events } = gainXp(state, reward.xp ?? 0, now)
  return { ok: true, state: withIdempotencyKey(xpState, idempotencyKey), events }
}
