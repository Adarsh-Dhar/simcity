import { aggregateOmegaNetwork, type OmegaNetworkView } from "../game/omegaNetwork"
import type { CityState } from "../game/types"
import { ERROR_CODES } from "../shared/errorCodes"
import { loadCity } from "./cities"
import { getRedis } from "./db"
import { getSatellite } from "./satellite"

/** OMEGA Network (Redis port): aggregate of Capital + Satellite city states. */

export type OmegaNetworkResult = { ok: true; network: OmegaNetworkView; serverTime: number } | { ok: false; error: typeof ERROR_CODES.notFound }

async function loadCapitalState(accountId: string) {
  const loaded = await loadCity(accountId, { redis: getRedis() })
  if (!loaded.ok) return null
  return { id: loaded.city.id, state: loaded.city.state }
}

export async function getOmegaNetwork(accountId: string, clock: () => number = Date.now): Promise<OmegaNetworkResult> {
  const serverTime = clock()
  const [capital, satellites] = await Promise.all([loadCapitalState(accountId), getSatellite(accountId, clock)])
  if (!capital) return { ok: false, error: ERROR_CODES.notFound }
  const cities = [
    { id: capital.id, kind: "capital" as const, theme: null, state: capital.state as CityState },
    ...satellites.satellites.map(({ satellite, city }) => ({ id: satellite.id, kind: "region" as const, theme: satellite.theme, state: city })),
  ]
  return { ok: true, network: aggregateOmegaNetwork(cities), serverTime }
}
