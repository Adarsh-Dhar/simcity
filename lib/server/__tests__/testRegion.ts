import { MARKET } from "../../game/config"
import { query } from "../db"

/**
 * Creates a Region for a test's own Cities. It is stored as full so that
 * `registerAccount` (which assigns new Cities to Regions with room) running
 * in parallel test files never places a City in it.
 */
export async function createTestRegion(): Promise<string> {
  const res = await query<{ id: string }>("INSERT INTO regions (city_count) VALUES ($1) RETURNING id", [MARKET.regionMaxCities])
  return res.rows[0].id
}
