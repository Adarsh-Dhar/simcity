import { dailyTaxUnrounded, happinessTaxRate, populationBase } from "@/lib/game/cityTax"
import { zoneTaxPerHour } from "@/lib/game/engine"
import { zone } from "../lib/fixtures"
import type { Scenario } from "../lib/types"

/** Grid mirrors data_claude/cityhall-citizendeals/city_tax_examples.csv plus the 336,710 anomaly at 99%. */
const GRID: [number, number][] = [
  [0, 90], [400, 90], [5000, 90], [10000, 90], [50000, 90], [75000, 90], [100000, 90], [200000, 90],
  [336710, 90], [336710, 99], [500000, 90], [750000, 90], [1000000, 90],
  [100000, 80], [100000, 70], [100000, 50], [100000, 0],
]

export const taxScenarios: Scenario[] = [
  {
    id: "tax.daily",
    feature: "taxes",
    title: "Capital City Hall daily tax for a given population and happiness",
    capture: [
      "In the capital city, note population and happiness % shown on the City Hall / city info screen.",
      "Open City Hall and note the displayed tax amount ready to collect and the time until the next claim.",
      "Collect, wait the full collection period, and note the amount again. Screenshot both.",
      "Repeat at different population / happiness levels (the happiness brackets matter most).",
    ],
    metrics: ["model_daily", "engine_daily", "rate_percent", "population_base"],
    cases: GRID.map(([population, happiness]) => ({ label: `pop ${population} @ ${happiness}%`, inputs: { population, happiness } })),
    measure: ({ population, happiness }) => {
      const pop = Number(population)
      const hap = Number(happiness)
      // What the engine itself would collect in 24h from a city with this many residents in one zone.
      const engineDaily = 24 * zoneTaxPerHour(zone("z", 0, 0, "residential_zone", { residents: pop }))
      return {
        model_daily: dailyTaxUnrounded(pop, hap),
        engine_daily: engineDaily,
        rate_percent: happinessTaxRate(hap) * 100,
        population_base: populationBase(pop),
      }
    },
  },
]
