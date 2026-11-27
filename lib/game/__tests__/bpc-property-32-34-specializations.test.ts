import { describe, it, expect } from "vitest"
import fc from "fast-check"
import { BUILDING_BY_ID, SPECIALIZATIONS, type SpecializationBuildingDef } from "../config"
import { footprintTiles } from "../engine"
import { specializationBonusFor, validateSpecializationPlacement } from "../specializations"
import { freshCity } from "../test-utils"
import type { Building } from "../types"

const RUNS = { numRuns: 100 }

function mk(id: string, type: string, x: number, y: number, over: Partial<Building> = {}): Building {
  return {
    id,
    type,
    x,
    y,
    rotation: 0,
    level: 1,
    status: "active",
    endsAt: null,
    buffer: 0,
    connected: true,
    jobs: [],
    ...over,
  } as Building
}

/** Independent reference: smallest tile-to-tile distance between two buildings. */
function distance(a: Building, b: Building): number {
  const ta = footprintTiles(BUILDING_BY_ID.get(a.type)!, a.x, a.y, a.rotation)
  const tb = footprintTiles(BUILDING_BY_ID.get(b.type)!, b.x, b.y, b.rotation)
  let best = Infinity
  for (const p of ta) for (const q of tb) best = Math.min(best, Math.hypot(p.x - q.x, p.y - q.y))
  return best
}

const ZONE_POS = { x: 60, y: 60 }
const arbOffset = fc.record({ dx: fc.integer({ min: -20, max: 20 }), dy: fc.integer({ min: -20, max: 20 }) })

// Feature: buildit-parity-completion, Property 32: Worship bonus applies only within radius to operational buildings
describe("Property 32: Worship bonus applies only within radius to operational buildings", () => {
  it("zone receives the bonus iff the Worship building is operational and in radius", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...SPECIALIZATIONS.worship.buildings),
        arbOffset,
        fc.boolean(),
        fc.boolean(),
        fc.boolean(),
        (def, { dx, dy }, complete, connected, suspended) => {
          const zone = mk("zone", "cottage", ZONE_POS.x, ZONE_POS.y)
          const worship = mk("w", def.id, ZONE_POS.x + dx, ZONE_POS.y + dy, {
            status: complete ? "active" : "under_construction",
            connected,
            suspended,
          })
          const operational = complete && connected && !suspended
          const inRange = distance(worship, zone) <= def.radius
          const bonus = specializationBonusFor(zone, [zone, worship], "happiness")
          expect(bonus).toBe(operational && inRange ? def.bonusValue : 0)
        },
      ),
      RUNS,
    )
  })
})

// Feature: buildit-parity-completion, Property 33: Overlapping Hot_Spots of the same type do not stack
describe("Property 33: Overlapping Hot_Spots of the same type do not stack", () => {
  const hotSpots = SPECIALIZATIONS.hot_spots.buildings
  for (const type of ["happiness", "taxMultiplier"] as const) {
    it(`effective ${type} bonus equals the maximum of covering Hot_Spot bonuses, not the sum`, () => {
      const defs: readonly SpecializationBuildingDef[] = hotSpots.filter((d) => d.bonusType === type && d.radius > 0)
      expect(defs.length).toBeGreaterThan(0)
      fc.assert(
        fc.property(
          fc.array(fc.record({ def: fc.constantFrom(...defs), off: arbOffset }), { minLength: 1, maxLength: 6 }),
          (placed) => {
            const zone = mk("zone", "cottage", ZONE_POS.x, ZONE_POS.y)
            const spots = placed.map(({ def, off }, i) => mk(`h${i}`, def.id, ZONE_POS.x + off.dx, ZONE_POS.y + off.dy))
            const covering = placed.filter((_, i) => distance(spots[i], zone) <= placed[i].def.radius)
            const expected = covering.length ? Math.max(...covering.map((c) => c.def.bonusValue)) : 0
            const actual = specializationBonusFor(zone, [zone, ...spots], type)
            expect(actual).toBeCloseTo(expected, 10)
          },
        ),
        RUNS,
      )
    })
  }

  it("two identical overlapping Hot_Spots give the same bonus as one", () => {
    for (const def of hotSpots.filter((d) => d.radius > 0 && d.bonusType !== "populationCapacity")) {
      const zone = mk("zone", "cottage", ZONE_POS.x, ZONE_POS.y)
      const a = mk("a", def.id, ZONE_POS.x + 3, ZONE_POS.y)
      const b = mk("b", def.id, ZONE_POS.x, ZONE_POS.y + 3)
      const type = def.bonusType as "happiness" | "taxMultiplier"
      expect(specializationBonusFor(zone, [zone, a, b], type)).toBe(def.bonusValue)
    }
  })
})

// Feature: buildit-parity-completion, Property 34: Specialization placement is population-gated
describe("Property 34: Specialization placement is population-gated", () => {
  const all = Object.values(SPECIALIZATIONS).flatMap((spec) => spec.buildings.filter((d) => !d.retired).map((def) => ({ spec, def })))

  it("rejects below the unlock Population (reporting it) and allows otherwise", () => {
    fc.assert(
      fc.property(fc.constantFrom(...all), fc.integer({ min: 0, max: 12000 }), ({ spec, def }, population) => {
        const city = { ...freshCity(), population, level: 99, simoleons: 1e9 }
        const err = validateSpecializationPlacement(city, def.id)
        if (population < spec.unlockPopulation) {
          expect(err).not.toBeNull()
          expect(err!.code).toBe("locked")
          expect(err!.message).toContain(String(spec.unlockPopulation))
        } else {
          expect(err).toBeNull()
        }
      }),
      RUNS,
    )
  })
})
