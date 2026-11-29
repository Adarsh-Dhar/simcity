// Task 13.2: migration chain registration.
// **Validates: Requirements 2.4, 3.10, 3.11, 6.9, 6.10, 14.10**
import { describe, expect, it } from "vitest"
import { ALL_MIGRATION_STEPS, MIGRATION_CHAIN_ORDER, SAVE_VERSION, migrateCity, runMigrationChain } from "../../accounts"
import { createInitialCity } from "../engine"
import { RETIRED_REGION_MAP } from "../regions.catalogue"
import type { CityState, TrainState } from "../types"

const retiredWithTarget = Object.entries(RETIRED_REGION_MAP).find(([, v]) => v !== null)

function legacyCity(): CityState {
  const train = { id: "t1", level: 3 } as unknown as TrainState
  return {
    ...createInitialCity("c", 1000),
    satelliteTheme: retiredWithTarget?.[0],
    neoCredits: 40,
    rail: { lines: { l1: { trains: [train] } } },
  } as unknown as CityState
}

describe("runMigrationChain", () => {
  it("runs region, train, future district, then vip, and sets every marker", () => {
    const r = runMigrationChain(legacyCity(), { now: 5000, permanentVipPoints: 1000 })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const steps = r.log.map((e) => e.step)
    const order = steps.map((s) => ALL_MIGRATION_STEPS.indexOf(s))
    expect(order).toEqual([...order].sort((a, b) => a - b))
    expect(new Set(steps)).toEqual(new Set(retiredWithTarget ? MIGRATION_CHAIN_ORDER : ["train", "future_district", "vip"]))
    expect(r.city.railMigratedAt).toBe(5000)
    expect(r.city.omegaMigratedAt).toBe(5000)
    expect(r.city.vipMigratedAt).toBe(5000)
    expect(r.city.massTransit?.railTokens).toBeGreaterThan(0)
    expect(r.city.omega?.neoSimoleons).toBe(40)
  })

  it("is a no-op the second time", () => {
    const first = runMigrationChain(legacyCity(), { now: 5000, permanentVipPoints: 1000 })
    if (!first.ok) throw new Error("expected ok")
    const second = runMigrationChain(first.city, { now: 9000, permanentVipPoints: 1000 })
    expect(second.ok && second.city).toBe(first.city)
    expect(second.ok && second.log).toEqual([])
  })

  it("returns a typed failure and leaves the input untouched when a step fails", () => {
    const bad = legacyCity()
    ;(bad.rail!.lines.l1.trains[0] as { level: number }).level = Number.NaN
    const snapshot = JSON.stringify(bad)
    const r = runMigrationChain(bad, { now: 5000, permanentVipPoints: 1000 })
    expect(r).toMatchObject({ ok: false, step: "train", error: "train_migration_failed" })
    expect(JSON.stringify(bad)).toBe(snapshot)
  })

  it("migrateCity throws on a failing step so the caller keeps the original save", () => {
    const bad = legacyCity()
    ;(bad.rail!.lines.l1.trains[0] as { level: number }).level = -1
    expect(() => migrateCity({ city: bad, v: 5 })).toThrow(/train migration failed/)
  })

  it("migrateCity runs the chain for pre-v6 saves and reports the change log", () => {
    const r = migrateCity({ city: legacyCity(), v: 5 }, { now: 7000 })
    expect(r.saved.city.railMigratedAt).toBe(7000)
    expect(r.changeLog?.length).toBeGreaterThan(0)
  })

  it("migrateCity runs the chain for v6 saves so audit steps still apply exactly once", () => {
    const autoBuilding = {
      id: "b1",
      type: "brickworks",
      x: 1,
      y: 1,
      rotation: 0,
      level: 1,
      status: "active",
      endsAt: null,
      buffer: 0,
      connected: false,
      jobs: [],
      autoRun: true,
    }
    const city = { ...createInitialCity("c", 1000), buildings: [autoBuilding] } as unknown as CityState
    // A v6 save predates the marker createInitialCity now stamps for new cities.
    delete city.manualProductionMigratedAt
    const r = migrateCity({ city, v: 6 }, { now: 7000 })
    expect(r.saved.v).toBe(SAVE_VERSION)
    expect(r.saved.city.buildings[0].autoRun).toBe(false)
    expect(r.saved.city.manualProductionMigratedAt).toBe(7000)
    expect(r.changeLog?.some((e) => e.step === "manual_production")).toBe(true)
    // A second upload of the migrated save changes nothing.
    const again = migrateCity(r.saved, { now: 8000 })
    expect(again.saved.city).toEqual(r.saved.city)
    expect(again.saved.city.manualProductionMigratedAt).toBe(7000)
    expect(again.changeLog ?? []).toEqual([])
  })
})
