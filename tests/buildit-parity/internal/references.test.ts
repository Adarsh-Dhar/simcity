import { describe, expect, it } from "vitest"
import { loadReferenceFiles } from "../lib/references"
import { SCENARIO_BY_ID } from "../lib/registry"

const files = loadReferenceFiles()
const all = files.flatMap((f) => f.observations.map((o) => ({ file: f.group, o })))

describe("reference files", () => {
  it("each file has a group and description", () => {
    for (const f of files) {
      expect(f.group).toBeTruthy()
      expect(f.description).toBeTruthy()
      expect(Array.isArray(f.observations)).toBe(true)
    }
  })
  it("observation ids are unique across all files", () => {
    const ids = all.map((x) => x.o.id)
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([])
  })
  it("every observation points at a real scenario and a metric it exposes", () => {
    for (const { file, o } of all) {
      const sc = SCENARIO_BY_ID.get(o.scenario)
      expect(sc, `${file}/${o.id}: unknown scenario ${o.scenario}`).toBeDefined()
      expect(sc!.metrics, `${file}/${o.id}: scenario ${o.scenario} has no metric ${o.metric}`).toContain(o.metric)
    }
  })
  it("evidence quality rules are enforced", () => {
    for (const { o } of all) {
      if (o.evidence === "none") continue
      expect(o.source.description, o.id).toBeTruthy()
      if (o.evidence === "ea_capture") {
        // A claim that the live game did this needs the who/when/what-version trail.
        expect(o.source.gameVersion, `${o.id}: ea_capture needs gameVersion`).toBeTruthy()
        expect(o.source.platform, `${o.id}: ea_capture needs platform`).toBeTruthy()
        expect(o.source.capturedAt, `${o.id}: ea_capture needs capturedAt`).toBeTruthy()
        expect(o.source.screenshot, `${o.id}: ea_capture needs a screenshot`).toBeTruthy()
      }
      if (o.evidence === "ea_official") expect(o.source.url, `${o.id}: ea_official needs a url`).toBeTruthy()
    }
  })
  it("community-sourced observations are never labelled as EA evidence", () => {
    for (const { o } of all) {
      if (/community|wiki|forum|reddit|fandom/i.test(o.source.description)) expect(["community", "none"], o.id).toContain(o.evidence)
    }
  })
})
