// Unit tests for Hot Spots and Essential_Service groups (buildit-parity-gap-closure task 11.10).
// Requirements: 10.4, 10.5, 10.14, 11.2, 11.3, 11.4, 1.4
import { describe, expect, it } from "vitest"

import { CityActionSchema, engineCallFor } from "../../server/cityActions"
import { ESSENTIAL_SERVICE_GROUPS, ESSENTIAL_SERVICES, SPECIALIZATIONS, THEMED_REGIONS } from "../config"
import { createInitialCity } from "../engine"
import { hotSpotUpgradeCost } from "../hotspots"
import { specializationBonusFor } from "../specializations"
import type { Building, CityState } from "../types"

const hot = SPECIALIZATIONS.hot_spots.buildings
const active = hot.filter((d) => !d.retired)
const retired = hot.filter((d) => d.retired)
const RETIRED_IDS = ["spec_food_court", "spec_night_market", "spec_beach_club", "spec_rooftop_lounge", "spec_tech_hub", "spec_skyline_lofts"]

const mk = (id: string, type: string, x: number, level = 1): Building => ({
  id, type, x, y: 0, rotation: 0, level, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [],
})

describe("Hot_Spot definitions", () => {
  it("has exactly one non-retired Hot_Spot per ladder region (Req 10.4)", () => {
    expect(active).toHaveLength(THEMED_REGIONS.length)
    expect(active.map((d) => d.nativeRegion).sort()).toEqual(THEMED_REGIONS.map((r) => r.id).sort())
  })

  it("every nativeRegion id exists in THEMED_REGIONS and has a max level (Req 10.5)", () => {
    const ids = new Set(THEMED_REGIONS.map((r) => r.id))
    for (const d of active) {
      expect(ids.has(d.nativeRegion!)).toBe(true)
      expect(d.maxLevel).toBeGreaterThan(1)
    }
  })

  it("keeps the six old Hot_Spot ids as retired definitions without a region (Req 10.14)", () => {
    expect(retired.map((d) => d.id).sort()).toEqual([...RETIRED_IDS].sort())
    for (const d of retired) expect(d.nativeRegion).toBeUndefined()
  })
})

describe("old saved Hot_Spots", () => {
  it.each(RETIRED_IDS)("%s still resolves and its bonus still applies (Req 10.14)", (id) => {
    const def = hot.find((d) => d.id === id)!
    expect(def.bonusType === "populationCapacity" || def.radius > 0).toBe(true)
    if (def.bonusType === "populationCapacity") return
    const zone = mk("z", "cottage", 0)
    const bonus = specializationBonusFor(zone, [zone, mk("h", id, 1)], def.bonusType)
    expect(bonus).toBeGreaterThan(0)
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
  const def = active.find((d) => d.nativeRegion === "forest")!
  const city = (): CityState => ({
    ...createInitialCity("hotspot-actions", NOW),
    lastSettledAt: NOW,
    buildings: [mk("hs1", def.id, 0)],
    regionalCurrency: { forest: 1_000_000 },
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
    expect(r.state.regionalCurrency?.forest).toBe(1_000_000 - hotSpotUpgradeCost(1))
  })

  it("a repeated idempotency key does not upgrade twice", () => {
    const first = run(raw, city())
    expect(first.ok).toBe(true)
    if (!first.ok) return
    const second = run(raw, first.state)
    expect(second.ok).toBe(true)
    if (!second.ok) return
    expect(second.state.buildings[0].level).toBe(2)
    expect(second.state.regionalCurrency?.forest).toBe(first.state.regionalCurrency?.forest)
  })
})
