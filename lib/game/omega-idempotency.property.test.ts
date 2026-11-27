import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { createInitialCity } from "./engine"
import { collectNeoBank, omegaOf } from "./omega"
import { SKY_BRIDGE_COST, SKY_BRIDGE_MAX_SPAN, SKY_BRIDGE_QUALIFYING_LEVEL } from "./omega.catalogue"
import { requestSkyBridge } from "./omegaServices"
import { BASE_TIME } from "./test-utils"
import type { Building, CityState } from "./types"

function omegaBuilding(id: string, x: number, y: number, level: number): Building {
  return { id, type: "omega_pod", x, y, level, status: "active", connected: true, rotation: 0, jobs: [] } as unknown as Building
}
function cityWith(simoleons: number, existingBridge: boolean, ...bs: Building[]): CityState {
  const base = createInitialCity("idem", BASE_TIME)
  return {
    ...base,
    simoleons,
    buildings: [...base.buildings, ...bs],
    omega: {
      buildings: Object.fromEntries(bs.map((b) => [b.id, { level: b.level }])),
      neoSimoleons: 0,
      neoBankAccrual: 0,
      skyBridges: existingBridge ? [{ id: "skybridge-a-b", fromBuildingId: "a", toBuildingId: "b", createdAt: BASE_TIME }] : [],
      drones: [],
    },
  } as CityState
}

describe("Property 3: Idempotency-key replay", () => {
  // Feature: buildit-mechanics-parity-rebuild, Property 3: Idempotency-key replay never double-applies an effect
  // **Validates: Requirements 7.3, 7.9, 8.9**
  it("NeoBank collect replays return the first result and leave state equal to one application", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 100_000 }), fc.string({ minLength: 1, maxLength: 12 }), fc.integer({ min: 1, max: 6 }), (accrual, key, repeats) => {
        const base = createInitialCity("idem", BASE_TIME)
        const city = { ...base, omega: { ...omegaOf(base), neoBankAccrual: accrual } }
        const first = collectNeoBank(city, BASE_TIME, key)
        if (!first.ok) return false
        let state = first.state
        for (let i = 0; i < repeats; i++) {
          const again = collectNeoBank(state, BASE_TIME, key)
          if (!again.ok || again.collected !== first.collected) return false
          state = again.state
        }
        expect(state).toEqual(first.state)
        return true
      }),
      { numRuns: 100 },
    )
  })

  it("Sky Bridge request replays create and debit once", () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1, maxLength: 12 }), fc.integer({ min: 1, max: 6 }), (key, repeats) => {
        const city = cityWith(SKY_BRIDGE_COST * 3, false, omegaBuilding("a", 10, 10, SKY_BRIDGE_QUALIFYING_LEVEL), omegaBuilding("b", 14, 10, SKY_BRIDGE_QUALIFYING_LEVEL))
        const first = requestSkyBridge(city, "a", "b", BASE_TIME, key)
        if (!first.ok) return false
        let state = first.state
        for (let i = 0; i < repeats; i++) {
          const again = requestSkyBridge(state, "a", "b", BASE_TIME, key)
          if (!again.ok) return false
          state = again.state
        }
        expect(state).toEqual(first.state)
        return state.simoleons === city.simoleons - SKY_BRIDGE_COST && state.omega!.skyBridges.length === 1
      }),
      { numRuns: 100 },
    )
  })
})

describe("Property 1: All-or-nothing purchases", () => {
  // Feature: buildit-mechanics-parity-rebuild, Property 1: Purchases and upgrades are all-or-nothing
  // **Validates: Requirements 8.3, 8.4, 8.5, 8.8**
  it("Sky Bridge creation applies fully iff every precondition holds, else changes nothing", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: SKY_BRIDGE_QUALIFYING_LEVEL + 2 }),
        fc.integer({ min: 1, max: SKY_BRIDGE_QUALIFYING_LEVEL + 2 }),
        fc.integer({ min: 1, max: SKY_BRIDGE_MAX_SPAN + 10 }),
        fc.integer({ min: 0, max: SKY_BRIDGE_COST * 2 }),
        fc.boolean(),
        fc.boolean(),
        (la, lb, dx, simoleons, existing, same) => {
          const a = omegaBuilding("a", 10, 10, la)
          const b = omegaBuilding("b", 10 + dx, 10, lb)
          const city = cityWith(simoleons, existing, a, b)
          const before = structuredClone(city)
          const r = requestSkyBridge(city, "a", same ? "a" : "b", BASE_TIME)
          const distance = Math.hypot(dx, 0)
          const expectOk =
            !same && !existing && la >= SKY_BRIDGE_QUALIFYING_LEVEL && lb >= SKY_BRIDGE_QUALIFYING_LEVEL && distance <= SKY_BRIDGE_MAX_SPAN && simoleons >= SKY_BRIDGE_COST
          expect(city).toEqual(before)
          if (r.ok !== expectOk) return false
          if (r.ok) return r.state.simoleons === simoleons - SKY_BRIDGE_COST && r.state.omega!.skyBridges.length === 1
          return r.error.message.length > 0
        },
      ),
      { numRuns: 200 },
    )
  })
})
