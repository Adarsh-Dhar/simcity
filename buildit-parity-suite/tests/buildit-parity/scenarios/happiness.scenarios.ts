import { SIMULATION } from "@/lib/game/config"
import { BUILDING_BY_ID } from "@/lib/game/config"
import { simulate } from "@/lib/game/engine"
import { roadCity } from "../lib/fixtures"
import type { Inputs, Scenario } from "../lib/types"

/** One provider per service, smallest tier that comfortably serves a single cottage. */
const PROVIDERS: Record<string, string> = {
  sewage: "sewage_outlet",
  garbage: "garbage_dump",
  fire: "fire_station",
  police: "police_station",
  health: "clinic",
  education: "school",
}
const POLLUTERS: Record<string, string> = { power: "power_plant", water: "water_tower", sewage: "sewage_outlet", garbage: "garbage_dump" }
export const SERVICE_IDS = ["power", "water", "sewage", "garbage", "fire", "police", "health", "education"] as const

/**
 * A single cottage on a road with every service provided except `missing`.
 *
 * City Hall provides no power or water in the app model (EA Government gives
 * no utility coverage; see service.*.city-hall parity scenarios), so when power
 * or water is the missing service the house is unserved either way.
 * Polluting providers sit more than their dirty-area reach away so happiness
 * differences come from service coverage alone.
 * `near` providers sit directly below the house so area-service coverage
 * rectangles (Fire/Police/Health) always reach it; `far` providers ride the
 * road network, which capacity services (power/water/sewage/garbage) pool over
 * regardless of distance.
 * `extra` placements use `dy` tiles below the house's top edge.
 */
export function houseWithServices(missing: readonly string[], extra: { id: string; type: string; dy?: number }[] = []) {
  const has = (s: string) => !missing.includes(s)
  const top = missing.includes("power") || missing.includes("water") ? 40 : 8
  const near = ["water", "fire", "police", "health", "education"].filter(has).map((s) => ({ id: s, type: PROVIDERS[s] ?? POLLUTERS[s], y: top + 2 }))
  const far = ["sewage", "garbage", "power"].filter(has).map((s, i) => ({ id: s, type: POLLUTERS[s] ?? PROVIDERS[s], y: top + 10 + i * 3 }))
  const placed = extra.map((e) => ({ id: e.id, type: e.type, y: top + (e.dy ?? 4) }))
  return stats([{ id: "house", type: "cottage", y: top }, ...near, ...far, ...placed])
}

function stats(placements: Parameters<typeof roadCity>[0]) {
  return simulate(roadCity(placements).city)
}

const asList = (v: Inputs[string] | undefined): string[] => (Array.isArray(v) ? v.map(String) : v === undefined ? [] : [String(v)])

const MISSING_CASES = [[], ...["sewage", "garbage", "fire", "police", "health", "education"].map((s) => [s]), ["sewage", "garbage", "fire", "police", "health", "education"]]

export const happinessScenarios: Scenario[] = [
  {
    id: "happiness.house-services",
    feature: "happiness",
    title: "Happiness of one house as services are removed",
    capture: [
      "Build one residential building with power, water, sewage, garbage, fire, police, health and education all covering it. Keep polluting buildings out of range.",
      "Record the city happiness percentage.",
      "Remove one service at a time (and then all of them), recording happiness after each removal.",
    ],
    metrics: ["happiness"],
    cases: MISSING_CASES.map((missing) => ({ label: missing.length ? `missing ${missing.join("+")}` : "all services", inputs: { missing } })),
    measure: ({ missing }) => ({ happiness: houseWithServices(asList(missing)).happiness }),
  },
  {
    id: "happiness.bounds",
    feature: "happiness",
    title: "Happiness baseline and clamps",
    capture: ["Record the happiness of a brand-new city with no services, and the maximum happiness you can reach (100%?)."],
    metrics: ["base", "min", "max"],
    cases: [{ inputs: {} }],
    measure: () => ({ base: SIMULATION.happinessBase, min: SIMULATION.happinessMin, max: SIMULATION.happinessMax }),
  },
  {
    id: "happiness.park-bonus",
    feature: "happiness",
    title: "Happiness gained from parks / plazas within range",
    capture: ["Take a fully served house, note happiness, then place one park within a few tiles and note the change. Repeat with several park types."],
    metrics: ["happiness_gain"],
    cases: [...BUILDING_BY_ID.values()].filter((d) => d.category === "park" && d.service).slice(0, 4).map((d) => ({ label: d.name, inputs: { building: d.id } })),
    measure: ({ building }) => {
      const base = houseWithServices([]).happiness
      const withPark = houseWithServices([], [{ id: "park", type: String(building), dy: 4 }]).happiness
      return { happiness_gain: withPark - base }
    },
  },
]

