// Mayor's Pass rules (buildit-parity-completion Req 15).
// Pure functions only. Three parallel tracks (Free, Premium, Premium_Plus) of
// MAYORS_PASS.tiers tiers each. A tier is reached when pass points meet its
// threshold in config; each tier reward is claimed once per track. The Free
// track needs no purchase. After the season ends no new claims are accepted,
// but anything already granted stays.

import {
  MAYORS_PASS,
  MAYORS_PASS_REWARDS,
  MAYORS_PASS_THRESHOLDS,
  PASS_TRACKS,
  SPECIAL_ITEMS,
  type MaterialId,
  type PassReward,
  type PassTrackId,
  type SpecialItemId,
} from "./config"
import { addCurrency, addSpecialItem, duplicateAction, tryAddToInventory, withIdempotencyKey } from "./engine"
import type { ActionResult, CityState } from "./types"

export type { PassReward, PassTrackId }

export interface PassProgress {
  points: number
  premiumUnlocked: boolean
  premiumPlusUnlocked: boolean
}

/** Claimed tiers per track (a set of tier numbers, 1-based). */
export type PassClaims = Readonly<Record<PassTrackId, readonly number[]>>

export const EMPTY_PASS_CLAIMS: PassClaims = { free: [], premium: [], premium_plus: [] }

export interface PassSeason {
  index: number
  startsAt: number
  endsAt: number
}

export type PassClaimErrorCode = "invalid_tier" | "tier_not_reached" | "locked_track" | "already_claimed" | "season_ended"

export type PassClaimCheck = { ok: true; reward: PassReward } | { ok: false; code: PassClaimErrorCode; message: string }

/** Season windows are consecutive, fixed-length and anchored at the Unix epoch. */
export function passSeasonAt(now: number): PassSeason {
  const index = Math.floor(Math.max(0, now) / MAYORS_PASS.seasonMs)
  return { index, startsAt: index * MAYORS_PASS.seasonMs, endsAt: (index + 1) * MAYORS_PASS.seasonMs }
}

/** Highest tier reached with `points` (0..tiers). Monotonic in points (Req 15.2). */
export function tierForPoints(points: number): number {
  const p = Number.isFinite(points) ? Math.max(0, points) : 0
  let tier = 0
  for (const threshold of MAYORS_PASS_THRESHOLDS) {
    if (p >= threshold) tier++
    else break
  }
  return tier
}

/** Points needed to complete every tier; the Free track is completable by earning this many (Req 15.9). */
export function pointsToCompleteTrack(): number {
  return MAYORS_PASS_THRESHOLDS[MAYORS_PASS_THRESHOLDS.length - 1] ?? 0
}

export function isTrackUnlocked(progress: Pick<PassProgress, "premiumUnlocked" | "premiumPlusUnlocked">, track: PassTrackId): boolean {
  if (track === "free") return true
  if (track === "premium") return progress.premiumUnlocked || progress.premiumPlusUnlocked
  return progress.premiumPlusUnlocked
}

/** Unlock a track after a Simulated_Purchase. Premium_Plus includes Premium. Earned tiers become claimable (Req 15.5). */
export function unlockTrack(progress: PassProgress, track: "premium" | "premium_plus"): PassProgress {
  return track === "premium"
    ? { ...progress, premiumUnlocked: true }
    : { ...progress, premiumUnlocked: true, premiumPlusUnlocked: true }
}

export function addPassPoints(progress: PassProgress, points: number): PassProgress {
  const add = Number.isFinite(points) ? Math.max(0, Math.floor(points)) : 0
  return { ...progress, points: progress.points + add }
}

export function passReward(track: PassTrackId, tier: number): PassReward | undefined {
  return MAYORS_PASS_REWARDS[track][tier - 1]
}

