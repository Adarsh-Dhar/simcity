// Unit tests for the Airport and cargo planes. Requirements: 15.1 to 15.13, 15.17, 15.18
import { describe, expect, it } from "vitest"
import {
  AIRLINE_BY_ID,
  AIRLINE_DESTINATIONS,
  AIRPORT_BUILD_SECONDS,
  AIRPORT_COST,
  AIRPORT_SKIP_PRICE_SIMCASH,
  AIRPORT_UNLOCK_POPULATION,
  airportStateOf,
  claimCargoPlaneReward,
  dispatchCargoPlane,
  planeRemainingSeconds,
  skipAirportBuild,
  startAirportBuild,
} from "./airport"
import { createInitialCity } from "./engine"
import type { ActionResult, AirportState, CityState } from "./types"

const T0 = 1_000_000
const paris = AIRLINE_BY_ID.get("paris")!
const BUILT: AirportState = { built: true, planes: {} }

function city(over: Partial<CityState> & { items?: Record<string, number> } = {}): CityState {
  const { items, ...rest } = over
  const base = createInitialCity("airport-unit", 0)
  return {
    ...base,
    population: AIRPORT_UNLOCK_POPULATION,
    simoleons: AIRPORT_COST,
    cityCash: AIRPORT_SKIP_PRICE_SIMCASH,
    inventory: { ...base.inventory, ...(items ?? {}) } as CityState["inventory"],
    ...rest,
  }
}
const withItems = (d: { requirements: Readonly<Record<string, number>> }, extra = 0) =>
  Object.fromEntries(Object.entries(d.requirements).map(([k, q]) => [k, q + extra]))
const ok = (r: ActionResult): CityState => {
  if (!r.ok) throw new Error(`expected ok, got ${r.error.code}`)
  return r.state
}
const err = (r: ActionResult) => {
  if (r.ok) throw new Error("expected rejection")
  return r.error
}
const inv = (c: CityState, k: string) => (c.inventory as unknown as Record<string, number>)[k] ?? 0

describe("Airport catalogue", () => {
  it("uses the sourced cost and build time (80,000 Simoleons, 31 hours)", () => {
    expect(AIRPORT_COST).toBe(80_000)
    expect(AIRPORT_BUILD_SECONDS).toBe(31 * 3600)
  })
  it("lists Paris, London and Tokyo with positive requirements, durations and rewards", () => {
    expect(AIRLINE_DESTINATIONS.map((d) => d.id)).toEqual(["paris", "london", "tokyo"])
    for (const d of AIRLINE_DESTINATIONS) {
      expect(Object.keys(d.requirements).length).toBeGreaterThan(0)
      expect(Object.values(d.requirements).every((q) => q > 0)).toBe(true)
      expect(d.durationSeconds).toBeGreaterThan(0)
      expect(d.reward.amount).toBeGreaterThan(0)
    }
  })
})

describe("startAirportBuild", () => {
  it("deducts the cost and starts the build timer", () => {
    const next = ok(startAirportBuild(city(), T0))
    expect(next.simoleons).toBe(0)
    expect(next.airport).toEqual({ built: false, buildEndsAt: T0 + AIRPORT_BUILD_SECONDS * 1000, planes: {} })
  })
  it("rejects below the unlock population with locked", () => {
    const e = err(startAirportBuild(city({ population: AIRPORT_UNLOCK_POPULATION - 1 }), T0))
    expect(e.code).toBe("locked")
  })
  it("rejects when Simoleons are short and reports the shortfall", () => {
    const e = err(startAirportBuild(city({ simoleons: AIRPORT_COST - 5 }), T0))
    expect(e.code).toBe("unaffordable")
    expect(e.details).toMatchObject({ shortfall: 5 })
  })
  it("rejects a second build with invalid_state", () => {
    const started = ok(startAirportBuild(city({ simoleons: AIRPORT_COST * 2 }), T0))
    expect(err(startAirportBuild(started, T0)).code).toBe("invalid_state")
  })
  it("a repeated Idempotency_Key charges once", () => {
    const first = ok(startAirportBuild(city({ simoleons: AIRPORT_COST * 2 }), T0, "build-key-1"))
    const again = ok(startAirportBuild(first, T0 + 1, "build-key-1"))
    expect(again.simoleons).toBe(AIRPORT_COST)
    expect(again.airport).toEqual(first.airport)
  })
})

describe("skipAirportBuild", () => {
  const building = (over: Partial<CityState> = {}) => ok(startAirportBuild(city(over), T0))

  it("pays the SimCash price and completes the Airport", () => {
    const next = ok(skipAirportBuild(building({ cityCash: AIRPORT_SKIP_PRICE_SIMCASH + 7 }), T0 + 1000))
    expect(next.cityCash).toBe(7)
    expect(next.airport?.built).toBe(true)
  })
  it("rejects with unaffordable and changes nothing when SimCash is short", () => {
    const c = building({ cityCash: AIRPORT_SKIP_PRICE_SIMCASH - 1 })
    const r = skipAirportBuild(c, T0 + 1000)
    expect(err(r).code).toBe("unaffordable")
    expect(c.cityCash).toBe(AIRPORT_SKIP_PRICE_SIMCASH - 1)
    expect(c.airport?.built).toBe(false)
  })
  it("rejects when there is no build in progress", () => {
    expect(err(skipAirportBuild(city(), T0)).code).toBe("invalid_state")
    expect(err(skipAirportBuild(city({ airport: BUILT }), T0)).code).toBe("invalid_state")
  })
  it("rejects once the timer has already elapsed", () => {
    const c = building()
    expect(err(skipAirportBuild(c, T0 + AIRPORT_BUILD_SECONDS * 1000)).code).toBe("invalid_state")
  })
})

