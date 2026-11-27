// Action_Contract tests for the Neo Exchange Actions. Requirements: 8.15
import { describe, expect, it } from "vitest"
import { CityActionSchema, engineCallFor } from "../cityActions"
import { createInitialCity } from "../../game/engine"
import { FUTURE_DISTRICT_ID, NEO_EXCHANGE, NEO_EXCHANGE_BUILDING_ID } from "../../game/future"
import type { Building, CityState } from "../../game/types"

const base = { cityVersion: 0, idempotencyKey: "key-12345678" }
const NOW = 5_000_000

function futureCity(simoleons = 100_000, neoCredits = 0): CityState {
  const c = createInitialCity("neo-actions", NOW)
  const exchange: Building = {
    id: "neo-ex", type: NEO_EXCHANGE_BUILDING_ID, x: 10, y: 10, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [],
  }
  return { ...c, simoleons, neoCredits, satelliteTheme: FUTURE_DISTRICT_ID as CityState["satelliteTheme"], buildings: [...c.buildings, exchange] }
}
function run(raw: unknown, c: CityState) {
  const parsed = CityActionSchema.parse(raw)
  return engineCallFor(parsed)(c, NOW, parsed.idempotencyKey, new Set())
}

describe("Neo Exchange action schemas", () => {
  it("parses buyNeoCredits and sellNeoCredits", () => {
    expect(CityActionSchema.safeParse({ ...base, kind: "buyNeoCredits", payload: { amount: 5 } }).success).toBe(true)
    expect(CityActionSchema.safeParse({ ...base, kind: "sellNeoCredits", payload: { amount: 5 } }).success).toBe(true)
  })
  it("rejects missing amount, non-integer amount and extra fields", () => {
    expect(CityActionSchema.safeParse({ ...base, kind: "buyNeoCredits", payload: {} }).success).toBe(false)
    expect(CityActionSchema.safeParse({ ...base, kind: "buyNeoCredits", payload: { amount: 1.5 } }).success).toBe(false)
    expect(CityActionSchema.safeParse({ ...base, kind: "sellNeoCredits", payload: { amount: 5, neoCredits: 99 } }).success).toBe(false)
  })
})

describe("Neo Exchange action dispatch", () => {
  it("dispatches buyNeoCredits", () => {
    const r = run({ ...base, kind: "buyNeoCredits", payload: { amount: 10 } }, futureCity())
    expect(r.ok && r.state.neoCredits).toBe(10)
    expect(r.ok && r.state.simoleons).toBe(100_000 - 10 * NEO_EXCHANGE.simoleonsPerCreditBuy)
  })
  it("dispatches sellNeoCredits", () => {
    const r = run({ ...base, kind: "sellNeoCredits", payload: { amount: 10 } }, futureCity(0, 25))
    expect(r.ok && r.state.neoCredits).toBe(15)
    expect(r.ok && r.state.simoleons).toBe(10 * NEO_EXCHANGE.simoleonsPerCreditSell)
  })
  it("rejects selling more than the balance without changing state", () => {
    const r = run({ ...base, kind: "sellNeoCredits", payload: { amount: 10 } }, futureCity(0, 3))
    expect(r.ok).toBe(false)
  })
  it("a repeated idempotency key does not apply twice", () => {
    const buy = { ...base, kind: "buyNeoCredits", payload: { amount: 10 } }
    const b1 = run(buy, futureCity())
    expect(b1.ok).toBe(true)
    if (!b1.ok) return
    const b2 = run(buy, b1.state)
    expect(b2.ok && b2.state.neoCredits).toBe(10)
    expect(b2.ok && b2.state.simoleons).toBe(b1.state.simoleons)

    const sell = { ...base, idempotencyKey: "key-sell-001", kind: "sellNeoCredits", payload: { amount: 4 } }
    const s1 = run(sell, b1.state)
    expect(s1.ok).toBe(true)
    if (!s1.ok) return
    const s2 = run(sell, s1.state)
    expect(s2.ok && s2.state.neoCredits).toBe(6)
    expect(s2.ok && s2.state.simoleons).toBe(s1.state.simoleons)
  })
})
