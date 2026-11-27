// Feature: buildit-parity-gap-closure, Property 19: Neo Credits invariant
// **Validates: Requirements 8.7, 8.8**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { createInitialCity } from "../engine"
import {
  buyNeoCredits,
  creditFutureDelivery,
  FUTURE_DISTRICT_ID,
  NEO_EXCHANGE,
  NEO_EXCHANGE_BUILDING_ID,
  neoCreditsBalance,
  sellNeoCredits,
} from "../future"
import type { Building, CityState } from "../types"

const TAG = "Feature: buildit-parity-gap-closure, Property 19: Neo Credits invariant"

function exchange(): Building {
  return {
    id: "neo-ex-1",
    type: NEO_EXCHANGE_BUILDING_ID,
    x: 10,
    y: 10,
    rotation: 0,
    level: 1,
    status: "active",
    endsAt: null,
    buffer: 0,
    connected: true,
    jobs: [],
  } as Building
}

function futureCity(simoleons: number, neoCredits: number, withExchange: boolean): CityState {
  const base = createInitialCity("gap-p19", 1_000_000)
  return {
    ...base,
    simoleons,
    neoCredits,
    satelliteTheme: FUTURE_DISTRICT_ID as CityState["satelliteTheme"],
    buildings: withExchange ? [...base.buildings, exchange()] : base.buildings,
  }
}

type Op =
  | { kind: "buy"; amount: number }
  | { kind: "sell"; amount: number }
  | { kind: "deliver"; outputs: Record<string, number> }
  | { kind: "deliverOther"; outputs: Record<string, number> }

const arbAmount = fc.integer({ min: -5, max: NEO_EXCHANGE.maxPerTransaction + 5 })
const arbQty = fc.integer({ min: -3, max: 20 })
const arbOp: fc.Arbitrary<Op> = fc.oneof(
  arbAmount.map((amount): Op => ({ kind: "buy", amount })),
  arbAmount.map((amount): Op => ({ kind: "sell", amount })),
  fc
    .record({ omega_cell: arbQty, omega_core: arbQty, wood: arbQty })
    .map((outputs): Op => ({ kind: "deliver", outputs })),
  fc.record({ omega_cell: arbQty, omega_core: arbQty }).map((outputs): Op => ({ kind: "deliverOther", outputs })),
)

describe(TAG, () => {
  it("neoCredits is never negative and changes only via delivery or Neo Exchange (Req 8.7, 8.8)", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 5_000_000 }),
        fc.integer({ min: 0, max: 500 }),
        fc.boolean(),
        fc.array(arbOp, { minLength: 1, maxLength: 20 }),
        (simoleons, startCredits, withExchange, ops) => {
          let city = futureCity(simoleons, startCredits, withExchange)
          let t = 1_000_000
          for (const op of ops) {
            const before = neoCreditsBalance(city)
            t += 1000
            let next = city
            if (op.kind === "buy") {
              const r = buyNeoCredits(city, op.amount, t)
              if (r.ok) next = r.state
              else expect(city.neoCredits).toBe(before)
            } else if (op.kind === "sell") {
              const r = sellNeoCredits(city, op.amount, t)
              if (r.ok) next = r.state
              else expect(city.neoCredits).toBe(before)
            } else if (op.kind === "deliver") {
              next = creditFutureDelivery(city, op.outputs)
              expect(neoCreditsBalance(next)).toBeGreaterThanOrEqual(before)
              if (!("omega_cell" in op.outputs) || (op.outputs.omega_cell <= 0 && op.outputs.omega_core <= 0)) {
                expect(neoCreditsBalance(next)).toBe(before)
              }
            } else {
              // Delivery from a non-Future city never changes the balance.
              const other = { ...city, satelliteTheme: "farmland" as CityState["satelliteTheme"] }
              const after = creditFutureDelivery(other, op.outputs)
              expect(after.neoCredits).toBe(other.neoCredits)
            }
            expect(neoCreditsBalance(next)).toBeGreaterThanOrEqual(0)
            expect(next.neoCredits ?? 0).toBeGreaterThanOrEqual(0)
            city = next
          }
        },
      ),
      { numRuns: 100 },
    )
  })

  it("rejects selling more Neo Credits than owned and leaves the balance unchanged", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 50 }), fc.integer({ min: 1, max: 50 }), (have, extra) => {
        const city = futureCity(1_000, have, true)
        const r = sellNeoCredits(city, have + extra, 2_000_000)
        expect(r.ok).toBe(false)
        expect(city.neoCredits).toBe(have)
      }),
      { numRuns: 100 },
    )
  })
})
