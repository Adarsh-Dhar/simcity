import { SIMULATION } from "@/lib/game/config"
import { houseWithServices } from "./happiness.scenarios"
import type { Inputs, Scenario } from "../lib/types"

const asList = (v: Inputs[string] | undefined): string[] => (Array.isArray(v) ? v.map(String) : v === undefined ? [] : [String(v)])
const NON_UTILITY = ["sewage", "garbage", "fire", "police", "health", "education"]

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
  {
    id: "occupancy.constants",
    feature: "occupancy",
    title: "Occupancy formula constants",
    capture: ["At 0% and 100% happiness, record the ratio of residents to capacity (utilities served). Record the ratio with no power or water."],
    metrics: ["base_at_zero_happiness", "at_full_happiness", "unserved"],
    cases: [{ inputs: {} }],
    measure: () => ({
      base_at_zero_happiness: SIMULATION.occupancyBase,
      at_full_happiness: SIMULATION.occupancyBase + (1 - SIMULATION.occupancyBase),
      unserved: SIMULATION.unservedOccupancy,
    }),
  },
]
