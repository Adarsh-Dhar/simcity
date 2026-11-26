import { MARKET } from "./config"

/**
 * Pure Region assignment and change rules (Req 19.1, 19.2, 19.6, 19.7, 19.8).
 * The server (`lib/server/regions.ts`) applies the same functions to rows it
 * has locked, so the cap holds under both.
 */

/** Minimum time between two Region changes of one City (Req 19.6). */
export const REGION_CHANGE_COOLDOWN_MS = 30 * 24 * 60 * 60 * 1000

export interface RegionCount {
  id: string
  cityCount: number
}

/**
 * The Region a new City joins: the first Region (in the given order) holding
 * fewer than `max` Cities, or null when every Region is full (Req 19.1, 19.2).
 */
export function pickRegionForNewCity(regions: readonly RegionCount[], max: number = MARKET.regionMaxCities): string | null {
  for (const r of regions) if (r.cityCount < max) return r.id
  return null
}

/** Adds one City to `regions`, creating a Region (id from `newId`) when all are full. */
export function assignNewCity(
  regions: readonly RegionCount[],
  newId: () => string,
  max: number = MARKET.regionMaxCities,
): { regions: RegionCount[]; regionId: string } {
  const picked = pickRegionForNewCity(regions, max)
  const regionId = picked ?? newId()
  const base = picked === null ? [...regions, { id: regionId, cityCount: 0 }] : regions
  return { regions: base.map((r) => (r.id === regionId ? { ...r, cityCount: r.cityCount + 1 } : r)), regionId }
}

export type RegionChangeRejection = "region_cooldown" | "region_full" | "not_found" | "same_region"

export type RegionChangeCheck = { ok: true } | { ok: false; error: RegionChangeRejection }

/**
 * Whether a City may move to the target Region now (Req 19.6, 19.7).
 * `lastChangedAt` is null when the City never changed Region.
 * `target` is null when the target Region does not exist.
 */
export function checkRegionChange(input: {
  currentRegionId: string | null
  target: RegionCount | null
  lastChangedAt: number | null
  now: number
  max?: number
}): RegionChangeCheck {
  const { currentRegionId, target, lastChangedAt, now, max = MARKET.regionMaxCities } = input
  if (!target) return { ok: false, error: "not_found" }
  if (target.id === currentRegionId) return { ok: false, error: "same_region" }
  if (lastChangedAt !== null && now - lastChangedAt < REGION_CHANGE_COOLDOWN_MS) return { ok: false, error: "region_cooldown" }
  if (target.cityCount >= max) return { ok: false, error: "region_full" }
  return { ok: true }
}

/** Moves one City between Regions in a count table. The caller has already checked the move. */
export function applyRegionChange(regions: readonly RegionCount[], from: string | null, to: string): RegionCount[] {
  return regions.map((r) => (r.id === to ? { ...r, cityCount: r.cityCount + 1 } : r.id === from ? { ...r, cityCount: r.cityCount - 1 } : r))
}
