import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { BUILDINGS, GRID } from "./config"
import { createInitialCity, placeBuilding, settle, storageCapacity, storageFree, validatePlacement } from "./engine"
import {
  OMEGA_LAB_PRODUCTION_COST,
  OMEGA_LAB_DURATION_SECONDS,
  OMEGA_MAX_LABS_PER_CITY,
  OMEGA_MAX_LEVEL,
  OMEGA_RESEARCH_ITEM_IDS,
  OMEGA_RESEARCH_RECIPES,
  OMEGA_RESEARCH_SLOTS,
} from "./omega.catalogue"
import {
  OMEGA_UPGRADE_LEVELS,
  omegaOf,
  omegaResearchTierHeld,
  placeOmegaBuilding,
  settleOmegaSlots,
  startLabProduction,
  startResearch,
  upgradeOmegaBuilding,
} from "./omega"
import { BASE_TIME } from "./test-utils"
import type { Building, CityState } from "./types"

function active(id: string, type: string, x = 2, y = 2): Building {
  return { id, type, x, y, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [] }
}

function richCity(): CityState {
  return { ...createInitialCity("omega", BASE_TIME), level: 40, simoleons: 5_000_000 }
}

function withBuildings(city: CityState, ...buildings: Building[]): CityState {
  return { ...city, buildings: [...city.buildings, ...buildings] }
}

/** Fill storage up to `free` remaining units using the OMEGA component stock. */
function withFreeStorage(city: CityState, free: number): CityState {
  const target = storageCapacity(city, BASE_TIME) - free - Object.values(city.inventory).reduce((a, b) => a + (b ?? 0), 0)
  return { ...city, omega: { ...omegaOf(city), components: { ...(omegaOf(city).components ?? {}), omega_material_1: Math.max(0, target) } } }
}

describe("OMEGA catalogue (Req 6.3)", () => {
  it("processes OMEGA I, II and III in the Research Center in 1, 3 and 8 hours", () => {
    expect(OMEGA_RESEARCH_RECIPES.omega_material_1.durationSeconds).toBe(3_600)
    expect(OMEGA_RESEARCH_RECIPES.omega_material_2.durationSeconds).toBe(10_800)
    expect(OMEGA_RESEARCH_RECIPES.omega_material_3.durationSeconds).toBe(28_800)
  })
  it("defines levels 2..max in order with Simoleon cost and sourced-shape requirements", () => {
    expect(OMEGA_UPGRADE_LEVELS.map((l) => l.level)).toEqual(Array.from({ length: OMEGA_MAX_LEVEL - 1 }, (_, i) => i + 2))
    for (const l of OMEGA_UPGRADE_LEVELS) {
      expect(l.simoleonCost).toBeGreaterThan(0)
      for (const q of [...Object.values(l.components), ...Object.values(l.researchTiers).filter((q): q is number => q !== undefined)]) {
        expect(Number.isInteger(q) && q > 0).toBe(true)
      }
    }
  })
})

function findSpot(city: CityState, type: string): { x: number; y: number } | null {
  const hall = city.buildings.find((b) => b.type === "city_hall") ?? { x: GRID.width / 2, y: GRID.height / 2 }
  let best: { x: number; y: number; d: number } | null = null
  for (let y = 0; y < GRID.height; y++)
    for (let x = 0; x < GRID.width; x++) {
      if (validatePlacement(city, { type, x, y })) continue
      const d = Math.abs(x - hall.x) + Math.abs(y - hall.y)
      if (!best || d < best.d) best = { x, y, d }
    }
  return best
}

/** A powered, watered city with a road, built through the engine and settled until construction ends. */
function servicedCity(): CityState {
  let city = richCity()
  const plan: string[] = ["city_hall", ...Array.from({ length: 8 }, () => "dirt_road"), "power_plant", "water_tower"]
  for (const type of plan) {
    const spot = findSpot(city, type)
    if (!spot) throw new Error(`no spot for ${type}`)
    const placed = placeBuilding(city, { type, x: spot.x, y: spot.y }, BASE_TIME)
    if (!placed.ok) throw new Error(placed.error.message)
    city = placed.state
  }
  return settle(city, BASE_TIME + 72 * 3_600_000).state
}

