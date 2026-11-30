import { describe, it, expect } from "vitest"
import fc from "fast-check"
import { BUILDING_BY_ID, SPECIALIZATIONS, SPECIALIZATION_CAPS } from "../config"
import { footprintTiles } from "../engine"
import { HOT_SPOT_AREA_BY_LEVEL, HOT_SPOT_BOOST_BY_LEVEL } from "../hotspots.catalogue"
import { isHotSpotType } from "../hotspots.catalogue"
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
// A Hot_Spot is an area booster: it multiplies the bonus of specialization buildings inside its
// sourced Area by (1 + Boost). Overlapping Hot_Spots apply only the largest boost once.
describe("Property 33: Overlapping Hot_Spots apply only the largest boost", () => {
  const allDefs = Object.values(SPECIALIZATIONS).flatMap((s) => s.buildings)
  const hotSpots = allDefs.filter((d) => isHotSpotType(d.id))
  const boostable = allDefs
    .filter((d) => !isHotSpotType(d.id))
    .filter((d) => d.radius > 0 && (d.bonusType === "happiness" || d.bonusType === "taxMultiplier"))
  const clampLevel = (level: number) => Math.min(Math.max(1, level), HOT_SPOT_BOOST_BY_LEVEL.length)
  const boostAt = (level: number) => HOT_SPOT_BOOST_BY_LEVEL[clampLevel(level) - 1]
  // Independent oracle for the effect Area: the sourced rectangle centred on the Hot_Spot,
  // square table for 2x2 footprints, wide table otherwise oriented along the long axis.
  // A spec building is covered when any of its footprint tiles overlaps the rectangle.
  const coversArea = (spot: Building, level: number, target: Building): boolean => {
    const bdef = BUILDING_BY_ID.get(spot.type)!
    const cls = bdef.width === 2 && bdef.height === 2 ? "square" : "wide"
    const a = HOT_SPOT_AREA_BY_LEVEL[cls][clampLevel(level) - 1]
    const wideAlongX = bdef.width >= bdef.height
    const w = cls === "wide" && !wideAlongX ? a.h : a.w
    const h = cls === "wide" && !wideAlongX ? a.w : a.h
    const cx = spot.x + bdef.width / 2
    const cy = spot.y + bdef.height / 2
    const r = { x0: cx - w / 2, x1: cx + w / 2, y0: cy - h / 2, y1: cy + h / 2 }
    return footprintTiles(BUILDING_BY_ID.get(target.type)!, target.x, target.y, target.rotation).some(
      (t) => t.x + 1 > r.x0 && t.x < r.x1 && t.y + 1 > r.y0 && t.y < r.y1,
    )
  }

  for (const type of ["happiness", "taxMultiplier"] as const) {
    it(`a covered specialization building gets bonusValue x (1 + max boost), not the sum`, () => {
      const defs = boostable.filter((d) => d.bonusType === type)
      expect(defs.length).toBeGreaterThan(0)
      fc.assert(
        fc.property(
          fc.constantFrom(...defs),
          fc.array(fc.record({ def: fc.constantFrom(...hotSpots), level: fc.integer({ min: 1, max: 10 }), off: arbOffset }), { maxLength: 8 }),
          (specDef, placed) => {
            const zone = mk("zone", "cottage", ZONE_POS.x, ZONE_POS.y)
            const spec = mk("s", specDef.id, ZONE_POS.x, ZONE_POS.y)
            const spots = placed.map(({ def, level, off }, i) =>
              mk(`h${i}`, def.id, ZONE_POS.x + off.dx, ZONE_POS.y + off.dy, { level }),
            )
            const maxBoost = placed.reduce(
              (m, { level }, i) => (coversArea(spots[i], level, spec) ? Math.max(m, boostAt(level)) : m),
              0,
            )
            const expected = Math.min(specDef.bonusValue * (1 + maxBoost), SPECIALIZATION_CAPS[type])
            const actual = specializationBonusFor(zone, [zone, spec, ...spots], type)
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
      const specDef = boostable.find((d) => d.bonusType === def.bonusType)!
      const spec = mk("s", specDef.id, ZONE_POS.x, ZONE_POS.y)
      const type = def.bonusType as "happiness" | "taxMultiplier"
      const near = ZONE_POS.x + 3
      const one = specializationBonusFor(zone, [zone, spec, mk("a", def.id, near, ZONE_POS.y, { level: 5 })], type)
      const two = specializationBonusFor(
        zone,
        [zone, spec, mk("a", def.id, near, ZONE_POS.y, { level: 5 }), mk("b", def.id, ZONE_POS.x, ZONE_POS.y + 3, { level: 5 })],
        type,
      )
      expect(two).toBeCloseTo(one, 10)
    }
  })
})

// Feature: buildit-parity-completion, Property 34: Specialization placement is population-gated
describe("Property 34: Specialization placement is population-gated", () => {
  const all = Object.values(SPECIALIZATIONS).flatMap((spec) => spec.buildings.filter((d) => !d.retired).map((def) => ({ spec, def })))

  it("rejects below the unlock Population (reporting it) and allows otherwise", () => {
    fc.assert(
      fc.property(fc.constantFrom(...all), fc.integer({ min: 0, max: 12000 }), ({ spec, def }, population) => {
        const city = {
          ...freshCity(),
          population,
          level: 99,
          simoleons: 1e9,
          regionalCurrency: def.hotSpot && def.nativeRegion ? { [def.nativeRegion]: 1e9 } : {},
        }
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
