import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { createInitialCity, settle, storageCapacity, storageFree, storageUsed, tryAddToInventory } from "./engine"
import type { CityState } from "./types"

// Feature: buildit-mechanics-parity-rebuild, Property 28: Premium+ storage boost is time-gated and capacity-safe
// **Validates: Requirements 12.13, 12.14**
const T0 = 1_700_000_000_000

function baseCity(): CityState {
  const c = createInitialCity("p28", T0)
  return { ...c, buildings: [], inventory: { ...c.inventory, metal: 0, wood: 0, plastic: 0 } }
}

describe("Property 28: Premium+ storage boost is time-gated and capacity-safe", () => {
  it("capacity includes the boost iff now < expiry", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 5000 }),
        fc.integer({ min: 1, max: 30 * 86_400_000 }),
        fc.integer({ min: -2 * 86_400_000, max: 60 * 86_400_000 }),
        (amount, duration, offset) => {
          const city = baseCity()
          const until = T0 + duration
          const boosted = { ...city, tempStorage: { amount, until } }
          const now = T0 + offset
          const base = storageCapacity(city, now)
          return storageCapacity(boosted, now) === (now < until ? base + amount : base)
        },
      ),
      { numRuns: 100 },
    )
  })

  it("after expiry, over-capacity stock is untouched and additions are rejected until it falls to capacity", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 500 }),
        fc.integer({ min: 1, max: 86_400_000 }),
        fc.integer({ min: 0, max: 86_400_000 }),
        fc.integer({ min: 0, max: 500 }),
        (amount, duration, after, extra) => {
          const city = baseCity()
          const until = T0 + duration
          const cap = storageCapacity(city, until)
          const others = storageUsed(city.inventory)
          const stored = Math.min(cap + amount, cap + extra + 1)
          const boosted: CityState = {
            ...city,
            tempStorage: { amount, until },
            inventory: { ...city.inventory, metal: stored - others },
          }
          const now = until + after
          const { state } = settle(boosted, now)
          if (state.tempStorage) return false
          if (storageUsed(state.inventory) !== stored) return false
          const reducedCap = storageCapacity(state, now)
          if (reducedCap !== cap) return false
          if (stored > reducedCap) {
            if (storageFree(state, now) !== 0) return false
            if (tryAddToInventory(state, "metal", 1).ok) return false
            // removing stock down to capacity leaves no room; one more unit frees exactly one slot
            const atCap = { ...state, inventory: { ...state.inventory, metal: reducedCap - others } }
            if (storageFree(atCap, now) !== 0) return false
            const below = { ...state, inventory: { ...state.inventory, metal: reducedCap - others - 1 } }
            if (storageFree(below, now) !== 1) return false
          }
          return true
        },
      ),
      { numRuns: 100 },
    )
  })

  it("example: capacity-safe at the exact expiry instant", () => {
    const city = { ...baseCity(), tempStorage: { amount: 100, until: T0 + 1000 } }
    expect(storageCapacity(city, T0 + 999)).toBe(storageCapacity(city, T0 + 1000) + 100)
  })
})
