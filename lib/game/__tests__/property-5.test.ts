import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { residentialDefinition } from "../residential.catalogue"
import type { ResidentialDefinitionId } from "../residential.catalogue"
import { createInitialCity, requestResidentialUpgrade, zoneTaxPerHour } from "../engine"
import type { Building, CityState } from "../types"

// Feature: simcity-buildit-parity, Property 5: Residential upgrade gating and continuity
// **Validates: Requirements 2.8, 2.9**

const T0 = Date.UTC(2026, 0, 1)

/**
 * Capital residential definitions that are placeable BUILDINGS (the
 * airport-gated and regional zones are catalogue-only for now).
 */
const PLACEABLE = [
  "residential_zone",
  "old_town_house",
  "latin_america_zone",
  "kyoto_house",
  "florentine_zone",
  "art_nouveau_zone",
] as const satisfies readonly ResidentialDefinitionId[]

const residentsArb = fc.integer({ min: 0, max: 60 })
const levelArb = fc.integer({ min: 1, max: 40 })

function cityWithZone(defId: ResidentialDefinitionId, evolutionStage: number, residents: number, level: number): CityState {
  const zone: Building = {
    id: "zone-1",
    type: defId,
    x: 0,
    y: 0,
    rotation: 0,
    level: 1,
    status: "active",
    endsAt: null,
    buffer: 0,
    connected: false,
    jobs: [],
    residents,
    tier: defId,
    evolutionStage,
  }
  return { ...createInitialCity("p5", T0), buildings: [zone], level }
}

describe("Property 5: residential upgrade gating and continuity", () => {
  for (const defId of PLACEABLE) {
    const def = residentialDefinition(defId)!
    const last = def.stages.length - 1

    it(`creates a plan covering the remaining stages and keeps capacity, stage and tax (${defId})`, () => {
      fc.assert(
        fc.property(fc.integer({ min: 0, max: last - 1 }), residentsArb, fc.integer({ min: 0, max: 20 }), (evo, residents, extra) => {
          const nextStage = evo + 1
          const unlock = def.stages[nextStage].unlockLevel
          const city = cityWithZone(defId, evo, residents, unlock + extra)
          const before = city.buildings[0]
          const result = requestResidentialUpgrade(city, before.id, T0)
          expect(result.ok).toBe(true)
          if (!result.ok) return
          const after = result.state.buildings[0]
          expect(after.plan?.tier).toBe(defId)
          expect(after.plan?.stage).toBe(1)
          expect(after.plan?.stages).toHaveLength(last - evo)
          expect(after.plan?.stages[0]?.stageIndex).toBe(nextStage)
          expect(after.residents).toBe(before.residents)
          expect(after.evolutionStage).toBe(before.evolutionStage)
          expect(after.tier).toBe(before.tier)
          expect(after.status).toBe("active")
          expect(zoneTaxPerHour(after)).toBe(zoneTaxPerHour(before))
        }),
        { numRuns: 100 },
      )
    })

    it(`rejects with invalid_state at the final stage and leaves the City unchanged (${defId})`, () => {
      fc.assert(
        fc.property(residentsArb, levelArb, (residents, level) => {
          const city = cityWithZone(defId, last, residents, level)
          const result = requestResidentialUpgrade(city, "zone-1", T0)
          expect(result.ok).toBe(false)
          if (result.ok) return
          expect(result.error.code).toBe("invalid_state")
          expect(city).toEqual(cityWithZone(defId, last, residents, level))
        }),
        { numRuns: 100 },
      )
    })

    const firstUpgradeUnlock = def.stages[1]?.unlockLevel ?? 0
    if (firstUpgradeUnlock > 1) {
      it(`rejects with locked below the next stage's unlock level and leaves the City unchanged (${defId})`, () => {
        fc.assert(
          fc.property(residentsArb, fc.nat(1000), (residents, r) => {
            const level = 1 + (r % Math.max(1, firstUpgradeUnlock - 1)) // 1..firstUpgradeUnlock-1
            const city = cityWithZone(defId, 0, residents, level)
            const snapshot = structuredClone(city)
            const result = requestResidentialUpgrade(city, "zone-1", T0)
            expect(result.ok).toBe(false)
            if (result.ok) return
            expect(result.error.code).toBe("locked")
            expect(city).toEqual(snapshot)
          }),
          { numRuns: 100 },
        )
      })
    }
  }
})
