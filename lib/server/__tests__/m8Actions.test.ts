// Unit tests for gap-closure M8 Action_Contracts. **Validates: Requirements 13.5, 14.9**
import { describe, it, expect } from "vitest"
import { CityActionSchema, engineCallFor } from "../cityActions"
import { createInitialCity } from "../../game/engine"
import { METEOROLOGY_CENTER_ID } from "../../game/lighting"
import { ARCHITECT_POOL, architectOffers, architectWindow } from "../../game/architect"
import type { CityState } from "../../game/types"

const base = { cityVersion: 0, idempotencyKey: "key-12345678" }
const NOW = 1_700_000_000_000

const parse = (raw: unknown) => {
  const r = CityActionSchema.safeParse(raw)
  if (!r.success) throw new Error("parse failed")
  return r.data
}

const cityWithCenter = (): CityState => ({
  ...createInitialCity("c", 0),
  buildings: [
    { id: "m1", type: METEOROLOGY_CENTER_ID, x: 0, y: 0, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [] },
  ],
})

describe("setTimeOfDay action", () => {
  const payload = { mode: "sunset", paused: false }

  it("parses valid and rejects invalid payloads", () => {
    expect(CityActionSchema.safeParse({ ...base, kind: "setTimeOfDay", payload }).success).toBe(true)
    expect(CityActionSchema.safeParse({ ...base, kind: "setTimeOfDay", payload: { mode: "dawn", paused: false } }).success).toBe(false)
    expect(CityActionSchema.safeParse({ ...base, kind: "setTimeOfDay", payload: { mode: "noon" } }).success).toBe(false)
    expect(CityActionSchema.safeParse({ ...base, kind: "setTimeOfDay", payload: { ...payload, extra: 1 } }).success).toBe(false)
  })

  it("dispatches to the engine and is idempotent on repeat", () => {
    const call = engineCallFor(parse({ ...base, kind: "setTimeOfDay", payload }))
    const first = call(cityWithCenter(), NOW, base.idempotencyKey, new Set())
    expect(first.ok).toBe(true)
    if (!first.ok) return
    expect(first.state.timeOfDay).toEqual({ mode: "sunset", paused: false })
    const again = call(first.state, NOW + 1, base.idempotencyKey, new Set())
    expect(again.ok && again.state).toEqual(first.state)
  })
})

describe("buyArchitectOffer action", () => {
  const offer = architectOffers(architectWindow(NOW))[0]

  it("parses valid and rejects unknown items and price fields", () => {
    expect(CityActionSchema.safeParse({ ...base, kind: "buyArchitectOffer", payload: { itemId: ARCHITECT_POOL[0].itemId } }).success).toBe(true)
    expect(CityActionSchema.safeParse({ ...base, kind: "buyArchitectOffer", payload: { itemId: "nope" } }).success).toBe(false)
    expect(
      CityActionSchema.safeParse({ ...base, kind: "buyArchitectOffer", payload: { itemId: offer.itemId, price: 1 } }).success,
    ).toBe(false)
  })

  it("dispatches, charges City_Cash, grants the item, and is idempotent on repeat", () => {
    const city = { ...createInitialCity("c", 0), cityCash: 1000 }
    const call = engineCallFor(parse({ ...base, kind: "buyArchitectOffer", payload: { itemId: offer.itemId } }))
    const first = call(city, NOW, base.idempotencyKey, new Set())
    expect(first.ok).toBe(true)
    if (!first.ok) return
    expect(first.state.cityCash).toBe(1000 - offer.price)
    expect(first.state.architectItems?.[offer.itemId]).toBe(1)
    const again = call(first.state, NOW, base.idempotencyKey, new Set())
    expect(again.ok && again.state).toEqual(first.state)
  })

  it("rejects an unaffordable purchase", () => {
    const city = { ...createInitialCity("c", 0), cityCash: 0 }
    const call = engineCallFor(parse({ ...base, kind: "buyArchitectOffer", payload: { itemId: offer.itemId } }))
    const r = call(city, NOW, base.idempotencyKey, new Set())
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error.code).toBe("unaffordable")
  })
})
