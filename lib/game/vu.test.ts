import { describe, expect, it } from "vitest"
import { createInitialCity } from "./engine"
import { VU_TOWER } from "./tuning"
import { launchVuDisaster, upgradeVuTower, vuUpgradeCost, type VuDisasterType } from "./vu"
import type { Building, CityState, SpecialItemId } from "./types"

const NOW = 5_000_000
const TYPES = Object.keys(VU_TOWER.disasters) as VuDisasterType[]
const mk = (id: string, type: string, x: number, y: number): Building => ({
  id, type, x, y, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [],
})

function cityWith(opts: { tower?: boolean; level?: number; points?: number } = {}): CityState {
  const base = createInitialCity("vu-unit", NOW)
  const items: Partial<Record<SpecialItemId, number>> = { ...base.specialItems }
  for (const spec of Object.values(VU_TOWER.disasters)) {
    for (const [id, qty] of Object.entries(spec.items)) items[id as SpecialItemId] = (items[id as SpecialItemId] ?? 0) + qty * 2
  }
  return {
    ...base,
    buildings: [...(opts.tower === false ? [] : [mk("vu", VU_TOWER.buildingId, 20, 20)]), mk("h", "house", 1, 1)],
    vu: { points: opts.points ?? 0, level: opts.level ?? VU_TOWER.maxLevel },
    specialItems: items as CityState["specialItems"],
  }
}

describe("launchVuDisaster", () => {
  it("launches, sets cooldown, and awards points", () => {
    const r = launchVuDisaster(cityWith(), TYPES[0], 1, 1, NOW, "key-launch-1")
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.state.vu?.lastLaunchAt).toBe(NOW)
    expect(r.state.vu!.points).toBeGreaterThan(0)
  })

  it("never damages the tower", () => {
    const r = launchVuDisaster(cityWith(), TYPES[0], 20, 20, NOW)
    expect(r.ok && r.state.buildings.find((b) => b.id === "vu")?.damage).toBeUndefined()
  })

  it("fails without a tower", () => {
    const r = launchVuDisaster(cityWith({ tower: false }), TYPES[0], 1, 1, NOW)
    expect(!r.ok && r.error.code).toBe("invalid_state")
  })

  it("returns the same state for a repeated idempotency key", () => {
    const first = launchVuDisaster(cityWith(), TYPES[0], 1, 1, NOW, "key-launch-1")
    expect(first.ok).toBe(true)
    if (!first.ok) return
    const again = launchVuDisaster(first.state, TYPES[0], 1, 1, NOW + VU_TOWER.cooldownMs * 2, "key-launch-1")
    expect(again.ok && again.state).toEqual(first.state)
  })
})

describe("upgradeVuTower", () => {
  it("spends points and raises the level", () => {
    const cost = vuUpgradeCost(1)!
    const r = upgradeVuTower(cityWith({ level: 1, points: cost + 3 }), NOW, "key-upgrade-1")
    expect(r.ok && r.state.vu).toMatchObject({ level: 2, points: 3 })
  })

  it("fails when points are short, at max level, or without a tower", () => {
    const short = upgradeVuTower(cityWith({ level: 1, points: 0 }), NOW)
    expect(!short.ok && short.error.code).toBe("unaffordable")
    const max = upgradeVuTower(cityWith({ level: VU_TOWER.maxLevel, points: 1e9 }), NOW)
    expect(!max.ok && max.error.code).toBe("invalid_state")
    const none = upgradeVuTower(cityWith({ tower: false, level: 1, points: 1e9 }), NOW)
    expect(!none.ok && none.error.code).toBe("invalid_state")
  })

  it("applies only once for a repeated idempotency key", () => {
    const first = upgradeVuTower(cityWith({ level: 1, points: vuUpgradeCost(1)! * 10 }), NOW, "key-upgrade-1")
    expect(first.ok).toBe(true)
    if (!first.ok) return
    const again = upgradeVuTower(first.state, NOW, "key-upgrade-1")
    expect(again.ok && again.state.vu).toEqual(first.state.vu)
  })
})
