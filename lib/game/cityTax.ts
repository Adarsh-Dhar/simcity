// City Hall tax model — community reconstruction (data pack
// buildit-cityhall-citizendeals-reference-2026-11-29, city_tax_model.json).
//
// Classification: community_reference, NOT official_verified and NOT measured
// from the live game. Sources: Japanese community wiki (last modified
// 2025-03-28) + EA Forum player observations.
//
// KNOWN CONFLICT: an EA Forum report observed 8,153 Simoleons at population
// 336,710 / 99% happiness, while this model predicts ~16,260.78. Neither value
// is authoritative; do not silently pick a rounding rule or tweak the formula.
// See TAX_ANOMALY_336710 below and docs/parity-sources.md.
//
// This module stays STANDALONE: settle()/claim handling must not call it until
// in-game captures confirm rounding and the 24h collection semantics.

export const TAX_MODEL_PROVENANCE = "community_reference" as const

/** Daily collection interval per the pack (seconds). */
export const CITY_TAX_INTERVAL_SECONDS = 86_400

/** Capital City only — satellite regions are out of scope per EA Forum answer. */
export const CITY_TAX_SCOPE = { city: "capital", regionalCitiesIncluded: false } as const

/**
 * The unresolved 336,710-population conflict. The piecewise model predicts
 * 16,260.78 daily Simoleons at 99% happiness; a single EA Forum observation
 * reported 8,153. Both are recorded; resolution requires current-version
 * captures.
 */
export const TAX_ANOMALY_336710 = {
  population: 336_710,
  happinessPercent: 99,
  modelPredictionUnrounded: 16_260.78,
  forumObservation: 8_153,
  status: "unresolved_conflict",
} as const

interface PopBand {
  /** Inclusive lower bound. */
  min: number
  /** Exclusive upper bound; null = unbounded. */
  max: number | null
  constant: number
  perResident: number
}

/** Piecewise population base — bands are [min, max), matching the source CSV. */
const POPULATION_BANDS: readonly PopBand[] = [
  { min: 0, max: 5_000, constant: 5_995, perResident: 1.68 },
  { min: 5_000, max: 50_000, constant: 10_665, perResident: 0.7465 },
  { min: 50_000, max: 100_000, constant: 35_740, perResident: 0.2432 },
  { min: 100_000, max: 500_000, constant: 51_000, perResident: 0.09 },
  { min: 500_000, max: null, constant: 84_000, perResident: 0.024 },
]

/** Happiness percent -> tax rate percent, per the published brackets. */
const HAPPINESS_BRACKETS: readonly { min: number; max: number; ratePercent: number }[] = [
  { min: 0, max: 9, ratePercent: 0 },
  { min: 10, max: 19, ratePercent: 1 },
  { min: 20, max: 29, ratePercent: 2 },
  { min: 30, max: 39, ratePercent: 3 },
  { min: 40, max: 49, ratePercent: 4 },
  { min: 50, max: 59, ratePercent: 6 },
  { min: 60, max: 69, ratePercent: 8 },
  { min: 70, max: 79, ratePercent: 10 },
  { min: 80, max: 89, ratePercent: 14 },
  { min: 90, max: 100, ratePercent: 20 },
]

/** Population base for `population` (non-negative integer; fractional input is floored). */
export function populationBase(population: number): number {
  const pop = Math.max(0, Math.floor(population))
  const band = POPULATION_BANDS.find((b) => pop >= b.min && (b.max === null || pop < b.max)) ?? POPULATION_BANDS[POPULATION_BANDS.length - 1]
  return band.constant + band.perResident * pop
}

/** Tax rate as a fraction (ratePercent / 100) for happiness clamped to 0..100. */
export function happinessTaxRate(happinessPercent: number): number {
  const h = Math.max(0, Math.min(100, Math.round(happinessPercent)))
  const bracket = HAPPINESS_BRACKETS.find((b) => h >= b.min && h <= b.max) ?? HAPPINESS_BRACKETS[HAPPINESS_BRACKETS.length - 1]
  return bracket.ratePercent / 100
}

/**
 * Unrounded daily City Hall tax in Simoleons for the Capital City.
 * Deliberately NOT floored/rounded — the source does not establish rounding;
 * resolve against captured in-game display before wiring collection.
 */
export function dailyTaxUnrounded(population: number, happinessPercent: number): number {
  return populationBase(population) * happinessTaxRate(happinessPercent)
}
