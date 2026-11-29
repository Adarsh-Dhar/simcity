// Feature: simcity-buildit-parity, Property 46: Trade quantity is conserved across every trade operation
// **Validates: Requirements 13.19**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { HOUR_MS, RESOURCES, TRADE, SIMULATED_SIMULATED_RESOURCE_REFERENCE_PRICES } from "../config"
import { storageCapacity, storageUsed } from "../engine"
import { cancelListing, collectReturnQueue, createListing, settleTrade, TRADE_DEPOT_ID } from "../trade"
import type { Building, CityState, StorableId } from "../types"
import { BASE_TIME, freshCity } from "../test-utils"

const ITEMS = Object.keys(SIMULATED_SIMULATED_RESOURCE_REFERENCE_PRICES) as StorableId[]
const FILLER = RESOURCES[0]
const DEPOT_ID = "depot-p46"

function depot(): Building {
  return {
    id: DEPOT_ID,
    type: TRADE_DEPOT_ID,
    x: 0,
    y: 0,
    rotation: 0,
    level: 1,
    status: "active",
    endsAt: null,
    buffer: 0,
    connected: true,
    jobs: [],
  }
}

/** Inventory + active listing qty + return queue (sold units are tracked by the test). */
function held(city: CityState, item: StorableId): number {
  const listed = city.tradeListings.filter((l) => l.itemId === item).reduce((n, l) => n + l.qty, 0)
  return (city.inventory[item] ?? 0) + listed + (city.tradeReturnQueue[item] ?? 0)
}

type Op =
  | { kind: "create"; item: StorableId; qty: number; priceFrac: number }
  | { kind: "cancel"; pick: number }
  | { kind: "collect"; item: StorableId }
  | { kind: "settle"; advance: number }

const opArb: fc.Arbitrary<Op> = fc.oneof(
  fc.record({
    kind: fc.constant("create" as const),
    item: fc.constantFrom(...ITEMS),
    qty: fc.integer({ min: 0, max: 40 }),
    priceFrac: fc.double({ min: 0.7, max: 1.3, noNaN: true }),
  }),
  fc.record({ kind: fc.constant("cancel" as const), pick: fc.nat(10) }),
  fc.record({ kind: fc.constant("collect" as const), item: fc.constantFrom(...ITEMS) }),
  fc.record({
    kind: fc.constant("settle" as const),
    advance: fc.integer({ min: 0, max: TRADE.listingDurationHours * 2 * HOUR_MS }),
  }),
)

describe("Property 46: Trade quantity is conserved across every trade operation", () => {
  it("inventory + listings + return queue + sold units is unchanged by any operation sequence", () => {
    fc.assert(
      fc.property(
        fc.dictionary(fc.constantFrom(...ITEMS), fc.integer({ min: 0, max: 60 })),
        fc.integer({ min: 0, max: 80 }),
        fc.array(opArb, { minLength: 1, maxLength: 25 }),
        (stock, free, ops) => {
          const base = freshCity("p46", BASE_TIME)
          const cap = storageCapacity({ buildings: [...base.buildings, depot()] })
          let city: CityState = {
            ...base,
            buildings: [...base.buildings, depot()],
            inventory: { ...base.inventory, ...stock, [FILLER]: 0 },
          }
          // Leave `free` units of space so returns sometimes land in the return queue.
          const used = storageUsed(city.inventory)
          city = { ...city, inventory: { ...city.inventory, [FILLER]: Math.max(0, cap - free - used) } }

          const sold: Record<string, number> = {}
          const total = (s: CityState, item: StorableId) => held(s, item) + (sold[item] ?? 0)
          const initial: Record<string, number> = Object.fromEntries(ITEMS.map((i) => [i, total(city, i)]))
          let now = BASE_TIME

          for (const op of ops) {
            const before = city
            if (op.kind === "settle") {
              const to = now + op.advance
              const after = settleTrade(city, now, to)
              for (const item of ITEMS) {
                // Units only leave the three holders by being sold; never created.
                const delta = held(before, item) - held(after, item)
                const listedBefore = before.tradeListings.filter((l) => l.itemId === item).reduce((n, l) => n + l.qty, 0)
                expect(delta).toBeGreaterThanOrEqual(0)
                expect(delta).toBeLessThanOrEqual(listedBefore)
                sold[item] = (sold[item] ?? 0) + delta
              }
              city = after
              now = to
            } else {
              let res
              if (op.kind === "create") {
                const price = Math.max(1, Math.round(SIMULATED_SIMULATED_RESOURCE_REFERENCE_PRICES[op.item] * op.priceFrac))
                res = createListing(city, DEPOT_ID, op.item, op.qty, price, now)
              } else if (op.kind === "cancel") {
                const id = city.tradeListings[op.pick % Math.max(1, city.tradeListings.length)]?.id ?? "missing"
                res = cancelListing(city, id, now)
              } else {
                res = collectReturnQueue(city, op.item, now)
              }
              // Rejected operations leave state untouched; accepted ones only move units.
              if (res.ok) city = res.state
              for (const item of ITEMS) expect(held(city, item)).toBe(held(before, item))
            }
            for (const item of ITEMS) expect(total(city, item)).toBe(initial[item])
          }
        },
      ),
      { numRuns: 100 },
    )
  })
})
