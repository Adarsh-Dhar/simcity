import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { createInitialCity } from "./engine"
import { dispatchTrain, type SlotTask } from "./railDispatch"
import { TRAINS } from "./tuning"
import type { Building, CityState } from "./types"

const NOW = 10_000_000
const LINE = "rail-a"
const OK_CARS = ["passenger_standard", "passenger_basic"] // 100 passenger capacity

const piece = (id: string, type: string, x: number, y: number): Building => ({
  id,
  type,
  x,
  y,
  rotation: 0,
  level: 1,
  status: "active",
  endsAt: null,
  buffer: 0,
  connected: true,
  jobs: [],
})

function baseCity(over: { awayUntil?: number; task?: Partial<SlotTask> | null; noRail?: boolean; simoleons: number; population: number }): CityState {
  const base = createInitialCity("trains-reject", NOW)
  const task: SlotTask | null =
    over.task === null
      ? null
      : { slotIndex: 0, requirements: [{ itemId: "passenger", quantity: 80 }], timeLimitMs: 60_000, reward: 500, expiresAt: NOW + 60_000, seed: "x#0", ...over.task }
  return {
    ...base,
    simoleons: over.simoleons,
    population: over.population,
    buildings: over.noRail
      ? []
      : [piece("a", TRAINS.stationBuildingId, 0, 0), piece("t", TRAINS.trackBuildingId, 4, 0), piece("b", TRAINS.stationBuildingId, 6, 0)],
    rail: {
      lines: {
        [LINE]: {
          trains: [{ id: "tr", lineId: LINE, level: 1, config: { trainId: "tr", carIds: OK_CARS }, awayUntil: over.awayUntil }],
          pendingRailCurrency: 0,
        },
      },
    },
    deliverySlots: task ? { [LINE]: [task] } : {},
  }
}

// Feature: buildit-mechanics-parity-rebuild, Property 4: Rejected requests leave the entire city state unchanged
// **Validates: Requirements 4.7, 4.8, 4.9**
describe("Property 4: rejected dispatch leaves city state unchanged", () => {
  const econ = { simoleons: fc.integer({ min: 0, max: 1_000_000 }), population: fc.integer({ min: 0, max: 10_000 }) }

  function expectRejected(city: CityState, code: string, slot: number, now: number, key?: string) {
    const before = structuredClone(city)
    const r = dispatchTrain(city, LINE, "tr", slot, now, key)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error.code).toBe(code)
    expect(city).toEqual(before)
  }

  it("rejects dispatch of a Train that is away", () => {
    fc.assert(
      fc.property(fc.record(econ), fc.integer({ min: 1, max: 86_400_000 }), fc.option(fc.string({ minLength: 1 }), { nil: undefined }), (e, away, key) => {
        expectRejected(baseCity({ ...e, awayUntil: NOW + away }), "invalid_state", 0, NOW, key)
      }),
      { numRuns: 100 },
    )
  })

  it("rejects an expired, missing or already-dispatched task", () => {
    fc.assert(
      fc.property(
        fc.record(econ),
        fc.integer({ min: 0, max: 1_000_000 }),
        fc.constantFrom("expired", "missing", "wrong_slot", "dispatched"),
        (e, past, kind) => {
          const now = NOW + past
          let city: CityState
          if (kind === "expired") city = baseCity({ ...e, task: { expiresAt: now - past } })
          else if (kind === "missing") city = baseCity({ ...e, task: null })
          else if (kind === "wrong_slot") city = baseCity({ ...e })
          else city = baseCity({ ...e, task: { dispatch: { trainId: "other", dispatchedAt: now, returnsAt: now + 1000 } } })
          expectRejected(city, "task_unavailable", kind === "wrong_slot" ? 3 : 0, now)
        },
      ),
      { numRuns: 100 },
    )
  })

  it("rejects dispatch when no Rail_Line is connected", () => {
    fc.assert(
      fc.property(fc.record(econ), (e) => {
        expectRejected(baseCity({ ...e, noRail: true }), "no_rail", 0, NOW)
      }),
      { numRuns: 100 },
    )
  })
})
