import { context } from "@devvit/web/server"
import { MARKET } from "../game/config"
import { checkRegionChange, REGION_CHANGE_COOLDOWN_MS, type RegionCount } from "../game/regions"
import { ERROR_CODES } from "../shared/errorCodes"
import { writeAudit, type AuditWriter } from "./audit"
import { allCityMeta, cityMeta, loadCity, setCityRegionChangedAt, setCityRegionId, type CityMeta } from "./cities"
import { getRedis, type RedisLike } from "./db"

/**
 * Region assignment and change (Req 19.1, 19.2, 19.6, 19.7, 19.8).
 *
 * Devvit port: a subreddit installation is a single Region — the "region" is
 * `context.subredditName`. There is exactly one Region per installation, so
 * Region_Change always resolves to `same_region`.
 */

/** The Region id for this installation (the subreddit name). */
export async function currentRegionId(_r: RedisLike = getRedis()): Promise<string> {
  try {
    return context.subredditName || "subreddit"
  } catch {
    return "subreddit"
  }
}

/** Backwards-compatible alias used by provisioning code. */
export async function assignRegionIn(_client?: unknown): Promise<string> {
  return currentRegionId()
}

/**
 * Gives a City that has no Region one. Cheap no-op when the City already has
 * a Region (Req 19.1).
 */
export async function ensureRegion(accountId: string, _clock: () => number = Date.now): Promise<string | null> {
  const meta = await cityMeta(accountId)
  if (!meta) return null
  if (meta.regionId) return meta.regionId
  const regionId = await currentRegionId()
  await setCityRegionId(accountId, regionId)
  return regionId
}

// ---------------------------------------------------------------------------
// Region_Map (GET /api/region)
// ---------------------------------------------------------------------------

export interface RegionMapEntry {
  cityId: string
  ownerName: string
  level: number
  population: number
}

export interface RegionMapView {
  regionId: string
  cityCount: number
  maxCities: number
  /** Server time (ms) before which the City cannot change Region again; null when it may change now. */
  nextChangeAt: number | null
  cities: RegionMapEntry[]
}

export type RegionMapResult = { ok: true; region: RegionMapView } | { ok: false; error: typeof ERROR_CODES.notFound }

export async function getRegionMap(accountId: string, now: number = Date.now()): Promise<RegionMapResult> {
  const regionId = await ensureRegion(accountId)
  if (!regionId) return { ok: false, error: ERROR_CODES.notFound }
  const all: CityMeta[] = await allCityMeta()
  const cities = all
    .filter((m) => m.regionId === regionId)
    .sort((a, b) => a.username.localeCompare(b.username) || a.id.localeCompare(b.id))
  const own = cities.find((c) => c.accountId === accountId)
  const last = own?.regionChangedAt ? Date.parse(own.regionChangedAt) : null
  const next = last !== null && last + REGION_CHANGE_COOLDOWN_MS > now ? last + REGION_CHANGE_COOLDOWN_MS : null
  return {
    ok: true,
    region: {
      regionId,
      cityCount: cities.length,
      maxCities: MARKET.regionMaxCities,
      nextChangeAt: next,
      cities: cities.map((r) => ({
        cityId: r.id,
        ownerName: r.username,
        level: r.level,
        population: r.population,
      })),
    },
  }
}

// ---------------------------------------------------------------------------
// Change Region (POST /api/region/change)
// ---------------------------------------------------------------------------

export type ChangeRegionResult =
  | { ok: true; regionId: string; changedAt: number }
  | {
      ok: false
      error: typeof ERROR_CODES.notFound | typeof ERROR_CODES.regionCooldown | typeof ERROR_CODES.regionFull | typeof ERROR_CODES.invalidRequest
      fields?: Record<string, string>
      retryAt?: number
    }

/**
 * Moves the Account's City to `targetRegionId`. With a single Region per
 * installation every target resolves to `same_region`.
 */
export async function changeRegion(accountId: string, targetRegionId: string, now: number = Date.now()): Promise<ChangeRegionResult> {
  await ensureRegion(accountId)
  const regionId = await currentRegionId()
  const loaded = await loadCity(accountId)
  if (!loaded.ok) return { ok: false, error: ERROR_CODES.notFound }
  const city = loaded.city
  const check = checkRegionChange({
    currentRegionId: city.regionId,
    target: { id: targetRegionId, cityCount: 1 },
    lastChangedAt: city.regionChangedAt ? city.regionChangedAt.getTime() : null,
    now,
  })
  if (!check.ok) {
    if (check.error === "region_cooldown") {
      const retryAt = (city.regionChangedAt?.getTime() ?? now) + REGION_CHANGE_COOLDOWN_MS
      return { ok: false, error: ERROR_CODES.regionCooldown, fields: { region: "cooldown" }, retryAt }
    }
    if (check.error === "region_full") return { ok: false, error: ERROR_CODES.regionFull, fields: { region: "full" } }
    if (check.error === "same_region") return { ok: false, error: ERROR_CODES.invalidRequest, fields: { regionId: "same_region" } }
    return { ok: false, error: ERROR_CODES.notFound, fields: { regionId: "unknown_region" } }
  }
  // Only reachable if targetRegionId somehow differs from the installation
  // region; there is nowhere else to move, so refuse.
  void regionId
  return { ok: false, error: ERROR_CODES.invalidRequest, fields: { regionId: "unknown_region" } }
}

/** Region counts helper kept for signature compatibility. */
export function regionCountsOf(metas: CityMeta[]): RegionCount[] {
  const counts = new Map<string, number>()
  for (const m of metas) if (m.regionId) counts.set(m.regionId, (counts.get(m.regionId) ?? 0) + 1)
  return [...counts.entries()].map(([id, cityCount]) => ({ id, cityCount }))
}

/** Transaction writer shim: region writes go through the shared audit log. */
export async function writeRegionAudit(tx: AuditWriter, accountId: string, type: string, details: Record<string, unknown>) {
  await writeAudit(tx, accountId, type, details)
}

export { setCityRegionChangedAt }
