import {
  AIRLINE_DESTINATIONS,
  AIRPORT_BUILD_SECONDS,
  AIRPORT_COST,
  AIRPORT_SKIP_PRICE_SIMCASH,
  AIRPORT_UNLOCK_POPULATION,
  airportStateOf,
  claimCargoPlaneReward,
  dispatchCargoPlane,
  skipAirportBuild,
  startAirportBuild,
} from "../game/airport"
import type { ActionResult } from "../game/types"
import { loadCity } from "./cities"
import { getRedis } from "./db"
import { mutateStore, placementErrorOutcome, storeFail, type MutationInput, type StoreOutcome } from "./store"

/** Airport orchestration (Req 15.14). Airport state lives in the City JSON. */

const view = (city: Parameters<typeof airportStateOf>[0]) => ({
  airport: airportStateOf(city),
  destinations: AIRLINE_DESTINATIONS,
  config: {
    cost: AIRPORT_COST,
    buildSeconds: AIRPORT_BUILD_SECONDS,
    skipPriceSimCash: AIRPORT_SKIP_PRICE_SIMCASH,
    unlockPopulation: AIRPORT_UNLOCK_POPULATION,
  },
})

function airportMutation(
  input: MutationInput,
  reason: string,
  audit: Record<string, unknown>,
  apply: (city: Parameters<typeof startAirportBuild>[0], now: number) => ActionResult,
): Promise<StoreOutcome> {
  return mutateStore(input, async (_db, stored, now) => {
    const r = apply(stored.state, now)
    if (!r.ok) return placementErrorOutcome(r.error)
    return {
      ok: true,
      state: r.state,
      reason,
      lines: [],
      audit: { type: reason.split(":")[0], details: audit },
      extra: () => view(r.state),
    }
  })
}

export async function getAirport(accountId: string, clock: () => number = Date.now): Promise<StoreOutcome> {
  const loaded = await loadCity(accountId, { redis: getRedis() })
  if (!loaded.ok) return storeFail(loaded.error)
  return {
    ok: true,
    replayed: false,
    body: { city: loaded.city.state, cityVersion: loaded.city.version, serverTime: clock(), ...view(loaded.city.state) },
  }
}

export function buildAirport(input: MutationInput): Promise<StoreOutcome> {
  return airportMutation(input, "airport_build", {}, (city, now) => startAirportBuild(city, now, input.idempotencyKey))
}

export function skipAirportTimer(input: MutationInput): Promise<StoreOutcome> {
  return airportMutation(input, "airport_skip", {}, (city, now) => skipAirportBuild(city, now, input.idempotencyKey))
}

export function dispatchPlane(input: MutationInput & { planeId: string; destinationId: string }): Promise<StoreOutcome> {
  return airportMutation(
    input,
    `airport_dispatch:${input.planeId}`,
    { planeId: input.planeId, destinationId: input.destinationId },
    (city, now) => dispatchCargoPlane(city, input.planeId, input.destinationId, now, input.idempotencyKey),
  )
}

export function claimPlaneReward(input: MutationInput & { planeId: string }): Promise<StoreOutcome> {
  return airportMutation(input, `airport_claim:${input.planeId}`, { planeId: input.planeId }, (city, now) =>
    claimCargoPlaneReward(city, input.planeId, now, input.idempotencyKey),
  )
}
