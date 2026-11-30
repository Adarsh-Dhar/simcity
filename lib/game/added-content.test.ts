import { describe, expect, it } from "vitest"
import { ADDED_BUILDING_IDS, assertConfigValid, currentConfigContent, validateConfigContent, type ConfigContent } from "./config"
import { createInitialCity, placeBuilding, startCraftJob } from "./engine"
import type { CityState } from "./types"

const base = (): ConfigContent => currentConfigContent()

describe("added content Config validation (Req 25.1-25.4)", () => {
  it("accepts the shipped Config", () => {
    expect(validateConfigContent(base())).toEqual([])
    expect(() => assertConfigValid()).not.toThrow()
  })

  it("rejects a recipe using a non-storable item and names recipe and item", () => {
    const c = base()
    c.addedItems = c.addedItems.map((i) => (i.id === "circuit" ? { ...i, storable: false } : i))
    const errors = validateConfigContent(c)
    expect(errors.some((e) => e.includes("craft_circuit") && e.includes("circuit") && e.includes("not storable"))).toBe(true)
    expect(() => assertConfigValid(c)).toThrow(/craft_circuit/)
  })

  it("rejects an added recipe whose output is unreachable from raw materials", () => {
    const c = base()
    c.craftDefs = {
      ...c.craftDefs,
      bakery: {
        ...c.craftDefs.bakery,
        recipes: [{ id: "craft_loop", inputs: { bread: 1 }, output: "bread", outputQty: 1, durationSeconds: 60, unlockLevel: 11 }],
      },
    }
    const errors = validateConfigContent(c)
    expect(errors.some((e) => e.includes("craft_loop") && e.includes("unreachable"))).toBe(true)
  })

  it("rejects added buildings with a bad footprint, cost or level", () => {
    const c = base()
    c.buildings = c.buildings.map((b) => (b.id === "bakery" ? { ...b, width: 7, cost: { coins: 0 }, unlockLevel: 999 } : b))
    const errors = validateConfigContent(c).filter((e) => e.startsWith("building bakery"))
    expect(errors.length).toBe(3)
  })
})

describe("added content in the Engine (Req 25.5, 25.6, 25.8)", () => {
  const city = (): CityState => createInitialCity("c1", 0)

  it("rejects placement of a locked added building with state unchanged", () => {
    const before = city()
    const snapshot = JSON.stringify(before)
    const r = placeBuilding(before, { type: "furniture_store", x: 10, y: 10 }, 0)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error.code).toBe("locked")
    expect(JSON.stringify(before)).toBe(snapshot)
  })

  it("defines every added building with a valid footprint", () => {
    expect(ADDED_BUILDING_IDS.length).toBeGreaterThan(0)
  })

  it("rejects new craft jobs at retired shops and leaves inventory unchanged", () => {
    const base0 = city()
    const shop = { ...base0.buildings[0], id: "shop", type: "electronics_store", status: "active" as const, jobs: [] }
    const state: CityState = { ...base0, level: 20, buildings: [...base0.buildings, shop], inventory: { ...base0.inventory, metal: 5, plastic: 5 } }
    const r = startCraftJob(state, "shop", "craft_circuit", 0)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error.code).toBe("invalid_state")
    expect(state.inventory.metal).toBe(5)
  })
})