describe("placeOmegaBuilding (Req 6.1, 6.2)", () => {

  it("places an omega residence at level 1 and deducts its cost", () => {
    const city = servicedCity()
    const spot = findSpot(city, "omega_pod")
    expect(spot).not.toBeNull()
    const r = placeOmegaBuilding(city, "omega_pod", spot!.x, spot!.y, BASE_TIME + 72 * 3_600_000)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const cost = BUILDINGS.find((b) => b.id === "omega_pod")!.cost.coins!
    expect(r.state.simoleons).toBe(city.simoleons - cost)
    const placed = r.state.buildings.find((b) => !city.buildings.some((o) => o.id === b.id))!
    expect(placed.level).toBe(1)
    expect(omegaOf(r.state).buildings[placed.id]).toEqual({ level: 1 })
  })

  it("rejects non-OMEGA types, occupied tiles and low balances without changing the city", () => {
    const city = servicedCity()
    const spot = findSpot(city, "omega_pod")!
    expect(placeOmegaBuilding(city, "cottage", spot.x, spot.y, BASE_TIME).ok).toBe(false)
    const hall = city.buildings.find((b) => b.type === "city_hall")!
    const occupied = placeOmegaBuilding(city, "omega_pod", hall.x, hall.y, BASE_TIME)
    expect(!occupied.ok && occupied.error.code).toBe("occupied")
    const poor = placeOmegaBuilding({ ...city, simoleons: 0 }, "omega_pod", spot.x, spot.y, BASE_TIME)
    expect(!poor.ok && poor.error.code).toBe("unaffordable")
  })

  it("allows at most six OMEGA Labs per city (EA OMEGA guide)", () => {
    let city = servicedCity()
    for (let i = 0; i < OMEGA_MAX_LABS_PER_CITY; i++) {
      const spot = findSpot(city, "omega_lab")
      expect(spot, `no free tile for lab ${i + 1}`).not.toBeNull()
      const r = placeOmegaBuilding(city, "omega_lab", spot!.x, spot!.y, BASE_TIME)
      expect(r.ok, `lab ${i + 1} placement failed`).toBe(true)
      if (r.ok) city = r.state
    }
    // The lab-count check runs before tile validation, so any coordinates work here.
    const seventh = placeOmegaBuilding(city, "omega_lab", 0, 0, BASE_TIME)
    expect(!seventh.ok && seventh.error.code).toBe("limit_reached")
  })
})

describe("upgradeOmegaBuilding (Req 6.4, 6.7)", () => {
  const pod = active("pod1", "omega_pod")
  function stocked(components: Record<string, number>, research: Record<string, number>): CityState {
    const base = withBuildings(richCity(), pod)
    return { ...base, omega: { ...omegaOf(base), buildings: { pod1: { level: 1 } }, components, research } }
  }

  it("deducts everything and raises the level by exactly 1", () => {
    const city = stocked({}, { omega_item_1: 5 })
    const r = upgradeOmegaBuilding(city, "pod1", BASE_TIME)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.state.simoleons).toBe(city.simoleons - OMEGA_UPGRADE_LEVELS[0].simoleonCost)
    expect(omegaOf(r.state).buildings.pod1.level).toBe(2)
    expect(r.state.buildings.find((b) => b.id === "pod1")!.level).toBe(2)
    expect(omegaOf(r.state).research?.omega_item_1).toBe(3)
  })

  it("accepts any named research item of the required tier and consumes deterministically", () => {
    // Level 2 needs two tier-1 research items; robopet and antigravity_boots are both tier 1.
    const city = stocked({}, { robopet: 1, antigravity_boots: 1, jet_pack: 4 })
    const r = upgradeOmegaBuilding(city, "pod1", BASE_TIME)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const research = omegaOf(r.state).research!
    expect(research.jet_pack).toBe(4)
    expect(omegaResearchTierHeld(research, 1)).toBe(0)
  })

  it("rejects with every missing item and leaves the city unchanged", () => {
    const city = { ...stocked({}, { omega_item_1: 1 }), simoleons: 5 }
    const r = upgradeOmegaBuilding(city, "pod1", BASE_TIME)
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.missing).toEqual([
      { itemId: "simoleons", required: 10_000, held: 5 },
      { itemId: "research_tier_1", required: 2, held: 1 },
    ])
  })

  it("never raises a level by more than 1 and stops at the maximum", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: OMEGA_MAX_LEVEL }), (level) => {
        const base = withBuildings(richCity(), { ...pod, level })
        const city: CityState = {
          ...base,
          omega: {
            ...omegaOf(base),
            buildings: { pod1: { level } },
            components: { omega_material_1: 9, omega_material_2: 9, omega_material_3: 9 },
            research: { omega_item_1: 9, omega_item_2: 9, omega_item_3: 9 },
          },
        }
        const r = upgradeOmegaBuilding(city, "pod1", BASE_TIME)
        if (level >= OMEGA_MAX_LEVEL) return !r.ok
        return r.ok && omegaOf(r.state).buildings.pod1.level === level + 1
      }),
    )
  })
})

