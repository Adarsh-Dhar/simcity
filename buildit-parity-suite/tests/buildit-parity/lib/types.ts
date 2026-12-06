// Shared types for the BuildIt parity suite.
//
// Vocabulary
//   Scenario     – a controlled experiment the app can run AND a person can
//                  reproduce in SimCity BuildIt. It exposes named metrics.
//   Observation  – one recorded real-game (or community) value for a scenario metric.
//   Outcome      – what comparing the two says.

export type Feature =
  | "population"
  | "happiness"
  | "occupancy"
  | "electricity"
  | "water"
  | "sewage"
  | "garbage"
  | "fire"
  | "police"
  | "healthcare"
  | "education"
  | "transportation"
  | "traffic"
  | "pollution"
  | "complaints"
  | "taxes"
  | "specialisations"

export const FEATURES: readonly Feature[] = [
  "population",
  "happiness",
  "occupancy",
  "electricity",
  "water",
  "sewage",
  "garbage",
  "fire",
  "police",
  "healthcare",
  "education",
  "transportation",
  "traffic",
  "pollution",
  "complaints",
  "taxes",
  "specialisations",
]

/**
 * How trustworthy a reference value is.
 *   ea_capture  – measured by a person in the live game (screenshot evidence).
 *   ea_official – stated by EA (Help Center, EA staff, patch notes).
 *   community   – wiki / forum / player observation. Useful, not authoritative.
 *   none        – placeholder row; ignored by the comparer.
 */
export type Evidence = "ea_capture" | "ea_official" | "community" | "none"

export const EVIDENCE_RANK: Record<Evidence, number> = { none: 0, community: 1, ea_official: 2, ea_capture: 3 }

export type Outcome = "PASS" | "FAIL" | "UNVERIFIED" | "CONFLICT"

export type Value = number | boolean | string
export type Inputs = Record<string, Value | readonly Value[]>

export interface Tolerance {
  /** Absolute tolerance. */
  abs?: number
  /** Relative tolerance (fraction of the expected magnitude). */
  rel?: number
}

export interface ObservationSource {
  description: string
  gameVersion?: string
  platform?: string
  region?: string
  /** ISO timestamp. */
  capturedAt?: string
  screenshot?: string
  url?: string
}

export interface Observation {
  id: string
  scenario: string
  /** Scenario inputs this observation applies to. Omit for non-parametric scenarios. */
  inputs?: Inputs
  metric: string
  expected: Value
  tolerance?: Tolerance
  evidence: Evidence
  source: ObservationSource
  /** Free-text measurement uncertainty (display rounding, timer jitter, ...). */
  uncertainty?: string
  notes?: string
}

export interface ReferenceFile {
  /** Free-form grouping label (one file per group, e.g. "services"). */
  group: string
  description: string
  observations: Observation[]
}

export interface ScenarioCase {
  label?: string
  inputs: Inputs
}

export interface Scenario {
  id: string
  feature: Feature
  title: string
  /** Steps a person follows in the real game to obtain the reference values. */
  capture: string[]
  /** Metrics this scenario exposes (every one gets a result row per case). */
  metrics: string[]
  /** Default cases that always appear in the report (even with no reference). */
  cases: ScenarioCase[]
  /** Run the app for one case. Must be deterministic and side-effect free. */
  measure(inputs: Inputs): Record<string, Value>
}

export interface ResultRow {
  feature: Feature
  scenario: string
  inputs: Inputs
  metric: string
  outcome: Outcome
  /** Best evidence among the observations used. */
  evidence: Evidence
  actual?: Value
  expected?: Value
  difference?: number
  tolerance?: Tolerance
  observationIds: string[]
  reason: string
}
