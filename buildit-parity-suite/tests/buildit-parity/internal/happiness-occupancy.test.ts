import { describe, expect, it } from "vitest"
import { SERVICE_PENALTIES, SIMULATION } from "@/lib/game/config"
import { houseWithServices } from "../scenarios/happiness.scenarios"

// Education is a Specialization in EA, not an Essential_Service, so it has no
// SERVICE_PENALTIES entry and no happiness penalty when unserved.
const OPTIONAL = ["sewage", "garbage", "fire", "police", "health"] as const

describe("happiness", () => {
  it("is the base value when every service covers the house and nothing pollutes", () => {
    expect(houseWithServices([]).happiness).toBe(SIMULATION.happinessBase)
  })
  it("drops by exactly the configured penalty for each missing service", () => {
    for (const s of OPTIONAL) {
      const expected = SIMULATION.happinessBase - SERVICE_PENALTIES[s]!.happiness
      expect(houseWithServices([s]).happiness, s).toBe(expected)
    }
  })
  it("removing every optional service lowers happiness by the sum of the penalties", () => {
    const total = OPTIONAL.reduce((n, s) => n + SERVICE_PENALTIES[s]!.happiness, 0)
    expect(houseWithServices([...OPTIONAL]).happiness).toBe(SIMULATION.happinessBase - total)
  })
  it("is monotone: more missing services never raises happiness", () => {
    let prev = Infinity
    for (let n = 0; n <= OPTIONAL.length; n++) {
      const h = houseWithServices(OPTIONAL.slice(0, n)).happiness
      expect(h).toBeLessThanOrEqual(prev)
      prev = h
    }
  })
  it("stays inside the configured clamps", () => {
    for (const missing of [[], [...OPTIONAL], ["power", "water", ...OPTIONAL]]) {
      const h = houseWithServices(missing).happiness
      expect(h).toBeGreaterThanOrEqual(SIMULATION.happinessMin)
      expect(h).toBeLessThanOrEqual(SIMULATION.happinessMax)
    }
  })
})

describe("occupancy", () => {
  it("follows base + (1-base) * happiness when utilities are served", () => {
    for (const missing of [[], ["sewage"], [...OPTIONAL]]) {
      const s = houseWithServices(missing)
      const expected = SIMULATION.occupancyBase + (1 - SIMULATION.occupancyBase) * (s.happiness / 100)
      // stats report occupancy rounded to 2 decimals
      expect(Math.abs(s.occupancy - expected)).toBeLessThanOrEqual(0.005 + 1e-9)
    }
  })
  it("collapses to the unserved occupancy without power or without water", () => {
    for (const missing of [["power"], ["water"], ["power", "water"]]) {
      expect(houseWithServices(missing).occupancy).toBe(SIMULATION.unservedOccupancy)
    }
  })
})