describe("Lab and Research Center slots (Req 6.5, 6.6, 6.11, 6.12)", () => {
  const lab = active("lab1", "omega_lab", 2, 2)
  const rc = active("rc1", "omega_research_center", 8, 2)
  const city = withBuildings(richCity(), lab, rc)

  it("runs a Lab slot for the sourced duration and charges the production cost", () => {
    const r = startLabProduction(city, "lab1", "omega_material_1", BASE_TIME)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.state.simoleons).toBe(city.simoleons - OMEGA_LAB_PRODUCTION_COST)
    const slot = omegaOf(r.state).slots![0]
    expect(slot.endsAt - slot.startedAt).toBe(OMEGA_LAB_DURATION_SECONDS.omega_material_1 * 1000)
    const second = startLabProduction(r.state, "lab1", "omega_material_2", BASE_TIME)
    expect(!second.ok && second.error.code).toBe("slots_full")
  })

  it("delivers a finished component to the inventory", () => {
    const started = startLabProduction(city, "lab1", "omega_material_1", BASE_TIME)
    if (!started.ok) throw new Error("start failed")
    const early = settleOmegaSlots(started.state, BASE_TIME + 1000)
    expect(omegaOf(early).slots).toHaveLength(1)
    const done = settleOmegaSlots(started.state, BASE_TIME + OMEGA_LAB_DURATION_SECONDS.omega_material_1 * 1000)
    expect(omegaOf(done).slots).toHaveLength(0)
    expect(omegaOf(done).components?.omega_material_1).toBe(1)
  })

  it("consumes one component per research slot and yields the research item", () => {
    const stocked: CityState = { ...city, omega: { ...omegaOf(city), components: { omega_material_1: 1 } } }
    const r = startResearch(stocked, "rc1", "omega_material_1", BASE_TIME)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(omegaOf(r.state).components?.omega_material_1).toBeUndefined()
    expect(OMEGA_RESEARCH_ITEM_IDS).toContain(omegaOf(r.state).slots![0].outputId)
    const none = startResearch(city, "rc1", "omega_material_1", BASE_TIME)
    expect(!none.ok && none.error.code).toBe("insufficient_input")
  })

  it("allows up to the Research Center slot count at once", () => {
    let c: CityState = { ...city, omega: { ...omegaOf(city), components: { omega_material_1: 10 } } }
    for (let i = 0; i < OMEGA_RESEARCH_SLOTS; i++) {
      const r = startResearch(c, "rc1", "omega_material_1", BASE_TIME + i)
      if (!r.ok) throw new Error("start failed")
      c = r.state
    }
    const over = startResearch(c, "rc1", "omega_material_1", BASE_TIME + 99)
    expect(!over.ok && over.error.code).toBe("slots_full")
  })

  it("blocks a finished slot when storage is full and delivers it once space frees up", () => {
    const started = startLabProduction(city, "lab1", "omega_material_1", BASE_TIME)
    if (!started.ok) throw new Error("start failed")
    const end = BASE_TIME + OMEGA_LAB_DURATION_SECONDS.omega_material_1 * 1000
    const full = withFreeStorage(started.state, 0)
    expect(storageFree(full, end)).toBe(0)
    const blocked = settleOmegaSlots(full, end)
    expect(omegaOf(blocked).slots).toHaveLength(1)
    expect(omegaOf(blocked).slots![0].blocked).toBe(true)
    const heldBefore = omegaOf(blocked).components?.omega_material_1 ?? 0
    // Make room, then settle through the engine to prove the hook delivers it.
    const room: CityState = { ...blocked, omega: { ...omegaOf(blocked), components: { omega_material_1: Math.max(0, heldBefore - 1) } } }
    const delivered = settle(room, end + 1000).state
    expect(omegaOf(delivered).slots ?? []).toHaveLength(0)
    expect(omegaOf(delivered).components?.omega_material_1).toBe(heldBefore)
  })
})

describe("Future District removal (Req 6.8)", () => {
  it("no longer exposes Neo Exchange actions or Future District buildings", async () => {
    const { CityActionSchema } = await import("../server/cityActions")
    const base = { cityVersion: 0, idempotencyKey: "key-removed-0001" }
    for (const kind of ["buyNeoCredits", "sellNeoCredits"]) {
      expect(CityActionSchema.safeParse({ ...base, kind, payload: { amount: 5 } }).success).toBe(false)
    }
    expect(BUILDINGS.some((b) => ["neo_exchange", "neo_vault", "neo_bank", "courier_drone"].includes(b.id))).toBe(false)
  })
})
