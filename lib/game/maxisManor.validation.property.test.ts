import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { createInitialCity } from "./engine"
import {
  MAXIS_MANOR_MAX_COUNT,
  MAXIS_MANOR_SIMCASH_COSTS,
  MAXIS_MANOR_UNLOCK_LEVEL,
  nextMaxisManorCost,
  performMaxisManorAction,
} from "./maxisManor"
import type { Building, CityState } from "./types"

const base = createInitialCity("manor-validation-prop", 0)

function vuTower(): Building {
  return { id: "vu", type: "vu_tower", x: 0, y: 0, rotation: 0, level: 1, status: "active", endsAt: null } as unknown as Building
}

type Scenario = "valid" | "badAction" | "locked" | "atLimit" | "unaffordable"

const scenarioArb = fc.record({
  kind: fc.constantFrom<Scenario>("valid", "badAction", "locked", "atLimit", "unaffordable"),
  level: fc.integer({ min: MAXIS_MANOR_UNLOCK_LEVEL, max: 60 }),
  lowLevel: fc.integer({ min: 0, max: MAXIS_MANOR_UNLOCK_LEVEL - 1 }),
  built: fc.integer({ min: 0, max: MAXIS_MANOR_MAX_COUNT - 1 }),
  surplus: fc.integer({ min: 0, max: 50_000 }),
  shortBy: fc.integer({ min: 1, max: 500 }),
  simoleons: fc.integer({ min: 0, max: 1_000_000 }),
  now: fc.integer({ min: 0, max: 2_000_000 }),
  badAction: fc.oneof(
    fc.constant(null),
    fc.constant(undefined),
    fc.constant({}),
    fc.record({ type: fc.string().filter((s) => s !== "build") }),
  ),
})

describe("Manor action validation", () => {
  // Feature: buildit-parity-audit-remediation, Property 19: Manor action validation is all-or-nothing
  // **Validates: Requirements 17.6**
  it("applies valid actions fully and rejects every other action naming the input with no change", () => {
    fc.assert(
      fc.property(scenarioArb, (s) => {
        let city: CityState = {
          ...base,
          level: s.level,
          simoleons: s.simoleons,
          buildings: [vuTower()],
          maxisManor: s.built > 0 ? { level: s.built, unlockedAt: 5 } : undefined,
        }
        let action: unknown = { type: "build" }
        if (s.kind === "locked") city = { ...city, level: s.lowLevel, cityCash: 1_000_000 }
        else if (s.kind === "atLimit") city = { ...city, maxisManor: { level: MAXIS_MANOR_MAX_COUNT, unlockedAt: 5 }, cityCash: 1_000_000 }
        else if (s.kind === "unaffordable") {
          const cost = nextMaxisManorCost({ level: s.built }) as number
          city = { ...city, cityCash: Math.max(0, cost - s.shortBy) }
        } else {
          const cost = nextMaxisManorCost({ level: s.built }) as number
          city = { ...city, cityCash: cost + s.surplus }
          if (s.kind === "badAction") action = s.badAction
        }
        const before = JSON.parse(JSON.stringify(city))
        const result = performMaxisManorAction(city, action as { type: "build" }, s.now)
        expect(city).toEqual(before) // input never mutated

        if (s.kind === "valid") {
          expect(result.ok).toBe(true)
          if (!result.ok) return
          const cost = MAXIS_MANOR_SIMCASH_COSTS[Math.min(s.built, MAXIS_MANOR_SIMCASH_COSTS.length - 1)]
          expect(result.state.cityCash).toBe(city.cityCash - cost)
          expect(result.state.maxisManor?.level).toBe(s.built + 1)
          expect(result.state.maxisManor?.unlockedAt).toBe(s.built > 0 ? 5 : s.now)
          expect(result.state.simoleons).toBe(city.simoleons)
          expect(result.state.buildings).toEqual(city.buildings)
          return
        }

        expect(result.ok).toBe(false)
        if (result.ok) return
        const named: Record<Exclude<Scenario, "valid">, string> = {
          badAction: "action",
          locked: "level",
          atLimit: "level",
          unaffordable: "cityCash",
        }
        expect(result.error.message).toContain(named[s.kind])
        // A rejected action leaves the city, its resources and its Manor state as they were.
        expect(city.cityCash).toBe(before.cityCash)
        expect(city.maxisManor).toEqual(before.maxisManor)
      }),
      { numRuns: 100 },
    )
  })
})
