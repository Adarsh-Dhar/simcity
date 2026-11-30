// Task 11.7: unit tests for the audit-remediation migration steps and their wiring in runMigrationChain.
// **Validates: Requirements 2.7, 2.8, 5.5, 7.6, 11.4, 14.4**
import { describe, expect, it } from "vitest"
import { runMigrationChain } from "../../accounts"
import {
  migrateManualProduction,
  migrateOmegaResearch,
  migrateTimeOfDay,
  nearestPresetHour,
  OLD_MAYORS_PASS_THRESHOLDS,
  PASS_POINT_COLUMN_MAX,
  PASS_POINT_SCALE,
  passTierAt,
  PREVIOUS_OMEGA_II_RESEARCH_SECONDS,
  scalePassPoints,
  scaleWeeklyPassPoints,
} from "../auditMigration"
import { MAYORS_PASS_THRESHOLDS } from "../config"
import { PASS_WEEKLY_POINT_CAP } from "../mayorsPass.catalogue"
import { createInitialCity } from "../engine"
import { OMEGA_RESEARCH_RECIPES } from "../omega.catalogue"
import { PRESET_HOURS } from "../lighting"
import { RETIRED_REGION_MAP } from "../regions.catalogue"
import type { CityState, OmegaSlot } from "../types"

const NOW = 5000
const OLD_MS = PREVIOUS_OMEGA_II_RESEARCH_SECONDS * 1000
const NEW_MS = OMEGA_RESEARCH_RECIPES.omega_material_2.durationSeconds * 1000
// Research slot outputs are random named items now; any named id works for the fixture.
const OUT2 = "jet_pack"

function slot(id: string, over: Partial<OmegaSlot> = {}): OmegaSlot {
  return { id, buildingId: "rc1", kind: "research", index: 0, outputId: OUT2, startedAt: 1000, endsAt: 1000 + OLD_MS, ...over }
}
function withSlots(slots: OmegaSlot[], extra: Record<string, unknown> = {}): CityState {
  return {
    ...createInitialCity("c", 1000),
    simoleons: 123,
    omega: { slots, neoSimoleons: 7, stock: { x: 99 } },
    ...extra,
  } as unknown as CityState
}
function withTimes(times: Record<string, number>, extra: Record<string, unknown> = {}): CityState {
  return { ...createInitialCity("c", 1000), regionTimeSettings: times, ...extra } as unknown as CityState
}

describe("migrateOmegaResearch", () => {
  it("re-times only 4 h OMEGA II research slots and keeps every other field", () => {
    const old = slot("a", { blocked: true, index: 2 })
    const fresh = slot("b", { startedAt: 2000, endsAt: 2000 + NEW_MS })
    // A research slot whose stored duration is not the old 4 h value is left alone.
    const otherOutput = slot("c", { outputId: "omega_item_1", endsAt: 1000 + 3_600_000 })
    const lab = slot("d", { kind: "lab" })
    const city = withSlots([old, fresh, otherOutput, lab])
    const r = migrateOmegaResearch(city, NOW)
    const slots = r.city.omega!.slots!
    expect(slots[0]).toEqual({ ...old, endsAt: old.startedAt + NEW_MS })
    expect(slots[1]).toBe(fresh)
    expect(slots[2]).toBe(otherOutput)
    expect(slots[3]).toBe(lab)
    expect(r.city.omegaResearchMigratedAt).toBe(NOW)
    expect(r.city.simoleons).toBe(123)
    expect(r.city.omega).toMatchObject({ neoSimoleons: 7, stock: { x: 99 } })
    expect(r.entries).toEqual([
      { slotId: "a", buildingId: "rc1", outcome: "converted", previousEndsAt: old.endsAt, newEndsAt: old.startedAt + NEW_MS },
    ])
  })

  it("is idempotent through its marker", () => {
    const first = migrateOmegaResearch(withSlots([slot("a")]), NOW)
    const second = migrateOmegaResearch(first.city, NOW + 1)
    expect(second.city).toBe(first.city)
    expect(second.entries).toEqual([])
    // a marked city is skipped even if a 4 h slot appears later
    const marked = withSlots([slot("a")], { omegaResearchMigratedAt: 1 })
    expect(migrateOmegaResearch(marked, NOW).city).toBe(marked)
  })

  it("returns the same city and sets no marker when there is nothing to convert", () => {
    for (const city of [
      createInitialCity("c", 1000),
      withSlots([]),
      withSlots([slot("b", { endsAt: 1000 + NEW_MS })]),
    ]) {
      const r = migrateOmegaResearch(city, NOW)
      expect(r.city).toBe(city)
      expect(r.entries).toEqual([])
      expect(r.city.omegaResearchMigratedAt).toBeUndefined()
    }
  })

  it("leaves a slot with non-finite times as it was, reports it failed, and still converts the rest", () => {
    const bad = slot("bad", { endsAt: Number.NaN })
    const bad2 = slot("bad2", { startedAt: Number.POSITIVE_INFINITY })
    const good = slot("good")
    const r = migrateOmegaResearch(withSlots([bad, good, bad2]), NOW)
    const slots = r.city.omega!.slots!
    expect(slots[0]).toBe(bad)
    expect(slots[2]).toBe(bad2)
    expect(slots[1].endsAt).toBe(good.startedAt + NEW_MS)
    expect(r.entries.map((e) => [e.slotId, e.outcome])).toEqual([["bad", "failed"], ["good", "converted"], ["bad2", "failed"]])
    expect(r.entries[0].reason).toBeTruthy()
    expect(r.city.omegaResearchMigratedAt).toBe(NOW)
  })

  it("leaves the city unmarked when every slot fails", () => {
    const city = withSlots([slot("bad", { endsAt: Number.NaN })])
    const r = migrateOmegaResearch(city, NOW)
    expect(r.city).toBe(city)
    expect(r.entries.map((e) => e.outcome)).toEqual(["failed"])
  })

  it("does not mutate its input", () => {
    const city = withSlots([slot("a")])
    const snapshot = JSON.stringify(city)
    migrateOmegaResearch(city, NOW)
    expect(JSON.stringify(city)).toBe(snapshot)
  })
})

