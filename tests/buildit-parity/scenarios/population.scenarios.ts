import { RESIDENTIAL_DEFINITION_IDS, RESIDENTIAL_DEFINITIONS, residentialStageCapacity } from "@/lib/game/residential.catalogue"
import type { Scenario } from "../lib/types"

/**
 * Population capacity of every residential building at every evolution stage.
 * Real-game check: open the building, read "Population" (current) and, in the
 * upgrade/hard-hat panel, the capacity of the next stage.
 */
export const populationScenarios: Scenario[] = [
  {
    id: "population.stage-capacity",
    feature: "population",
    title: "Residential population capacity by evolution stage",
    capture: [
      "Place the residential building (or use an existing one) in the capital city.",
      "Open its info panel and note the population capacity at the current stage.",
      "Start the upgrade (hard hat) flow; note the capacity of the next stage before and after completing it.",
      "Repeat until the final stage. Record game version and screenshot for every stage.",
    ],
    metrics: ["capacity"],
    cases: RESIDENTIAL_DEFINITION_IDS.flatMap((definition) =>
      RESIDENTIAL_DEFINITIONS[definition].stages.map((s) => ({ label: `${definition} stage ${s.stage}`, inputs: { definition, stage: s.stage } })),
    ),
    measure: ({ definition, stage }) => ({ capacity: residentialStageCapacity(String(definition), Number(stage)) }),
  },
  {
    id: "population.stage-count",
    feature: "population",
    title: "Number of evolution stages per residential building",
    capture: ["For each residential building, count the stages from the placed building to the final upgrade."],
    metrics: ["stages", "max_capacity"],
    cases: RESIDENTIAL_DEFINITION_IDS.map((definition) => ({ label: definition, inputs: { definition } })),
    measure: ({ definition }) => {
      const d = RESIDENTIAL_DEFINITIONS[String(definition)]
      return { stages: d.stages.length, max_capacity: d.stages[d.stages.length - 1].populationCapacity }
    },
  },
]
