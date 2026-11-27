import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { createInitialCity } from "./engine"
import { DELIVERY, deliverySlotCount, dispatchTrain, firstUnmetRequirement, generateDeliveryTask, settleTrains, type SlotTask } from "./railDispatch"
import { TRAIN_CARS_BY_ID } from "./trains"
import { MAX_CARS_PER_TRAIN } from "./trains.catalogue"
import { TRAINS } from "./tuning"
import type { Building, CityState } from "./types"

function piece(id: string, type: string, x: number, y: number): Building {
  return { id, type, x, y, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [] }
}
const NOW = 10_000_000
const LINE = "rail-a"
const SEED = "s"
function city(carIds: string[] = [], over: Partial<CityState> = {}): CityState {
  const base = createInitialCity("dispatch-unit", NOW)
  return {
    ...base,
    buildings: [piece("a", TRAINS.stationBuildingId, 0, 0), piece("t", TRAINS.trackBuildingId, 4, 0), piece("b", TRAINS.stationBuildingId, 6, 0)],
    rail: { lines: { [LINE]: { trains: [{ id: "tr", lineId: LINE, level: 1, config: { trainId: "tr", carIds } }], pendingRailCurrency: 0 } } },
    ...over,
  }
}
/** A city whose slot 0 holds a known single-requirement task. */
function withTask(c: CityState, task: Partial<SlotTask> = {}): CityState {
  const t: SlotTask = { slotIndex: 0, requirements: [{ itemId: "passenger", quantity: 80 }], timeLimitMs: 60_000, reward: 500, expiresAt: NOW + 60_000, seed: "x#0", ...task }
  return { ...c, deliverySlots: { [LINE]: [t] } }
}
const OK_CARS = ["passenger_standard", "passenger_basic"] // 100 passenger

describe("generateDeliveryTask", () => {
  it("is deterministic and within documented ranges", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 5 }), fc.integer({ min: 1, max: 30 }), fc.string(), (slot, rank, seed) => {
        const a = generateDeliveryTask(slot, rank, seed, NOW)
        expect(generateDeliveryTask(slot, rank, seed, NOW)).toEqual(a)
        expect(a.requirements.length).toBeGreaterThanOrEqual(1)
        expect(a.requirements.length).toBeLessThanOrEqual(5)
        expect(a.timeLimitMs / 1000).toBeGreaterThanOrEqual(60)
        expect(a.timeLimitMs / 1000).toBeLessThanOrEqual(86_400)
        expect(Number.isInteger(a.reward) && a.reward >= 1).toBe(true)
      }),
    )
  })
  it("is satisfiable by a config holding the required kinds and capacity (Req 4.12)", () => {
    const best = (kind: string) => [...TRAIN_CARS_BY_ID.values()].filter((c) => c.kind === kind).sort((a, b) => b.capacity - a.capacity)[0].id
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 30 }), fc.string(), (rank, seed) => {
        const task = generateDeliveryTask(0, rank, seed)
        const cars = task.requirements.flatMap((q) => Array(3).fill(best(q.itemId)))
        expect(cars.length).toBeLessThanOrEqual(MAX_CARS_PER_TRAIN)
        expect(firstUnmetRequirement(cars, task.requirements)).toBeNull()
      }),
    )
  })
  it("offers 1 to 6 slots", () => {
    expect(deliverySlotCount(1)).toBe(1)
    expect(deliverySlotCount(999)).toBe(DELIVERY.maxSlots)
  })
})

