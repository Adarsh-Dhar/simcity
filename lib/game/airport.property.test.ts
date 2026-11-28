import fc from "fast-check"
import { describe, expect, it } from "vitest"
import {
  AIRPORT_BUILD_SECONDS,
  AIRPORT_COST,
  AIRPORT_SKIP_PRICE_SIMCASH,
  AIRPORT_UNLOCK_POPULATION,
  canBuildAirport,
  skipAirportBuild,
  startAirportBuild,
} from "./airport"
import { createInitialCity } from "./engine"
import type { AirportState } from "./types"

const base = createInitialCity("airport-prop", 0)

const airportArb: fc.Arbitrary<AirportState | undefined> = fc.oneof(
  fc.constant(undefined),
  fc.constant<AirportState>({ built: false, planes: {} }),
  fc.constant<AirportState>({ built: true, planes: {} }),
  fc.integer({ min: 1, max: 1_000_000 }).map((t): AirportState => ({ built: false, buildEndsAt: t, planes: {} })),
)

const cityArb = fc.record({
  population: fc.oneof(fc.integer({ min: 0, max: AIRPORT_UNLOCK_POPULATION * 2 }), fc.constantFrom(AIRPORT_UNLOCK_POPULATION - 1, AIRPORT_UNLOCK_POPULATION)),
  simoleons: fc.oneof(fc.integer({ min: 0, max: AIRPORT_COST * 2 }), fc.constantFrom(AIRPORT_COST - 1, AIRPORT_COST)),
  cityCash: fc.oneof(fc.integer({ min: 0, max: AIRPORT_SKIP_PRICE_SIMCASH * 2 }), fc.constantFrom(AIRPORT_SKIP_PRICE_SIMCASH - 1, AIRPORT_SKIP_PRICE_SIMCASH)),
  airport: airportArb,
  now: fc.integer({ min: 0, max: 2_000_000 }),
})

describe("Airport purchase", () => {
  // Feature: buildit-parity-audit-remediation, Property 9: Airport purchase is all-or-nothing
  // **Validates: Requirements 15.1, 15.2, 15.3, 15.4, 15.5**
  it("startAirportBuild deducts the full cost and starts the timer, or changes nothing and reports the first failing condition", () => {
    fc.assert(
      fc.property(cityArb, ({ population, simoleons, cityCash, airport, now }) => {
        const city = { ...base, population, simoleons, cityCash, airport }
        const before = JSON.parse(JSON.stringify(city))
        const start = startAirportBuild(city, now)
        const check = canBuildAirport(city)
        expect(city).toEqual(before) // inputs never mutated

        const started = !!airport && (airport.built || airport.buildEndsAt !== undefined)
        const expectedCode = started ? "invalid_state" : population < AIRPORT_UNLOCK_POPULATION ? "locked" : simoleons < AIRPORT_COST ? "unaffordable" : null

        expect(start.ok).toBe(expectedCode === null)
        expect(check.ok).toBe(expectedCode === null)
        if (start.ok) {
          expect(start.state.simoleons).toBe(simoleons - AIRPORT_COST)
          expect(start.state.cityCash).toBe(cityCash)
          expect(start.state.airport).toEqual({ built: false, buildEndsAt: now + AIRPORT_BUILD_SECONDS * 1000, planes: {} })
        } else {
          expect(start.error.code).toBe(expectedCode)
          expect(check.ok ? null : check.error.code).toBe(expectedCode)
        }
      }),
      { numRuns: 200 },
    )
  })

  // Feature: buildit-parity-audit-remediation, Property 9: Airport purchase is all-or-nothing
  // **Validates: Requirements 15.4, 15.5**
  it("skipAirportBuild deducts the SimCash price and completes the Airport, or changes nothing and reports the first failing condition", () => {
    fc.assert(
      fc.property(cityArb, ({ population, simoleons, cityCash, airport, now }) => {
        const city = { ...base, population, simoleons, cityCash, airport }
        const before = JSON.parse(JSON.stringify(city))
        const r = skipAirportBuild(city, now)
        expect(city).toEqual(before)

        const underConstruction = !!airport && !airport.built && airport.buildEndsAt !== undefined && now < airport.buildEndsAt
        const expectedCode = !underConstruction ? "invalid_state" : cityCash < AIRPORT_SKIP_PRICE_SIMCASH ? "unaffordable" : null

        expect(r.ok).toBe(expectedCode === null)
        if (r.ok) {
          expect(r.state.cityCash).toBe(cityCash - AIRPORT_SKIP_PRICE_SIMCASH)
          expect(r.state.simoleons).toBe(simoleons)
          expect(r.state.airport?.built).toBe(true)
        } else {
          expect(r.error.code).toBe(expectedCode)
        }
      }),
      { numRuns: 200 },
    )
  })
})
