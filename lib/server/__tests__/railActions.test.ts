import { describe, expect, it } from "vitest"
import { engineCallFor, CityActionSchema } from "../cityActions"
import { createInitialCity } from "../../game/engine"
import { TRAINS } from "../../game/tuning"
import type { Building, CityState } from "../../game/types"

const base = { cityVersion: 0, idempotencyKey: "key-12345678" }
const NOW = 5_000_000
const p = (id: string, type: string, x: number): Building => ({
  id, type, x, y: 0, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [],
})
const city = (): CityState => ({
  ...createInitialCity("rail-actions", NOW),
  simoleons: 50_000,
  lastSettledAt: NOW,
  buildings: [p("a", TRAINS.stationBuildingId, 0), p("t", TRAINS.trackBuildingId, 4), p("b", TRAINS.stationBuildingId, 6)],
})
function run(raw: unknown, c: CityState) {
  const parsed = CityActionSchema.parse(raw)
  return engineCallFor(parsed)(c, NOW, parsed.idempotencyKey, new Set())
}

describe("rail action schemas", () => {
  it("parses the buyTrain action", () => {
    expect(CityActionSchema.safeParse({ ...base, kind: "buyTrain", payload: { lineId: "rail-a" } }).success).toBe(true)
  })
  it("rejects missing ids and extra fields", () => {
    expect(CityActionSchema.safeParse({ ...base, kind: "buyTrain", payload: {} }).success).toBe(false)
    expect(CityActionSchema.safeParse({ ...base, kind: "buyTrain", payload: { lineId: "x", cost: 0 } }).success).toBe(false)
  })
})

describe("rail action dispatch", () => {
  it("dispatches buyTrain to the engine and no longer accepts the removed upgrade and collect actions", () => {
    const bought = run({ ...base, kind: "buyTrain", payload: { lineId: "rail-a" } }, city())
    expect(bought.ok && bought.state.rail?.lines["rail-a"].trains).toHaveLength(1)
    expect(CityActionSchema.safeParse({ ...base, kind: "upgradeTrain", payload: { lineId: "rail-a", trainId: "t1" } }).success).toBe(false)
    expect(CityActionSchema.safeParse({ ...base, kind: "collectRail" }).success).toBe(false)
  })
  it("a repeated idempotency key does not apply buyTrain twice", () => {
    const raw = { ...base, kind: "buyTrain", payload: { lineId: "rail-a" } }
    const first = run(raw, city())
    expect(first.ok).toBe(true)
    if (!first.ok) return
    const second = run(raw, first.state)
    expect(second.ok && second.state.rail?.lines["rail-a"].trains).toHaveLength(1)
    expect(second.ok && second.state.simoleons).toBe(first.state.simoleons)
  })
})
