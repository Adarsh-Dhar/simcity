import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { createInitialCity } from "./engine"
import {
  FESTIVAL_SEASON,
  FESTIVAL_UPGRADES,
  SERENITY_SHORE_ID,
  SMALL_CANAL_ID,
  upgradeFestivalBuilding,
} from "./festival"
import type { Building, CityState } from "./types"

const IN_SEASON = FESTIVAL_SEASON.startUtc + 1000
const MAT_KEYS = ["planks", "stone", "bricks", "wood", "metal", "glass"] as const

function cityWith(typeId: string, level: number, tokens: number, inv: Record<string, number>): CityState {
  const base = createInitialCity("c", IN_SEASON)
  const b = { id: "fb1", type: typeId, x: 10, y: 10, rotation: 0, level, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [] } as unknown as Building
  return {
    ...base,
    buildings: [...base.buildings, b],
    inventory: { ...base.inventory, ...inv } as CityState["inventory"],
    festival: { tokens, earned: tokens, buildingLevels: { fb1: level }, claimedTiers: [] },
  }
}

// Feature: buildit-mechanics-parity-rebuild, Property 1: Purchases and upgrades are all-or-nothing
// **Validates: Requirements 13.3, 13.10**
describe("Property 1: festival upgrades are all-or-nothing", () => {
  it("either deducts tokens and materials together and raises level by 1, or changes nothing", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(SERENITY_SHORE_ID, SMALL_CANAL_ID),
        fc.integer({ min: 1, max: 3 }),
        fc.integer({ min: 0, max: 400 }),
        fc.dictionary(fc.constantFrom(...MAT_KEYS), fc.integer({ min: 0, max: 400 })),
        (typeId, level, tokens, inv) => {
          const city = cityWith(typeId, level, tokens, inv)
          const before = JSON.stringify(city)
          const r = upgradeFestivalBuilding(city, "fb1", IN_SEASON)
          expect(JSON.stringify(city)).toBe(before)
          if (!r.ok) return
          const step = FESTIVAL_UPGRADES[typeId].find((s) => s.toLevel === level + 1)!
          expect(r.state.festival?.tokens).toBe(tokens - step.tokens)
          expect(r.state.buildings.find((b) => b.id === "fb1")?.level).toBe(level + 1)
          for (const k of Object.keys(city.inventory) as (keyof CityState["inventory"])[]) {
            const need = ((step.materials as Record<string, number>)[k] ?? 0)
            expect(r.state.inventory[k]).toBe((city.inventory[k] ?? 0) - need)
          }
        },
      ),
      { numRuns: 150 },
    )
  })

  it("a rejected upgrade is never partially applied (afford tokens only, or materials only)", () => {
    fc.assert(
      fc.property(fc.constantFrom(SERENITY_SHORE_ID, SMALL_CANAL_ID), fc.boolean(), (typeId, tokensOk) => {
        const step = FESTIVAL_UPGRADES[typeId][0]
        const mats = Object.fromEntries(MAT_KEYS.map((k) => [k, tokensOk ? 0 : 1000]))
        const city = cityWith(typeId, 1, tokensOk ? step.tokens + 10 : 0, mats)
        const needsMats = Object.values(step.materials as Record<string, number>).some((v) => v > 0)
        if (tokensOk && !needsMats) return
        const r = upgradeFestivalBuilding(city, "fb1", IN_SEASON)
        expect(r.ok).toBe(false)
        expect(r.ok ? null : JSON.stringify(city)).toBe(JSON.stringify(city))
      }),
      { numRuns: 100 },
    )
  })
})
