// Feature: simcity-buildit-parity, Property 52: Achievement tier claim is a validated, single-use state transition
// **Validates: Requirements 15.5, 15.6, 15.7, 15.8**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { claimAchievementTier } from "../achievements"
import { ACHIEVEMENTS, SPECIAL_ITEMS, type SpecialItemId } from "../config"
import type { CityState } from "../types"
import { BASE_TIME, freshCity } from "../test-utils"

const arbTier = fc
  .integer({ min: 0, max: ACHIEVEMENTS.length - 1 })
  .chain((a) => fc.integer({ min: 0, max: ACHIEVEMENTS[a].tiers.length - 1 }).map((t) => ({ def: ACHIEVEMENTS[a], tier: t })))

function withProgress(city: CityState, id: string, metric: number, claimedTiers: number[]): CityState {
  return { ...city, achievements: { ...city.achievements, [id]: { id, metric, claimedTiers } } }
}

function unchanged(before: CityState, after: CityState) {
  expect(after.simoleons).toBe(before.simoleons)
  expect(after.cityCash).toBe(before.cityCash)
  expect(after.specialItems).toEqual(before.specialItems)
  expect(after.inventory).toEqual(before.inventory)
  expect(after.ledger).toEqual(before.ledger)
}

describe("Property 52: Achievement tier claim is a validated, single-use state transition", () => {
  it("claims a ready tier once, then rejects a repeat with already_settled", () => {
    fc.assert(
      fc.property(arbTier, fc.integer({ min: 0, max: 1000 }), ({ def, tier }, extra) => {
        const city = withProgress(freshCity(), def.id, def.tiers[tier] + extra, [])
        const first = claimAchievementTier(city, def.id, tier, BASE_TIME)
        expect(first.ok).toBe(true)
        if (!first.ok) return
        expect(first.state.achievements[def.id].claimedTiers).toContain(tier)
        expect(first.state.ledger.length).toBeGreaterThan(city.ledger.length)
        const reward = def.rewards[tier]
        if (reward.simoleons) {
          expect(first.state.ledger.some((e) => e.resource === "simoleons" && e.delta >= reward.simoleons!)).toBe(true)
        }
        for (const [id, qty] of Object.entries(reward.specialItems ?? {}) as [SpecialItemId, number][]) {
          expect(first.state.specialItems[id] ?? 0).toBe((city.specialItems[id] ?? 0) + qty)
        }

        const second = claimAchievementTier(first.state, def.id, tier, BASE_TIME + 1)
        expect(second.ok).toBe(false)
        if (!second.ok) expect(second.error.code).toBe("already_settled")
      }),
      { numRuns: 100 },
    )
  })

  it("rejects an unreached tier with invalid_state and leaves state unchanged", () => {
    fc.assert(
      fc.property(arbTier, fc.integer({ min: 1, max: 1000 }), ({ def, tier }, shortBy) => {
        const metric = Math.max(0, def.tiers[tier] - shortBy)
        fc.pre(metric < def.tiers[tier])
        const city = withProgress(freshCity(), def.id, metric, [])
        const snapshot = structuredClone(city)
        const res = claimAchievementTier(city, def.id, tier, BASE_TIME)
        expect(res.ok).toBe(false)
        if (!res.ok) expect(res.error.code).toBe("invalid_state")
        unchanged(snapshot, city)
        expect(city.achievements[def.id].claimedTiers).toEqual([])
      }),
      { numRuns: 100 },
    )
  })

  it("rejects with storage_full when a special item reward does not fit, leaving the tier ready and state unchanged", () => {
    const itemTiers = ACHIEVEMENTS.flatMap((def) =>
      def.rewards.flatMap((r, tier) => (Object.keys(r.specialItems ?? {}).length ? [{ def, tier }] : [])),
    )
    fc.assert(
      fc.property(fc.constantFrom(...itemTiers), fc.integer({ min: 0, max: 500 }), ({ def, tier }, extra) => {
        const reward = def.rewards[tier]
        const specialItems = { ...freshCity().specialItems }
        for (const [id, qty] of Object.entries(reward.specialItems ?? {}) as [SpecialItemId, number][]) {
          specialItems[id] = SPECIAL_ITEMS[id].maxHeld - qty + 1
        }
        const city = withProgress({ ...freshCity(), specialItems }, def.id, def.tiers[tier] + extra, [])
        const snapshot = structuredClone(city)
        const res = claimAchievementTier(city, def.id, tier, BASE_TIME)
        expect(res.ok).toBe(false)
        if (!res.ok) expect(res.error.code).toBe("storage_full")
        // Pure function: input unchanged and tier still claimable once space is freed.
        expect(city.achievements[def.id].claimedTiers).toEqual([])
        const freed = claimAchievementTier({ ...city, specialItems: freshCity().specialItems }, def.id, tier, BASE_TIME)
        expect(freed.ok).toBe(true)
      }),
      { numRuns: 100 },
    )
  })

  it("rejects an already-claimed tier without changing balances, inventory, or ledger", () => {
    fc.assert(
      fc.property(arbTier, ({ def, tier }) => {
        const city = withProgress(freshCity(), def.id, def.tiers[tier], [tier])
        const snapshot = structuredClone(city)
        const res = claimAchievementTier(city, def.id, tier, BASE_TIME)
        expect(res.ok).toBe(false)
        if (!res.ok) expect(res.error.code).toBe("already_settled")
        unchanged(snapshot, city)
      }),
      { numRuns: 100 },
    )
  })
})
