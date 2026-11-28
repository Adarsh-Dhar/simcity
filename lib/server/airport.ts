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
import { withTransaction } from "./db"
import { mutateStore, placementErrorOutcome, storeFail, type MutationInput, type StoreOutcome } from "./store"

/**
 * Airport orchestration (Req 15.14, 15.15, 19.2 to 19.4). The Airport state, including `buildEndsAt` and each
 * plane's `busyUntil`, lives in the City JSON, so timers survive logout. Every mutation runs through
 * `mutateStore` (City lock, Idempotency_Key, version check, ledger rows) like the other store operations.
 */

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

/** Runs one pure Airport transition inside `mutateStore`. */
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

/** The Account's Airport state, plane timers and the destination catalogue (Req 15.14). */
export async function getAirport(accountId: string, clock: () => number = Date.now): Promise<StoreOutcome> {
  return withTransaction(async (client): Promise<StoreOutcome> => {
    const loaded = await loadCity(accountId, { db: client })
    if (!loaded.ok) return storeFail(loaded.error)
    return {
      ok: true,
      replayed: false,
      body: { city: loaded.city.state, cityVersion: loaded.city.version, serverTime: clock(), ...view(loaded.city.state) },
    }
  })
}

/** Pays the Simoleon cost and starts the build timer (Req 15.3, 15.14). */
export function buildAirport(input: MutationInput): Promise<StoreOutcome> {
  return airportMutation(input, "airport_build", {}, (city, now) => startAirportBuild(city, now, input.idempotencyKey))
}

/** Pays the SimCash skip price and completes the Airport (Req 15.4, 15.5). */
export function skipAirportTimer(input: MutationInput): Promise<StoreOutcome> {
  return airportMutation(input, "airport_skip", {}, (city, now) => skipAirportBuild(city, now, input.idempotencyKey))
}

/** Consumes the destination's items and starts the plane's timer (Req 15.6 to 15.8). */
export function dispatchPlane(input: MutationInput & { planeId: string; destinationId: string }): Promise<StoreOutcome> {
  return airportMutation(
    input,
    `airport_dispatch:${input.planeId}`,
    { planeId: input.planeId, destinationId: input.destinationId },
    (city, now) => dispatchCargoPlane(city, input.planeId, input.destinationId, now, input.idempotencyKey),
  )
}

/** Grants a finished dispatch's reward once and frees the plane (Req 15.9 to 15.11). */
export function claimPlaneReward(input: MutationInput & { planeId: string }): Promise<StoreOutcome> {
  return airportMutation(input, `airport_claim:${input.planeId}`, { planeId: input.planeId }, (city, now) =>
    claimCargoPlaneReward(city, input.planeId, now, input.idempotencyKey),
  )
}
