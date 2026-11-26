// Feature: mayors-network-online, Property 6: Local_Save migration preserves state within caps
// **Validates: Requirements 12.11**
import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { prepareLocalSave } from "../saveMigration"
import { BUILDINGS, CURRENCY, MAX_LEVEL, SPECIAL_ITEMS, SPECIAL_ITEM_IDS } from "../../game/config"
import { createInitialCity, storageCapacity } from "../../game/engine"
import { SAVE_VERSION } from "../../accounts"
import type { Building, CityState } from "../../game/types"

const NOW = 1_800_000_000_000
const TYPES = BUILDINGS.filter((b) => !b.fixed && b.category !== "housing").map((b) => b.id)
const RESOURCE_KEYS = Object.keys(createInitialCity("x", NOW).inventory)

const arbQty = fc.oneof(fc.integer({ min: 0, max: 500 }), fc.integer({ min: 0, max: 5_000_000 }))

const arbSave = fc
  .record({
    v: fc.integer({ min: 1, max: SAVE_VERSION }),
    simoleons: fc.integer({ min: 0, max: 5_000_000_000 }),
    cityCash: fc.integer({ min: 0, max: 5_000_000_000 }),
    level: fc.integer({ min: 1, max: 500 }),
    xp: fc.integer({ min: 0, max: 10_000_000 }),
    pendingTaxes: fc.integer({ min: 0, max: 5_000_000_000 }),
    stock: fc.array(arbQty, { minLength: RESOURCE_KEYS.length, maxLength: RESOURCE_KEYS.length }),
    special: fc.array(fc.integer({ min: 0, max: 1000 }), { minLength: SPECIAL_ITEM_IDS.length, maxLength: SPECIAL_ITEM_IDS.length }),
    buildings: fc.array(fc.record({ type: fc.constantFrom(...TYPES), x: fc.integer({ min: 0, max: 15 }), y: fc.integer({ min: 0, max: 15 }), rotation: fc.constantFrom(0, 1, 2, 3) }), { maxLength: 12 }),
  })
  .map((a) => {
    const base = createInitialCity("city-1", NOW - 1000)
    const buildings: Building[] = a.buildings.map((b, i) => ({
      id: `b${i}`,
      type: b.type,
      x: b.x,
      y: b.y,
      rotation: b.rotation as Building["rotation"],
      level: 1,
      status: "active",
      endsAt: null,
      buffer: 0,
      connected: false,
      jobs: [],
    }))
    const city: CityState = {
      ...base,
      simoleons: a.simoleons,
      cityCash: a.cityCash,
      level: a.level,
      xp: a.xp,
      pendingTaxes: a.pendingTaxes,
      buildings,
      inventory: Object.fromEntries(RESOURCE_KEYS.map((k, i) => [k, a.stock[i]])) as CityState["inventory"],
      specialItems: Object.fromEntries(SPECIAL_ITEM_IDS.map((id, i) => [id, a.special[i]])) as CityState["specialItems"],
    }
    return { v: a.v, city }
  })

describe("Property 6: Local_Save migration preserves state within caps", () => {
  it("keeps buildings, inventory and progression, with every value within its configured maximum", () => {
    fc.assert(
      fc.property(arbSave, ({ v, city }) => {
        const r = prepareLocalSave({ v, city: city as unknown as Record<string, unknown> }, NOW)
        expect(r.ok).toBe(true)
        if (!r.ok) return
        const out = r.city

        // Buildings preserved.
        expect(out.buildings.map((b) => b.id)).toEqual(city.buildings.map((b) => b.id))
        expect(out.buildings.map((b) => b.type)).toEqual(city.buildings.map((b) => b.type))

        // Progression preserved up to caps.
        expect(out.level).toBe(Math.min(MAX_LEVEL, city.level))
        expect(out.xp).toBe(city.xp)
        expect(out.simoleons).toBeLessThanOrEqual(CURRENCY.cap)
        expect(out.cityCash).toBeLessThanOrEqual(CURRENCY.cap)
        expect(out.pendingTaxes).toBeLessThanOrEqual(CURRENCY.cap)
        expect(out.cityCash).toBe(Math.min(CURRENCY.cap, city.cityCash))
        expect(out.pendingTaxes).toBe(Math.min(CURRENCY.cap, city.pendingTaxes))
        if (city.simoleons < 10_000_000) expect(out.simoleons).toBe(Math.min(CURRENCY.cap, city.simoleons))

        // Special items preserved up to maxHeld.
        for (const id of SPECIAL_ITEM_IDS) {
          expect(out.specialItems[id]).toBe(Math.min(SPECIAL_ITEMS[id].maxHeld, city.specialItems[id]))
        }

        // Inventory never exceeds the input, is non-negative, and totals within Storage_Capacity.
        const cap = storageCapacity({ buildings: out.buildings })
        let total = 0
        let inputTotal = 0
        for (const k of RESOURCE_KEYS) {
          const q = (out.inventory as Record<string, number>)[k]
          const orig = (city.inventory as Record<string, number>)[k]
          expect(q).toBeGreaterThanOrEqual(0)
          expect(q).toBeLessThanOrEqual(orig)
          total += q
          inputTotal += orig
        }
        expect(total).toBeLessThanOrEqual(cap)
        if (inputTotal <= cap) {
          for (const k of RESOURCE_KEYS) expect((out.inventory as Record<string, number>)[k]).toBe((city.inventory as Record<string, number>)[k])
        }
      }),
      { numRuns: 100 },
    )
  })
})
