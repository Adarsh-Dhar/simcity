// Simulation formula audit (buildit-parity Phase 5).
//
// Every gameplay calculation keeps TWO distinct properties:
//   gameplayValue – what the simulation actually uses (always defined; the
//                   game must stay playable).
//   parityStatus  – whether an observable EA equivalent is supported by
//                   evidence. "unverified" means the formula is provisional
//                   app logic and must NOT be presented as original-game
//                   behaviour; "community_reference" means a community source
//                   describes the mechanic but no in-game capture confirms it;
//                   "ea_official" means EA documents the behaviour;
//                   "measured" means an in-game capture confirmed it.
//
// Rules enforced by tests (formulaProvenance.test.ts):
//   - every entry names the runtime symbol that implements it;
//   - nothing with parityStatus "unverified" may be cited as EA parity;
//   - unresolved formulas stay listed here until captures resolve them.

export type ParityStatus = "unverified" | "community_reference" | "ea_official" | "measured"

export interface FormulaAuditEntry {
  /** Stable id, e.g. "happiness.base". */
  id: string
  /** Runtime symbol(s) implementing the calculation. */
  runtime: string
  /** What the simulation currently does (gameplayValue). */
  gameplayValue: string
  parityStatus: ParityStatus
  /** What EA evidence exists, if any. */
  evidence: string
}

export const FORMULA_AUDIT: readonly FormulaAuditEntry[] = [
  {
    id: "happiness.base",
    runtime: "lib/game/engine.ts happiness accumulation",
    gameplayValue: "Zones start from a provisional base happiness and drift toward service outcomes.",
    parityStatus: "unverified",
    evidence: "EA confirms happiness is inspectable per zone and city-wide, but publishes no base value or formula.",
  },
  {
    id: "happiness.service-penalties",
    runtime: "SERVICE_PENALTIES + serviceHappinessPenalty (lib/game/coverage.ts)",
    gameplayValue: "Fixed happiness loss per unserved essential service (sewage 5, garbage 4, fire 3, police 5, health 4).",
    parityStatus: "unverified",
    evidence: "EA confirms unserved services cause complaints and abandonment; magnitudes are app constants pending captures.",
  },
  {
    id: "occupancy.percentages",
    runtime: "zone residents vs residentialStageCapacity",
    gameplayValue: "Occupancy is residents / stage capacity; drives move-in rates.",
    parityStatus: "unverified",
    evidence: "Internal mechanic; not an EA parity metric unless directly observable in-game.",
  },
  {
    id: "pollution.radius",
    runtime: "BuildingDef.dirtyArea / pollution (lib/game/engine.ts, config.ts)",
    gameplayValue: "Building-specific dirty rectangles from sourced 公害範囲 tables where available; engineering-estimate default otherwise.",
    parityStatus: "community_reference",
    evidence: "EA/community sources publish per-building pollution areas; coverage of every building is incomplete.",
  },
  {
    id: "pollution.happiness",
    runtime: "engine pollution penalty on houses inside dirty areas",
    gameplayValue: "Happiness reduction for residences overlapping a dirty area.",
    parityStatus: "unverified",
    evidence: "Observable complaints exist; exact penalty unpublished.",
  },
  {
    id: "abandonment.delay",
    runtime: "UTILITY_ABANDONMENT_DELAY_SECONDS (lib/game/config.ts)",
    gameplayValue: "Zones lacking power/water beyond the delay abandon.",
    parityStatus: "unverified",
    evidence: "EA confirms abandonment happens; elapsed time unpublished — measure in-game.",
  },
  {
    id: "complaints.bubble-limits",
    runtime: "lib/game/complaints.ts",
    gameplayValue: "Capped simultaneous complaint bubbles per zone.",
    parityStatus: "unverified",
    evidence: "UI behaviour must be captured; limits are app constants.",
  },
  {
    id: "traffic.load",
    runtime: "lib/game/traffic.ts",
    gameplayValue: "Custom congestion model over the road network.",
    parityStatus: "unverified",
    evidence: "App-specific simulation; compare only visible congestion, not formulas.",
  },
  {
    id: "tax.multiplier",
    runtime: "cityTax.ts / per-resident hourly zone tax",
    gameplayValue: "Taxes accrue per resident per hour with service penalties.",
    parityStatus: "community_reference",
    evidence: "Community tax formula exists (population bands x happiness brackets) but conflicts with per-resident model; see CITY_TAX_MODEL — unresolved.",
  },
  {
    id: "specialization.happiness-caps",
    runtime: "SPECIALIZATION_CAPS (lib/game/config.ts)",
    gameplayValue: "Caps on specialization happiness contribution.",
    parityStatus: "unverified",
    evidence: "No EA evidence for numeric caps — retained as provisional app logic only.",
  },
  {
    id: "specialization.tax-bonuses",
    runtime: "SpecializationDef.bonusType taxMultiplier",
    gameplayValue: "Some specializations adjust the tax rate.",
    parityStatus: "unverified",
    evidence: "Not claimed as EA behaviour; no supporting evidence.",
  },
  {
    id: "specialization.population-boost",
    runtime: "SpecializationDef.bonusType populationCapacity + blue-bar coverage",
    gameplayValue: "Specialization buildings boost population inside coverage (blue bars).",
    parityStatus: "community_reference",
    evidence: "EA confirms blue-bar population boost display; magnitudes are community_reference pending captures.",
  },
  {
    id: "services.capacity-by-level",
    runtime: "serviceLevels.catalogue.ts + providerCapacityAtLevel (lib/game/coverage.ts)",
    gameplayValue: "Provider capacity per upgrade level from the community chart's per-level sequences.",
    parityStatus: "community_reference",
    evidence: "19 Nov 2026 Services 2.0 chart per-level sequences + namu.moe facility tables; awaiting in-game capture.",
  },
  {
    id: "residential.demand-by-stage",
    runtime: "residentialServiceDemandUnits (lib/game/residential.catalogue.ts)",
    gameplayValue: "Per-family/per-stage demand units from the 19 Nov 2026 Services 2.0 community chart; uncovered stages fall back to class units 1/2/5.",
    parityStatus: "community_reference",
    evidence: "Full 82-value demand matrix transcribed into RESIDENTIAL_DEMAND_PROFILES (community chart); in-game captures will supersede.",
  },
]

export function formulaAuditById(id: string): FormulaAuditEntry | undefined {
  return FORMULA_AUDIT.find((f) => f.id === id)
}
