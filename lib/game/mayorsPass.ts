// Mayor's Pass rules (buildit-mechanics-parity-rebuild Req 12).
// Pure functions only. Seasons come from SEASON_CALENDAR (mayorsPass.catalogue.ts); there is no fixed-length
// epoch season. Three parallel tracks (Free, Premium, Premium_Plus). A tier is reached when season points
// meet its threshold; each tier reward is claimed once per track. Progress starts at zero in every season.
// Point accrual is capped per pass week. After a season ends no claim is accepted for it.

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
import { PASS_WEEKLY_POINT_CAP, PASS_WEEK_MS, SEASON_CALENDAR, type PassSeasonDef } from "./mayorsPass.catalogue"
import { addCurrency, addSpecialItem, duplicateAction, tryAddToInventory, withIdempotencyKey } from "./engine"
import { purchaseStoreItem, storePrice, type StoreLedgerLine } from "./store"
import { addEligiblePurchasePoints } from "./vip"
import type { ActionResult, CityState, PlacementError } from "./types"

export type { PassReward, PassTrackId, PassSeasonDef }

export interface PassProgress {
  points: number
  premiumUnlocked: boolean
  premiumPlusUnlocked: boolean
  /** Calendar season these points belong to; absent on legacy rows (treated as the current season). */
  seasonId?: string
  /** Pass week (0-based, from the season start) that `weeklyPoints` counts. */
  weekIndex?: number
  /** Points credited in `weekIndex`; never above PASS_WEEKLY_POINT_CAP. */
  weeklyPoints?: number
}

/** Claimed tiers per track (a set of tier numbers, 1-based). */
export type PassClaims = Readonly<Record<PassTrackId, readonly number[]>>

export const EMPTY_PASS_CLAIMS: PassClaims = { free: [], premium: [], premium_plus: [] }

/** A season window in epoch milliseconds: start inclusive, end exclusive. */
export interface PassSeason {
  id?: string
  startsAt: number
  endsAt: number
}

export type PassClaimErrorCode = "invalid_tier" | "tier_not_reached" | "locked_track" | "already_claimed" | "season_ended" | "season_not_started"

export type PassClaimCheck = { ok: true; reward: PassReward } | { ok: false; code: PassClaimErrorCode; message: string }

function startOf(def: PassSeasonDef): number {
  return Date.parse(def.startsAtUtc)
}
function endOf(def: PassSeasonDef): number {
  return Date.parse(def.endsAtUtc)
}

/** The season window of a calendar entry. */
export function seasonWindow(def: PassSeasonDef): PassSeason {
  return { id: def.id, startsAt: startOf(def), endsAt: endOf(def) }
}

/** The season containing `now` (start inclusive, end exclusive, UTC), or undefined outside every season (Req 12.1 to 12.3). */
export function passSeasonAt(now: number): PassSeasonDef | undefined {
  if (!Number.isFinite(now)) return undefined
  return SEASON_CALENDAR.find((def) => startOf(def) <= now && now < endOf(def))
}

/** The earliest season that starts strictly after `now`, or undefined when none is scheduled (Req 12.3). */
export function nextSeasonAfter(now: number): PassSeasonDef | undefined {
  if (!Number.isFinite(now)) return undefined
  let best: PassSeasonDef | undefined
  for (const def of SEASON_CALENDAR) {
    if (startOf(def) > now && (!best || startOf(def) < startOf(best))) best = def
  }
  return best
}

/** Progress and claims of one account in one season. */
export interface PassState {
  seasonId: string
  progress: PassProgress
  claims: PassClaims
}

/** Zero points, locked paid tracks, no claims (Req 12.5). */
export function emptyPassState(seasonId: string): PassState {
  return { seasonId, progress: { points: 0, premiumUnlocked: false, premiumPlusUnlocked: false, seasonId, weekIndex: 0, weeklyPoints: 0 }, claims: EMPTY_PASS_CLAIMS }
}

/** The state to use in `season`: the same state when it already belongs to it, otherwise a zero-progress state (Req 12.5). */
export function enterSeason(prev: PassState | undefined, season: Pick<PassSeasonDef, "id">): PassState {
  return prev && prev.seasonId === season.id ? prev : emptyPassState(season.id)
}

export interface PassPointAward {
  progress: PassProgress
  /** Points added to `progress`. */
  credited: number
  /** Points dropped by the weekly cap. */
  discarded: number
  /** False outside every season: accrual is disabled and `progress` is returned unchanged (Req 12.3). */
  accrual: boolean
}

/**
 * Award points at `now`. Outside every season nothing accrues. A progress record of another season is
 * reset to zero first. Only the room left under the weekly cap is credited; the rest is discarded (Req 12.7, 12.8).
 */
export function awardSeasonPoints(progress: PassProgress, points: number, now: number): PassPointAward {
  const def = passSeasonAt(now)
  if (!def) return { progress, credited: 0, discarded: 0, accrual: false }
  const base: PassProgress =
    progress.seasonId && progress.seasonId !== def.id
      ? { points: 0, premiumUnlocked: false, premiumPlusUnlocked: false, seasonId: def.id, weekIndex: 0, weeklyPoints: 0 }
      : { ...progress, seasonId: def.id }
  const week = Math.floor((now - startOf(def)) / PASS_WEEK_MS)
  const used = base.weekIndex === week ? Math.max(0, base.weeklyPoints ?? 0) : 0
  const asked = Number.isFinite(points) ? Math.max(0, Math.floor(points)) : 0
  const credited = Math.min(asked, Math.max(0, PASS_WEEKLY_POINT_CAP - used))
  return {
    progress: { ...base, points: base.points + credited, weekIndex: week, weeklyPoints: used + credited },
    credited,
    discarded: asked - credited,
    accrual: true,
  }
}

