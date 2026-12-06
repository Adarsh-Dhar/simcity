import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import {
  RESIDENTIAL_DEFINITIONS,
  RESIDENTIAL_DEFINITION_IDS,
  RESIDENTIAL_DEMAND_PROFILES,
  RESIDENTIAL_ROSTER_RECONCILIATION,
  residentialServiceDemandUnits,
} from "../lib/game/residential.catalogue"
import type { GameDataProvenance } from "../lib/game/dataProvenance"

// Regression: the runtime residential demand profiles and the generated
// data/buildit/residential.json provenance registry must agree. A profile the
// runtime calls community_reference must not be recorded as
// approximation/unverified (and vice versa). Covers all 16 definitions and
// all 82 per-stage demand values.

interface ResidentialJson {
  $provenance: Record<string, GameDataProvenance>
  residentialDefinitions: Record<string, { stages: unknown[] }>
  demandProfiles: Record<string, { source: string; demandByStage: (number | null)[] }>
  rosterReconciliation: { externalLabel: string; status: string }[]
}

const json = JSON.parse(readFileSync(join(process.cwd(), "data/buildit/residential.json"), "utf8")) as ResidentialJson

const EXPECTED_SOURCE_TYPE: Record<string, GameDataProvenance["sourceType"]> = {
  community_reference: "community_reference",
  ea_official: "official",
  ea_capture: "in_game_capture",
  estimate: "approximation",
  unsourced: "approximation",
}

describe("residential demand provenance consistency", () => {
  it("covers all 16 definitions and all 82 per-stage demand values", () => {
    expect(RESIDENTIAL_DEFINITION_IDS).toHaveLength(16)
    let total = 0
    for (const id of RESIDENTIAL_DEFINITION_IDS) {
      const d = RESIDENTIAL_DEFINITIONS[id]
      const p = RESIDENTIAL_DEMAND_PROFILES[id]
      expect(p, `${id} demand profile`).toBeDefined()
      expect(p.demandByStage).toHaveLength(d.stages.length)
      total += p.demandByStage.length
    }
    expect(total).toBe(82)
  })

  it("every definition's generated provenance matches its runtime source class", () => {
    for (const id of RESIDENTIAL_DEFINITION_IDS) {
      const profile = RESIDENTIAL_DEMAND_PROFILES[id]
      const prov = json.$provenance[`RESIDENTIAL_DEMAND_PROFILES.${id}`]
      expect(prov, `${id} provenance record`).toBeDefined()
      expect(prov!.sourceType, `${id}: runtime source ${profile.source} vs provenance ${prov!.sourceType}`).toBe(EXPECTED_SOURCE_TYPE[profile.source])
      // Chart-backed community_reference values must carry real evidence
      // (URL + date); unsourced approximations must stay unverified.
      if (profile.source === "community_reference") {
        expect(prov!.confidence, `${id}`).not.toBe("unverified")
        expect(prov!.sourceUrl, `${id}`).toBeTruthy()
      } else {
        expect(prov!.confidence, `${id}`).toBe("unverified")
      }
      // The JSON snapshot carries the same source class as the runtime.
      expect(json.demandProfiles[id]?.source, `${id} json demandProfiles source`).toBe(profile.source)
    }
  })

  it("cozy_homes is unsourced end-to-end (the chart does not publish it)", () => {
    expect(RESIDENTIAL_DEMAND_PROFILES["cozy_homes"].source).toBe("unsourced")
    expect(json.$provenance["RESIDENTIAL_DEMAND_PROFILES.cozy_homes"].sourceType).toBe("approximation")
    // The approximation still resolves to a number so gameplay is unaffected.
    expect(residentialServiceDemandUnits("cozy_homes", 3)).toBe(30)
  })

  it("the roster reconciliation record ships in the JSON snapshot", () => {
    expect(json.rosterReconciliation.map((r) => r.externalLabel)).toEqual(
      RESIDENTIAL_ROSTER_RECONCILIATION.map((r) => r.externalLabel),
    )
    // Greek Homes / Cycladic must stay an unverified candidate, never confirmed.
    for (const r of RESIDENTIAL_ROSTER_RECONCILIATION) {
      if (r.externalLabel === "Greek Homes" || r.externalLabel === "Cycladic") {
        expect(r.status).toBe("unverified_candidate")
        expect(r.runtimeDefinitionExists).toBe(false)
      }
    }
  })
})
