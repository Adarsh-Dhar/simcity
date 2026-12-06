import { describe, expect, it } from "vitest"
import { ABANDONMENT, SPECIALIZATION_CAPS, SPECIALIZATIONS } from "@/lib/game/config"
import { applyAbandonment, reconcileComplaints } from "@/lib/game/complaints"
import { specializationBonusFor } from "@/lib/game/specializations"
import { mk, zone } from "../lib/fixtures"
import { SCENARIO_BY_ID } from "../lib/registry"

const EXPECTED: Record<string, string> = {
  power: "no_power",
  water: "no_water",
  sewage: "no_sewage",
  garbage: "no_garbage",
  fire: "no_fire",
  police: "no_police",
  health: "no_health",
  education: "no_education",
}

describe("complaints", () => {
  it("a fully served zone has no complaints; each missing service yields exactly its own", () => {
    const sc = SCENARIO_BY_ID.get("complaints.trigger")!
    expect(sc.measure({ missing: "none" }).complaint_types).toBe("")
    for (const [svc, type] of Object.entries(EXPECTED)) expect(sc.measure({ missing: svc }).complaint_types, svc).toBe(type)
  })
  it("abandons only after the grace period has strictly elapsed", () => {
    const grace = ABANDONMENT.gracePeriodSeconds * 1000
    const z = reconcileComplaints(zone("z", 0, 0), ["no_power"], 0)
    expect(applyAbandonment(z, grace).abandoned).toBeFalsy()
    expect(applyAbandonment(z, grace + 1).abandoned).toBe(true)
  })
  it("an abandoned zone is restored once its complaints are resolved", () => {
    const z = reconcileComplaints(zone("z", 0, 0), ["no_power"], 0)
    const gone = applyAbandonment(z, ABANDONMENT.gracePeriodSeconds * 1000 + 1)
    expect(gone.residents).toBe(0)
    expect(reconcileComplaints(gone, [], 1).abandoned).toBeFalsy()
  })
})

describe("specialisations", () => {
  it("bonuses never exceed their caps, however many buildings are stacked", () => {
    const z = zone("z", 62, 60)
    const garden = Array.from({ length: 50 }, (_, i) => mk(`g${i}`, "spec_fountain_park", 60, 60))
    expect(specializationBonusFor(z, [z, ...garden], "happiness")).toBe(SPECIALIZATION_CAPS.happiness)
    const uni = Array.from({ length: 50 }, (_, i) => mk(`u${i}`, "spec_university", 60, 60))
    expect(specializationBonusFor(z, [z, ...uni], "taxMultiplier")).toBe(SPECIALIZATION_CAPS.taxMultiplier)
  })
  it("a bonus applies inside the radius and vanishes well outside it", () => {
    const def = SPECIALIZATIONS.parks.buildings.find((b) => b.id === "spec_fountain_park")!
    const near = zone("n", 62, 60)
    const far = zone("f", 60 + def.radius + 10, 60)
    const s = mk("s", def.id, 60, 60)
    expect(specializationBonusFor(near, [s, near], "happiness")).toBe(def.bonusValue)
    expect(specializationBonusFor(far, [s, far], "happiness")).toBe(0)
  })
  it("a suspended or unconnected specialisation building gives no bonus", () => {
    const z = zone("z", 62, 60)
    expect(specializationBonusFor(z, [mk("s", "spec_fountain_park", 60, 60, { suspended: true }), z], "happiness")).toBe(0)
    expect(specializationBonusFor(z, [mk("s", "spec_fountain_park", 60, 60, { connected: false }), z], "happiness")).toBe(0)
  })
})
