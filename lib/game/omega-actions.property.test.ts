import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { BUILDINGS, GRID } from "./config"
import { createInitialCity, placeBuilding, settle, validatePlacement } from "./engine"
import { OMEGA_MAX_LEVEL, OMEGA_RESEARCH_ITEMS, OMEGA_RESEARCH_TIER_ITEM_IDS, OMEGA_RESIDENTIAL_TYPES, OMEGA_UPGRADE_LEVELS } from "./omega.catalogue"
import { omegaOf, omegaResearchTierHeld, placeOmegaBuilding, upgradeOmegaBuilding } from "./omega"
import { BASE_TIME } from "./test-utils"
import type { Building, CityState } from "./types"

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

function servicedCity(): CityState {
  let city: CityState = { ...createInitialCity("omega-prop", BASE_TIME), level: 40, simoleons: 5_000_000 }
  for (const type of ["city_hall", "dirt_road", "power_plant", "water_tower"]) {
    const spot = findSpot(city, type)
    if (!spot) throw new Error(`no spot for ${type}`)
    const placed = placeBuilding(city, { type, x: spot.x, y: spot.y }, BASE_TIME)
    if (!placed.ok) throw new Error(placed.error.message)
    city = placed.state
  }
  return settle(city, BASE_TIME + 72 * 3_600_000).state
}

const NOW = BASE_TIME + 72 * 3_600_000
const SERVICED = servicedCity()
const FREE_SPOTS: Record<string, { x: number; y: number }> = Object.fromEntries(
  OMEGA_RESIDENTIAL_TYPES.map((t) => [t, findSpot(SERVICED, t)!]),
)
const HALL = SERVICED.buildings.find((b) => b.type === "city_hall")!

describe("OMEGA place and upgrade are all-or-nothing", () => {
  // Feature: buildit-mechanics-parity-rebuild, Property 1: Purchases and upgrades are all-or-nothing
  it("placement succeeds iff the type is OMEGA, the tile is free and the balance covers the cost", () => {
    /** **Validates: Requirements 6.1, 6.2** */
    fc.assert(
      fc.property(
        fc.constantFrom(...OMEGA_RESIDENTIAL_TYPES, "cottage"),
        fc.boolean(),
        fc.double({ min: 0, max: 1.5, noNaN: true }),
        (type, freeTile, balanceFactor) => {
          const def = BUILDINGS.find((b) => b.id === type)!
          const cost = def.cost.coins ?? 0
          const simoleons = Math.floor(cost * balanceFactor)
          const city: CityState = { ...SERVICED, simoleons }
          const tile = freeTile ? (FREE_SPOTS[type] ?? FREE_SPOTS.omega_pod) : HALL
          const r = placeOmegaBuilding(city, type, tile.x, tile.y, NOW)
          const expectOk = type !== "cottage" && freeTile && simoleons >= cost
          expect(r.ok).toBe(expectOk)
          if (r.ok) {
            const created = r.state.buildings.filter((b) => !city.buildings.some((o) => o.id === b.id))
            expect(created).toHaveLength(1)
            expect(r.state.simoleons).toBe(simoleons - cost)
            expect(omegaOf(r.state).buildings[created[0].id]).toEqual({ level: 1 })
          } else {
            expect(r.error.code).toBeTruthy()
            expect(city.simoleons).toBe(simoleons)
            // The input state is never mutated and nothing is carried in the result.
            expect(city.buildings).toHaveLength(SERVICED.buildings.length)
            expect(omegaOf(city).buildings).toEqual(omegaOf(SERVICED).buildings)
          }
        },
      ),
      { numRuns: 100 },
    )
  })

  // Feature: buildit-mechanics-parity-rebuild, Property 1: Purchases and upgrades are all-or-nothing
  it("upgrade succeeds iff every requirement holds and below max level; otherwise nothing changes", () => {
    /** **Validates: Requirements 6.4, 6.7** */
    const pod = (level: number): Building => ({
      id: "pod1", type: "omega_pod", x: 2, y: 2, rotation: 0, level, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [],
    })
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: OMEGA_MAX_LEVEL }),
        fc.double({ min: 0, max: 1.5, noNaN: true }),
        fc.array(fc.double({ min: 0, max: 1.5, noNaN: true }), { minLength: 6, maxLength: 6 }),
        (level, simFactor, factors) => {
          const next = OMEGA_UPGRADE_LEVELS.find((l) => l.level === level + 1)
          const simoleons = Math.floor((next?.simoleonCost ?? 10_000) * simFactor)
          let i = 0
          const scale = (req: Record<string, number>): Record<string, number> =>
            Object.fromEntries(Object.entries(req).map(([id, q]) => [id, Math.floor(q * factors[i++ % factors.length]) + (factors[0] > 1 ? 1 : 0)]))
          const components = scale(next?.components ?? {})
          // Stock one concrete named item per required tier; the engine counts any item of the tier.
          const research: Record<string, number> = {}
          let j = 0
          for (const [tierKey, qty] of Object.entries(next?.researchTiers ?? {})) {
            if (qty === undefined) continue
            const item = OMEGA_RESEARCH_ITEMS.find((i) => i.tier === Number(tierKey))!
            research[item.id] = Math.floor(qty * factors[j++ % factors.length]) + (factors[0] > 1 ? 1 : 0)
          }
          const city: CityState = {
            ...SERVICED,
            simoleons,
            buildings: [...SERVICED.buildings, pod(level)],
            omega: { ...omegaOf(SERVICED), buildings: { pod1: { level } }, components, research },
          }
          const before = JSON.parse(JSON.stringify(city))
          const r = upgradeOmegaBuilding(city, "pod1", NOW)

          const short: string[] = []
          if (next) {
            if (simoleons < next.simoleonCost) short.push("simoleons")
            for (const [id, q] of Object.entries(next.components)) if ((components[id] ?? 0) < q) short.push(id)
            for (const [tierKey, q] of Object.entries(next.researchTiers)) {
              if (q === undefined) continue
              const tier = Number(tierKey) as 1 | 2 | 3
              if (omegaResearchTierHeld(research, tier) < q) short.push(OMEGA_RESEARCH_TIER_ITEM_IDS[tier])
            }
          }
          const expectOk = !!next && level < OMEGA_MAX_LEVEL && short.length === 0
          expect(r.ok).toBe(expectOk)
          expect(city).toEqual(before)
          if (r.ok) {
            expect(r.state.simoleons).toBe(simoleons - next!.simoleonCost)
            expect(r.state.buildings.find((b) => b.id === "pod1")!.level).toBe(level + 1)
            expect(omegaOf(r.state).buildings.pod1.level).toBe(level + 1)
            for (const [id, q] of Object.entries(next!.components)) expect(omegaOf(r.state).components?.[id] ?? 0).toBe(components[id] - q)
            for (const [tierKey, q] of Object.entries(next!.researchTiers)) {
              if (q === undefined) continue
              const tier = Number(tierKey)
              expect(omegaResearchTierHeld(omegaOf(r.state).research, tier)).toBe(omegaResearchTierHeld(research, tier) - q)
            }
          } else if (next) {
            expect(r.error.code).toBe("unaffordable")
            expect((r.missing ?? []).map((m) => m.itemId).sort()).toEqual([...short].sort())
          } else {
            expect(r.error.code).toBe("limit_reached")
          }
        },
      ),
      { numRuns: 200 },
    )
  })
})
