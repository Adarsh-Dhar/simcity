import { describe, expect, it } from "vitest"
import { CITIZEN_DEALS } from "./config"
import { createInitialCity } from "./engine"
import {
  completeCitizenDeal,
  generateDeals,
  refreshDeals,
} from "./shipments"
import type { CityState, StorableId } from "./types"

const NOW = 1_700_000_000_000

function stock(city: CityState, items: Partial<Record<StorableId, number>>): CityState {
  return { ...city, inventory: { ...city.inventory, ...items } }
}

describe("generation (Req 24.6, 24.8)", () => {
  it("is deterministic and produces positive rewards", () => {
    for (let slot = 0; slot < 50; slot++) {
      const deals = generateDeals("acc-1", 12, slot)
      expect(generateDeals("acc-1", 12, slot)).toEqual(deals)
      for (const d of deals) {
        expect(d.items && Object.values(d.items).every((q) => Number.isInteger(q) && (q as number) > 0)).toBe(true)
        expect(d.offeredAmount).toBeGreaterThan(0)
      }
    }
    expect(generateDeals("acc-1", 5, 3)).toEqual(generateDeals("acc-1", 5, 3))
    expect(generateDeals("acc-1", 5, 3)).not.toEqual(generateDeals("acc-2", 5, 3))
  })
})

describe("Citizen_Deals (Req 24.6, 24.7)", () => {
  it("completes once, counts Achievement progress by 1, and rejects repeats", () => {
    const base = refreshDeals({ ...createInitialCity("acc-1", NOW), level: 6 }, NOW)
    const deal = base.citizenDeals![0]
    expect(base.citizenDeals!.length).toBe(CITIZEN_DEALS.perSlot)
    const city = stock(base, Object.fromEntries(Object.entries(deal.items)) as never)
    const res = completeCitizenDeal(city, deal.id, NOW + 10)
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.state.citizenDealsCompleted).toBe(1)
    expect(res.state.achievements["ach_citizen"]?.metric).toBe(1)
    const repeat = completeCitizenDeal(res.state, deal.id, NOW + 20)
    expect(repeat.ok).toBe(false)
    if (!repeat.ok) expect(repeat.error.code).toBe("already_settled")
  })

  it("rejects insufficient items and expired deals", () => {
    const base = refreshDeals(createInitialCity("acc-1", NOW), NOW)
    const deal = base.citizenDeals![0]
    const short = completeCitizenDeal(base, deal.id, NOW)
    expect(short.ok === false && short.error.code).toBe("insufficient_input")
    const late = completeCitizenDeal(base, deal.id, deal.expiresAt)
    expect(late.ok === false && late.error.code).toBe("expired")
  })
})

describe("Citizen_Deals reference-data rules (cityhall-citizendeals pack)", () => {
  it("reward generation uses the marked approximation fixture, not an authoritative formula", () => {
    const deals = generateDeals("acc-1", 6, 3)
    expect(deals.length).toBe(CITIZEN_DEALS.perSlot)
    for (const d of deals) {
      expect(d.generationProvenance).toBe("test_fixture")
      expect(d.currency).toBe("simoleons")
      expect(d.regionalCurrencyId).toBeNull()
    }
  })

  it("regional cities get a single regional_simoleons offer drawn from held items", () => {
    const deals = generateDeals("sat-1", 6, 3, {
      currency: "regional_simoleons",
      regionalCurrencyId: "leaf_simoleons",
      heldItemIds: ["nails" as StorableId],
    })
    expect(deals).toHaveLength(1)
    const d = deals[0]
    expect(d.currency).toBe("regional_simoleons")
    expect(d.regionalCurrencyId).toBe("leaf_simoleons")
    expect(Object.keys(d.items)).toEqual(["nails"])
    // empty held pool -> no offer rather than inventing items
    expect(generateDeals("sat-1", 6, 3, { currency: "regional_simoleons", regionalCurrencyId: "leaf_simoleons", heldItemIds: [] })).toHaveLength(0)
  })

  it("refreshDeals suppresses generation during an active Epic Project", () => {
    const base = createInitialCity("acc-1", NOW)
    const epicCity: CityState = {
      ...base,
      level: 6,
      epicProjects: { ep1: { stage: 0, progress: {}, startedAt: NOW - 1000 } },
    }
    const out = refreshDeals(epicCity, NOW)
    expect(out.citizenDeals ?? []).toHaveLength(0)
    expect(out.citizenDealsSlot).not.toBe(Math.floor(NOW / CITIZEN_DEALS.slotMs))
    // completed epic project -> generation resumes
    const done: CityState = { ...epicCity, epicProjects: { ep1: { stage: 0, progress: {}, startedAt: NOW - 1000, completedAt: NOW - 500 } } }
    expect(refreshDeals(done, NOW).citizenDeals!.length).toBeGreaterThan(0)
  })
})
