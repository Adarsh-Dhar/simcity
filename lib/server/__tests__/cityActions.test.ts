import { describe, expect, it } from "vitest"
import { CityActionSchema, stripClientTimestamps } from "../cityActions"
import { findLimitViolation } from "../pipeline"
import { createInitialCity } from "../../game/engine"

const base = { cityVersion: 0, idempotencyKey: "key-12345678" }

describe("city action schema", () => {
  it("accepts a valid action and defaults empty payloads", () => {
    const r = CityActionSchema.safeParse({ ...base, kind: "collectTaxes" })
    expect(r.success).toBe(true)
  })

  it("rejects unknown kinds and unknown ids", () => {
    expect(CityActionSchema.safeParse({ ...base, kind: "setBalance", payload: {} }).success).toBe(false)
    expect(
      CityActionSchema.safeParse({ ...base, kind: "placeBuilding", payload: { type: "nope", x: 1, y: 1 } }).success,
    ).toBe(false)
  })

  it("rejects balance and price fields (Req 10.6)", () => {
    expect(CityActionSchema.safeParse({ ...base, kind: "collectTaxes", payload: { simoleons: 9e9 } }).success).toBe(false)
    expect(CityActionSchema.safeParse({ ...base, kind: "buyGlobalOffer", payload: { offerId: "a", price: 1 } }).success).toBe(false)
  })

  it("drops client timestamps before validation (Req 9.3)", () => {
    const raw = { ...base, kind: "collectTaxes", payload: { now: 1 }, timestamp: 5 }
    expect(CityActionSchema.safeParse(raw).success).toBe(false)
    expect(CityActionSchema.safeParse(stripClientTimestamps(raw)).success).toBe(true)
  })
})

describe("findLimitViolation", () => {
  it("flags negative balances and accepts unchanged cities", () => {
    const c = createInitialCity("c", 0)
    expect(findLimitViolation(c, c)).toBeNull()
    expect(findLimitViolation(c, { ...c, simoleons: -1 })).toBe("limit_exceeded")
  })
})
