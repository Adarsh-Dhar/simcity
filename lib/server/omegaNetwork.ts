import { aggregateOmegaNetwork, type OmegaNetworkView } from "../game/omegaNetwork"
import type { CityState } from "../game/types"
import { ERROR_CODES } from "../shared/errorCodes"
import { loadCity } from "./cities"
import { query } from "./db"
import { getSatellite } from "./satellite"

/**
 * OMEGA Network (Update 83): the Account-level aggregate of OMEGA state across
 * the Capital City and every Themed_Region Satellite_City. Read-only; the
 * derived Update 83 effects stay null until their formulas are captured.
 */

export type OmegaNetworkResult = { ok: true; network: OmegaNetworkView; serverTime: number } | { ok: false; error: typeof ERROR_CODES.notFound }

/** Loads the Capital City's stored state without settling it (the aggregate is a point-in-time read). */
async function loadCapitalState(accountId: string): Promise<{ id: string; state: CityState } | null> {
  const res = await query<{ id: string; state: unknown }>("SELECT id, state FROM cities WHERE account_id = $1", [accountId])
  const row = res.rows[0]
  if (!row) return null
  const raw = typeof row.state === "string" ? JSON.parse(row.state) : row.state
  return { id: row.id, state: raw as CityState }
}

export async function getOmegaNetwork(accountId: string, clock: () => number = Date.now): Promise<OmegaNetworkResult> {
  const serverTime = clock()
  const [capital, satellites] = await Promise.all([loadCapitalState(accountId), getSatellite(accountId, clock)])
  if (!capital) return { ok: false, error: ERROR_CODES.notFound }
  const cities = [
    { id: capital.id, kind: "capital" as const, theme: null, state: capital.state },
    ...satellites.satellites.map(({ satellite, city }) => ({ id: satellite.id, kind: "region" as const, theme: satellite.theme, state: city })),
  ]
  return { ok: true, network: aggregateOmegaNetwork(cities), serverTime }
}