describe("migrateManualProduction", () => {
  const autoBuilding = { id: "b1", type: "brickworks", x: 1, y: 1, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: false, jobs: [], autoRun: true }
  const manualBuilding = { ...autoBuilding, id: "b2", autoRun: false }
  const plainBuilding = { id: "b3", type: "brickworks", x: 2, y: 2, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: false, jobs: [] }

  it("switches autoRun recipe buildings to manual and sets the marker", () => {
    const city = { ...createInitialCity("c", 1000), buildings: [autoBuilding, manualBuilding, plainBuilding] } as unknown as CityState
    delete city.manualProductionMigratedAt
    const r = migrateManualProduction(city, NOW)
    expect(r.city.buildings.map((b) => b.autoRun)).toEqual([false, false, undefined])
    expect(r.city.manualProductionMigratedAt).toBe(NOW)
    expect(r.entries).toEqual([{ buildingId: "b1", buildingType: "brickworks" }])
  })

  it("sets the marker even when no building needs switching, so a later auto-run choice survives", () => {
    const city = { ...createInitialCity("c", 1000) }
    delete city.manualProductionMigratedAt
    const r = migrateManualProduction(city, NOW)
    expect(r.city.manualProductionMigratedAt).toBe(NOW)
    expect(r.entries).toEqual([])
    const second = migrateManualProduction(r.city, NOW + 1)
    expect(second.city).toBe(r.city)
    const optedIn = { ...r.city, buildings: [autoBuilding] } as unknown as CityState
    expect(migrateManualProduction(optedIn, NOW + 2).city.buildings[0].autoRun).toBe(true)
  })

  it("is a no-op once the marker is set", () => {
    const city = { ...createInitialCity("c", 1000), buildings: [autoBuilding], manualProductionMigratedAt: 1 } as unknown as CityState
    const r = migrateManualProduction(city, NOW)
    expect(r.city).toBe(city)
    expect(r.entries).toEqual([])
  })

  it("marks brand-new cities as already migrated so a deliberate auto-run choice survives", () => {
    const city = createInitialCity("c", 1000)
    expect(city.manualProductionMigratedAt).toBe(1000)
    const optedIn = { ...city, buildings: [autoBuilding] } as unknown as CityState
    const r = migrateManualProduction(optedIn, NOW)
    expect(r.city.buildings[0].autoRun).toBe(true)
    expect(r.entries).toEqual([])
  })
})

