import { describe, expect, it } from "vitest"
import { validateBuilditData } from "./validate-buildit-data"

// Validates: implementation plan Milestone 1 — data integrity.
// Fails on duplicate ids, missing attributes, missing recipe inputs, invalid
// unlock levels, invalid reward/region/visual references, and provenance
// violations; also fails when data/buildit/*.json drifts from the catalogues.

describe("validate-buildit-data", () => {
  it("reports no problems", () => {
    const problems = validateBuilditData()
    expect(problems.map((p) => `${p.check}: ${p.message}`)).toEqual([])
  })
})
