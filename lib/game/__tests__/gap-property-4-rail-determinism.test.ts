// Feature: buildit-parity-gap-closure, Property 4: Rail discovery is deterministic
// **Validates: Requirements 5.7**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { findRailLines } from "../rail"
import { TRAINS } from "../tuning"
import type { Building, Rotation } from "../types"

const pieceArb = (id: string): fc.Arbitrary<Building> =>
  fc.record({
    type: fc.constantFrom(TRAINS.trackBuildingId, TRAINS.stationBuildingId, "road"),
    x: fc.integer({ min: 0, max: 12 }),
    y: fc.integer({ min: 0, max: 12 }),
    rotation: fc.constantFrom<Rotation>(0, 1, 2, 3),
    status: fc.constantFrom<Building["status"]>("active", "active", "active", "under_construction"),
    abandoned: fc.boolean(),
    suspended: fc.boolean(),
  }).map(
    (r): Building => ({
      id,
      type: r.type,
      x: r.x,
      y: r.y,
      rotation: r.rotation,
      level: 1,
      status: r.status,
      endsAt: null,
      buffer: 0,
      connected: true,
      jobs: [],
      abandoned: r.abandoned,
      suspended: r.suspended,
    }),
  )

const buildingsArb = fc
  .integer({ min: 0, max: 30 })
  .chain((n) => fc.tuple(...Array.from({ length: n }, (_, i) => pieceArb(`b${String(i).padStart(3, "0")}`))))

describe("Feature: buildit-parity-gap-closure, Property 4: Rail discovery is deterministic", () => {
  it("returns identical Rail_Lines (piece sets and station order) on repeated calls", () => {
    fc.assert(
      fc.property(buildingsArb, (buildings) => {
        expect(findRailLines(buildings)).toEqual(findRailLines(buildings))
      }),
      { numRuns: 100 },
    )
  })

  it("is independent of input ordering of the same building set", () => {
    fc.assert(
      fc.property(buildingsArb, fc.infiniteStream(fc.nat()), (buildings, stream) => {
        const shuffled = [...buildings]
        const it2 = stream[Symbol.iterator]()
        for (let i = shuffled.length - 1; i > 0; i--) {
          const j = (it2.next().value as number) % (i + 1)
          ;[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
        }
        expect(findRailLines(shuffled)).toEqual(findRailLines(buildings))
      }),
      { numRuns: 100 },
    )
  })
})
