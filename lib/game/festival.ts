// Festival of Lights mechanics (buildit-mechanics-parity-rebuild Req 13). Data lives in festival.catalogue.ts.
// Weekly Assignment templates live in contest.catalogue.ts (FESTIVAL_ASSIGNMENTS).
// Imports from ./config are types only, because config.ts registers the seasonal buildings in BUILDINGS.

import type { BuildingDef, Cost } from "./config"
import {
  FESTIVAL_BASE_APPEARANCE,
  FESTIVAL_MAX_LEVEL,
  FESTIVAL_REWARD_TIERS,
  FESTIVAL_SEASON,
  FESTIVAL_SEASONAL_BUILDINGS,
  FESTIVAL_TOKEN_EXPIRY,
  FESTIVAL_UPGRADES,
  type FestivalRewardTier,
} from "./festival.catalogue"
import { assignmentDefById } from "./contest.catalogue"
import type { ActionResult, CityState, PlacementError } from "./types"

export * from "./festival.catalogue"

/** Every seasonal building, including Serenity_Shore and Small_Canal. */
export const FESTIVAL_BUILDINGS: readonly BuildingDef[] = FESTIVAL_SEASONAL_BUILDINGS

const SEASONAL_IDS: ReadonlySet<string> = new Set(FESTIVAL_BUILDINGS.map((b) => b.id))

const RESOURCE_KEYS = ["timber", "stone", "planks", "bricks", "food", "metal", "goods"] as const

function err(code: PlacementError["code"], message: string, details?: Record<string, number>): ActionResult {
  return { ok: false, error: { code, message, ...(details ? { details } : {}) } }
}

export function isSeasonalBuilding(id: string): boolean {
  return SEASONAL_IDS.has(id)
}

/** True while `startUtc <= now < endUtc`. */
export function festivalActive(now: number): boolean {
  return now >= FESTIVAL_SEASON.startUtc && now < FESTIVAL_SEASON.endUtc
}

/** Remaining season time in ms: end minus now, never negative (Req 13.6). */
export function festivalRemainingMs(now: number): number {
  return Math.max(0, FESTIVAL_SEASON.endUtc - now)
}

/** Placement check for seasonal buildings: null when allowed (Req 13.12). */
export function seasonalPlacementError(def: Pick<BuildingDef, "id" | "name" | "seasonal">, now: number): PlacementError | null {
  if (!def.seasonal && !SEASONAL_IDS.has(def.id)) return null
  if (festivalActive(now)) return null
  if (now >= FESTIVAL_SEASON.endUtc) return { code: "season_ended", message: `The Festival of Lights has ended, so ${def.name} can no longer be placed.` }
  return { code: "locked", message: `${def.name} becomes available when the Festival of Lights starts.` }
}

/** Seasonal buildings offered in the Build Menu at `now`. Empty once the season has ended (Req 13.7). */
export function seasonalBuildMenuIds(now: number): string[] {
  return festivalActive(now) ? FESTIVAL_BUILDINGS.map((b) => b.id) : []
}

/** Appearance defined for a level of an upgradeable building (Req 13.3). */
export function festivalAppearance(typeId: string, level: number): string | undefined {
  if (level <= 1) return FESTIVAL_BASE_APPEARANCE[typeId]
  return FESTIVAL_UPGRADES[typeId]?.find((s) => s.toLevel === level)?.appearance
}

function festivalState(city: CityState): NonNullable<CityState["festival"]> {
  return city.festival ?? { tokens: 0, earned: 0, buildingLevels: {}, claimedTiers: [] }
}

/**
 * Upgrade a placed Serenity_Shore or Small_Canal by exactly one level. The Festival_Tokens and materials are
 * deducted together, or nothing changes (Req 13.3, 13.10).
 */
