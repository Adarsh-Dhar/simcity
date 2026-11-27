// Feature: buildit-parity-gap-closure, Property 41: Traffic model is deterministic
// **Validates: Requirements 17.5**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { BUILDINGS, ROAD_TYPES, ROAD_TYPE_ORDER } from "../config"
import { computeTraffic } from "../traffic"
import type { Building, Rotation } from "../types"

const HOUSING = BUILDINGS.find((b) => b.category === "housing")!.id
const COMMERCIAL = BUILDINGS.find((b) => b.category === "commercial")!.id
const INDUSTRY = BUILDINGS.find((b) => b.category === "industry")!.id
const ROAD_IDS = ROAD_TYPE_ORDER.map((t) => ROAD_TYPES[t].buildingId)

const pieceArb = (idPrefix: string, types: string[]): fc.Arbitrary<Omit<Building, "id">> =>
  fc.record({
    type: fc.constantFrom(...types),
    x: fc.integer({ min: 0, max: 8 }),
    y: fc.integer({ min: 0, max: 8 }),
    rotation: fc.constantFrom<Rotation>(0, 1, 2, 3),
    level: fc.integer({ min: 1, max: 3 }),
    status: fc.constantFrom<Building["status"]>("active", "active", "active", "under_construction"),
    endsAt: fc.constant(null),
    buffer: fc.constant(0),
    connected: fc.constantFrom(true, true, true, false),
    jobs: fc.constant([]),
  }) as fc.Arbitrary<Omit<Building, "id">>

const cityArb = fc
  .tuple(
    fc.array(pieceArb("r", ROAD_IDS), { maxLength: 25 }),
    fc.array(pieceArb("b", [HOUSING, COMMERCIAL, INDUSTRY]), { maxLength: 15 }),
  )
  .map(([roads, others]) => [
    ...roads.map((p, i) => ({ ...p, id: `r${i}` }) as Building),
    ...others.map((p, i) => ({ ...p, id: `b${i}` }) as Building),
  ])

describe("Property 41: Traffic model is deterministic", () => {
  it("computeTraffic returns identical Trip_Load for every segment on repeated calls", () => {
    fc.assert(
      fc.property(cityArb, fc.integer({ min: 0, max: 100_000 }), (buildings, population) => {
        const a = computeTraffic(buildings, population)
        const b = computeTraffic(buildings, population)
        expect(b).toEqual(a)
      }),
      { numRuns: 200 },
    )
  })
})
