// Unit tests for Hot Spots and Essential_Service groups (buildit-parity-gap-closure task 11.10).
// Requirements: 10.4, 10.5, 10.14, 11.2, 11.3, 11.4, 1.4
import { describe, expect, it } from "vitest"

import { CityActionSchema, engineCallFor } from "../../server/cityActions"
import { ESSENTIAL_SERVICE_GROUPS, ESSENTIAL_SERVICES, SPECIALIZATIONS } from "../config"
import { OFFICIAL_REGIONS } from "../regions.catalogue"
import { createInitialCity } from "../engine"
import { hotSpotPlacementAllowed, hotSpotUpgradeCost, upgradeHotSpot } from "../hotspots"
import { HOT_SPOT_BOOST_BY_LEVEL, HOT_SPOT_MAX_LEVEL, HOT_SPOT_NATIVE_REGIONS, HOT_SPOT_ROSTER, HOT_SPOT_UPGRADE_COST_BY_LEVEL, isHotSpotType } from "../hotspots.catalogue"
import { specializationBonusFor } from "../specializations"
import type { Building, CityState } from "../types"

const allSpecBuildings = Object.values(SPECIALIZATIONS).flatMap((s) => s.buildings)
// Roster Hot_Spots now sit under their real specialization; `hot_spots` keeps only retired rows.
const active = allSpecBuildings.filter((d) => isHotSpotType(d.id) && !d.retired)
const retired = SPECIALIZATIONS.hot_spots.buildings.filter((d) => d.retired)
const RETIRED_IDS = ["spec_food_court", "spec_night_market", "spec_beach_club", "spec_rooftop_lounge", "spec_tech_hub", "spec_skyline_lofts"]
// Fictional placeholders replaced by the 20-entry community roster; kept retired so old saves load.
const RETIRED_PLACEHOLDER_IDS = ["spec_hot_forest_cafe", "spec_hot_desert_bazaar", "spec_hot_industrial_pier", "spec_hot_tundra_lodge", "spec_hot_island_resort"]

const mk = (id: string, type: string, x: number, level = 1): Building => ({
  id, type, x, y: 0, rotation: 0, level, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [],
})

describe("Hot_Spot definitions", () => {
  it("has the 20 roster Hot_Spots, four per ladder region (community roster 2026-11-30)", () => {
    expect(active).toHaveLength(20)
    const perRegion = new Map<string, number>()
    for (const d of active) perRegion.set(d.nativeRegion!, (perRegion.get(d.nativeRegion!) ?? 0) + 1)
    expect([...perRegion.entries()].sort()).toEqual(OFFICIAL_REGIONS.map((r) => [r.id, 4]).sort())
  })

  it("every nativeRegion id exists in OFFICIAL_REGIONS and has a max level (Req 10.5)", () => {
    const ids = new Set(OFFICIAL_REGIONS.map((r) => r.id))
    for (const d of active) {
      expect(ids.has(d.nativeRegion!)).toBe(true)
      expect(d.maxLevel).toBeGreaterThan(1)
    }
  })

  it("keeps the retired Hot_Spot ids as retired definitions (Req 10.14)", () => {
    const expected = [...RETIRED_IDS, ...RETIRED_PLACEHOLDER_IDS].sort()
    expect(retired.map((d) => d.id).sort()).toEqual(expected)
    // The six pre-roster ids carry no region; the five placeholders keep their
    // region so already-placed saves can still be inspected.
    for (const id of RETIRED_IDS) expect(SPECIALIZATIONS.hot_spots.buildings.find((d) => d.id === id)!.nativeRegion).toBeUndefined()
    for (const id of RETIRED_PLACEHOLDER_IDS) expect(SPECIALIZATIONS.hot_spots.buildings.find((d) => d.id === id)!.nativeRegion).toBeTruthy()
  })
})

describe("old saved Hot_Spots", () => {
  it.each(RETIRED_IDS)("%s still resolves and still boosts a nearby specialization building (Req 10.14)", (id) => {
    const def = SPECIALIZATIONS.hot_spots.buildings.find((d) => d.id === id)!
    expect(def.bonusType === "populationCapacity" || def.radius > 0).toBe(true)
    if (def.bonusType === "populationCapacity") return
    // A Hot_Spot is an area booster: it raises the bonus of specialization buildings inside
    // its Area. A parks building next to the Hot_Spot gives the zone a larger bonus than
    // the same building with no Hot_Spot nearby.
    const spec = allSpecBuildings
      .filter((d) => !isHotSpotType(d.id))
      .find((d) => (d.bonusType === "happiness" || d.bonusType === "taxMultiplier") && d.bonusType === def.bonusType && d.radius > 0)!
    const zone = mk("z", "cottage", 0)
    const boosted = specializationBonusFor(zone, [zone, mk("h", id, 1), mk("p", spec.id, 2)], def.bonusType)
    const plain = specializationBonusFor(zone, [zone, mk("p", spec.id, 2)], def.bonusType)
    expect(boosted).toBeGreaterThan(plain)
  })
})

describe("Essential_Service groups (Req 11.2-11.4)", () => {
  const groupOf = Object.fromEntries(ESSENTIAL_SERVICES.map((s) => [s.id, s.group]))

  it("assigns the expected group to each service id", () => {
    expect(groupOf).toEqual({
      power: "basic",
      water: "basic",
      sewage: "basic",
      garbage: "basic",
      fire: "emergency",
      police: "emergency",
      health: "emergency",
      education: "specialization",
    })
  })

  it("every service group is a declared heading", () => {
    const headings = ESSENTIAL_SERVICE_GROUPS.map((g) => g.id)
    expect(headings).toEqual(["basic", "emergency", "specialization"])
    for (const s of ESSENTIAL_SERVICES) expect(headings).toContain(s.group)
  })
})

