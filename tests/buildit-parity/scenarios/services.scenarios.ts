import { computeCoverage, serviceHappinessPenalty, unservedPenalty } from "@/lib/game/coverage"
import { BUILDING_BY_ID, SERVICE_NETWORKS, type NetKind, type ServiceNetworkId } from "@/lib/game/config"
import type { Building } from "@/lib/game/types"
import { mk, zone } from "../lib/fixtures"
import type { Feature, Scenario, Value } from "../lib/types"

/** App network id -> parity feature, the coverage net it resolves on, and how EA classifies it. */
export const NETWORK_FEATURES: { network: ServiceNetworkId; net: NetKind; feature: Feature; eaGroup: "service" | "specialization" }[] = [
  { network: "power", net: "power", feature: "electricity", eaGroup: "service" },
  { network: "water", net: "water", feature: "water", eaGroup: "service" },
  { network: "sewage", net: "sewage", feature: "sewage", eaGroup: "service" },
  { network: "garbage", net: "garbage", feature: "garbage", eaGroup: "service" },
  { network: "fire", net: "fire", feature: "fire", eaGroup: "service" },
  { network: "police", net: "police", feature: "police", eaGroup: "service" },
  { network: "health", net: "clinic", feature: "healthcare", eaGroup: "service" },
  // EA files Education and Transportation under Specializations, not the basic
  // utility services. The app still models them as coverage networks, so these
  // scenarios check the app model only - they are not EA parity until captures
  // confirm the behaviour. The specialization bonuses are covered separately
  // by spec.* scenarios.
  { network: "education", net: "school", feature: "education", eaGroup: "specialization" },
  { network: "transport", net: "transport", feature: "transportation", eaGroup: "specialization" },
]

const EA_GROUP_NOTE: Record<string, string> = {
  service: "",
  specialization: " (EA classifies this under Specializations - app coverage model, not confirmed EA parity)",
}

const ORIGIN = { x: 60, y: 60 }

/** Candidate zone sites on a 2-tile grid, nearest to the provider first. */
function sites(limit: number): { x: number; y: number }[] {
  const out: { x: number; y: number; d: number }[] = []
  for (let dx = -40; dx <= 40; dx += 2) for (let dy = -40; dy <= 40; dy += 2) out.push({ x: ORIGIN.x + dx, y: ORIGIN.y + dy, d: Math.hypot(dx, dy) })
  return out.sort((a, b) => a.d - b.d || a.x - b.x || a.y - b.y).filter((s) => s.d > 0).slice(0, limit)
}

/**
 * The provider plus whatever it needs to run: a Pump Station needs power, so a
 * Coal Plant sits beside it. Support buildings only ever add to their own network.
 */
export function rig(type: string): Building[] {
  const d = BUILDING_BY_ID.get(type)
  const out = [mk("provider", type, ORIGIN.x, ORIGIN.y)]
  if (d?.needs?.power) out.push(mk("support-power", "power_plant", ORIGIN.x - 4, ORIGIN.y - 4))
  if (d?.needs?.water) out.push(mk("support-water", "water_tower", ORIGIN.x - 4, ORIGIN.y + 4))
  return out
}

function servedCount(net: NetKind, type: string, zones: Building[]): number {
  const cov = computeCoverage([...rig(type), ...zones])
  return zones.filter((z) => cov.served[net].has(z.id)).length
}

/** Largest whole-tile offset east of the provider at which a lone low-demand zone is still served. */
function maxServedDistance(net: NetKind, type: string): number {
  let best = -1
  for (let dx = 2; dx <= 60; dx++) {
    const cov = computeCoverage([...rig(type), zone("z", ORIGIN.x + dx, ORIGIN.y)])
    if (cov.served[net].has("z")) best = dx
  }
  return best
}

function measureProvider(net: NetKind, type: string): Record<string, Value> {
  const solo = computeCoverage([...rig(type), zone("probe", ORIGIN.x + 2, ORIGIN.y)])
  const load = solo.load.provider
  const capacity = load?.capacity ?? 0
  const range = load?.range ?? 0
  // Fill every site with low-demand zones, then count how many the provider serves.
  const pool = sites(Math.max(capacity + 6, 24)).map((s, i) => zone(`z${String(i).padStart(4, "0")}`, s.x, s.y))
  return {
    capacity,
    range,
    homes_supported: servedCount(net, type, pool),
    max_served_distance_tiles: maxServedDistance(net, type),
  }
}