describe("nearestPresetHour", () => {
  it("returns the closest preset and falls back to noon for NaN", () => {
    expect(nearestPresetHour(7)).toBe(PRESET_HOURS.sunrise)
    expect(nearestPresetHour(11)).toBe(PRESET_HOURS.noon)
    expect(nearestPresetHour(17)).toBe(PRESET_HOURS.sunset)
    expect(nearestPresetHour(-5)).toBe(PRESET_HOURS.midnight)
    expect(nearestPresetHour(Number.NaN)).toBe(PRESET_HOURS.noon)
  })
})

describe("migrateTimeOfDay", () => {
  it("clamps only invalid settings and leaves valid ones, including bounds, unchanged", () => {
    const city = withTimes({ a: 0, b: 23.99, c: 13.5, d: 24, e: -3, f: Number.NaN, g: Number.POSITIVE_INFINITY })
    const r = migrateTimeOfDay(city, NOW)
    const t = r.city.regionTimeSettings!
    expect([t.a, t.b, t.c]).toEqual([0, 23.99, 13.5])
    for (const id of ["d", "e", "f", "g"]) expect(Object.values(PRESET_HOURS)).toContain(t[id])
    expect(t.e).toBe(PRESET_HOURS.midnight)
    expect(t.f).toBe(PRESET_HOURS.noon)
    expect(r.city.timeOfDayMigratedAt).toBe(NOW)
    expect(r.entries.map((e) => e.regionId).sort()).toEqual(["d", "e", "f", "g"])
    expect(r.entries.find((e) => e.regionId === "e")).toEqual({ regionId: "e", previousHour: -3, newHour: PRESET_HOURS.midnight })
    expect(r.entries.find((e) => e.regionId === "f")?.previousHour).toBeNull()
  })

  it("is idempotent and a no-op when all settings are valid or absent", () => {
    const first = migrateTimeOfDay(withTimes({ a: -1 }), NOW)
    const second = migrateTimeOfDay(first.city, NOW + 1)
    expect(second.city).toBe(first.city)
    expect(second.entries).toEqual([])
    for (const city of [withTimes({ a: 5, b: 20 }), createInitialCity("c", 1000), withTimes({})]) {
      const r = migrateTimeOfDay(city, NOW)
      expect(r.city).toBe(city)
      expect(r.entries).toEqual([])
      expect(r.city.timeOfDayMigratedAt).toBeUndefined()
    }
  })

  it("does not touch other state", () => {
    const city = withTimes({ a: 99 }, { simoleons: 55 })
    const snapshot = JSON.stringify(city)
    const r = migrateTimeOfDay(city, NOW)
    expect(JSON.stringify(city)).toBe(snapshot)
    expect({ ...r.city, regionTimeSettings: undefined, timeOfDayMigratedAt: undefined }).toEqual({
      ...city,
      regionTimeSettings: undefined,
      timeOfDayMigratedAt: undefined,
    })
  })
})

