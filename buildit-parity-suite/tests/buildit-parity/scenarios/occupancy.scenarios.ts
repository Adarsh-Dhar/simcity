import { houseWithServices } from "./happiness.scenarios"
import type { Inputs, Scenario } from "../lib/types"

const asList = (v: Inputs[string] | undefined): string[] => (Array.isArray(v) ? v.map(String) : v === undefined ? [] : [String(v)])
const NON_UTILITY = ["sewage", "garbage", "fire", "police", "health", "education"]

// NOTE: the formula constants (occupancyBase / unservedOccupancy) are covered by
// internal unit tests, not here - the game never displays them, so they cannot
// be parity-verified. occupancy.house below is the observable comparison.

export const occupancyScenarios: Scenario[] = [
  {
    id: "occupancy.house",
    feature: "occupancy",
    title: "Occupancy of a house with and without services",
    capture: [
      "Take one residential building and record residents / capacity (occupancy) while fully served.",
      "Cut power, then water, then both; record residents / capacity each time.",
      "Restore utilities but remove all other services; record residents / capacity.",
    ],
    metrics: ["occupancy"],
    cases: [[], ["power"], ["water"], ["power", "water"], NON_UTILITY].map((missing) => ({ label: missing.length ? `missing ${missing.join("+")}` : "all services", inputs: { missing } })),
    measure: ({ missing }) => ({ occupancy: houseWithServices(asList(missing)).occupancy }),
  },
]
