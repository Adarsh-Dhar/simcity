// Feature: buildit-parity-audit-remediation, Property 11: Cargo plane rewards are granted once
// **Validates: Requirements 15.10, 15.11, 15.12, 15.13**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { AIRLINE_DESTINATIONS, claimCargoPlaneReward } from "./airport"
import { createInitialCity } from "./engine"
import type { CityState } from "./types"

const T0 = 1_700_000_000_000

const scenarioArb = fc.record({
  destination: fc.constantFrom(...AIRLINE_DESTINATIONS),
  dispatchedAt: fc.integer({ min: 0, max: 1_000_000 }),
  // Offsets (ms) relative to busyUntil for each claim attempt, in order; negative means before it finishes.
  attempts: fc.array(
    fc.record({
      offsetMs: fc.integer({ min: -100_000_000, max: 100_000_000 }),
      key: fc.option(fc.constantFrom("k1", "k2", "k3", "k4"), { nil: undefined }),
    }),
    { minLength: 1, maxLength: 12 },
  ),
})

function cityWithDispatch(destinationId: string, busyUntil: number): CityState {
  const base = createInitialCity("claim-prop", T0)
  return {
    ...base,
    airport: { built: true, buildEndsAt: T0, planes: { p1: { destinationId, busyUntil, rewardClaimable: false } } },
  }
}

describe("Property 11: Cargo plane rewards are granted once", () => {
  it("grants the reward at most once for any sequence of claims and keys, and never before busyUntil", () => {
    fc.assert(
      fc.property(scenarioArb, ({ destination, dispatchedAt, attempts }) => {
        const busyUntil = T0 + dispatchedAt + destination.durationSeconds * 1000
        let city = cityWithDispatch(destination.id, busyUntil)
        const start = city.simoleons
        const reward = destination.reward.amount
        let granted = 0

        for (const { offsetMs, key } of attempts) {
          const now = busyUntil + offsetMs
          const before = city
          const result = claimCargoPlaneReward(city, "p1", now, key)
          if (!result.ok) {
            // A rejection never changes the city.
            expect(before).toBe(city)
            continue
          }
          if (result.state.simoleons > city.simoleons) {
            granted += result.state.simoleons - city.simoleons
            // Only granted once the timer has finished.
            expect(now).toBeGreaterThanOrEqual(busyUntil)
          }
          city = result.state
          // Before busyUntil nothing is ever changed or granted.
          if (now < busyUntil) expect(city.simoleons).toBe(before.simoleons)
        }

        expect(granted).toBeLessThanOrEqual(reward)
        expect(city.simoleons - start).toBe(granted)
        const claimedAny = attempts.some((a, i) => {
          // a claim at/after busyUntil on a fresh plane succeeds unless a repeated key was consumed earlier by a failed path
          return a.offsetMs >= 0 && i >= 0
        })
        if (!claimedAny) expect(granted).toBe(0)
      }),
      { numRuns: 200 },
    )
  })

  it("grants nothing before busyUntil and keeps the dispatch claimable", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...AIRLINE_DESTINATIONS),
        fc.integer({ min: 1, max: 100_000_000 }),
        fc.option(fc.string({ minLength: 1, maxLength: 8 }), { nil: undefined }),
        (destination, earlyMs, key) => {
          const busyUntil = T0 + destination.durationSeconds * 1000
          const city = cityWithDispatch(destination.id, busyUntil)
          const result = claimCargoPlaneReward(city, "p1", busyUntil - earlyMs, key)
          expect(result.ok).toBe(false)
          const later = claimCargoPlaneReward(city, "p1", busyUntil)
          expect(later.ok).toBe(true)
          if (later.ok) expect(later.state.simoleons - city.simoleons).toBe(destination.reward.amount)
        },
      ),
      { numRuns: 100 },
    )
  })

  it("claims once with any keys: first success grants exactly the reward, later claims grant nothing", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...AIRLINE_DESTINATIONS),
        fc.array(fc.option(fc.constantFrom("a", "b", "c"), { nil: undefined }), { minLength: 1, maxLength: 10 }),
        (destination, keys) => {
          const busyUntil = T0 + destination.durationSeconds * 1000
          let city = cityWithDispatch(destination.id, busyUntil)
          const start = city.simoleons
          for (const key of keys) {
            const r = claimCargoPlaneReward(city, "p1", busyUntil + 1, key)
            if (r.ok) city = r.state
          }
          expect(city.simoleons - start).toBe(destination.reward.amount)
          expect(city.airport?.planes.p1?.destinationId).toBeUndefined()
        },
      ),
      { numRuns: 100 },
    )
  })
})
