import { describe, expect, it } from "vitest"
import { LANDMARKS, SPECIALIZATION_CAPS } from "./config"
import { createInitialCity, settle, simulate } from "./engine"
import { landmarkFor, operationalLandmarks } from "./landmarks"
import { specializationBonusFor, specializationPopulationCapacity } from "./specializations"
import type { Building, CityState } from "./types"

const T0 = Date.UTC(2024, 0, 1)

function mk(id: string, type: string, x: number, y: number, extra: Partial<Building> = {}): Building {
  return { id, type, x, y, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [], ...extra }
}

describe("landmark config (Req 28.1)", () => {
  it("defines at least one landmark with integer simoleon cost 1..999,999,999 and a numeric bonus", () => {
    expect(LANDMARKS.length).toBeGreaterThanOrEqual(1)
    for (const l of LANDMARKS) {
      expect(Number.isInteger(l.cost)).toBe(true)
      expect(l.cost).toBeGreaterThanOrEqual(1)
      expect(l.cost).toBeLessThanOrEqual(999_999_999)
      expect(Number.isFinite(l.bonusValue)).toBe(true)
      expect(l.bonusType).toBeTruthy()
      expect(l.unlockLevel).toBeGreaterThanOrEqual(1)
      expect(l.unlockPopulation).toBeGreaterThanOrEqual(0)
      expect(landmarkFor(l.id)).toBe(l)
    }
  })
})

describe("landmark bonus application (Req 28.2, 28.3)", () => {
  const statue = LANDMARKS.find((l) => l.bonusType === "happiness")!
  const monument = LANDMARKS.find((l) => l.bonusType === "populationCapacity")!
  const zone = mk("z", "cottage", 0, 0)

  it("applies only while operational", () => {
    const on = mk("s", statue.id, 2, 0)
    expect(specializationBonusFor(zone, [zone, on], "happiness")).toBe(statue.bonusValue)
    for (const off of [
      mk("s", statue.id, 2, 0, { status: "under_construction" }),
      mk("s", statue.id, 2, 0, { connected: false }),
      mk("s", statue.id, 2, 0, { suspended: true }),
    ]) {
      expect(specializationBonusFor(zone, [zone, off], "happiness")).toBe(0)
      expect(operationalLandmarks([off])).toHaveLength(0)
    }
    expect(operationalLandmarks([on])).toHaveLength(1)
  })

  it("stacks additively under the Specialization cap", () => {
    const many = Array.from({ length: 10 }, (_, i) => mk(`s${i}`, statue.id, 2, 0))
    expect(specializationBonusFor(zone, [zone, ...many], "happiness")).toBe(SPECIALIZATION_CAPS.happiness)
    const monuments = Array.from({ length: 20 }, (_, i) => mk(`m${i}`, monument.id, 40, i * 2))
    expect(specializationPopulationCapacity(monuments)).toBe(SPECIALIZATION_CAPS.populationCapacity)
  })

  it("applies on the settle in which construction completes, not before", () => {
    const base: CityState = createInitialCity("lm", T0)
    const endsAt = T0 + 1000
    const city: CityState = {
      ...base,
      buildings: [
        mk("hall", "city_hall", 10, 10),
        mk("road", "street", 14, 12),
        mk("mon", monument.id, 14, 10, { status: "under_construction", endsAt }),
      ],
      simoleons: 1_000_000,
      lastSettledAt: T0,
    }
    const before = settle(city, T0 + 500).state
    expect(simulate(before).housingCapacity).toBe(simulate({ ...before, buildings: [before.buildings[0]] }).housingCapacity)

    const done = settle(city, endsAt).state
    expect(done.buildings.find((b) => b.id === "mon")!.status).toBe("active")
    const withLm = simulate(done).housingCapacity
    const without = simulate({ ...done, buildings: [done.buildings[0]] }).housingCapacity
    expect(withLm - without).toBe(monument.bonusValue)
  })
})
