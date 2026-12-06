import { classify } from "./classify"
import { caseKey, loadObservations } from "./references"
import { SCENARIOS } from "./registry"
import type { Feature, Inputs, Observation, ResultRow, Scenario, Value } from "./types"

/**
 * Run every scenario (default cases plus any case a reference observation
 * names) and classify each metric against the recorded references.
 */
export function evaluate(opts: { features?: readonly Feature[]; observations?: Observation[]; scenarios?: readonly Scenario[] } = {}): ResultRow[] {
  const observations = opts.observations ?? loadObservations()
  const scenarios = (opts.scenarios ?? SCENARIOS).filter((s) => !opts.features || opts.features.includes(s.feature))
  const rows: ResultRow[] = []

  for (const sc of scenarios) {
    const cases = new Map<string, Inputs>()
    for (const c of sc.cases) cases.set(caseKey(c.inputs), c.inputs)
    for (const o of observations) if (o.scenario === sc.id) cases.set(caseKey(o.inputs), o.inputs ?? {})

    for (const [key, inputs] of cases) {
      let actual: Record<string, Value> = {}
      let error: string | undefined
      try {
        actual = sc.measure(inputs)
      } catch (e) {
        error = e instanceof Error ? e.message : String(e)
      }
      for (const metric of sc.metrics) {
        const obs = observations.filter((o) => o.scenario === sc.id && o.metric === metric && caseKey(o.inputs) === key)
        if (error) {
          rows.push({ feature: sc.feature, scenario: sc.id, inputs, metric, outcome: "FAIL", evidence: "none", observationIds: [], reason: `scenario threw: ${error}` })
          continue
        }
        const c = classify(actual[metric], obs)
        rows.push({ feature: sc.feature, scenario: sc.id, inputs, metric, actual: actual[metric], ...c })
      }
    }
  }
  return rows
}

export interface Summary {
  PASS: number
  FAIL: number
  UNVERIFIED: number
  CONFLICT: number
  total: number
}

export function summarize(rows: readonly ResultRow[]): Summary {
  const s: Summary = { PASS: 0, FAIL: 0, UNVERIFIED: 0, CONFLICT: 0, total: rows.length }
  for (const r of rows) s[r.outcome]++
  return s
}
