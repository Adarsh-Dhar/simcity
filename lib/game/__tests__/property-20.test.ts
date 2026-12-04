// Feature: simcity-buildit-parity, Property 20: Specialization bonuses apply only when operational and in range
// **Validates: Requirements 7.7, 7.8, 7.9**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { SPECIALIZATIONS, SPECIALIZATION_CAPS, type SpecializationBuildingDef } from "../config"
import { specializationBonusFor, specializationPopulationCapacity } from "../specializations"
import type { Building } from "../types"

// Hot_Spots are area boosters, not bonus sources: they multiply the bonus of specialization
// buildings inside their Area and contribute nothing themselves, so they are excluded here.
const ALL_DEFS: SpecializationBuildingDef[] = Object.values(SPECIALIZATIONS)
  .filter((s) => s.id !== "hot_spots")
  .flatMap((s) => s.buildings)
  .filter((d) => !d.hotSpot)
const AREA_DEFS = ALL_DEFS.filter((d) => d.bonusType !== "populationCapacity" && d.radius > 0)
const CAPACITY_DEFS = ALL_DEFS.filter((d) => d.bonusType === "populationCapacity")

const SIZE = 2 // every specialization building and the "cottage" zone are 2x2
const arbCoord = fc.integer({ min: 0, max: 60 })
const arbStatus = fc.constantFrom<Building["status"]>("active", "under_construction")

interface OpState {
  status: Building["status"]
  connected: boolean
  suspended: boolean
}
const arbOp: fc.Arbitrary<OpState> = fc.record({ status: arbStatus, connected: fc.boolean(), suspended: fc.boolean() })
const isOperational = (o: OpState) => o.status === "active" && o.connected && !o.suspended

function mk(id: string, type: string, x: number, y: number, o: OpState): Building {
  return {
    id,
    type,
    x,
    y,
    rotation: 0,
    level: 1,
    status: o.status,
    endsAt: null,
    buffer: 0,
    connected: o.connected,
    jobs: [],
    ...(o.suspended ? { suspended: true } : {}),
  }
}

const ZONE_OK: OpState = { status: "active", connected: true, suspended: false }

/** Independent oracle: smallest tile-to-tile distance between two 2x2 footprints. */
function gap(ax: number, ay: number, bx: number, by: number): number {
  const dx = Math.max(0, bx - (ax + SIZE - 1), ax - (bx + SIZE - 1))
  const dy = Math.max(0, by - (ay + SIZE - 1), ay - (by + SIZE - 1))
  return Math.hypot(dx, dy)
}

describe("Property 20: Specialization bonuses apply only when operational and in range", () => {
  it("a happiness / tax-multiplier bonus applies iff the building is operational and a zone tile is within its radius", () => {
    fc.assert(
      fc.property(fc.constantFrom(...AREA_DEFS), arbCoord, arbCoord, arbCoord, arbCoord, arbOp, (def, sx, sy, zx, zy, op) => {
        const spec = mk("spec", def.id, sx, sy, op)
        const zone = mk("zone", "cottage", zx, zy, ZONE_OK)
        const type = def.bonusType === "happiness" ? "happiness" : "taxMultiplier"
        const expected = isOperational(op) && gap(sx, sy, zx, zy) <= def.radius ? Math.min(def.bonusValue, SPECIALIZATION_CAPS[type]) : 0
        expect(specializationBonusFor(zone, [spec, zone], type)).toBeCloseTo(expected, 10)
        // A bonus of the other kind is never produced by this building.
        const other = type === "happiness" ? "taxMultiplier" : "happiness"
        expect(specializationBonusFor(zone, [spec, zone], other)).toBe(0)
      }),
      { numRuns: 200 },
    )
  })

  it("a zone exactly at or just beyond the radius boundary is covered only when within it", () => {
    fc.assert(
      fc.property(fc.constantFrom(...AREA_DEFS), arbCoord, arbCoord, fc.boolean(), (def, sx, sy, inside) => {
        // Place the zone horizontally so its nearest tile is `distance` tiles from the building.
        const distance = inside ? def.radius : def.radius + 1
        const zx = sx + SIZE - 1 + distance
        const spec = mk("spec", def.id, sx, sy, ZONE_OK)
        const zone = mk("zone", "cottage", zx, sy, ZONE_OK)
        const type = def.bonusType === "happiness" ? "happiness" : "taxMultiplier"
        const got = specializationBonusFor(zone, [spec, zone], type)
        expect(got > 0).toBe(inside)
      }),
      { numRuns: 100 },
    )
  })

  it("a Population-capacity bonus applies exactly once per operational building, regardless of zones in range", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...CAPACITY_DEFS),
        arbOp,
        fc.array(fc.tuple(arbCoord, arbCoord), { maxLength: 6 }),
        arbCoord,
        arbCoord,
        (def, op, zonePositions, sx, sy) => {
          const spec = mk("spec", def.id, sx, sy, op)
          const zones = zonePositions.map(([x, y], i) => mk(`zone-${i}`, "cottage", x, y, ZONE_OK))
          const expected = isOperational(op) ? Math.min(def.bonusValue, SPECIALIZATION_CAPS.populationCapacity) : 0
          expect(specializationPopulationCapacity([spec, ...zones])).toBe(expected)
          expect(specializationPopulationCapacity([spec])).toBe(expected)
        },
      ),
      { numRuns: 100 },
    )
  })
})
