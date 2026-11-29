import { describe, expect, it } from "vitest"
import fc from "fast-check"
import {
  BUILDING_BY_ID,
  FACTORY_RECIPES,
  ITEM_IDS,
  ITEM_RECIPES,
  MATERIAL_IDS,
  SIMULATED_SIMULATED_RESOURCE_REFERENCE_PRICES,
} from "../config"

const itemSet = new Set<string>(ITEM_IDS)
const materialSet = new Set<string>(MATERIAL_IDS)
const known = (id: string) => itemSet.has(id) || materialSet.has(id)

const factories = Object.values(FACTORY_RECIPES)
const shops = Object.values(ITEM_RECIPES)
const shopRecipes = shops.flatMap((s) => s.recipes.map((r) => ({ shop: s.buildingId, r })))

describe("catalogue size (Req 18.1)", () => {
  it("has at least 40 factory/store/crafting types and 60 materials and products", () => {
    expect(factories.length + shops.length).toBeGreaterThanOrEqual(40)
    expect(MATERIAL_IDS.length + ITEM_IDS.length).toBeGreaterThanOrEqual(60)
  })
})

describe("catalogue properties", () => {
  // Feature: buildit-parity-completion, Property 57: Every catalogue entry is fully specified
  // **Validates: Requirements 18.2**
  it("Property 57: every building and product entry defines cost, build time, inputs, outputs and unlock level", () => {
    const allBuildingIds = [...factories.map((f) => f.buildingId), ...shops.map((s) => s.buildingId)]
    fc.assert(
      fc.property(fc.constantFrom(...allBuildingIds), (id) => {
        const def = BUILDING_BY_ID.get(id)
        expect(def).toBeDefined()
        // Free buildings legitimately have an empty cost map (e.g. the
        // starting Small Factory); every priced component must be positive.
        for (const v of Object.values(def!.cost)) expect(v!).toBeGreaterThan(0)
        expect(Number.isFinite(def!.buildSeconds)).toBe(true)
        expect(def!.buildSeconds).toBeGreaterThan(0)
        expect(Number.isInteger(def!.unlockLevel)).toBe(true)
        expect(def!.unlockLevel).toBeGreaterThanOrEqual(1)
      }),
      { numRuns: 100 },
    )
    fc.assert(
      fc.property(fc.constantFrom(...factories.flatMap((f) => f.recipes)), (r) => {
        expect(materialSet.has(r.output)).toBe(true)
        expect(r.outputQty).toBeGreaterThan(0)
        expect(r.durationSeconds).toBeGreaterThan(0)
        expect(r.unlockLevel).toBeGreaterThanOrEqual(1)
      }),
      { numRuns: 100 },
    )
    fc.assert(
      fc.property(fc.constantFrom(...shopRecipes), ({ r }) => {
        expect(Object.keys(r.inputs).length).toBeGreaterThan(0)
        for (const q of Object.values(r.inputs)) expect(q!).toBeGreaterThan(0)
        expect(r.outputQty).toBeGreaterThan(0)
        expect(r.durationSeconds).toBeGreaterThan(0)
        expect(r.unlockLevel).toBeGreaterThanOrEqual(1)
      }),
      { numRuns: 100 },
    )
    fc.assert(
      fc.property(fc.constantFrom(...ITEM_IDS), (id) => {
        // No resident sale price exists (supply-data correction); only the
        // trade reference price must be positive.
        expect(SIMULATED_SIMULATED_RESOURCE_REFERENCE_PRICES[id]).toBeGreaterThan(0)
      }),
      { numRuns: 100 },
    )
  })

  // Feature: buildit-parity-completion, Property 60: Recipe referential integrity
  // **Validates: Requirements 18.8**
  it("Property 60: every recipe input and output id resolves to a catalogue entry", () => {
    fc.assert(
      fc.property(fc.constantFrom(...shopRecipes), ({ r }) => {
        for (const id of Object.keys(r.inputs)) expect(known(id)).toBe(true)
        expect(itemSet.has(r.output)).toBe(true)
        for (const id of Object.keys(r.outputs ?? {})) expect(itemSet.has(id)).toBe(true)
      }),
      { numRuns: 100 },
    )
    fc.assert(
      fc.property(fc.constantFrom(...factories.flatMap((f) => f.recipes)), (r) => {
        expect(materialSet.has(r.output)).toBe(true)
      }),
      { numRuns: 100 },
    )
  })
})
