import { describe, expect, it } from "vitest"
import fc from "fast-check"
import {
  RESIDENTIAL_DEFINITIONS,
  residentialDefinition,
  residentialStage,
} from "../residential.catalogue"
import type { ResidentialDefinitionId } from "../residential.catalogue"
import { deliverMaterial, placeBuilding, requestResidentialUpgrade, settle, startPlanStage } from "../engine"
import type { PlaceRequest } from "../engine"
import { BASE_TIME, freshCity } from "../test-utils"
import type { CityState, StorableId } from "../types"

const HOUR = 3_600_000

/**
 * Capital residential definitions that are placeable BUILDINGS (the airport-
 * gated Parisian/London/Tokyo zones and the five regional zones are
 * catalogue-only until their unlock gating is modelled).
 */
const PLACEABLE = [
  "residential_zone",
  "old_town_house",
  "latin_america_zone",
  "kyoto_house",
  "florentine_zone",
  "art_nouveau_zone",
] as const satisfies readonly ResidentialDefinitionId[]

const arbDef = fc.constantFrom<ResidentialDefinitionId>(...PLACEABLE)

function mustPlace(city: CityState, req: PlaceRequest, now: number): CityState {
  const r = placeBuilding(city, req, now)
  if (!r.ok) throw new Error(`placement of ${req.type} failed: ${JSON.stringify(r)}`)
  return r.state
}

/** City with hall, road, power and water, plus ample funds and materials, ready for a zone at (14,12). */
function readyCity(): { city: CityState; now: number } {
  let city: CityState = {
    ...freshCity("p3", BASE_TIME),
    buildings: [],
    level: 20,
    simoleons: 900_000,
    inventory: {
      ...freshCity("p3", BASE_TIME).inventory,
      planks: 500,
      bricks: 500,
      nails: 500,
      hammer: 500,
      cement: 500,
      glass: 500,
      metal: 500,
    } as CityState["inventory"],
  }
  city = mustPlace(city, { type: "city_hall", x: 10, y: 10 }, BASE_TIME)
  for (const x of [14, 16, 18, 20, 22, 24]) city = mustPlace(city, { type: "street", x, y: 10 }, BASE_TIME)
  city = mustPlace(city, { type: "power_plant", x: 20, y: 12 }, BASE_TIME)
  city = mustPlace(city, { type: "water_tower", x: 24, y: 12 }, BASE_TIME)
  const now = BASE_TIME + HOUR
  city = settle(city, now).state
  return { city, now }
}