export function upgradeFestivalBuilding(city: CityState, buildingId: string, now: number): ActionResult {
  const building = city.buildings.find((b) => b.id === buildingId)
  if (!building) return err("not_found", "Building not found.")
  const steps = FESTIVAL_UPGRADES[building.type]
  if (!steps) return err("invalid_state", "That building cannot be upgraded with Festival_Tokens.")
  if (!festivalActive(now)) return err("season_ended", "The Festival of Lights is not active, so this building cannot be upgraded.")
  const level = building.level ?? 1
  if (level >= FESTIVAL_MAX_LEVEL) return err("max_level", "That building is already at its maximum level.")
  const step = steps.find((s) => s.toLevel === level + 1)
  if (!step) return err("max_level", "That building is already at its maximum level.")

  const fest = festivalState(city)
  const missing: Record<string, number> = {}
  if (fest.tokens < step.tokens) missing.festivalTokens = step.tokens - fest.tokens
  for (const key of RESOURCE_KEYS) {
    const need = (step.materials as Cost)[key] ?? 0
    const have = city.inventory[key] ?? 0
    if (need > have) missing[key] = need - have
  }
  const shortfall = Object.values(missing).reduce((a, b) => a + b, 0)
  if (shortfall > 0) {
    const list = Object.entries(missing).map(([k, v]) => `${v} ${k}`).join(", ")
    return err("unaffordable", `Not enough to upgrade: short ${list}.`, { shortfall, ...missing })
  }

  const inventory = { ...city.inventory }
  for (const key of RESOURCE_KEYS) inventory[key] = inventory[key] - ((step.materials as Cost)[key] ?? 0)
  return {
    ok: true,
    state: {
      ...city,
      inventory,
      buildings: city.buildings.map((b) => (b.id === buildingId ? { ...b, level: step.toLevel } : b)),
      festival: {
        ...fest,
        tokens: fest.tokens - step.tokens,
        buildingLevels: { ...fest.buildingLevels, [buildingId]: step.toLevel },
      },
    },
  }
}

/** Claim a reward tier once its threshold is reached by cumulative tokens earned (Req 13.5, 13.11). */
export function claimFestivalTier(city: CityState, tier: number): ActionResult {
  const def: FestivalRewardTier | undefined = FESTIVAL_REWARD_TIERS.find((t) => t.tier === tier)
  if (!def) return err("not_found", "Unknown reward tier.")
  const fest = festivalState(city)
  if (fest.claimedTiers.includes(tier)) return err("already_claimed", "That reward tier is already claimed.")
  const earned = fest.earned ?? 0
  if (earned < def.threshold) return err("not_reached", `Earn ${def.threshold - earned} more Festival_Tokens to claim this tier.`, { shortfall: def.threshold - earned })
  return {
    ok: true,
    state: {
      ...city,
      simoleons: city.simoleons + (def.reward.simoleons ?? 0),
      cityCash: city.cityCash + (def.reward.cityCash ?? 0),
      festival: { ...fest, claimedTiers: [...fest.claimedTiers, tier] },
    },
  }
}

/**
 * Apply the token-expiry rule once the season has ended. Returns the amount expired so it can be shown (Req 13.8).
 * Placed seasonal buildings and their levels are untouched (Req 13.7).
 */
export function expireFestivalTokens(city: CityState, now: number): { state: CityState; expired: number } {
  const fest = city.festival
  if (!fest || fest.tokens <= 0 || now < FESTIVAL_SEASON.endUtc) return { state: city, expired: 0 }
  const kept = Math.floor(fest.tokens * FESTIVAL_TOKEN_EXPIRY.keepFraction)
  return { state: { ...city, festival: { ...fest, tokens: kept } }, expired: fest.tokens - kept }
}
/**
 * Credit the Festival_Tokens of a completed festival assignment (Req 13.4). Call exactly once at the completion
 * transition. Standard or unknown assignments leave the city unchanged. Tokens also count toward `earned`, which
 * drives reward tiers. Completing after the season ends still credits, since the pick stays completable (Req 11.6).
 */
export function creditFestivalAssignmentTokens(city: CityState, assignmentId: string): CityState {
  const def = assignmentDefById(assignmentId)
  if (!def?.festival) return city
  const amount = def.rewards.reduce((n, r) => (r.kind === "festivalTokens" ? n + r.amount : n), 0)
  if (amount <= 0) return city
  const fest = festivalState(city)
  return { ...city, festival: { ...fest, tokens: fest.tokens + amount, earned: (fest.earned ?? 0) + amount } }
}
