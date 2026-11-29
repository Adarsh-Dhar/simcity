// Airport and cargo planes (buildit-parity-audit-remediation Req 15.3-15.13). Pure state transitions; data lives in airport.catalogue.ts.
//
// Every function returns an ActionResult, honours the Idempotency_Key (a repeat returns the current state
// unchanged) and rejects without changing the city. "SimCash" is the `cityCash` currency.
import { addCurrency, duplicateAction, spendCurrency, withIdempotencyKey } from "./engine"
import {
  AIRLINE_DESTINATIONS,
  AIRPORT_BUILD_SECONDS,
  AIRPORT_COST,
  AIRPORT_SKIP_PRICE_SIMCASH,
  AIRPORT_UNLOCK_POPULATION,
  type AirlineDestinationDef,
} from "./airport.catalogue"
import type { ActionResult, AirportState, CityState, PlacementError } from "./types"

export * from "./airport.catalogue"

export const AIRLINE_BY_ID: ReadonlyMap<string, AirlineDestinationDef> = new Map(AIRLINE_DESTINATIONS.map((d) => [d.id, d]))

/** Default state for a city that never built the Airport (Req 15.15). */
export const EMPTY_AIRPORT: AirportState = { built: false, planes: {} }

function fail(code: PlacementError["code"], message: string, extra: Partial<PlacementError> = {}): ActionResult {
  return { ok: false, error: { code, message, ...extra } }
}

/** Current Airport state; absent means not built. */
export function airportStateOf(city: Pick<CityState, "airport">): AirportState {
  return city.airport ?? EMPTY_AIRPORT
}

/** True while the build timer is running at `now`. */
export function airportUnderConstruction(airport: AirportState, now: number): boolean {
  return !airport.built && airport.buildEndsAt !== undefined && now < airport.buildEndsAt
}

/** True once the Airport is complete: skipped, or its build timer has elapsed. */
export function airportComplete(airport: AirportState, now: number): boolean {
  return airport.built || (airport.buildEndsAt !== undefined && now >= airport.buildEndsAt)
}

/** Seconds left on a plane's dispatch timer (0 when finished or idle). */
export function planeRemainingSeconds(airport: AirportState, planeId: string, now: number): number {
  const busyUntil = airport.planes[planeId]?.busyUntil
  return busyUntil === undefined ? 0 : Math.max(0, Math.ceil((busyUntil - now) / 1000))
}

/** Checks the Airport can be started: not already started, unlocked by population, affordable. Never changes the city. */
export function canBuildAirport(city: CityState): ActionResult {
  const airport = airportStateOf(city)
  if (airport.built || airport.buildEndsAt !== undefined) return fail("invalid_state", "The Airport is already built.")
  if (city.population < AIRPORT_UNLOCK_POPULATION) {
    return fail("locked", `Requires population ${AIRPORT_UNLOCK_POPULATION}.`, {
      details: { requiredPopulation: AIRPORT_UNLOCK_POPULATION, currentPopulation: city.population },
    })
  }
  if (city.simoleons < AIRPORT_COST) {
    return fail("unaffordable", "Not enough Simoleons.", { details: { shortfall: AIRPORT_COST - city.simoleons } })
  }
  return { ok: true, state: city }
}

/** Deducts the Airport cost and starts the build timer in one transition (Req 15.3). */
export function startAirportBuild(city: CityState, now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const check = canBuildAirport(city)
  if (!check.ok) return check
  const paid = spendCurrency(city, "simoleons", AIRPORT_COST, "construction_cost", "Build Airport", now, idempotencyKey)
  if (!paid.ok) return { ok: false, error: paid.error }
  const airport: AirportState = { built: false, buildEndsAt: now + AIRPORT_BUILD_SECONDS * 1000, planes: {} }
  return { ok: true, state: withIdempotencyKey({ ...paid.state, airport }, idempotencyKey) }
}

