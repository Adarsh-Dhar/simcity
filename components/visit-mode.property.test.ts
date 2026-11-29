import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { isVisiting, visitActionControls } from "./visit-logic"
import { toVisitSnapshot } from "../lib/server/visits"
import { createInitialCity } from "../lib/game/engine"
import type { CityState } from "../lib/game/types"

const RUNS = { numRuns: 100 }
const MUTATING_KINDS = ["build", "move", "upgrade", "collect", "demolish", "spend"] as const

/** Mirrors the guard in game-app `act`: a mutating action is dispatched only when not visiting. */
function guardedAct<S>(visitedCityId: string | null, state: S, reduce: (s: S) => S): S {
  if (isVisiting(visitedCityId)) return state
  return reduce(state)
}

describe("Visit Mode properties", () => {
  // Feature: buildit-parity-completion, Property 11: Visit_Mode disables every mutating action
  // **Validates: Requirements 5.2**
  it("Property 11: Visit_Mode disables every mutating action", () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1 }),
        fc.constantFrom(...MUTATING_KINDS),
        fc.integer({ min: 0, max: 1_000_000 }),
        (cityId, kind, n) => {
          const own = { simoleons: n, kind: "own" }
          const dispatched: string[] = []
          const after = guardedAct(cityId, own, (s) => {
            dispatched.push(kind)
            return { ...s, simoleons: s.simoleons + 1 }
          })
          expect(isVisiting(cityId)).toBe(true)
          expect(after).toBe(own)
          expect(dispatched).toEqual([])
        },
      ),
      RUNS,
    )
    // Not visiting: the action is allowed.
    for (const id of [null, undefined, ""]) expect(isVisiting(id)).toBe(false)
    expect(visitActionControls().every((c) => c.disabled === true)).toBe(true)
  })

  // Feature: buildit-parity-completion, Property 12: Visit snapshots expose only public fields
  // **Validates: Requirements 5.4**
  it("Property 12: Visit snapshots expose only public fields", () => {
    const buildingArb = fc.record({
      id: fc.uuid(),
      type: fc.constantFrom("house", "farm", "road", "shop"),
      x: fc.integer({ min: 0, max: 63 }),
      y: fc.integer({ min: 0, max: 63 }),
      rotation: fc.constantFrom(0, 1, 2, 3),
      level: fc.integer({ min: 1, max: 10 }),
    })
    fc.assert(
      fc.property(
        fc.array(buildingArb, { maxLength: 20 }),
        fc.integer({ min: 1, max: 100 }),
        fc.integer({ min: 0, max: 1_000_000 }),
        fc.integer({ min: 0, max: 1_000_000 }),
        fc.string({ minLength: 1 }),
        (buildings, level, population, money, name) => {
          const base = createInitialCity("c", 0)
          const state = {
            ...base,
            level,
            population,
            simoleons: money,
            inventory: { secret_item: 777 },
            orders: [{ id: "pending-order" }],
            session: { token: "secret-token" },
            buildings: buildings.map((b) => ({ ...base.buildings[0], ...b, secret: "x" })),
          } as unknown as CityState
          const snap = toVisitSnapshot("city-id", "owner-id", name, state)
          // Public fields: identity, level, population, buildings and — when set — the owner's
          // lighting preferences (Meteorology Center). Nothing else may appear.
          const expectedKeys = ["buildings", "cityId", "level", "ownerId", "ownerName", "population"]
          if (state.timeOfDay) expectedKeys.push("timeOfDay")
          if (state.regionTimeSettings && Object.keys(state.regionTimeSettings).length > 0) expectedKeys.push("regionTimeSettings")
          if (state.satelliteTheme) expectedKeys.push("satelliteTheme")
          expect(Object.keys(snap).sort()).toEqual(expectedKeys.sort())
          expect(snap.level).toBe(level)
          expect(snap.population).toBe(population)
          expect(snap.ownerName).toBe(name)
          for (const [i, b] of snap.buildings.entries()) {
            expect(Object.keys(b).sort()).toEqual(["id", "level", "rotation", "type", "x", "y"])
            expect(b.type).toBe(buildings[i].type)
            expect(b.level).toBe(buildings[i].level)
          }
          const json = JSON.stringify(snap)
          for (const leak of ["secret_item", "pending-order", "secret-token", "simoleons", "inventory", "orders", "session"]) {
            expect(json).not.toContain(leak)
          }
        },
      ),
      RUNS,
    )
  })
})
