import { ABANDONMENT, COMPLAINT_SETTINGS } from "@/lib/game/config"
import { applyAbandonment, evaluateNeeds, happyMultiplier, reconcileComplaints } from "@/lib/game/complaints"
import { computeCoverage } from "@/lib/game/coverage"
import { SERVICE_NETWORKS } from "@/lib/game/config"
import { mk, zone } from "../lib/fixtures"
import { NETWORK_FEATURES } from "./services.scenarios"
import type { Scenario } from "../lib/types"

const HOUR = 3_600_000
const NO_TRAFFIC = { load: {}, congested: {} }

export const complaintScenarios: Scenario[] = [
  {
    id: "complaints.trigger",
    feature: "complaints",
    title: "Which complaint bubbles a zone shows when one service is missing",
    capture: [
      "Take a fully served residential building with no bubbles.",
      "Remove one service and wait for the bubble to appear; record which request the residents make (power, water, sewage, ...).",
    ],
    metrics: ["complaint_types"],
    cases: [{ label: "all served", inputs: { missing: "none" } }, ...NETWORK_FEATURES.map((n) => ({ label: `missing ${n.network}`, inputs: { missing: n.network } }))],
    measure: ({ missing }) => {
      const z = zone("z", 60, 60, "residential_zone", { connected: true })
      const helpers = NETWORK_FEATURES.filter((n) => n.network !== missing).map((n, i) =>
        mk(`h${i}`, SERVICE_NETWORKS[n.network].buildings[SERVICE_NETWORKS[n.network].buildings.length - 1].id, 62, 62),
      )
      const needs = evaluateNeeds(z, computeCoverage([z, ...helpers]), NO_TRAFFIC)
      return { complaint_types: needs.join(",") }
    },
  },
  {
    id: "complaints.abandonment",
    feature: "complaints",
    title: "Time an unresolved complaint takes to cause abandonment",
    capture: ["Remove a service and time how long until the building is abandoned (residents leave)."],
    metrics: ["grace_hours"],
    cases: [{ inputs: {} }],
    measure: () => {
      const z = reconcileComplaints(zone("z", 0, 0), ["no_power"], 0)
      // Smallest half-hour at which the zone becomes abandoned.
      for (let h = 0; h <= 72; h += 0.5) if (applyAbandonment(z, h * HOUR + 1).abandoned) return { grace_hours: h === 0 ? 0 : h }
      return { grace_hours: ABANDONMENT.gracePeriodSeconds / 3600 }
    },
  },
  {
    id: "complaints.display",
    feature: "complaints",
    title: "Complaint display cap and happy-resident bonus",
    capture: ["Count the most bubbles shown over one building; record the tax change for a building with no bubbles."],
    metrics: ["display_cap", "happy_tax_multiplier"],
    cases: [{ inputs: {} }],
    measure: () => ({ display_cap: COMPLAINT_SETTINGS.displayCap, happy_tax_multiplier: happyMultiplier(zone("z", 0, 0, "residential_zone", { connected: true })) }),
  },
]