describe("runMigrationChain wiring for audit steps", () => {
  const retired = Object.entries(RETIRED_REGION_MAP).find(([, v]) => v !== null)

  it("runs both steps, logs them in order after the earlier steps, and sets both markers", () => {
    const city = withSlots([slot("a")], { regionTimeSettings: { r: 50 }, neoCredits: 10 })
    const r = runMigrationChain(city, { now: NOW })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const steps = r.log.map((e) => e.step)
    expect(steps).toContain("omega_research")
    expect(steps).toContain("time_of_day")
    expect(steps.indexOf("future_district")).toBeLessThan(steps.indexOf("omega_research"))
    expect(steps.indexOf("omega_research")).toBeLessThan(steps.indexOf("time_of_day"))
    expect(r.log.find((e) => e.step === "omega_research")?.detail).toMatchObject({ slotId: "a", outcome: "converted" })
    expect(r.log.find((e) => e.step === "time_of_day")?.detail).toMatchObject({ regionId: "r", previousHour: 50 })
    expect(r.city.omegaResearchMigratedAt).toBe(NOW)
    expect(r.city.timeOfDayMigratedAt).toBe(NOW)
    expect(r.city.omega?.slots?.[0].endsAt).toBe(1000 + NEW_MS)
  })

  it("logs a failed slot without failing the chain or marking a step that converted nothing", () => {
    const r = runMigrationChain(withSlots([slot("bad", { endsAt: Number.NaN })]), { now: NOW })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.log.filter((e) => e.step === "omega_research").map((e) => e.detail)).toMatchObject([{ slotId: "bad", outcome: "failed" }])
    expect(r.city.omegaResearchMigratedAt).toBeUndefined()
    expect(r.city.omega?.slots?.[0].endsAt).toBeNaN()
  })

  it("is a no-op on a second run and leaves untargeted state alone", () => {
    const city = withSlots([slot("a")], { regionTimeSettings: { r: -2 } })
    const first = runMigrationChain(city, { now: NOW })
    if (!first.ok) throw new Error("expected ok")
    const second = runMigrationChain(first.city, { now: NOW + 100 })
    expect(second.ok && second.city).toBe(first.city)
    expect(second.ok && second.log).toEqual([])
    expect(first.city.simoleons).toBe(123)
    expect((first.city.omega as { stock?: unknown } | undefined)?.stock).toEqual({ x: 99 })
  })

  it.skipIf(!retired)("remaps a retired region id before clamping time settings, keeping the stored hour", () => {
    const [oldId, newId] = retired as [string, string]
    const r = runMigrationChain(withTimes({ [oldId]: 6, other: 77 }), { now: NOW })
    if (!r.ok) throw new Error("expected ok")
    expect(r.log.map((e) => e.step).slice(0, 1)).toEqual(["region"])
    expect(r.city.regionTimeSettings).toMatchObject({ [newId]: 6 })
    expect(r.city.regionTimeSettings?.[oldId]).toBeUndefined()
    expect(r.city.regionMigratedAt).toBe(NOW)
    expect(Object.values(PRESET_HOURS)).toContain(r.city.regionTimeSettings?.other)
  })
})

describe("Mayor's Pass point rescale (task 15.2)", () => {
  const oldThr = OLD_MAYORS_PASS_THRESHOLDS
  it("keeps the old tier count and thresholds the tier-1 to 30 numbering relies on", () => {
    expect(oldThr).toHaveLength(30)
    expect(MAYORS_PASS_THRESHOLDS.length).toBeGreaterThanOrEqual(oldThr.length)
  })
  it("scales by 2,000 and never lowers the tier reached, for every old tier boundary", () => {
    for (let tier = 1; tier <= oldThr.length; tier++) {
      for (const old of [oldThr[tier - 1], oldThr[tier - 1] + 1, (oldThr[tier] ?? oldThr[tier - 1] + 50) - 1]) {
        const next = scalePassPoints(old, MAYORS_PASS_THRESHOLDS)
        expect(next).toBeGreaterThanOrEqual(old * PASS_POINT_SCALE)
        expect(passTierAt(next, MAYORS_PASS_THRESHOLDS)).toBeGreaterThanOrEqual(tier)
      }
    }
  })
  it("applies the floor when scaling alone would drop a tier", () => {
    const high = [10_000_000, ...MAYORS_PASS_THRESHOLDS.slice(1)]
    expect(scalePassPoints(100, high)).toBe(10_000_000)
    expect(scalePassPoints(99, high)).toBe(99 * PASS_POINT_SCALE)
  })
  it("handles zero, invalid and oversized values", () => {
    expect(scalePassPoints(0, MAYORS_PASS_THRESHOLDS)).toBe(0)
    expect(scalePassPoints(Number.NaN, MAYORS_PASS_THRESHOLDS)).toBe(0)
    expect(scalePassPoints(-5, MAYORS_PASS_THRESHOLDS)).toBe(0)
    expect(scalePassPoints(2_000_000_000, MAYORS_PASS_THRESHOLDS)).toBe(PASS_POINT_COLUMN_MAX)
    expect(scaleWeeklyPassPoints(500, PASS_WEEKLY_POINT_CAP)).toBe(PASS_WEEKLY_POINT_CAP)
    expect(scaleWeeklyPassPoints(3, PASS_WEEKLY_POINT_CAP)).toBe(6_000)
    expect(scaleWeeklyPassPoints(900, PASS_WEEKLY_POINT_CAP)).toBe(PASS_WEEKLY_POINT_CAP)
  })
  it("leaves the city untouched: runMigrationChain has no Pass step and logs nothing for a fresh city", () => {
    const city = createInitialCity("c", 1000)
    const r = runMigrationChain(city, { now: NOW })
    expect(r.ok && r.log).toEqual([])
  })
})
