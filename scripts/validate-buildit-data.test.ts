import { describe, expect, it } from "vitest"
import { provenanceProblems, validateBuilditData } from "./validate-buildit-data"
import { builditDataFiles } from "./buildit-data"

// Validates: implementation plan Milestone 1 — data integrity.
// Fails on duplicate ids, missing attributes, missing recipe inputs, invalid
// unlock levels, invalid reward/region/visual references, empty rewards,
// missing catalogue entries, and provenance violations; also fails when
// data/buildit/*.json drifts from the catalogues.

describe("validate-buildit-data", () => {
  it("reports no problems", () => {
    const problems = validateBuilditData()
    expect(problems.map((p) => `${p.check}: ${p.message}`)).toEqual([])
  })
})

describe("provenance coverage", () => {
  it("fails when a provenance record is removed from a snapshot", () => {
    const f = builditDataFiles().find((x) => x.file === "data/buildit/buildings.json")
    expect(f).toBeDefined()
    const tampered = JSON.parse(JSON.stringify(f!.data)) as Record<string, unknown>
    const prov = tampered.$provenance as Record<string, unknown>
    const removed = Object.keys(prov)[0]
    expect(removed).toBeTruthy()
    delete prov[removed]
    const problems = provenanceProblems(f!.file, f!.data, tampered)
    expect(problems.some((p) => p.check === "missing-provenance" && p.message.includes(removed))).toBe(true)
  })

  it("passes when the snapshot carries every emitted provenance record", () => {
    for (const f of builditDataFiles()) {
      const problems = provenanceProblems(f.file, f.data, f.data)
      expect(problems, `${f.file}: ${problems.map((p) => p.message).join("; ")}`).toEqual([])
    }
  })
})
