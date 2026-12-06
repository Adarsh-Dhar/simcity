import { EVIDENCE_RANK, type Evidence, type Observation, type Outcome, type Tolerance, type Value } from "./types"

const EPS = 1e-9

export function toleranceFor(t: Tolerance | undefined, expected: Value): number {
  if (typeof expected !== "number") return 0
  const abs = t?.abs ?? 0
  const rel = (t?.rel ?? 0) * Math.abs(expected)
  return Math.max(abs, rel, EPS)
}

export function valuesAgree(a: Value, b: Value, tol: number): boolean {
  if (typeof a === "number" && typeof b === "number") return Math.abs(a - b) <= tol
  return a === b
}

export interface Classification {
  outcome: Outcome
  evidence: Evidence
  expected?: Value
  difference?: number
  tolerance?: Tolerance
  observationIds: string[]
  reason: string
}

/** Strongest tolerance among observations (most permissive wins when comparing them to each other). */
function widest(obs: readonly Observation[]): Tolerance {
  let abs = 0
  let rel = 0
  for (const o of obs) {
    abs = Math.max(abs, o.tolerance?.abs ?? 0)
    rel = Math.max(rel, o.tolerance?.rel ?? 0)
  }
  return { abs, rel }
}

/**
 * Compare the app value against every usable observation for one metric.
 *
 *  - no usable observation                          -> UNVERIFIED
 *  - usable observations disagree with each other   -> CONFLICT (the app is never "fixed" to either)
 *  - otherwise compare to the best-evidence value   -> PASS / FAIL
 */
export function classify(actual: Value | undefined, observations: readonly Observation[]): Classification {
  const usable = observations.filter((o) => o.evidence !== "none")
  if (usable.length === 0) {
    return { outcome: "UNVERIFIED", evidence: "none", observationIds: [], reason: "no reference observation recorded" }
  }
  const evidence = usable.reduce<Evidence>((best, o) => (EVIDENCE_RANK[o.evidence] > EVIDENCE_RANK[best] ? o.evidence : best), "none")
  const ids = usable.map((o) => o.id)

  // Disagreeing references: compare every pair under the widest declared tolerance.
  if (usable.length > 1) {
    const widestTol = widest(usable)
    for (let i = 0; i < usable.length; i++) {
      for (let j = i + 1; j < usable.length; j++) {
        const a = usable[i]
        const b = usable[j]
        const tol = Math.max(toleranceFor(widestTol, a.expected), toleranceFor(widestTol, b.expected))
        if (!valuesAgree(a.expected, b.expected, tol)) {
          return {
            outcome: "CONFLICT",
            evidence,
            observationIds: ids,
            reason: `references disagree: ${a.id}=${String(a.expected)} (${a.evidence}) vs ${b.id}=${String(b.expected)} (${b.evidence})`,
          }
        }
      }
    }
  }

  if (actual === undefined) {
    return { outcome: "FAIL", evidence, observationIds: ids, reason: "the app did not produce this metric" }
  }

  // Compare to the highest-evidence observation (first on ties, by id for determinism).
  const best = [...usable].sort((a, b) => EVIDENCE_RANK[b.evidence] - EVIDENCE_RANK[a.evidence] || a.id.localeCompare(b.id))[0]
  const tol = toleranceFor(best.tolerance, best.expected)
  const agree = valuesAgree(actual, best.expected, tol)
  const difference = typeof actual === "number" && typeof best.expected === "number" ? actual - best.expected : undefined
  return {
    outcome: agree ? "PASS" : "FAIL",
    evidence,
    expected: best.expected,
    difference,
    tolerance: best.tolerance,
    observationIds: ids,
    reason: agree ? `matches ${best.evidence} reference ${best.id}` : `app=${String(actual)} but ${best.evidence} reference ${best.id}=${String(best.expected)}`,
  }
}