function thresholdsFor(season?: { id?: string }): readonly number[] {
  const def = season?.id ? SEASON_CALENDAR.find((s) => s.id === season.id) : undefined
  return def ? def.tiers.map((t) => t.threshold) : MAYORS_PASS_THRESHOLDS
}

/** Highest tier reached with `points` (0..tiers). Monotonic in points (Req 15.2). */
export function tierForPoints(points: number, season?: { id?: string }): number {
  const p = Number.isFinite(points) ? Math.max(0, points) : 0
  let tier = 0
  for (const threshold of thresholdsFor(season)) {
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

export function passReward(track: PassTrackId, tier: number, season?: { id?: string }): PassReward | undefined {
  const def = season?.id ? SEASON_CALENDAR.find((s) => s.id === season.id) : undefined
  return def ? def.tiers[tier - 1]?.rewards[track] : MAYORS_PASS_REWARDS[track][tier - 1]
}

/** Validate a claim without changing anything (Req 12.4, 12.9, 12.10). A claim needs an active season; outside every season it is rejected. */
export function checkPassClaim(
  progress: PassProgress,
  claims: PassClaims,
  track: PassTrackId,
  tier: number,
  now: number,
  season: PassSeason | undefined = activeWindow(now),
): PassClaimCheck {
  if (!PASS_TRACKS.includes(track) || !Number.isInteger(tier) || tier < 1 || tier > MAYORS_PASS.tiers) {
    return { ok: false, code: "invalid_tier", message: "That tier does not exist." }
  }
  if (!season || now >= season.endsAt) return { ok: false, code: "season_ended", message: "This season has ended." }
  if (now < season.startsAt) return { ok: false, code: "season_not_started", message: "This season has not started yet." }
  if (!isTrackUnlocked(progress, track)) return { ok: false, code: "locked_track", message: "Unlock this track to claim its rewards." }
  if (tier > tierForPoints(progress.points, season)) return { ok: false, code: "tier_not_reached", message: "You have not reached that tier yet." }
  if (claims[track].includes(tier)) return { ok: false, code: "already_claimed", message: "That reward was already claimed." }
  const reward = passReward(track, tier, season)
  if (!reward) return { ok: false, code: "invalid_tier", message: "That tier does not exist." }
  return { ok: true, reward }
}

function activeWindow(now: number): PassSeason | undefined {
  const def = passSeasonAt(now)
  return def ? seasonWindow(def) : undefined
}

/** Claim a tier: returns the new claims set and the reward granted exactly once (Req 15.3). */
export function claimPassTier(
  progress: PassProgress,
  claims: PassClaims,
  track: PassTrackId,
  tier: number,
  now: number,
  season: PassSeason | undefined = activeWindow(now),
): { ok: true; claims: PassClaims; reward: PassReward } | { ok: false; code: PassClaimErrorCode; message: string } {
  const check = checkPassClaim(progress, claims, track, tier, now, season)
  if (!check.ok) return check
  return { ok: true, claims: { ...claims, [track]: [...claims[track], tier].sort((a, b) => a - b) }, reward: check.reward }
}

/** Tiers a Player could claim right now on `track`. */
export function claimableTiers(progress: PassProgress, claims: PassClaims, track: PassTrackId, now: number, season: PassSeason | undefined = activeWindow(now)): number[] {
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

export type PassPurchaseResult =
  | { ok: true; city: CityState; progress: PassProgress; itemId: string; price: { resource: string; amount: number }; lines: StoreLedgerLine[] }
  | { ok: false; error: PlacementError | { code: "already_unlocked"; message: string } }

/**
 * All-or-nothing track purchase (Req 12.11, 12.12): on any failure the input city and progress are
 * returned unchanged by the caller (nothing is mutated). Premium_Plus also unlocks Premium and grants
 * the temporary storage boost.
 */
export function applyPassPurchase(
  city: CityState,
  progress: PassProgress,
  track: "premium" | "premium_plus",
  now: number,
  idempotencyKey?: string,
): PassPurchaseResult {
  if (track === "premium" ? progress.premiumUnlocked || progress.premiumPlusUnlocked : progress.premiumPlusUnlocked) {
    return { ok: false, error: { code: "already_unlocked", message: "Track already unlocked." } }
  }
  const itemId = `pass_${track}`
  const r = purchaseStoreItem(city, itemId, now, idempotencyKey)
  if (!r.ok) return r
  const price = storePrice(r.item)
  const boosted: CityState =
    track === "premium_plus"
      ? { ...r.state, tempStorage: { amount: MAYORS_PASS.premiumPlusStorageBoost.amount, until: now + MAYORS_PASS.premiumPlusStorageBoost.durationMs } }
      : r.state
  return { ok: true, city: addEligiblePurchasePoints(boosted, itemId, now).city, progress: unlockTrack(progress, track), itemId, price, lines: r.lines }
}