/** Pays the SimCash skip price and completes the Airport (Req 15.4, 15.5). */
export function skipAirportBuild(city: CityState, now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const airport = airportStateOf(city)
  if (!airportUnderConstruction(airport, now)) return fail("invalid_state", "The Airport is not under construction.")
  if (city.cityCash < AIRPORT_SKIP_PRICE_SIMCASH) {
    return fail("unaffordable", "Not enough SimCash to skip the Airport build timer.", {
      details: { shortfall: AIRPORT_SKIP_PRICE_SIMCASH - city.cityCash },
    })
  }
  const paid = spendCurrency(city, "cityCash", AIRPORT_SKIP_PRICE_SIMCASH, "speedup", "Skip Airport build", now, idempotencyKey)
  if (!paid.ok) return { ok: false, error: paid.error }
  const next: AirportState = { ...airport, built: true, buildEndsAt: now }
  return { ok: true, state: withIdempotencyKey({ ...paid.state, airport: next }, idempotencyKey) }
}

/**
 * Sends `planeId` to an Airline_Destination (Req 15.6-15.8, 15.12). Checks in order: destination exists,
 * Airport complete (`under_construction` while building), plane not busy (`invalid_state`), all items held
 * (`unaffordable` with `missingInputs`). Items are consumed together or not at all.
 */
export function dispatchCargoPlane(
  city: CityState,
  planeId: string,
  destinationId: string,
  now = Date.now(),
  idempotencyKey?: string,
): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const destination = AIRLINE_BY_ID.get(destinationId)
  if (!destination) return fail("not_found", "Unknown airline destination.")
  if (!planeId) return fail("invalid_state", "Invalid plane.")
  const airport = airportStateOf(city)
  if (airportUnderConstruction(airport, now)) return fail("under_construction", "The Airport is under construction.")
  if (!airportComplete(airport, now)) return fail("invalid_state", "Build the Airport first.")
  if (airport.planes[planeId]?.destinationId !== undefined) return fail("invalid_state", "That plane is busy.")

  const inventory = city.inventory as unknown as Record<string, number | undefined>
  const missingInputs: Record<string, number> = {}
  for (const [item, qty] of Object.entries(destination.requirements)) {
    const short = qty - (inventory[item] ?? 0)
    if (short > 0) missingInputs[item] = short
  }
  if (Object.keys(missingInputs).length > 0) {
    return fail("insufficient_input", `Missing items: ${Object.keys(missingInputs).join(", ")}.`, { missingInputs })
  }

  const nextInventory: Record<string, number | undefined> = { ...inventory }
  for (const [item, qty] of Object.entries(destination.requirements)) nextInventory[item] = (inventory[item] ?? 0) - qty
  const planes = {
    ...airport.planes,
    [planeId]: { destinationId, busyUntil: now + destination.durationSeconds * 1000, rewardClaimable: false },
  }
  const next: CityState = {
    ...city,
    inventory: nextInventory as unknown as CityState["inventory"],
    airport: { ...airport, planes },
  }
  return { ok: true, state: withIdempotencyKey(next, idempotencyKey) }
}

/** Grants the reward of a finished dispatch once and frees the plane (Req 15.9-15.11, 15.13). */
export function claimCargoPlaneReward(city: CityState, planeId: string, now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const airport = airportStateOf(city)
  const plane = airport.planes[planeId]
  const destination = plane?.destinationId ? AIRLINE_BY_ID.get(plane.destinationId) : undefined
  if (!plane || !destination) return fail("invalid_state", "That plane has no dispatch to claim.")
  if (plane.busyUntil === undefined || now < plane.busyUntil) {
    return fail("not_reached", "The dispatch is not finished.", { details: { remainingSeconds: planeRemainingSeconds(airport, planeId, now) } })
  }

  const { resource, amount } = destination.reward
  let state: CityState
  if (resource === "simoleons" || resource === "cityCash") {
    state = addCurrency(city, resource, amount, `Cargo plane to ${destination.name}`, now, idempotencyKey).state
  } else {
    const inventory = city.inventory as unknown as Record<string, number | undefined>
    state = { ...city, inventory: { ...inventory, [resource]: (inventory[resource] ?? 0) + amount } as unknown as CityState["inventory"] }
  }
  const planes = { ...airport.planes, [planeId]: {} }
  // Count the completed delivery per destination; residential unlocks
  // (London Town, Tokyo Town) read this counter (Milestone 2).
  const deliveriesCompleted = {
    ...(airport.deliveriesCompleted ?? {}),
    [destination.id]: (airport.deliveriesCompleted?.[destination.id] ?? 0) + 1,
  }
  return { ok: true, state: withIdempotencyKey({ ...state, airport: { ...airport, planes, deliveriesCompleted } }, idempotencyKey) }
}
