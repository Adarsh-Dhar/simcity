import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { createInitialCity } from "./engine"
import { VU_TOWER } from "./tuning"
import { completeRecoveryAction, launchVuDisaster } from "./vu"
import { DISASTER_CATALOGUE } from "./vu.catalogue"
import type { Building, CityState, SpecialItemId } from "./types"

const NOW = 50_000_000
const mk = (id: string, type: string, x: number, y: number): Building => ({
  id, type, x, y, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [],
})

// Feature: buildit-mechanics-parity-rebuild, Property 12: Recovery completion restores pre-disaster state
describe("Property 12: Recovery completion restores pre-disaster state", () => {
  it("restores the exact snapshot iff every recovery action is done, crediting the reward once", () => {
    /** **Validates: Requirements 9.10, 9.11** */
    fc.assert(
      fc.property(
        fc.constantFrom(...DISASTER_CATALOGUE),
        fc.integer({ min: 0, max: 5 }),
        fc.integer({ min: 0, max: 5 }),
        fc.boolean(),
        fc.integer({ min: 0, max: 1000 }),
        (spec, bx, by, doAll, seed) => {
          const base = createInitialCity("vu-p12", NOW)
          const specialItems: Partial<Record<SpecialItemId, number>> = {}
          for (const [id, qty] of Object.entries(spec.requiredItems) as [SpecialItemId, number][]) specialItems[id] = qty
          const house = mk("target", "house", bx, by)
          const inventory: Record<string, number> = { ...(base.inventory as Record<string, number>) }
          for (const a of spec.recoveryLoop) inventory[a.materialId] = (inventory[a.materialId] ?? 0) + a.quantity
          const city: CityState = {
            ...base,
            buildings: [mk("vu", VU_TOWER.buildingId, 39, 39), house],
            specialItems: specialItems as CityState["specialItems"],
            inventory: inventory as CityState["inventory"],
            vu: { points: 0, level: 18 },
          }
          const launched = launchVuDisaster(city, spec.id, bx, by, NOW)
          expect(launched.ok).toBe(true)
          if (!launched.ok) return
          let state = launched.state
          expect(state.buildings.find((b) => b.id === "target")?.damage).toBeDefined()

          // Deterministic rotation of the action order, optionally dropping the last one.
          const ids = spec.recoveryLoop.map((a) => a.id)
          const k = seed % ids.length
          const ordered = [...ids.slice(k), ...ids.slice(0, k)]
          const performed = doAll ? ordered : ordered.slice(0, -1)
          const simoleonsBefore = state.simoleons

          for (let i = 0; i < performed.length; i++) {
            const r = completeRecoveryAction(state, "target", performed[i], NOW)
            expect(r.ok).toBe(true)
            if (!r.ok) return
            state = r.state
            const b = state.buildings.find((x) => x.id === "target")!
            if (i < performed.length - 1 || !doAll) expect(b.damage).toBeDefined()
          }

          const b = state.buildings.find((x) => x.id === "target")!
          if (doAll) {
            expect(b).toEqual(house)
            expect(state.simoleons).toBe(simoleonsBefore + spec.recoveryReward.simoleons)
            // Repeating an action after completion grants nothing more.
            const again = completeRecoveryAction(state, "target", performed[0], NOW)
            expect(again.ok).toBe(false)
            expect(state.simoleons).toBe(simoleonsBefore + spec.recoveryReward.simoleons)
          } else {
            expect(b.damage).toBeDefined()
            expect(b.damage!.snapshot).toEqual(house)
            expect(state.simoleons).toBe(simoleonsBefore)
          }
        },
      ),
      { numRuns: 100 },
    )
  })
})
