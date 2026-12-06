import { describe, expect, it } from "vitest"
import { evaluate } from "./evaluate"
import type { Feature, Inputs, ResultRow } from "./types"

/** PARITY_STRICT=1 turns UNVERIFIED and CONFLICT into failures (use in release gates). */
export const STRICT = process.env.PARITY_STRICT === "1"

export function describeInputs(inputs: Inputs): string {
  const parts = Object.entries(inputs).map(([k, v]) => `${k}=${Array.isArray(v) ? `[${v.join(",")}]` : String(v)}`)
  return parts.length ? parts.join(" ") : "(no inputs)"
}

export function testName(r: ResultRow): string {
  return `[${r.outcome}] ${r.scenario} ${describeInputs(r.inputs)} :: ${r.metric}`
}

/**
 * One test per (scenario, case, metric).
 *   PASS / FAIL  -> asserted (a FAIL shows app vs reference in the message)
 *   UNVERIFIED / CONFLICT -> skipped (visible in the output), or failed under PARITY_STRICT=1
 * The app is never changed to make a row pass: decide first whether the
 * reference, the implementation or the interpretation is wrong.
 */
export function defineParity(title: string, features: readonly Feature[]): void {
  const rows = evaluate({ features })
  describe(title, () => {
    for (const r of rows) {
      const run = r.outcome === "PASS" || r.outcome === "FAIL" || STRICT
      const body = () => {
        const detail = `${r.reason}${r.expected !== undefined ? ` (app=${String(r.actual)}, reference=${String(r.expected)})` : ""}`
        expect(r.outcome, detail).toBe("PASS")
      }
      if (run) it(testName(r), body)
      else it.skip(testName(r), body)
    }
  })
}