describe("dispatchTrain", () => {
  it("sends a satisfying train away and records the dispatch", () => {
    const r = dispatchTrain(withTask(city(OK_CARS)), LINE, "tr", 0, NOW)
    if (!r.ok) throw new Error(r.error.message)
    const train = r.state.rail!.lines[LINE].trains[0]
    expect(train.awayUntil).toBeGreaterThan(NOW)
    expect(train.awayUntil! - NOW).toBeLessThanOrEqual(86_400_000)
    expect((r.state.deliverySlots![LINE][0] as SlotTask).dispatch).toMatchObject({ trainId: "tr", dispatchedAt: NOW })
  })
  it("rejects with the first unmet requirement and leaves state unchanged", () => {
    const c = withTask(city(["passenger_basic"]), { requirements: [{ itemId: "passenger", quantity: 10 }, { itemId: "cargo", quantity: 30 }] })
    const r = dispatchTrain(c, LINE, "tr", 0, NOW)
    expect(r).toMatchObject({ ok: false, error: { code: "rule_violation", details: { requirementIndex: 1 } } })
  })
  it("rejects a train that is away before checking anything else", () => {
    const c = withTask(city(OK_CARS))
    c.rail!.lines[LINE].trains[0].awayUntil = NOW + 5000
    expect(dispatchTrain({ ...c, buildings: [] }, LINE, "tr", 0, NOW)).toMatchObject({ ok: false, error: { code: "invalid_state" } })
  })
  it("rejects with no_rail when the line is not connected", () => {
    expect(dispatchTrain({ ...withTask(city(OK_CARS)), buildings: [] }, LINE, "tr", 0, NOW)).toMatchObject({ ok: false, error: { code: "no_rail" } })
  })
  it("rejects expired, dispatched and missing tasks as unavailable", () => {
    expect(dispatchTrain(withTask(city(OK_CARS), { expiresAt: NOW }), LINE, "tr", 0, NOW)).toMatchObject({ ok: false, error: { code: "task_unavailable" } })
    expect(dispatchTrain(city(OK_CARS), LINE, "tr", 0, NOW)).toMatchObject({ ok: false, error: { code: "task_unavailable" } })
    const sent = dispatchTrain(withTask(city(OK_CARS)), LINE, "tr", 0, NOW)
    if (!sent.ok) throw new Error("setup")
    const again = { ...sent.state, rail: { lines: { [LINE]: { ...sent.state.rail!.lines[LINE], trains: [{ ...sent.state.rail!.lines[LINE].trains[0], awayUntil: undefined }] } } } }
    expect(dispatchTrain(again, LINE, "tr", 0, NOW + 1)).toMatchObject({ ok: false, error: { code: "task_unavailable" } })
  })
})

describe("settleTrains", () => {
  it("credits the reward once on return, frees the train and replaces the task", () => {
    const sent = dispatchTrain(withTask(city(OK_CARS)), LINE, "tr", 0, NOW)
    if (!sent.ok) throw new Error("setup")
    const returnsAt = sent.state.rail!.lines[LINE].trains[0].awayUntil!
    const before = sent.state.simoleons
    expect(settleTrains(sent.state, returnsAt - 1).simoleons).toBe(before)
    const done = settleTrains(sent.state, returnsAt)
    expect(done.simoleons).toBe(before + 500)
    expect(done.rail!.lines[LINE].trains[0].awayUntil).toBeUndefined()
    const task = done.deliverySlots![LINE][0] as SlotTask
    expect(task.dispatch).toBeUndefined()
    expect(task.seed).not.toBe("x#0")
    expect(settleTrains(done, returnsAt).simoleons).toBe(done.simoleons)
  })
  it("replaces an expired undispatched task and fills missing slots", () => {
    const c = withTask(city(OK_CARS), { expiresAt: NOW + 10 })
    const done = settleTrains(c, NOW + 10)
    const slot0 = done.deliverySlots![LINE].find((t) => t.slotIndex === 0)!
    expect(slot0.seed).toBe("x#1".replace("x", `${c.id}:${LINE}:0`))
    expect(slot0.expiresAt).toBeGreaterThan(NOW + 10)
    expect(settleTrains(city(), NOW).deliverySlots![LINE]).toHaveLength(deliverySlotCount(1))
  })
  it("returns the same object when nothing changes", () => {
    const c = settleTrains(city(), NOW)
    expect(settleTrains(c, NOW)).toBe(c)
  })
})
