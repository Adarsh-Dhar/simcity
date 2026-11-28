import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { AIRLINE_DESTINATIONS, airportComplete, airportStateOf, dispatchCargoPlane } from "./airport"
import { createInitialCity } from "./engine"
import type { AirportState, CityState } from "./types"

const NOW = 50_000_000
const ITEMS = Array.from(new Set(AIRLINE_DESTINATIONS.flatMap((d) => Object.keys(d.requirements))))

type AirportKind = "absent" | "notBuilt" | "building" | "timerElapsed" | "built"
type PlaneKind = "idle" | "busyFuture" | "busyFinishedUnclaimed"

function airportOf(kind: AirportKind, plane: PlaneKind): AirportState | undefined {
  const planes: AirportState["planes"] =
    plane === "idle"
      ? { p1: {} }
      : { p1: { destinationId: "paris", busyUntil: plane === "busyFuture" ? NOW + 5_000 : NOW - 5_000, rewardClaimable: plane === "busyFinishedUnclaimed" } }
  switch (kind) {
    case "absent":
      return undefined
    case "notBuilt":
      return { built: false, planes }
    case "building":
      return { built: false, buildEndsAt: NOW + 1_000, planes }
    case "timerElapsed":
      return { built: false, buildEndsAt: NOW - 1_000, planes }
    case "built":
      return { built: true, planes }
  }
}

function makeCity(kind: AirportKind, plane: PlaneKind, stock: Record<string, number>): CityState {
  const base = createInitialCity("airport-dispatch-prop", NOW)
  return { ...base, airport: airportOf(kind, plane), inventory: { ...base.inventory, ...stock } as CityState["inventory"] }
}

const kindArb = fc.constantFrom<AirportKind>("absent", "notBuilt", "building", "timerElapsed", "built")
const planeArb = fc.constantFrom<PlaneKind>("idle", "busyFuture", "busyFinishedUnclaimed")
const destArb = fc.constantFrom(...AIRLINE_DESTINATIONS)
const stockArb = fc.record(Object.fromEntries(ITEMS.map((i) => [i, fc.integer({ min: 0, max: 20 })]))) as fc.Arbitrary<Record<string, number>>
// Bias towards stock that sometimes meets requirements exactly.
const stockForArb = (reqs: Readonly<Record<string, number>>) =>
  fc.tuple(stockArb, fc.boolean(), fc.integer({ min: 0, max: 5 })).map(([s, enough, extra]) => {
    if (!enough) return s
    const out = { ...s }
    for (const [k, q] of Object.entries(reqs)) out[k] = q + extra
    return out
  })

describe("airport dispatch property", () => {
  // Feature: buildit-parity-audit-remediation, Property 10: Cargo plane dispatch preconditions
  // **Validates: Requirements 15.6, 15.7, 15.8, 15.12**
  it("succeeds only when Airport complete, plane idle and all items held; success consumes items at once, failure changes nothing and names the cause", () => {
    fc.assert(
      fc.property(
        kindArb,
        planeArb,
        destArb.chain((d) => fc.tuple(fc.constant(d), stockForArb(d.requirements))),
        (kind, plane, [destination, stock]) => {
          const city = makeCity(kind, plane, stock)
          const before = JSON.stringify(city)
          const result = dispatchCargoPlane(city, "p1", destination.id, NOW)

          // Independent oracle.
          const complete = kind === "built" || kind === "timerElapsed"
          const idle = plane === "idle"
          const missing: Record<string, number> = {}
          for (const [item, qty] of Object.entries(destination.requirements)) {
            const have = stock[item] ?? 0
            if (have < qty) missing[item] = qty - have
          }
          const shouldSucceed = complete && idle && Object.keys(missing).length === 0

          // Input never mutated.
          expect(JSON.stringify(city)).toBe(before)
          expect(result.ok).toBe(shouldSucceed)

          if (result.ok) {
            const inv = result.state.inventory as unknown as Record<string, number>
            const orig = city.inventory as unknown as Record<string, number>
            for (const item of ITEMS) {
              const req = destination.requirements[item] ?? 0
              expect(inv[item]).toBe((orig[item] ?? 0) - req)
            }
            const p = airportStateOf(result.state).planes.p1
            expect(p?.destinationId).toBe(destination.id)
            expect(p?.busyUntil).toBe(NOW + destination.durationSeconds * 1000)
            expect(airportComplete(airportStateOf(result.state), NOW)).toBe(true)
          } else {
            if (!complete) {
              expect(result.error.code).toBe(kind === "building" ? "under_construction" : "invalid_state")
            } else if (!idle) {
              expect(result.error.code).toBe("invalid_state")
              expect(result.error.message.toLowerCase()).toContain("busy")
            } else {
              expect(result.error.code).toBe("insufficient_input")
              expect(result.error.missingInputs).toEqual(missing)
            }
            expect(result.error.message.length).toBeGreaterThan(0)
          }
        },
      ),
      { numRuns: 200 },
    )
  })

  it("failure leaves the city state object untouched (the caller's state is the unchanged state)", () => {
    const city = makeCity("building", "idle", { bricks: 100, glass: 100 })
    const before = JSON.stringify(city)
    const result = dispatchCargoPlane(city, "p1", "paris", NOW)
    expect(result.ok).toBe(false)
    expect(JSON.stringify(city)).toBe(before)
  })
})
