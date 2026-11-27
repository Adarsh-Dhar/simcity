// Feature: buildit-parity-gap-closure, Property 9: Rail currency invariant
// **Validates: Requirements 6.11**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { createInitialCity } from "../engine"
import { findRailLines } from "../rail"
import { buyTrain, collectRail, settleRail, upgradeTrain } from "../trains"
import { TRAINS } from "../tuning"
import type { Building, CityState } from "../types"

const station = (id: string, x: number): Building => ({
  id,
  type: TRAINS.stationBuildingId,
  x,
  y: 0,
  rotation: 0,
  level: 1,
  status: "active",
  endsAt: null,
  buffer: 0,
  connected: true,
  jobs: [],
  abandoned: false,
  suspended: false,
})

type Op =
  | { kind: "buy" }
  | { kind: "upgrade"; pick: number }
  | { kind: "collect" }
  | { kind: "settle"; advanceMs: number }

const opArb: fc.Arbitrary<Op> = fc.oneof(
  fc.constant<Op>({ kind: "buy" }),
  fc.record({ kind: fc.constant("upgrade" as const), pick: fc.nat(20) }),
  fc.constant<Op>({ kind: "collect" }),
  fc.record({ kind: fc.constant("settle" as const), advanceMs: fc.integer({ min: 0, max: 48 * 3_600_000 }) }),
)

function assertInvariant(city: CityState) {
  expect(city.railCurrency ?? 0).toBeGreaterThanOrEqual(0)
  expect(city.railPendingCurrency ?? 0).toBeGreaterThanOrEqual(0)
  for (const l of Object.values(city.rail?.lines ?? {})) expect(l.pendingRailCurrency).toBeGreaterThanOrEqual(0)
}

describe("Property 9: Rail currency invariant", () => {
  it("railCurrency and pending Rail_Currency stay >= 0 after any action sequence", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 200_000 }),
        fc.integer({ min: 0, max: 5_000_000 }),
        fc.integer({ min: 0, max: 5_000 }),
        fc.array(opArb, { minLength: 1, maxLength: 25 }),
        (population, simoleons, railCurrency, ops) => {
          const base = createInitialCity("gap-p9", 1_000_000)
          const buildings = [station("st-a", 0), station("st-b", 4)]
          const lineId = findRailLines(buildings)[0].id
          let city: CityState = { ...base, population, simoleons, railCurrency, railPendingCurrency: 0, buildings, rail: { lines: {} } }
          let now = 2_000_000
          for (const op of ops) {
            if (op.kind === "buy") {
              const r = buyTrain(city, lineId, now)
              if (r.ok) city = r.state
            } else if (op.kind === "upgrade") {
              const trains = city.rail?.lines[lineId]?.trains ?? []
              const id = trains.length ? trains[op.pick % trains.length].id : "missing-train"
              const r = upgradeTrain(city, lineId, id, now)
              if (r.ok) city = r.state
            } else if (op.kind === "collect") {
              const r = collectRail(city, now)
              if (r.ok) city = r.state
            } else {
              now += op.advanceMs
              city = settleRail(city, now)
              city = { ...city, lastSettledAt: now }
            }
            assertInvariant(city)
          }
        },
      ),
      { numRuns: 100 },
    )
  })
})
