import { BUILDING_BY_ID, ROAD_TYPES, ROAD_TYPE_ORDER } from "@/lib/game/config"
import { roadCapacity, computeTraffic } from "@/lib/game/traffic"
import type { Building } from "@/lib/game/types"
import { mk, zone } from "../lib/fixtures"
import type { Scenario } from "../lib/types"

export const trafficScenarios: Scenario[] = [
  {
    id: "traffic.road-capacity",
    feature: "traffic",
    title: "Road capacity by road type",
    capture: ["Observe how many vehicles/residents each road type carries before congestion shows (street, avenue, highway)."],
    metrics: ["capacity"],
    cases: ROAD_TYPE_ORDER.map((road) => ({ label: ROAD_TYPES[road].name, inputs: { road } })),
    measure: ({ road }) => ({ capacity: roadCapacity(mk("r", ROAD_TYPES[road as keyof typeof ROAD_TYPES].buildingId, 0, 0)) }),
  },
  {
    id: "traffic.single-route",
    feature: "traffic",
    title: "Peak segment load for one home and one shop on a straight road",
    capture: [
      "Build a straight street joining one residential building to one shop.",
      "Increase the residents (upgrade stages) and watch for the traffic-jam indicator on the road.",
      "Record the population at which congestion first appears, for street / avenue / highway.",
    ],
    metrics: ["peak_load", "congested_segments"],
    cases: [100, 500, 1500, 5000].flatMap((residents) => ["street", "avenue"].map((road) => ({ label: `${residents} residents on ${road}`, inputs: { residents, road } }))),
    measure: ({ residents, road }) => {
      const type = ROAD_TYPES[road as keyof typeof ROAD_TYPES].buildingId
      const shop = [...BUILDING_BY_ID.values()].find((d) => d.category === "commercial")!.id
      const roads: Building[] = Array.from({ length: 8 }, (_, i) => mk(`road-${i}`, type, 12, 8 + i * 2))
      const home = zone("home", 14, 8, "residential_zone", { residents: Number(residents) })
      const store = mk("shop", shop, 14, 20)
      const t = computeTraffic([...roads, home, store], Number(residents))
      const loads = Object.values(t.load)
      return { peak_load: Math.max(0, ...loads), congested_segments: Object.values(t.congested).filter(Boolean).length }
    },
  },
]
