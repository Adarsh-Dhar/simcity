// Property tests for keys and expansion items. Requirements: 16.2, 16.3, 16.6, 16.7, 16.8
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { KEYED_REWARD_TABLES, PLOTS, STORAGE_EXPANSION, type KeyTierId } from "./config"
import { createInitialCity, storageCapacity } from "./engine"
import { adjacentUnlockedPlot } from "./plots"
import { spendKey, useLandExpansion, useStorageExpansion } from "./store"

const NOW = 1_700_000_000_000
const tierArb = fc.constantFrom<KeyTierId>("golden_key", "platinum_key")

describe("keys and expansion items", () => {
  // Feature: buildit-parity-completion, Property 50: Keyed reward spend is an all-or-nothing key transition
  it("Property 50: spendKey deducts exactly one key and grants a table reward, or changes nothing", () => {
    // **Validates: Requirements 16.2, 16.3**
    fc.assert(
      fc.property(tierArb, fc.integer({ min: 0, max: 5 }), fc.string(), (tier, held, seed) => {
        const base = createInitialCity("c", NOW)
        const city = { ...base, specialItems: { ...base.specialItems, [tier]: held } }
        const r = spendKey(city, tier, seed, NOW, "k1")
        if (held === 0) {
          expect(r.ok).toBe(false)
          expect(city.specialItems[tier] ?? 0).toBe(0)
        } else {
          expect(r.ok).toBe(true)
          if (!r.ok) return
          const rewardKey = r.reward.specialItems?.[tier] ?? 0
          expect(r.state.specialItems[tier] ?? 0).toBe(held - 1 + rewardKey)
          expect(KEYED_REWARD_TABLES[tier].some((x) => x.id === r.reward.id)).toBe(true)
          expect(r.lines).toContainEqual({ resource: tier, delta: -1 })
        }
      }),
      { numRuns: 100 },
    )
  })

  // Feature: buildit-parity-completion, Property 51: Storage expansion is additive and item-consuming
  it("Property 51: useStorageExpansion consumes one item and adds the configured capacity", () => {
    // **Validates: Requirements 16.6**
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 20 }), fc.integer({ min: 0, max: STORAGE_EXPANSION.maxUses - 1 }), (held, used) => {
        const base = createInitialCity("c", NOW)
        const city = { ...base, specialItems: { ...base.specialItems, storage_expansion: held }, storageExpansionsUsed: used }
        const r = useStorageExpansion(city, NOW, "s1")
        expect(r.ok).toBe(true)
        if (!r.ok) return
        expect(r.state.specialItems.storage_expansion).toBe(held - 1)
        expect(storageCapacity(r.state) - storageCapacity(city)).toBe(STORAGE_EXPANSION.amountPerUse)
        expect(r.capacityAdded).toBe(STORAGE_EXPANSION.amountPerUse)
      }),
      { numRuns: 100 },
    )
  })

  // Feature: buildit-parity-completion, Property 52: Land expansion requires adjacency to an unlocked Plot
  it("Property 52: useLandExpansion unlocks only locked plots adjacent to unlocked land", () => {
    // **Validates: Requirements 16.7, 16.8**
    const plotIds = PLOTS.map((p) => p.id)
    fc.assert(
      fc.property(fc.subarray(plotIds, { minLength: 1 }), fc.constantFrom(...plotIds), (unlocked, target) => {
        const base = createInitialCity("c", NOW)
        const city = { ...base, unlockedPlots: unlocked, specialItems: { ...base.specialItems, land_expansion: 2 } }
        const r = useLandExpansion(city, target, NOW, "l1")
        const allowed = !unlocked.includes(target) && adjacentUnlockedPlot(city, target)
        expect(r.ok).toBe(allowed)
        if (r.ok) {
          expect(r.state.specialItems.land_expansion).toBe(1)
          expect(r.state.unlockedPlots).toContain(target)
        } else {
          expect(city.specialItems.land_expansion).toBe(2)
          expect(city.unlockedPlots).toEqual(unlocked)
        }
      }),
      { numRuns: 200 },
    )
  })
})
