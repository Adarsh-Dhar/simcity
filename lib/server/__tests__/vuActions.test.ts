import { describe, expect, it } from "vitest"
import { engineCallFor, CityActionSchema } from "../cityActions"
import { createInitialCity } from "../../game/engine"
import { VU_TOWER } from "../../game/tuning"
import { vuUpgradeCost } from "../../game/vu"
import { DISASTER_CATALOGUE } from "../../game/vu.catalogue"
import type { Building, CityState, SpecialItemId } from "../../game/types"

const base = { cityVersion: 0, idempotencyKey: "key-12345678" }
const NOW = 5_000_000
const TYPE = DISASTER_CATALOGUE[0].id

function city(level = 1, points = 0): CityState {
  const c = createInitialCity("vu-actions", NOW)
  const items: Partial<Record<SpecialItemId, number>> = { ...c.specialItems }
  for (const spec of DISASTER_CATALOGUE) {
    for (const [id, qty] of Object.entries(spec.requiredItems)) items[id as SpecialItemId] = Math.min(99, (items[id as SpecialItemId] ?? 0) + (qty ?? 0) * 2)
  }
  const tower: Building = {
    id: "vu", type: VU_TOWER.buildingId, x: 20, y: 20, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [],
  }
  return { ...c, buildings: [tower], vu: { level, points }, specialItems: items as CityState["specialItems"] }
}
function run(raw: unknown, c: CityState) {
  const parsed = CityActionSchema.parse(raw)
  return engineCallFor(parsed)(c, NOW, parsed.idempotencyKey, new Set())
}

describe("Vu action schemas", () => {
  it("parses launchVuDisaster and upgradeVuTower", () => {
    expect(CityActionSchema.safeParse({ ...base, kind: "launchVuDisaster", payload: { disasterType: TYPE, x: 1, y: 2 } }).success).toBe(true)
    expect(CityActionSchema.safeParse({ ...base, kind: "upgradeVuTower" }).success).toBe(true)
  })
  it("rejects unknown disaster, missing coords, and extra fields", () => {
    expect(CityActionSchema.safeParse({ ...base, kind: "launchVuDisaster", payload: { disasterType: "nope", x: 1, y: 2 } }).success).toBe(false)
    expect(CityActionSchema.safeParse({ ...base, kind: "launchVuDisaster", payload: { disasterType: TYPE, x: 1 } }).success).toBe(false)
    expect(CityActionSchema.safeParse({ ...base, kind: "upgradeVuTower", payload: { points: 99 } }).success).toBe(false)
  })
})

describe("Vu action dispatch", () => {
  it("dispatches launchVuDisaster", () => {
    const r = run({ ...base, kind: "launchVuDisaster", payload: { disasterType: TYPE, x: 1, y: 1 } }, city())
    expect(r.ok && r.state.vu?.lastLaunchAt).toBe(NOW)
  })
  it("dispatches upgradeVuTower", () => {
    const r = run({ ...base, kind: "upgradeVuTower" }, city(1, vuUpgradeCost(1)!))
    expect(r.ok && r.state.vu).toMatchObject({ level: 2, points: 0 })
  })
  it("a repeated idempotency key does not apply twice", () => {
    const launch = { ...base, kind: "launchVuDisaster", payload: { disasterType: TYPE, x: 1, y: 1 } }
    const l1 = run(launch, city())
    expect(l1.ok).toBe(true)
    if (!l1.ok) return
    const l2 = run(launch, l1.state)
    expect(l2.ok && l2.state).toEqual(l1.state)

    const up = { ...base, idempotencyKey: "key-upgrade1", kind: "upgradeVuTower" }
    const u1 = run(up, city(1, vuUpgradeCost(1)! * 10))
    expect(u1.ok).toBe(true)
    if (!u1.ok) return
    const u2 = run(up, u1.state)
    expect(u2.ok && u2.state.vu).toEqual(u1.state.vu)
  })
})
