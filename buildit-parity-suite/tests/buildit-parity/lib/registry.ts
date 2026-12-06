import { complaintScenarios } from "../scenarios/complaints.scenarios"
import { happinessScenarios } from "../scenarios/happiness.scenarios"
import { occupancyScenarios } from "../scenarios/occupancy.scenarios"
import { pollutionScenarios } from "../scenarios/pollution.scenarios"
import { populationScenarios } from "../scenarios/population.scenarios"
import { serviceScenarios } from "../scenarios/services.scenarios"
import { specialisationScenarios } from "../scenarios/specialisations.scenarios"
import { taxScenarios } from "../scenarios/taxes.scenarios"
import { trafficScenarios } from "../scenarios/traffic.scenarios"
import type { Scenario } from "./types"

export const SCENARIOS: readonly Scenario[] = [
  ...populationScenarios,
  ...happinessScenarios,
  ...occupancyScenarios,
  ...serviceScenarios,
  ...trafficScenarios,
  ...pollutionScenarios,
  ...complaintScenarios,
  ...taxScenarios,
  ...specialisationScenarios,
]

export const SCENARIO_BY_ID: ReadonlyMap<string, Scenario> = new Map(SCENARIOS.map((s) => [s.id, s]))