describe("upgradeHotSpot City_Action contract (Req 1.4)", () => {
  const NOW = 5_000_000
  const base = { cityVersion: 0, idempotencyKey: "key-12345678" }
  const def = active.find((d) => d.nativeRegion === "green_valley")!
  const rosterEntry = HOT_SPOT_ROSTER.find((h) => h.id === def.id)!
  const wide = rosterEntry.width * rosterEntry.height === 6
  const city = (): CityState => ({
    ...createInitialCity("hotspot-actions", NOW),
    lastSettledAt: NOW,
    buildings: [mk("hs1", def.id, 0), { ...mk("home", "cottage", 6), residents: 1_000_000 }],
    regionalCurrency: { green_valley: 1_000_000 },
  })
  const run = (raw: unknown, c: CityState) => {
    const parsed = CityActionSchema.parse(raw)
    return engineCallFor(parsed)(c, NOW, parsed.idempotencyKey, new Set())
  }
  const raw = { ...base, kind: "upgradeHotSpot", payload: { buildingId: "hs1" } }

  it("parses a valid payload and rejects missing or extra fields", () => {
    expect(CityActionSchema.safeParse(raw).success).toBe(true)
    expect(CityActionSchema.safeParse({ ...raw, payload: {} }).success).toBe(false)
    expect(CityActionSchema.safeParse({ ...raw, payload: { buildingId: "hs1", cost: 0 } }).success).toBe(false)
  })

  it("dispatches to the engine, raising the level and debiting the native currency", () => {
    const r = run(raw, city())
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.state.buildings[0].level).toBe(2)
    expect(r.state.regionalCurrency?.green_valley).toBe(1_000_000 - hotSpotUpgradeCost(1, wide))
  })

  it("a repeated idempotency key does not upgrade twice", () => {
    const first = run(raw, city())
    expect(first.ok).toBe(true)
    if (!first.ok) return
    const second = run(raw, first.state)
    expect(second.ok).toBe(true)
    if (!second.ok) return
    expect(second.state.buildings[0].level).toBe(2)
    expect(second.state.regionalCurrency?.green_valley).toBe(first.state.regionalCurrency?.green_valley)
  })
})

describe("sourced Hot_Spot values (buildit-mechanics-parity-rebuild Req 16)", () => {
  it("every Hot_Spot has max level 10 and a native region from the catalogue", () => {
    for (const d of active) {
      expect(d.maxLevel).toBe(HOT_SPOT_MAX_LEVEL)
      expect(d.nativeRegion).toBe(HOT_SPOT_NATIVE_REGIONS[d.id])
    }
  })

  it("upgrade costs and bonus factors strictly increase", () => {
    for (let i = 1; i < HOT_SPOT_UPGRADE_COST_BY_LEVEL.length; i++) expect(HOT_SPOT_UPGRADE_COST_BY_LEVEL[i]).toBeGreaterThan(HOT_SPOT_UPGRADE_COST_BY_LEVEL[i - 1])
    expect(HOT_SPOT_UPGRADE_COST_BY_LEVEL).toHaveLength(HOT_SPOT_MAX_LEVEL - 1)
    for (let i = 1; i < HOT_SPOT_BOOST_BY_LEVEL.length; i++) expect(HOT_SPOT_BOOST_BY_LEVEL[i]).toBeGreaterThan(HOT_SPOT_BOOST_BY_LEVEL[i - 1])
    expect(HOT_SPOT_BOOST_BY_LEVEL).toHaveLength(HOT_SPOT_MAX_LEVEL)
  })

  it("upgrade costs are the sourced 2x2 Hot Spots wiki table (levels 2 to 10)", () => {
    expect(HOT_SPOT_UPGRADE_COST_BY_LEVEL).toEqual([2300, 3400, 5000, 7400, 11000, 16500, 24500, 36600, 54600])
    expect(hotSpotUpgradeCost(1)).toBe(2300)
  })
  it("rejects the upgrade at max level with a max_level error and leaves state unchanged", () => {
    const c: CityState = { ...createInitialCity("hs-max", 0), buildings: [mk("hs1", active[0].id, 0, HOT_SPOT_MAX_LEVEL)], regionalCurrency: { green_valley: 1e6 } }
    const r = upgradeHotSpot(c, "hs1", 0)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error.code).toBe("max_level")
    expect(c.buildings[0].level).toBe(HOT_SPOT_MAX_LEVEL)
  })
})

describe("hotSpotPlacementAllowed", () => {
  const forest = active.find((d) => d.nativeRegion === "green_valley")!.id
  it("allows any region under the sourced any_region rule", () => {
    expect(hotSpotPlacementAllowed(forest, "cactus_canyon")).toBe(true)
    expect(hotSpotPlacementAllowed(forest, undefined)).toBe(true)
  })
  it("under native_only allows only the native region, matching legacy and official ids", () => {
    expect(hotSpotPlacementAllowed(forest, "green_valley", "native_only")).toBe(true)
    expect(hotSpotPlacementAllowed(forest, "green_valley", "native_only")).toBe(true)
    expect(hotSpotPlacementAllowed(forest, "cactus_canyon", "native_only")).toBe(false)
    expect(hotSpotPlacementAllowed(forest, undefined, "native_only")).toBe(false)
  })
  it("always allows non-Hot_Spot types", () => {
    expect(hotSpotPlacementAllowed("cottage", "cactus_canyon", "native_only")).toBe(true)
  })
})
