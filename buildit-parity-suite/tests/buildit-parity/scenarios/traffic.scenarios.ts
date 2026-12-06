import { BUILDING_BY_ID, ROAD_TYPES, ROAD_TYPE_ORDER } from "@/lib/game/config"
import { computeTraffic } from "@/lib/game/traffic"
import type { Building } from "@/lib/game/types"
import { mk, zone } from "../lib/fixtures"
import type { Scenario } from "../lib/types"

const SHOP_ID = [...BUILDING_BY_ID.values()].find((d) => d.category === "commercial")!.id

/** One home and one shop on a straight road of `type`; traffic state for a given resident count. */
function trafficOn(type: string, residents: number) {
  const roads: Building[] = Array.from({ length: 8 }, (_, i) => mk(`road-${i}`, type, 12, 8 + i * 2))
  const buildings = [...roads, zone("home", 14, 8, "residential_zone", { residents }), mk("shop", SHOP_ID, 14, 20)]
  return computeTraffic(buildings, residents)
}

const congested = (t: ReturnType<typeof computeTraffic>) => Object.values(t.congested).some(Boolean)

/** Smallest resident count (stepping by 50, capped at 50,000) at which any road segment shows congestion; -1 if none. */
function congestionOnset(type: string): number {
  for (let r = 0; r <= 50_000; r += 50) {
    if (congested(trafficOn(type, r))) return r
  }
  return -1
}

export const trafficScenarios: Scenario[] = [
  {
    id: "traffic.road-capacity",
    feature: "traffic",
    title: "Population at which each road type first shows congestion",
    capture: [
      "Build one residential area connected to one commercial building by a straight road of the type being tested.",
      "Grow the residential population (upgrades) until a traffic-jam warning appears on the road.",
      "Record the population at which congestion first appears. Repeat for dirt road, street, avenue and highway.",
    ],
    // Internal vehicle-capacity numbers are not shown by the game; the
    // observable outcome is the population at which the jam warning appears.
    metrics: ["congestion_onset_residents"],
    cases: ROAD_TYPE_ORDER.map((road) => ({ label: ROAD_TYPES[road].name, inputs: { road } })),
    measure: ({ road }) => ({ congestion_onset_residents: congestionOnset(ROAD_TYPES[road as keyof typeof ROAD_TYPES].buildingId) }),
  },
  {
    id: "traffic.single-route",
    feature: "traffic",
    title: "Does one home and one shop on a straight road congest at a given population?",
    capture: [
      "Build a straight street joining one residential building to one shop.",
      "Increase the residents (upgrade stages) and watch for the traffic-jam indicator on the road.",
      "Record whether congestion appears at each tested population, for street / avenue / highway.",
    ],
    // peak_load / congested_segments are internal model values the game never
    // displays; only the congestion warning itself is observable.
    metrics: ["congested"],
    cases: [100, 500, 1500, 5000].flatMap((residents) => ["street", "avenue"].map((road) => ({ label: `${residents} residents on ${road}`, inputs: { residents, road } }))),
    measure: ({ residents, road }) => {
      const t = trafficOn(ROAD_TYPES[road as keyof typeof ROAD_TYPES].buildingId, Number(residents))
      const loads = Object.values(t.load)
      return {
        congested: congested(t),
        // Internal diagnostics kept for the internal unit tests; not parity metrics.
        peak_load: Math.max(0, ...loads),
        congested_segments: Object.values(t.congested).filter(Boolean).length,
      }
    },
  },
]
