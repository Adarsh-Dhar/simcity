import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { createInitialCity } from "./engine"
import { dispatchTrain, settleTrains, type SlotTask } from "./railDispatch"
import { TRAINS } from "./tuning"
import type { Building, CityState } from "./types"

const NOW = 10_000_000
const LINE = "rail-a"
const OK_CARS = ["passenger_standard", "passenger_basic"] // 100 passenger

function piece(id: string, type: string, x: number, y: number): Building {
  return { id, type, x, y, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [] }
}
function city(task: SlotTask): CityState {
  const base = createInitialCity("replacement-prop", NOW)
  return {
    ...base,
    buildings: [piece("a", TRAINS.stationBuildingId, 0, 0), piece("t", TRAINS.trackBuildingId, 4, 0), piece("b", TRAINS.stationBuildingId, 6, 0)],
    rail: { lines: { [LINE]: { trains: [{ id: "tr", lineId: LINE, level: 1, config: { trainId: "tr", carIds: OK_CARS } }], pendingRailCurrency: 0 } } },
    deliverySlots: { [LINE]: [task] },
  }
}
function task(generation: number, expiresAt: number): SlotTask {
  return { slotIndex: 0, requirements: [{ itemId: "passenger", quantity: 80 }], timeLimitMs: 60_000, reward: 500, expiresAt, seed: `seed#${generation}` }
}

describe("trains replacement properties", () => {
  // Feature: buildit-mechanics-parity-rebuild, Property 16: Expired or returned Delivery_Tasks are always replaced
  it("Property 16: Expired or returned Delivery_Tasks are always replaced", () => {
    /** **Validates: Requirements 4.5, 4.6** */
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 50 }), fc.integer({ min: 0, max: 1_000_000 }), fc.integer({ min: 0, max: 1_000_000 }), (gen, expiredBy, later) => {
        // Expired without dispatch.
        const expiresAt = NOW - expiredBy
        const expired = settleTrains(city(task(gen, expiresAt)), NOW)
        const e = expired.deliverySlots![LINE].find((t) => t.slotIndex === 0)!
        expect(e.seed).not.toBe(`seed#${gen}`)
        expect(e.expiresAt).toBeGreaterThan(NOW)

        // Dispatched Train has returned.
        const sent = dispatchTrain(city(task(gen, NOW + 60_000)), LINE, "tr", 0, NOW)
        if (!sent.ok) throw new Error(sent.error.message)
        const returnsAt = sent.state.rail!.lines[LINE].trains[0].awayUntil!
        const at = returnsAt + later
        const done = settleTrains(sent.state, at)
        const r = done.deliverySlots![LINE].find((t) => t.slotIndex === 0)!
        expect(r.seed).not.toBe(`seed#${gen}`)
        expect(r.expiresAt).toBeGreaterThan(at)
        expect(done.rail!.lines[LINE].trains[0].awayUntil).toBeUndefined()
      }),
      { numRuns: 100 },
    )
  })
})
