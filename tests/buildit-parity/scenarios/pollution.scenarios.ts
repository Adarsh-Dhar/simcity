import { BUILDING_BY_ID } from "@/lib/game/config"
import { houseWithServices } from "./happiness.scenarios"
import type { Scenario } from "../lib/types"

const POLLUTERS = [...BUILDING_BY_ID.values()].filter((d) => (d.pollution ?? 0) > 0).slice(0, 8)
const HOUSE_HEIGHT = 2

/** Happiness lost by the house when one polluter sits `gap` empty tiles below it (footprint edge to footprint edge). */
function lossAtGap(type: string, gap: number): number {
  const base = houseWithServices([]).happiness
  return base - houseWithServices([], [{ id: "polluter", type, dy: HOUSE_HEIGHT + gap }]).happiness
}

export const pollutionScenarios: Scenario[] = [
  {
    id: "pollution.source-effect",
    feature: "pollution",
    title: "Happiness lost to one pollution source, and how far the effect reaches",
    capture: [
      "Take a fully served residential building and note its happiness.",
      "Place the polluting building directly beside it (no gap) and note the happiness change.",
      "Move the polluting building one empty tile farther each time until happiness stops changing; record the largest gap that still hurts.",
    ],
    // pollution_points is an internal model value the game never displays;
    // only the happiness loss and its reach are observable.
    metrics: ["happiness_loss_adjacent", "max_gap_with_effect_tiles"],
    cases: POLLUTERS.map((d) => ({ label: d.name, inputs: { building: d.id } })),
    measure: ({ building }) => {
      const type = String(building)
      let maxGap = -1
      for (let gap = 0; gap <= 16; gap++) if (lossAtGap(type, gap) > 0) maxGap = gap
      return { pollution_points: BUILDING_BY_ID.get(type)?.pollution ?? 0, happiness_loss_adjacent: lossAtGap(type, 0), max_gap_with_effect_tiles: maxGap }
    },
  },
  {
    id: "pollution.dirty-area",
    feature: "pollution",
    title: "Configured pollution dirty area per source",
    capture: [
      "For each polluting building, find the farthest tile distance at which it still lowers a house's happiness and record the rectangle it seems to cover.",
    ],
    // The app models pollution as a per-building dirty-area rectangle centred
    // on the footprint (engineering_estimate where unsourced), not a global radius.
    metrics: ["dirty_area_width_tiles", "dirty_area_height_tiles", "dirty_area_tiles"],
    cases: POLLUTERS.map((d) => ({ label: d.name, inputs: { building: d.id } })),
    measure: ({ building }) => {
      const d = BUILDING_BY_ID.get(String(building))!
      const dirty = d.dirtyArea ?? { width: Math.max(d.width, d.height) + 4, height: Math.max(d.width, d.height) + 4 }
      return { dirty_area_width_tiles: dirty.width, dirty_area_height_tiles: dirty.height, dirty_area_tiles: dirty.width * dirty.height }
    },
  },
]
