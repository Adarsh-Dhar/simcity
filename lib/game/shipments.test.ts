import { describe, expect, it } from "vitest"
import { CARGO_DOCK_ID, SHIPMENTS, CITIZEN_DEALS } from "./config"
import { createInitialCity } from "./engine"
import {
  completeCitizenDeal,
  fulfillCargoShipment,
  generateDeals,
  generateShipment,
  refreshDeals,
  refreshShipments,
  shipmentTarget,
} from "./shipments"
import type { Building, CityState, StorableId } from "./types"

const NOW = 1_700_000_000_000

function dock(): Building {
  return { id: "dock-1", type: CARGO_DOCK_ID, x: 0, y: 0, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [] }
}

function cityWithDock(level = 10): CityState {
  const base = createInitialCity("acc-1", NOW)
  return refreshShipments({ ...base, level, buildings: [...base.buildings, dock()] }, NOW)
}

function stock(city: CityState, items: Partial<Record<StorableId, number>>): CityState {
  return { ...city, inventory: { ...city.inventory, ...items } }
}

describe("generation (Req 24.6, 24.8)", () => {
  it("is deterministic and produces positive quantities and rewards", () => {
    for (let slot = 0; slot < 50; slot++) {
      for (let index = 0; index < 6; index++) {
        const a = generateShipment("acc-1", 12, slot, index)
        expect(generateShipment("acc-1", 12, slot, index)).toEqual(a)
        const entries = Object.entries(a.items)
        expect(entries.length).toBeGreaterThanOrEqual(1)
        expect(entries.length).toBeLessThanOrEqual(5)
        for (const [, q] of entries) expect(Number.isInteger(q) && (q as number) > 0).toBe(true)
        expect(a.reward.simoleons).toBeGreaterThan(0)
      }
    }
    expect(generateDeals("acc-1", 5, 3)).toEqual(generateDeals("acc-1", 5, 3))
    expect(generateDeals("acc-1", 5, 3)).not.toEqual(generateDeals("acc-2", 5, 3))
  })
})

describe("Cargo_Shipments (Req 24.1-24.5)", () => {
  it("keeps 1 to 6 shipments only while a Cargo dock is built", () => {
    const base = createInitialCity("acc-1", NOW)
    expect(refreshShipments(base, NOW).cargoShipments).toBeUndefined()
    for (const level of [1, 10, 100]) {
      const city = cityWithDock(level)
      const n = city.cargoShipments?.length ?? 0
      expect(n).toBe(shipmentTarget(level))
      expect(n).toBeGreaterThanOrEqual(1)
      expect(n).toBeLessThanOrEqual(6)
    }
  })

  it("fulfills: removes items, grants the reward, replaces after the interval", () => {
    const city0 = cityWithDock()
    const s = city0.cargoShipments![0]
    const city = stock(city0, Object.fromEntries(Object.entries(s.items).map(([id, q]) => [id, (q as number) + 1])) as never)
    const res = fulfillCargoShipment(city, s.id, NOW + 1000, "k-fulfill-1")
    expect(res.ok).toBe(true)
    if (!res.ok) return
    for (const [id, q] of Object.entries(s.items)) expect(res.state.inventory[id as StorableId]).toBe(1 + 0 * (q as number))
    expect(res.state.simoleons).toBeGreaterThanOrEqual(city.simoleons + s.reward.simoleons - 0)
    const again = fulfillCargoShipment(res.state, s.id, NOW + 2000)
    expect(again.ok).toBe(false)
    const later = refreshShipments(res.state, NOW + 1000 + SHIPMENTS.replacementMs)
    const replaced = later.cargoShipments!.find((x) => x.index === s.index)!
    expect(replaced.id).not.toBe(s.id)
    expect(replaced.fulfilledAt).toBeUndefined()
  })

  it("rejects with insufficient_input and leaves the state unchanged", () => {
    const city = cityWithDock()
    const s = city.cargoShipments![0]
    const res = fulfillCargoShipment(city, s.id, NOW + 1000)
    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.error.code).toBe("insufficient_input")
      expect(Object.keys(res.error.missingInputs ?? {}).length).toBeGreaterThan(0)
    }
  })

  it("rejects an expired shipment, then replaces it after the interval", () => {
    const city0 = cityWithDock()
    const s = city0.cargoShipments![0]
    const city = stock(city0, Object.fromEntries(Object.entries(s.items).map(([id, q]) => [id, q])) as never)
    const res = fulfillCargoShipment(city, s.id, s.expiresAt)
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("expired")
    const replaced = refreshShipments(city, s.expiresAt + SHIPMENTS.replacementMs)
    expect(replaced.cargoShipments!.find((x) => x.index === s.index)!.id).not.toBe(s.id)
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
