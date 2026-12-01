// Feature: simcity-buildit-parity, Property 14: Discard is a bounded, validated inventory reduction
// **Validates: Requirements 5.5, 5.6**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { RESOURCES } from "../config"
import { discardItem, storageUsed } from "../engine"
import type { InventoryKey } from "../types"
import { arbCityAt, arbInventory } from "../test-utils"

// RESOURCES already excludes "coins" at the type level.
const KEYS: InventoryKey[] = [...RESOURCES]

describe("Property 14: Discard is a bounded, validated inventory reduction", () => {
  it("valid integer quantities reduce quantity and used storage by exactly qty", () => {
    fc.assert(
      fc.property(
        arbCityAt().chain(({ city, now }) => arbInventory(50).map((inventory) => ({ city: { ...city, inventory }, now }))),
        fc.constantFrom(...KEYS),
        fc.nat(1_000_000),
        ({ city, now }, key, seed) => {
          const held = city.inventory[key]
          fc.pre(held >= 1)
          const qty = 1 + (seed % held)
          const r = discardItem(city, key, qty, now)
          expect(r.ok).toBe(true)
          if (!r.ok) return
          expect(r.state.inventory[key]).toBe(held - qty)
          expect(storageUsed(r.state.inventory)).toBe(storageUsed(city.inventory) - qty)
        },
      ),
      { numRuns: 100 },
    )
  })

  it("quantities below 1, non-integer, or above held are rejected with invalid_state and inventory unchanged", () => {
    fc.assert(
      fc.property(
        arbCityAt(),
        fc.constantFrom(...KEYS),
        fc.integer({ min: 1, max: 1000 }),
        fc.double({ min: 0.01, max: 1000, noNaN: true }),
        fc.constantFrom("low", "fraction", "high"),
        ({ city, now }, key, extra, frac, kind) => {
          const held = city.inventory[key]
          const qty =
            kind === "low" ? -extra + 1 : kind === "high" ? held + extra : Math.floor(frac) + 0.5
          const before = JSON.stringify(city.inventory)
          const r = discardItem(city, key, qty, now)
          expect(r.ok).toBe(false)
          if (r.ok) return
          expect(r.error.code).toBe("invalid_state")
          expect(JSON.stringify(city.inventory)).toBe(before)
        },
      ),
      { numRuns: 100 },
    )
  })
})
