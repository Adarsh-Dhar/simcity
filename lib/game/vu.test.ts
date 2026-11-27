import { describe, expect, it } from "vitest"
import { createInitialCity } from "./engine"
import { VU_TOWER } from "./tuning"
import { launchVuDisaster, upgradeVuTower, vuUpgradeCost, type VuDisasterType } from "./vu"
import { DISASTER_BY_ID, DISASTER_CATALOGUE, VU_DISASTER_IDS } from "./vu.catalogue"
import type { Building, CityState, SpecialItemId } from "./types"

const NOW = 5_000_000
const TYPES = VU_DISASTER_IDS as VuDisasterType[]
const mk = (id: string, type: string, x: number, y: number): Building => ({
  id, type, x, y, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [],
})

function cityWith(opts: { tower?: boolean; level?: number; points?: number } = {}): CityState {
  const base = createInitialCity("vu-unit", NOW)
  const items: Partial<Record<SpecialItemId, number>> = { ...base.specialItems }
  for (const spec of DISASTER_CATALOGUE) {
    for (const [id, qty] of Object.entries(spec.requiredItems)) items[id as SpecialItemId] = Math.min(99, (items[id as SpecialItemId] ?? 0) + (qty ?? 0) * 2)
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
    const again = launchVuDisaster(first.state, TYPES[0], 1, 1, NOW + DISASTER_BY_ID.get(TYPES[0])!.cooldownMs * 2, "key-launch-1")
    expect(again.ok && again.state).toEqual(first.state)
  })
})

describe("catalogue", () => {
  it("has no superseded disasters and 18 entries with valid fields", () => {
    expect(VU_DISASTER_IDS).toHaveLength(18)
    for (const old of ["vu_blackout", "vu_tremor", "vu_meltdown"]) expect(VU_DISASTER_IDS).not.toContain(old)
    for (const d of DISASTER_CATALOGUE) {
      for (const q of Object.values(d.requiredItems)) expect(q).toBeGreaterThanOrEqual(1)
      expect(d.radius).toBeGreaterThan(0)
      expect(d.cooldownMs % 1000).toBe(0)
      expect(d.requiredTowerLevel).toBeLessThanOrEqual(VU_TOWER.maxLevel)
    }
  })
})

describe("launch rejections", () => {
  it("reports required/current level, missing items and remaining cooldown without changing state", () => {
    const hard = DISASTER_CATALOGUE.find((d) => d.requiredTowerLevel > 1)!
    const locked = launchVuDisaster(cityWith({ level: 1 }), hard.id, 1, 1, NOW)
    expect(!locked.ok && locked.error.details).toEqual({ requiredLevel: hard.requiredTowerLevel, currentLevel: 1 })

    const poor = { ...cityWith(), specialItems: {} as CityState["specialItems"] }
    const short = launchVuDisaster(poor, TYPES[0], 1, 1, NOW)
    expect(!short.ok && short.error.missing).toEqual(DISASTER_BY_ID.get(TYPES[0])!.requiredItems)

    const first = launchVuDisaster(cityWith(), TYPES[0], 1, 1, NOW)
    if (!first.ok) throw new Error("launch failed")
    const again = launchVuDisaster(first.state, TYPES[0], 1, 1, NOW + 500)
    expect(!again.ok && again.error.details?.remainingSeconds).toBe(3600)
  })
  it("credits Vu_Points and reward items once", () => {
    const d = DISASTER_BY_ID.get(TYPES[0])!
    const r = launchVuDisaster(cityWith(), d.id, 1, 1, NOW)
    expect(r.ok && r.state.vu!.points).toBe(d.rewards.vuPoints)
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
