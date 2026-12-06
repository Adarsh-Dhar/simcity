import { SPECIALIZATIONS, SPECIALIZATION_CAPS, type SpecializationBuildingDef } from "@/lib/game/config"
import { specializationBonusFor, specializationPopulationCapacity } from "@/lib/game/specializations"
import { mk, zone } from "../lib/fixtures"
import type { Scenario } from "../lib/types"

const ORIGIN = 60
const ALL: { spec: string; def: SpecializationBuildingDef }[] = Object.values(SPECIALIZATIONS).flatMap((s) => s.buildings.filter((b) => !b.retired && !b.hotSpot).slice(0, 6).map((def) => ({ spec: s.id, def })))

function bonusAt(buildingId: string, dx: number, type: "happiness" | "taxMultiplier"): number {
  return specializationBonusFor(zone("z", ORIGIN + dx, ORIGIN), [mk("s", buildingId, ORIGIN, ORIGIN), zone("z", ORIGIN + dx, ORIGIN)], type)
}

export const specialisationScenarios: Scenario[] = [
  {
    id: "spec.building-bonus",
    feature: "specialisations",
    title: "Bonus a specialisation building gives a house in range, and how far it reaches",
    capture: [
      "Place a fully served house and record happiness and tax.",
      "Place the specialisation building and record the changes.",
      "Move the house away until the bonus disappears; record the farthest tile distance.",
    ],
    metrics: ["bonus_type", "bonus_value", "max_reach_tiles"],
    cases: ALL.map(({ spec, def }) => ({ label: `${spec}: ${def.name}`, inputs: { building: def.id } })),
    measure: ({ building }) => {
      const found = ALL.find((a) => a.def.id === building)!.def
      const type = found.bonusType === "taxMultiplier" ? "taxMultiplier" : "happiness"
      let reach = -1
      if (found.bonusType !== "populationCapacity") for (let dx = 2; dx <= 60; dx++) if (bonusAt(found.id, dx, type) > 0) reach = dx
      const value = found.bonusType === "populationCapacity" ? specializationPopulationCapacity([mk("s", found.id, ORIGIN, ORIGIN)]) : bonusAt(found.id, 2, type)
      return { bonus_type: found.bonusType, bonus_value: value, max_reach_tiles: reach }
    },
  },
  {
    id: "spec.stacking-cap",
    feature: "specialisations",
    title: "Stacking several of the same building (bonus caps)",
    capture: ["Place 1, 3, 6, 10 copies of the same building near one house and record the cumulative bonus; find where it stops growing."],
    metrics: ["happiness_bonus"],
    cases: [1, 3, 6, 12].map((count) => ({ label: `${count} x spec_fountain_park`, inputs: { building: "spec_fountain_park", count } })),
    measure: ({ building, count }) => {
      const z = zone("z", ORIGIN + 2, ORIGIN)
      const buildings = [z, ...Array.from({ length: Number(count) }, (_, i) => mk(`s${i}`, String(building), ORIGIN, ORIGIN))]
      return { happiness_bonus: specializationBonusFor(z, buildings, "happiness") }
    },
  },
  {
    id: "spec.caps",
    feature: "specialisations",
    title: "Configured specialisation bonus caps",
    capture: ["Stack bonuses until they stop increasing; record the maximum happiness, tax multiplier and population capacity bonus."],
    metrics: ["happiness_cap", "tax_multiplier_cap", "population_capacity_cap"],
    cases: [{ inputs: {} }],
    measure: () => ({ happiness_cap: SPECIALIZATION_CAPS.happiness, tax_multiplier_cap: SPECIALIZATION_CAPS.taxMultiplier, population_capacity_cap: SPECIALIZATION_CAPS.populationCapacity }),
  },
]
