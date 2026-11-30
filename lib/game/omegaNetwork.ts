// OMEGA Network aggregation (Update 83, EA_OMEGA): OMEGA residences in every
// owned city (Capital and Themed_Regions) count toward the Account's total
// Neo-Simoleon generation and raise the Capital Canister probability.
//
// The generation formula and the canister probability function are not
// published, so this module exposes only the raw per-city inputs and totals;
// the derived values stay null until captures establish them.
import { OMEGA_BUILDING_TYPES, OMEGA_LAB_TYPE, OMEGA_RESEARCH_CENTER_TYPE, OMEGA_RESIDENTIAL_TYPES } from "./omega.catalogue"
import { omegaOf, omegaLevelOf } from "./omega"
import type { Building, CityState } from "./types"

/** One owned city contributing to the Account's OMEGA network. */
export interface OmegaNetworkCityInput {
  /** `cities.id` for the Capital City, `satellite_cities.id` for a Themed_Region city. */
  id: string
  kind: "capital" | "region"
  /** Themed_Region id of a Satellite_City; null for the Capital City. */
  theme: string | null
  state: CityState
}

/** Per-city OMEGA summary inside the network aggregate. */
export interface OmegaNetworkCitySummary {
  id: string
  kind: "capital" | "region"
  theme: string | null
  /** Standing OMEGA residential buildings (omega_pod/loft/spire). */
  residences: number
  /** Sum of the OMEGA levels of those residences. */
  residenceLevels: number
  /** OMEGA Labs standing in the city (under construction counts, matching the placement cap). */
  labs: number
  researchCenters: number
  /** Named research items and legacy `omega_item_N` ids held in `omega.research`. */
  researchItems: Readonly<Record<string, number>>
  /** OMEGA components held in `omega.components`. */
  components: Readonly<Record<string, number>>
  neoSimoleons: number
}

export interface OmegaNetworkTotals {
  cities: number
  residences: number
  residenceLevels: number
  labs: number
  researchCenters: number
  researchItems: Readonly<Record<string, number>>
  components: Readonly<Record<string, number>>
  neoSimoleons: number
}

export interface OmegaNetworkView {
  cities: readonly OmegaNetworkCitySummary[]
  totals: OmegaNetworkTotals
  /**
   * Update 83 effects. Both formulas are unpublished, so they are reported as
   * null rather than approximated; `residences`/`residenceLevels` are the raw
   * inputs a future formula consumes.
   */
  neoSimoleonGenerationPerHour: number | null
  capitalCanisterProbabilityBonus: number | null
}

function isOmegaBuilding(b: Building, types: readonly string[]): boolean {
  return types.includes(b.type)
}

/** Summarize one city's OMEGA footprint for the network aggregate. */
export function summarizeOmegaCity(city: OmegaNetworkCityInput): OmegaNetworkCitySummary {
  const state = city.state
  const residences = state.buildings.filter((b) => isOmegaBuilding(b, OMEGA_RESIDENTIAL_TYPES))
  const labs = state.buildings.filter((b) => b.type === OMEGA_LAB_TYPE).length
  const researchCenters = state.buildings.filter((b) => b.type === OMEGA_RESEARCH_CENTER_TYPE).length
  const omega = omegaOf(state)
  return {
    id: city.id,
    kind: city.kind,
    theme: city.theme,
    residences: residences.length,
    residenceLevels: residences.reduce((sum, b) => sum + omegaLevelOf(state, b), 0),
    labs,
    researchCenters,
    researchItems: { ...(omega.research ?? {}) },
    components: { ...(omega.components ?? {}) },
    neoSimoleons: omega.neoSimoleons,
  }
}

function mergeCounts(into: Record<string, number>, from: Readonly<Record<string, number>>): void {
  for (const [id, qty] of Object.entries(from)) into[id] = (into[id] ?? 0) + qty
}

/** Aggregate every owned city's OMEGA state into the account-level network view. */
export function aggregateOmegaNetwork(cities: readonly OmegaNetworkCityInput[]): OmegaNetworkView {
  const summaries = cities.map(summarizeOmegaCity)
  const researchItems: Record<string, number> = {}
  const components: Record<string, number> = {}
  const totals: OmegaNetworkTotals = {
    cities: summaries.length,
    residences: 0,
    residenceLevels: 0,
    labs: 0,
    researchCenters: 0,
    researchItems,
    components,
    neoSimoleons: 0,
  }
  for (const s of summaries) {
    totals.residences += s.residences
    totals.residenceLevels += s.residenceLevels
    totals.labs += s.labs
    totals.researchCenters += s.researchCenters
    totals.neoSimoleons += s.neoSimoleons
    mergeCounts(researchItems, s.researchItems)
    mergeCounts(components, s.components)
  }
  return {
    cities: summaries,
    totals,
    neoSimoleonGenerationPerHour: null,
    capitalCanisterProbabilityBonus: null,
  }
}

/** True when the city state holds any OMEGA building at all. */
export function cityHasOmegaBuildings(state: CityState): boolean {
  return state.buildings.some((b) => OMEGA_BUILDING_TYPES.includes(b.type))
}
