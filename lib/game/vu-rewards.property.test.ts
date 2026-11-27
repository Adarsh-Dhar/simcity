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

function setup(spec: (typeof DISASTER_CATALOGUE)[number], bx: number, by: number, extraItems: number): CityState {
  const base = createInitialCity("vu-p2", NOW)
  const specialItems: Partial<Record<SpecialItemId, number>> = {}
  for (const [id, qty] of Object.entries(spec.requiredItems) as [SpecialItemId, number][]) specialItems[id] = qty + extraItems
  const inventory: Record<string, number> = { ...(base.inventory as Record<string, number>) }
  // Enough material to run the recovery loop twice.
  for (const a of spec.recoveryLoop) inventory[a.materialId] = (inventory[a.materialId] ?? 0) + a.quantity * 2
  return {
    ...base,
    buildings: [mk("vu", VU_TOWER.buildingId, 39, 39), mk("target", "house", bx, by)],
    specialItems: specialItems as CityState["specialItems"],
    inventory: inventory as CityState["inventory"],
    vu: { points: 0, level: 18 },
  }
}

// Feature: buildit-mechanics-parity-rebuild, Property 2: Rewards and credits are granted exactly once
describe("Property 2: Rewards and credits are granted exactly once (Vu_Disaster)", () => {
  it("launch rewards and Vu_Points are granted once; repeat launches and key replays grant nothing more", () => {
    /** **Validates: Requirements 9.7** */
    fc.assert(
      fc.property(
        fc.constantFrom(...DISASTER_CATALOGUE),
        fc.integer({ min: 0, max: 5 }),
        fc.integer({ min: 0, max: 5 }),
        fc.integer({ min: 1, max: 4 }),
        (spec, bx, by, repeats) => {
          const city = setup(spec, bx, by, 3)
          const first = launchVuDisaster(city, spec.id, bx, by, NOW, "k1")
          expect(first.ok).toBe(true)
          if (!first.ok) return
          expect(first.state.vu!.points).toBe(spec.rewards.vuPoints)
          for (const [id, qty] of Object.entries(spec.rewards.items) as [SpecialItemId, number][]) {
            const required = (spec.requiredItems as Record<string, number>)[id] ?? 0
            expect(first.state.specialItems[id] ?? 0).toBe((city.specialItems[id] ?? 0) - required + qty)
          }
          let state = first.state
          for (let i = 0; i < repeats; i++) {
            // Same key replay and a fresh-key launch inside the cooldown both leave the state unchanged.
            const replay = launchVuDisaster(state, spec.id, bx, by, NOW + 1 + i, "k1")
            expect(replay.ok ? replay.state : state).toEqual(state)
            const again = launchVuDisaster(state, spec.id, bx, by, NOW + 1 + i, `k2-${i}`)
            expect(again.ok).toBe(false)
            if (replay.ok) state = replay.state
          }
          expect(state.vu!.points).toBe(spec.rewards.vuPoints)
          expect(state.specialItems).toEqual(first.state.specialItems)
        },
      ),
      { numRuns: 100 },
    )
  })

  it("recovery reward is credited once at completion; further completions grant nothing", () => {
    /** **Validates: Requirements 9.11** */
    fc.assert(
      fc.property(
        fc.constantFrom(...DISASTER_CATALOGUE),
        fc.integer({ min: 0, max: 5 }),
        fc.integer({ min: 0, max: 5 }),
        (spec, bx, by) => {
          const launched = launchVuDisaster(setup(spec, bx, by, 0), spec.id, bx, by, NOW)
          expect(launched.ok).toBe(true)
          if (!launched.ok) return
          let state = launched.state
          const before = state.simoleons
          for (const a of spec.recoveryLoop) {
            const r = completeRecoveryAction(state, "target", a.id, NOW)
            expect(r.ok).toBe(true)
            if (!r.ok) return
            state = r.state
          }
          expect(state.simoleons).toBe(before + spec.recoveryReward.simoleons)
          const ledger = JSON.stringify(state)
          for (const a of spec.recoveryLoop) {
            const again = completeRecoveryAction(state, "target", a.id, NOW)
            expect(again.ok).toBe(false)
          }
          expect(JSON.stringify(state)).toBe(ledger)
          expect(state.simoleons).toBe(before + spec.recoveryReward.simoleons)
        },
      ),
      { numRuns: 100 },
    )
  })
})