describe("Property 3", () => {
  // Feature: simcity-buildit-parity, Property 3: Building Plan creation and stage progression
  // **Validates: Requirements 2.1, 2.4, 2.5, 2.6**
  it("places active at stage 0, then advances every evolution stage by timer, completing exactly once", () => {
    fc.assert(
      fc.property(arbDef, fc.array(fc.nat(1000), { minLength: 1, maxLength: 4 }), fc.integer({ min: 0, max: HOUR }), (defId, orderSeeds, gapMs) => {
        const def = residentialDefinition(defId)!
        const { city: base, now: t0 } = readyCity()
        let now = t0 + gapMs
        let city = mustPlace(base, { type: defId, x: 14, y: 12 }, now)
        const zoneId = city.buildings.find((b) => b.type === defId)!.id

        // Zones are usable as placed: stage 0 houses its own capacity, no plan.
        const placed = city.buildings.find((b) => b.id === zoneId)!
        expect(placed.status).toBe("active")
        expect(placed.plan).toBeUndefined()
        expect(placed.evolutionStage).toBe(0)
        expect(placed.residents).toBe(def.stages[0].populationCapacity)

        // Requesting an upgrade attaches a plan covering every remaining stage,
        // each stamped with its absolute stageIndex in the definition's ladder.
        const up = requestResidentialUpgrade(city, zoneId, now)
        if (!up.ok) throw new Error(`upgrade request failed: ${JSON.stringify(up)}`)
        city = up.state
        const plan0 = city.buildings.find((b) => b.id === zoneId)!.plan!
        expect(plan0.tier).toBe(defId)
        expect(plan0.stage).toBe(1)
        expect(plan0.stages).toHaveLength(def.stages.length - 1)
        expect(plan0.stages.length).toBeGreaterThanOrEqual(1)
        expect(plan0.stages.length).toBeLessThanOrEqual(10)
        plan0.stages.forEach((s, i) => expect(s.stageIndex).toBe(i + 1))
        expect(plan0.stages[0].startedAt).toBeNull()

        for (let s = 0; s < plan0.stages.length; s++) {
          const active = city.buildings.find((b) => b.id === zoneId)!
          expect(active.plan!.stage).toBe(s + 1)
          const stage = active.plan!.stages[s]
          const residentsBefore = active.residents ?? 0
          const required = Object.entries(stage.materials) as [StorableId, number][]
          expect(required.length).toBeGreaterThan(0)
          // Deliver materials in a seed-dependent order.
          const order = [...required].sort((a, b) => ((orderSeeds[0] + a[0].length) % 7) - ((orderSeeds[0] + b[0].length) % 7) || a[0].localeCompare(b[0]))
          for (let i = 0; i < order.length; i++) {
            const [mat, qty] = order[i]
            now += 1000
            const r = deliverMaterial(city, zoneId, mat, qty, now)
            if (!r.ok) throw new Error(`deliver failed: ${JSON.stringify(r)}`)
            city = r.state
            const st = city.buildings.find((b) => b.id === zoneId)!.plan!.stages[s]
            // Construction only begins via the explicit start action.
            expect(st.startedAt).toBeNull()
            expect(st.endsAt).toBeNull()
          }
          const started = startPlanStage(city, zoneId, now)
          if (!started.ok) throw new Error(`start failed: ${JSON.stringify(started)}`)
          city = started.state
          expect(city.buildings.find((b) => b.id === zoneId)!.plan!.stages[s].startedAt).toBe(now)
          expect(city.buildings.find((b) => b.id === zoneId)!.plan!.stages[s].endsAt).toBe(now + stage.durationSeconds * 1000)
          const endsAt = city.buildings.find((b) => b.id === zoneId)!.plan!.stages[s].endsAt!

          // Just before the timer elapses nothing advances.
          const early = settle(city, endsAt - 1).state.buildings.find((b) => b.id === zoneId)!
          expect(early.plan?.stage).toBe(s + 1)

          // When the timer elapses.
          city = settle(city, endsAt).state
          now = endsAt
          const zone = city.buildings.find((b) => b.id === zoneId)!
          const completedIndex = stage.stageIndex ?? s + 1
          const expectedCap =
            stage.populationCapacity ?? residentialStage(defId, completedIndex)?.populationCapacity ?? 0
          if (s < plan0.stages.length - 1) {
            // Req 2.5: the next stage is active with reset deliveries; residents
            // grow to the just-completed stage's capacity (never reduced).
            expect(zone.plan!.stage).toBe(s + 2)
            expect(zone.plan!.stages[s + 1].delivered).toEqual({})
            expect(zone.plan!.stages[s + 1].startedAt).toBeNull()
            expect(zone.residents).toBe(Math.max(residentsBefore, expectedCap))
            expect(zone.evolutionStage).toBe(completedIndex)
          } else {
            // Req 2.6: zone complete at its final stage capacity, added once.
            expect(zone.plan).toBeUndefined()
            expect(zone.status).toBe("active")
            expect(zone.residents).toBe(Math.max(residentsBefore, RESIDENTIAL_DEFINITIONS[defId].stages.at(-1)!.populationCapacity))
            expect(zone.evolutionStage).toBe(def.stages.length - 1)
          }
        }

        // Settling again later must not add capacity a second time.
        const finalResidents = city.buildings.find((b) => b.id === zoneId)!.residents
        const later = settle(city, now + HOUR).state.buildings.find((b) => b.id === zoneId)!
        expect(later.residents).toBe(finalResidents)
        expect(later.plan).toBeUndefined()
      }),
      { numRuns: 100 },
    )
  })
})
