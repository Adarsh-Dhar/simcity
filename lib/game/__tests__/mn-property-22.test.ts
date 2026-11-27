// Feature: mayors-network-online, Property 22: Inter-city transfers conserve item quantity
// **Validates: Requirements 26.10**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { ITEM_IDS, MATERIAL_IDS, RESOURCES, THEMED_REGIONS } from "../config"
import { createSatelliteCity, transferItems } from "../satellite"
import { BASE_TIME, freshCity } from "../test-utils"
import type { CityState } from "../types"

const IDS: string[] = [...RESOURCES, ...MATERIAL_IDS, ...ITEM_IDS]
const idArb = fc.constantFrom(...IDS, "not_an_item")
const stockArb = fc.dictionary(fc.constantFrom(...IDS), fc.integer({ min: 0, max: 60 }), { maxKeys: 8 })
// Mix of valid, zero, negative, fractional and oversized quantities.
const qtyArb = fc.oneof(fc.integer({ min: 1, max: 40 }), fc.integer({ min: -3, max: 100 }), fc.double({ min: -2, max: 5, noNaN: true }))
const itemsArb = fc.dictionary(idArb, qtyArb, { maxKeys: 6 })

function withStock(city: CityState, stock: Record<string, number>): CityState {
  return { ...city, inventory: { ...city.inventory, ...stock } }
}

function totals(a: CityState, b: CityState): Record<string, number> {
  const out: Record<string, number> = {}
  for (const inv of [a.inventory, b.inventory]) {
    for (const [k, v] of Object.entries(inv)) out[k] = (out[k] ?? 0) + (v ?? 0)
  }
  return out
}

describe("Property 22: Inter-city transfers conserve item quantity", () => {
  it("total quantity across both cities is unchanged by any transfer, in either direction", () => {
    fc.assert(
      fc.property(stockArb, stockArb, itemsArb, fc.boolean(), (mainStock, satStock, items, toSatellite) => {
        const main = withStock(freshCity("main", BASE_TIME), mainStock)
        const sat = withStock(createSatelliteCity("sat", "a", THEMED_REGIONS.find((r) => r.id === "forest")!.id, 12, BASE_TIME), satStock)
        const [src, dst] = toSatellite ? [main, sat] : [sat, main]
        const before = totals(src, dst)
        const r = transferItems(src, dst, items)
        const after = r.ok ? totals(r.source, r.destination) : before
        expect(after).toEqual(before)
        if (!r.ok) {
          // Rejection leaves inputs untouched (pure function).
          expect(totals(src, dst)).toEqual(before)
        }
      }),
      { numRuns: 200 },
    )
  })

  it("accepted transfers exercise both outcomes", () => {
    const main = withStock(freshCity("main", BASE_TIME), { timber: 10 })
    const sat = createSatelliteCity("sat", "a", THEMED_REGIONS.find((r) => r.id === "forest")!.id, 12, BASE_TIME)
    expect(transferItems(main, sat, { timber: 5 }).ok).toBe(true)
    expect(transferItems(main, sat, { timber: 50 }).ok).toBe(false)
  })
})