const providerScenarios: Scenario[] = NETWORK_FEATURES.map(({ network, net, feature, eaGroup }) => ({
  id: `service.${feature}.provider`,
  feature,
  title: `${SERVICE_NETWORKS[network].name}: provider capacity, range and homes supported${EA_GROUP_NOTE[eaGroup]}`,
  capture: [
    "Start in an empty, road-connected area so no other provider overlaps.",
    "Place one provider and open its info panel: record displayed capacity and level.",
    "Place residential buildings of the lowest service demand around it until it stops covering new ones: record homes supported.",
    "Move a single residential building away one tile at a time: record the farthest tile where the service still reaches it.",
    "Repeat for every provider type and every upgrade level.",
  ],
  metrics: ["capacity", "range", "homes_supported", "max_served_distance_tiles"],
  cases: SERVICE_NETWORKS[network].buildings.map((b) => ({ label: b.name, inputs: { building: b.id } })),
  measure: ({ building }) => measureProvider(net, String(building)),
}))

/** What a zone suffers when exactly one network (this one) is missing and every other is served. */
const penaltyScenarios: Scenario[] = NETWORK_FEATURES.map(({ network, feature, eaGroup }) => ({
  id: `service.${feature}.unserved-penalty`,
  feature,
  title: `${SERVICE_NETWORKS[network].name}: penalty for an unserved residential zone${EA_GROUP_NOTE[eaGroup]}`,
  capture: [
    "Take a happy, fully served residential building and record its happiness and the city tax per hour.",
    "Demolish (or move out of range) only this service's provider.",
    "Record the happiness and tax change once the service is lost.",
  ],
  metrics: ["happiness_penalty", "tax_multiplier"],
  cases: [{ inputs: {} }],
  measure: () => {
    const z = zone("z", ORIGIN.x, ORIGIN.y)
    // Footprints may overlap here: coverage only looks at distance, never at placement.
    const helpers = NETWORK_FEATURES.filter((o) => o.network !== network).map((o, i) =>
      mk(`h${i}`, SERVICE_NETWORKS[o.network].buildings[SERVICE_NETWORKS[o.network].buildings.length - 1].id, ORIGIN.x + 2, ORIGIN.y + 2),
    )
    const cov = computeCoverage([z, ...helpers])
    return { happiness_penalty: serviceHappinessPenalty(cov, "z"), tax_multiplier: unservedPenalty(cov, "z").taxMultiplier }
  },
}))

/**
 * Does the City Hall itself provide power/water coverage? The app fixture gives
 * it `provides: { power: 8, water: 8, range: 12 }`, but EA files Government
 * separately from the basic utility services and community sources say
 * Government buildings give no residential utility coverage. UNSOURCED -
 * resolve with an in-game capture (does a house next to a lone City Hall show
 * power/water covered?).
 */
const cityHallScenarios: Scenario[] = (["power", "water"] as const).map((kind) => {
  const feature: Feature = kind === "power" ? "electricity" : "water"
  return {
    id: `service.${feature}.city-hall`,
    feature,
    title: `City Hall: does it provide ${kind} coverage to an adjacent house? (UNSOURCED fixture)`,
    capture: [
      "In an empty area place only the City Hall and one residential building directly beside it, road-connected.",
      "Open the service coverage display (or the house's complaints) and record whether power/water coverage reaches the house.",
      "Screenshot the coverage view.",
    ],
    metrics: ["provides_coverage"],
    cases: [{ inputs: {} }],
    measure: () => {
      const cov = computeCoverage([mk("hall", "city_hall", 60, 60), zone("z", 62, 60)])
      return { provides_coverage: cov.served[kind].has("z") }
    },
  }
})

export const serviceScenarios: Scenario[] = [...providerScenarios, ...penaltyScenarios, ...cityHallScenarios]
