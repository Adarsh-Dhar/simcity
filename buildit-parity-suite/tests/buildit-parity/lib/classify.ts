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
 * Compare the app value against the strongest available evidence.
 *
 * Only observations at the highest evidence grade present are allowed to
 * decide the result: an `ea_capture` resolves what `community` or
 * `ea_official` references dispute, and vice versa. Within that top grade,
 * disagreeing references are a CONFLICT — the app is never "fixed" to either.
 *
 *  - no usable observation                          -> UNVERIFIED
 *  - top-grade observations disagree with each other -> CONFLICT
 *  - otherwise compare to the top-grade value       -> PASS / FAIL
 */
export function classify(actual: Value | undefined, observations: readonly Observation[]): Classification {
  const usable = observations.filter((o) => o.evidence !== "none")
  if (usable.length === 0) {
    return { outcome: "UNVERIFIED", evidence: "none", observationIds: [], reason: "no reference observation recorded" }
  }
  const ids = usable.map((o) => o.id)
  const topRank = Math.max(...usable.map((o) => EVIDENCE_RANK[o.evidence]))
  const top = usable.filter((o) => EVIDENCE_RANK[o.evidence] === topRank)
  const evidence = top[0].evidence
  const superseded = usable.length - top.length

  // Disagreeing references at the deciding grade: compare every pair under
  // the widest declared tolerance. Lower grades cannot veto this result.
  if (top.length > 1) {
    const widestTol = widest(top)
    for (let i = 0; i < top.length; i++) {
      for (let j = i + 1; j < top.length; j++) {
        const a = top[i]
        const b = top[j]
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

  // Compare to the first top-grade observation by id (deterministic).
  const best = [...top].sort((a, b) => a.id.localeCompare(b.id))[0]
  const tol = toleranceFor(best.tolerance, best.expected)
  const agree = valuesAgree(actual, best.expected, tol)
  const difference = typeof actual === "number" && typeof best.expected === "number" ? actual - best.expected : undefined
  const suffix = superseded > 0 ? ` (${superseded} lower-grade reference(s) superseded)` : ""
  return {
    outcome: agree ? "PASS" : "FAIL",
    evidence,
    expected: best.expected,
    difference,
    tolerance: best.tolerance,
    observationIds: ids,
    reason: (agree ? `matches ${best.evidence} reference ${best.id}` : `app=${String(actual)} but ${best.evidence} reference ${best.id}=${String(best.expected)}`) + suffix,
  }
}
