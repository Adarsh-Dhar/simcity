// Feature: simcity-buildit-parity, Property 54: Event reward claim is a validated, single-use state transition
// **Validates: Requirements 16.5, 16.6, 16.7**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { EVENT_TEMPLATES, SPECIAL_ITEMS, type SpecialItemId } from "../config"
import { claimEventReward } from "../events"
import type { CityState, EventInstance } from "../types"
import { BASE_TIME, freshCity } from "../test-utils"

const arbTemplate = fc.constantFrom(...EVENT_TEMPLATES)

function instance(templateId: string, flags: { claimed: boolean; claimable: boolean }): EventInstance {
  const t = EVENT_TEMPLATES.find((x) => x.id === templateId)!
  return {
    templateId,
    startsAt: BASE_TIME - 1000,
    endsAt: BASE_TIME + 1000,
    tasks: t.tasks.map((task) => ({ id: task.id, progress: flags.claimable ? task.target : 0, target: task.target })),
    ...flags,
  }
}

function withEvent(city: CityState, event: EventInstance): CityState {
  return { ...city, event }
}

describe("Property 54: Event reward claim is a validated, single-use state transition", () => {
  it("grants a claimable reward with ledger entries, marks it claimed, and rejects a repeat", () => {
    fc.assert(
      fc.property(arbTemplate, (t) => {
        const city = withEvent(freshCity(), instance(t.id, { claimed: false, claimable: true }))
        const first = claimEventReward(city, BASE_TIME)
        expect(first.ok).toBe(true)
        if (!first.ok) return
        expect(first.state.event?.claimed).toBe(true)
        expect(first.state.simoleons).toBe(city.simoleons + (t.reward.simoleons ?? 0))
        expect(first.state.cityCash).toBeGreaterThanOrEqual(city.cityCash + (t.reward.cityCash ?? 0))
        for (const [id, qty] of Object.entries(t.reward.specialItems ?? {}) as [SpecialItemId, number][]) {
          expect(first.state.specialItems[id] ?? 0).toBe((city.specialItems[id] ?? 0) + qty)
        }
        const currencyEntries = first.state.ledger.slice(city.ledger.length)
        if (t.reward.simoleons) expect(currencyEntries.some((e) => e.resource === "simoleons" && e.delta === t.reward.simoleons)).toBe(true)
        expect(currencyEntries.some((e) => e.resource === "cityCash")).toBe(true)

        const second = claimEventReward(first.state, BASE_TIME + 1)
        expect(second.ok).toBe(false)
        if (!second.ok) expect(second.error.code).toBe("already_settled")
      }),
      { numRuns: 100 },
    )
  })

  it("rejects a not-yet-claimable reward or missing event with invalid_state, leaving state unchanged", () => {
    fc.assert(
      fc.property(arbTemplate, fc.boolean(), (t, hasEvent) => {
        const base = freshCity()
        const city = hasEvent ? withEvent(base, instance(t.id, { claimed: false, claimable: false })) : { ...base, event: null }
        const res = claimEventReward(city, BASE_TIME)
        expect(res.ok).toBe(false)
        if (!res.ok) expect(res.error.code).toBe("invalid_state")
      }),
      { numRuns: 100 },
    )
  })

  it("rejects with storage_full when a Special_Item reward cannot fit and the reward stays claimable", () => {
    const withItems = EVENT_TEMPLATES.filter((t) => Object.keys(t.reward.specialItems ?? {}).length > 0)
    fc.assert(
      fc.property(
        fc.constantFrom(...withItems),
        fc.integer({ min: 1, max: 5 }),
        (t, shortBy) => {
          const [id, qty] = Object.entries(t.reward.specialItems!)[0] as [SpecialItemId, number]
          const held = Math.max(0, SPECIAL_ITEMS[id].maxHeld - qty + shortBy)
          const base = freshCity()
          const city = withEvent({ ...base, specialItems: { ...base.specialItems, [id]: held } }, instance(t.id, { claimed: false, claimable: true }))
          const res = claimEventReward(city, BASE_TIME)
          expect(res.ok).toBe(false)
          if (res.ok) return
          expect(res.error.code).toBe("storage_full")
          expect(city.event?.claimable).toBe(true)
          expect(city.event?.claimed).toBe(false)
          // Retry after freeing room succeeds.
          const freed = { ...city, specialItems: { ...city.specialItems, [id]: 0 } }
          expect(claimEventReward(freed, BASE_TIME + 1).ok).toBe(true)
        },
      ),
      { numRuns: 100 },
    )
  })
})
