import type { PoolClient } from "pg"
import { randomUUID } from "node:crypto"
import { MARKET } from "../game/config"
import { checkRegionChange, pickRegionForNewCity, REGION_CHANGE_COOLDOWN_MS, type RegionCount } from "../game/regions"
import { ERROR_CODES } from "../shared/errorCodes"
import { writeAudit } from "./audit"
import { loadCity } from "./cities"
import { query, withTransaction } from "./db"
import { convertLegacyTradeIn } from "./legacyTrade"

/**
 * Region assignment and change (Req 19.1, 19.2, 19.6, 19.7, 19.8).
 *
 * Every write that changes a Region's `city_count` first takes one
 * transaction-scoped advisory lock, so concurrent registrations and changes
 * cannot push a Region past `MARKET.regionMaxCities`. The counts are updated
 * in the same transaction as the City row they describe.
 */

const REGION_LOCK = "regions:assign"

async function lockRegions(client: PoolClient): Promise<void> {
  await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [REGION_LOCK])
}

async function regionCounts(client: PoolClient): Promise<RegionCount[]> {
  const res = await client.query<{ id: string; city_count: number }>("SELECT id, city_count FROM regions ORDER BY created_at, id")
  return res.rows.map((r) => ({ id: r.id, cityCount: r.city_count }))
}

/**
 * Picks (or creates) a Region with room and counts one more City in it.
 * Runs inside the caller's transaction, so the assignment is committed
 * together with the City row (Req 19.1, 19.2).
 */
export async function assignRegionIn(client: PoolClient): Promise<string> {
  await lockRegions(client)
  let regionId = pickRegionForNewCity(await regionCounts(client), MARKET.regionMaxCities)
  if (regionId === null) {
    regionId = (await client.query<{ id: string }>("INSERT INTO regions (id, city_count) VALUES ($1, 0) RETURNING id", [randomUUID()])).rows[0].id
  }
  await client.query("UPDATE regions SET city_count = city_count + 1 WHERE id = $1", [regionId])
  return regionId
}

/**
 * Gives a City that has no Region one (Cities created before Regions existed),
 * then converts any simulated trade it still holds, which needs a Region
 * (Req 15.8). Cheap no-op when the City already has a Region and no legacy trade.
 */
export async function ensureRegion(accountId: string, clock: () => number = Date.now): Promise<string | null> {
  const peek = await query<{ region_id: string | null }>("SELECT region_id FROM cities WHERE account_id = $1", [accountId])
  if (peek.rows.length === 0) return null
  if (peek.rows[0].region_id) return peek.rows[0].region_id
  return withTransaction(async (client) => {
    await lockRegions(client)
    const row = await client.query<{ region_id: string | null }>("SELECT region_id FROM cities WHERE account_id = $1 FOR UPDATE", [accountId])
    if (row.rows.length === 0) return null
    if (row.rows[0].region_id) return row.rows[0].region_id
    const regionId = await assignRegionIn(client)
    await client.query("UPDATE cities SET region_id = $1 WHERE account_id = $2", [regionId, accountId])
    await writeAudit(client, accountId, "region_assigned", { regionId })
    await convertLegacyTradeIn(client, accountId, clock())
    return regionId
  })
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
  const regionId = await ensureRegion(accountId, () => now)
  if (!regionId) return { ok: false, error: ERROR_CODES.notFound }
  const [cities, own, region] = await Promise.all([
    query<{ id: string; username: string; level: string | null; population: string | null }>(
      `SELECT c.id, a.username, c.state->>'level' AS level, c.state->>'population' AS population
         FROM cities c JOIN accounts a ON a.id = c.account_id
        WHERE c.region_id = $1
        ORDER BY a.username_lower, c.id`,
      [regionId],
    ),
    query<{ ms: string | null }>(
      "SELECT floor(extract(epoch FROM region_changed_at) * 1000)::text AS ms FROM cities WHERE account_id = $1",
      [accountId],
    ),
    query<{ city_count: number }>("SELECT city_count FROM regions WHERE id = $1", [regionId]),
  ])
  const last = own.rows[0]?.ms != null ? Number(own.rows[0].ms) : null
  const next = last !== null && last + REGION_CHANGE_COOLDOWN_MS > now ? last + REGION_CHANGE_COOLDOWN_MS : null
  return {
    ok: true,
    region: {
      regionId,
      cityCount: region.rows[0]?.city_count ?? cities.rows.length,
      maxCities: MARKET.regionMaxCities,
      nextChangeAt: next,
      cities: cities.rows.map((r) => ({
        cityId: r.id,
        ownerName: r.username,
        level: Math.floor(Number(r.level ?? 1)),
        population: Math.floor(Number(r.population ?? 0)),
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
 * Moves the Account's City to `targetRegionId` when the 30-day cooldown has
 * passed and the target holds fewer than `MARKET.regionMaxCities` Cities.
 * A rejected request changes nothing (Req 19.6, 19.7).
 */
export async function changeRegion(accountId: string, targetRegionId: string, now: number = Date.now()): Promise<ChangeRegionResult> {
  await ensureRegion(accountId, () => now)
  return withTransaction(async (client): Promise<ChangeRegionResult> => {
    await lockRegions(client)
    const loaded = await loadCity(accountId, { db: client, forUpdate: true })
    if (!loaded.ok) return { ok: false, error: ERROR_CODES.notFound }
    const city = loaded.city
    const target = await client.query<{ id: string; city_count: number }>("SELECT id, city_count FROM regions WHERE id = $1 FOR UPDATE", [targetRegionId])
    const check = checkRegionChange({
      currentRegionId: city.regionId,
      target: target.rows[0] ? { id: target.rows[0].id, cityCount: target.rows[0].city_count } : null,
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
    if (city.regionId) await client.query("UPDATE regions SET city_count = city_count - 1 WHERE id = $1", [city.regionId])
    await client.query("UPDATE regions SET city_count = city_count + 1 WHERE id = $1", [targetRegionId])
    await client.query("UPDATE cities SET region_id = $1, region_changed_at = to_timestamp($2::float8 / 1000.0) WHERE account_id = $3", [
      targetRegionId,
      now,
      accountId,
    ])
    await writeAudit(client, accountId, "region_changed", { from: city.regionId, to: targetRegionId })
    return { ok: true, regionId: targetRegionId, changedAt: now }
  })
}