describe("dispatchCargoPlane", () => {
  const ready = (extra = 0, over: Partial<CityState> = {}) => city({ airport: BUILT, items: withItems(paris, extra), ...over })

  it("consumes the items and marks the plane busy until the duration elapses", () => {
    const c = ready(3)
    const next = ok(dispatchCargoPlane(c, "plane-1", "paris", T0))
    for (const [item, qty] of Object.entries(paris.requirements)) expect(inv(next, item)).toBe(inv(c, item) - qty)
    expect(next.airport?.planes["plane-1"]).toEqual({
      destinationId: "paris",
      busyUntil: T0 + paris.durationSeconds * 1000,
      rewardClaimable: false,
    })
    expect(planeRemainingSeconds(airportStateOf(next), "plane-1", T0)).toBe(paris.durationSeconds)
  })
  it("rejects while the Airport is under construction and leaves the inventory unchanged", () => {
    const c = ok(startAirportBuild(city({ items: withItems(paris) }), T0))
    const r = dispatchCargoPlane(c, "plane-1", "paris", T0 + 1000)
    expect(err(r).code).toBe("under_construction")
    expect(inv(c, "bricks")).toBe(paris.requirements.bricks)
  })
  it("rejects when the Airport was never built", () => {
    expect(err(dispatchCargoPlane(city({ items: withItems(paris) }), "plane-1", "paris", T0)).code).toBe("invalid_state")
  })
  it("treats an Airport whose timer has elapsed as complete", () => {
    const c = ok(startAirportBuild(city({ items: withItems(paris) }), T0))
    ok(dispatchCargoPlane(c, "plane-1", "paris", T0 + AIRPORT_BUILD_SECONDS * 1000))
  })
  it("rejects a busy plane with invalid_state", () => {
    const first = ok(dispatchCargoPlane(ready(paris.requirements.bricks), "plane-1", "paris", T0))
    const e = err(dispatchCargoPlane(first, "plane-1", "paris", T0 + 1000))
    expect(e.code).toBe("invalid_state")
    expect(e.message).toMatch(/busy/i)
  })
  it("reports each missing item and quantity as insufficient_input", () => {
    const c = city({ airport: BUILT, items: { bricks: paris.requirements.bricks - 2, glass: paris.requirements.glass } })
    const e = err(dispatchCargoPlane({ ...c, inventory: { ...c.inventory, bricks: paris.requirements.bricks - 2 } }, "plane-1", "paris", T0))
    expect(e.code).toBe("insufficient_input")
    expect(e.missingInputs).toEqual({ bricks: 2 })
  })
  it("rejects an unknown destination with not_found", () => {
    expect(err(dispatchCargoPlane(ready(), "plane-1", "mars", T0)).code).toBe("not_found")
  })
  it("a repeated Idempotency_Key consumes items once", () => {
    const first = ok(dispatchCargoPlane(ready(paris.requirements.bricks), "plane-1", "paris", T0, "disp-key-01"))
    const again = ok(dispatchCargoPlane(first, "plane-1", "paris", T0 + 5, "disp-key-01"))
    expect(again).toEqual(first)
  })
})

describe("claimCargoPlaneReward", () => {
  const dispatched = () => ok(dispatchCargoPlane(city({ airport: BUILT, items: withItems(paris) }), "plane-1", "paris", T0))
  const done = T0 + paris.durationSeconds * 1000

  it("grants the full reward once and frees the plane", () => {
    const c = dispatched()
    const next = ok(claimCargoPlaneReward(c, "plane-1", done))
    expect(next.simoleons).toBe(c.simoleons + paris.reward.amount)
    expect(next.airport?.planes["plane-1"]).toEqual({})
    // The freed plane can be dispatched again.
    const refilled = { ...next, inventory: { ...next.inventory, ...withItems(paris) } as CityState["inventory"] }
    ok(dispatchCargoPlane(refilled, "plane-1", "paris", done + 1))
  })
  it("rejects before the timer ends with not_reached and grants nothing", () => {
    const c = dispatched()
    const e = err(claimCargoPlaneReward(c, "plane-1", done - 1000))
    expect(e.code).toBe("not_reached")
    expect(e.details).toMatchObject({ remainingSeconds: 1 })
    expect(c.simoleons).toBe(AIRPORT_COST)
  })
  it("rejects a second claim of the same dispatch", () => {
    const next = ok(claimCargoPlaneReward(dispatched(), "plane-1", done))
    expect(err(claimCargoPlaneReward(next, "plane-1", done + 1)).code).toBe("invalid_state")
  })
  it("rejects a plane that was never dispatched", () => {
    expect(err(claimCargoPlaneReward(city({ airport: BUILT }), "plane-9", done)).code).toBe("invalid_state")
  })
  it("a repeated Idempotency_Key pays once", () => {
    const first = ok(claimCargoPlaneReward(dispatched(), "plane-1", done, "claim-key-1"))
    const again = ok(claimCargoPlaneReward(first, "plane-1", done + 1, "claim-key-1"))
    expect(again.simoleons).toBe(AIRPORT_COST + paris.reward.amount)
  })
})