/** Validate a claim without changing anything (Req 15.3, 15.6, 15.7). */
export function checkPassClaim(
  progress: PassProgress,
  claims: PassClaims,
  track: PassTrackId,
  tier: number,
  now: number,
  season: PassSeason = passSeasonAt(now),
): PassClaimCheck {
  if (!PASS_TRACKS.includes(track) || !Number.isInteger(tier) || tier < 1 || tier > MAYORS_PASS.tiers) {
    return { ok: false, code: "invalid_tier", message: "That tier does not exist." }
  }
  if (now >= season.endsAt) return { ok: false, code: "season_ended", message: "This season has ended." }
  if (!isTrackUnlocked(progress, track)) return { ok: false, code: "locked_track", message: "Unlock this track to claim its rewards." }
  if (tier > tierForPoints(progress.points)) return { ok: false, code: "tier_not_reached", message: "You have not reached that tier yet." }
  if (claims[track].includes(tier)) return { ok: false, code: "already_claimed", message: "That reward was already claimed." }
  const reward = passReward(track, tier)
  if (!reward) return { ok: false, code: "invalid_tier", message: "That tier does not exist." }
  return { ok: true, reward }
}

/** Claim a tier: returns the new claims set and the reward granted exactly once (Req 15.3). */
export function claimPassTier(
  progress: PassProgress,
  claims: PassClaims,
  track: PassTrackId,
  tier: number,
  now: number,
  season: PassSeason = passSeasonAt(now),
): { ok: true; claims: PassClaims; reward: PassReward } | { ok: false; code: PassClaimErrorCode; message: string } {
  const check = checkPassClaim(progress, claims, track, tier, now, season)
  if (!check.ok) return check
  return { ok: true, claims: { ...claims, [track]: [...claims[track], tier].sort((a, b) => a - b) }, reward: check.reward }
}

/** Tiers a Player could claim right now on `track`. */
export function claimableTiers(progress: PassProgress, claims: PassClaims, track: PassTrackId, now: number, season: PassSeason = passSeasonAt(now)): number[] {
  const out: number[] = []
  for (let tier = 1; tier <= MAYORS_PASS.tiers; tier++) {
    if (checkPassClaim(progress, claims, track, tier, now, season).ok) out.push(tier)
  }
  return out
}

export type PassTierState = "claimed" | "claimable" | "locked"

/** Display state of one tier on one track (Req 15.8). */
export function passTierState(progress: PassProgress, claims: PassClaims, track: PassTrackId, tier: number, now: number, season?: PassSeason): PassTierState {
  if (claims[track].includes(tier)) return "claimed"
  return checkPassClaim(progress, claims, track, tier, now, season).ok ? "claimable" : "locked"
}

/**
 * Apply a pass reward to a City. Currencies and Special_Items are credited (capped at
 * the item's maxHeld); materials are all-or-nothing against Storage_Capacity. Seasonal
 * buildings and decorations are returned as ownership grants for the caller to record.
 */
export function applyPassReward(
  city: CityState,
  reward: PassReward,
  now: number,
  idempotencyKey?: string,
): { ok: true; state: CityState; ownership: { seasonalBuilding?: string; decoration?: string } } | Extract<ActionResult, { ok: false }> {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate && duplicate.ok) return { ok: true, state: duplicate.state, ownership: {} }

  let state = city
  const materials = Object.entries(reward.materials ?? {}) as [MaterialId, number][]
  for (const [id, qty] of materials) {
    if (!qty) continue
    const added = tryAddToInventory(state, id, qty)
    if (!added.ok) return added
    state = added.state
  }
  if (reward.simoleons) state = addCurrency(state, "simoleons", reward.simoleons, "Mayor's Pass reward", now, idempotencyKey, "pass_claim").state
  if (reward.cityCash) state = addCurrency(state, "cityCash", reward.cityCash, "Mayor's Pass reward", now, idempotencyKey, "pass_claim").state
  for (const [id, qty] of Object.entries(reward.specialItems ?? {}) as [SpecialItemId, number][]) {
    if (!qty || !SPECIAL_ITEMS[id]) continue
    state = addSpecialItem(state, id, qty, "Mayor's Pass reward", now, idempotencyKey).state
  }
  return {
    ok: true,
    state: withIdempotencyKey(state, idempotencyKey),
    ownership: { seasonalBuilding: reward.seasonalBuilding, decoration: reward.decoration },
  }
}
