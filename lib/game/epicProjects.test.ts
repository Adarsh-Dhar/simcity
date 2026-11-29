// Epic Projects rebuild: eligibility, hat selection, project lifecycle, tiers,
// upgrade conversion, cooldown and daily Speed-Up Token Parts.
import { describe, expect, it } from "vitest"
import { createInitialCity, settle } from "./engine"
import {
  collectEpicTokens,
  completeEpicTask,
  epicEligibleTargets,
  epicHatMoveCost,
  epicStartCost,
  epicTierForPoints,
  generateEpicTasks,
  isEpicEligibleZone,
  selectEpicTarget,
  settleEpic,
  startEpicProject,
  upgradeEpicProject,
} from "./epicProjects"
import {
  EPIC_COOLDOWN_MS,
  EPIC_FIRST_START_COST,
  EPIC_HAT_MOVE_COST_EARLY,
  EPIC_POPULATION_MULTIPLIER,
  EPIC_PROJECT_DURATION_MS,
  EPIC_PROJECT_UNLOCK_LEVEL,
  EPIC_REPEAT_START_COST_STEP,
  EPIC_TIERS,
  EPIC_TOKEN_PERIOD_MS,
} from "./epicProjects.catalogue"
import { residentialDefinition } from "./residential.catalogue"
import type { Building, CityState } from "./types"

const NOW = 1_800_000_000_000
const DAY = 24 * 3_600_000

/** Residential definition used for fixture zones (fully evolved = last stage). */
const ZONE_DEF = "residential_zone"
const ZONE_LAST_STAGE = residentialDefinition(ZONE_DEF)!.stages.length - 1

function zone(id: string, over: Partial<Building> = {}): Building {
  return {
    id,
    type: ZONE_DEF,
    x: 4,
    y: 4,
    rotation: 0,
    level: 1,
    status: "active",
    endsAt: null,
    buffer: 0,
    connected: true,
    jobs: [],
    tier: ZONE_DEF,
    residents: 8,
    evolutionStage: ZONE_LAST_STAGE,
    ...over,
  }
}

function spec(id: string, type = "spec_library", x = 6, y = 4): Building {
  return {
    id,
    type,
    x,
    y,
    rotation: 0,
    level: 1,
    status: "active",
    endsAt: null,
    buffer: 0,
    connected: true,
    jobs: [],
  }
}

function dept(id = "b-dept"): Building {
  return { ...spec(id, "epic_department", 0, 0) }
}

/** City ready for Epic Projects: level, department, one eligible zone, one covering spec. */
function readyCity(over: Partial<CityState> = {}): CityState {
  const base = createInitialCity("epic-test", NOW)
  return {
    ...base,
    level: EPIC_PROJECT_UNLOCK_LEVEL,
    simoleons: 100_000,
    buildings: [dept(), zone("b-zone"), spec("b-spec")],
    ...over,
  }
}

describe("eligibility", () => {
  it("a fully evolved zone covered by an Epic-capable spec is eligible", () => {
    const city = readyCity()
    const targets = epicEligibleTargets(city)
    expect(targets).toEqual([{ buildingId: "b-zone", specializationIds: ["education"] }])
    expect(isEpicEligibleZone(city.buildings[1])).toBe(true)
  })

  it("parks cannot sponsor Epic Projects", () => {
    const city = readyCity({ buildings: [dept(), zone("b-zone"), spec("b-spec", "spec_flower_garden")] })
    expect(epicEligibleTargets(city)).toEqual([])
  })

  it("a zone mid-plan or already epic is not eligible", () => {
    const city = readyCity()
    const midPlan = zone("b-zone", { plan: { tier: ZONE_DEF, stage: 1, stages: [] } })
    expect(isEpicEligibleZone(midPlan)).toBe(false)
    const epicZone = zone("b-zone", { epic: { tier: 1, specializationId: "education", lastTokenAt: NOW, pendingParts: {} } })
    expect(isEpicEligibleZone(epicZone)).toBe(false)
    void city
  })

  it("hot spots do not sponsor Epic Projects", () => {
    const hs = spec("b-hs", "spec_hot_forest_cafe")
    const city = readyCity({ buildings: [dept(), zone("b-zone"), hs] })
    expect(epicEligibleTargets(city)).toEqual([])
  })
})

describe("hat selection", () => {
  it("first selection is free, moves cost Simoleons and reset counters are tracked", () => {
    const city = readyCity()
    const first = selectEpicTarget(city, "b-zone", "education", NOW, "k1")
    expect(first.ok).toBe(true)
    if (!first.ok) return
    expect(first.state.epic?.selection).toEqual({ buildingId: "b-zone", specializationId: "education", moves: 0 })
    expect(first.state.simoleons).toBe(city.simoleons)

    const second = selectEpicTarget(first.state, "b-zone", "education", NOW, "k2")
    expect(second.ok).toBe(true)
    if (!second.ok) return
    expect(second.state.simoleons).toBe(city.simoleons) // same target: no-op

    // Move to another spec requires a second covering spec; use a second zone instead.
    const city2 = readyCity({
      buildings: [dept(), zone("b-zone"), zone("b-zone2", { x: 20, y: 20 }), spec("b-spec"), spec("b-spec2", "spec_library", 22, 20)],
    })
    const sel1 = selectEpicTarget(city2, "b-zone", "education", NOW, "a")
    expect(sel1.ok).toBe(true)
    if (!sel1.ok) return
    const cost = epicHatMoveCost(0)
    expect(cost).toBe(EPIC_HAT_MOVE_COST_EARLY)
    const sel2 = selectEpicTarget(sel1.state, "b-zone2", "education", NOW, "b")
    expect(sel2.ok).toBe(true)
    if (!sel2.ok) return
    expect(sel2.state.simoleons).toBe(city2.simoleons - cost)
    expect(sel2.state.epic?.selection?.moves).toBe(1)
  })

  it("rejects unaffordable moves and ineligible targets", () => {
    const poor = readyCity({ simoleons: 0 })
    const sel = selectEpicTarget(poor, "b-zone", "education", NOW, "k")
    expect(sel.ok).toBe(true)
    if (!sel.ok) return
    const city2 = { ...sel.state, buildings: [...sel.state.buildings, zone("b-zone2", { x: 20, y: 20 }), spec("b-spec2", "spec_library", 22, 20)] }
    const move = selectEpicTarget(city2, "b-zone2", "education", NOW, "k2")
    expect(move.ok).toBe(false)
    if (move.ok) return
    expect(move.error.code).toBe("unaffordable")
    const bad = selectEpicTarget(city2, "b-spec", "education", NOW, "k3")
    expect(bad.ok).toBe(false)
  })
})

describe("project lifecycle", () => {
  it("requires the department and level 24", () => {
    const noDept = readyCity({ buildings: [zone("b-zone"), spec("b-spec")] })
    const r1 = startEpicProject(noDept, "b-zone", "education", NOW, "k")
    expect(r1.ok).toBe(false)
    if (r1.ok) return
    expect(r1.error.code).toBe("locked")

    const lowLevel = readyCity({ level: EPIC_PROJECT_UNLOCK_LEVEL - 1 })
    const r2 = startEpicProject(lowLevel, "b-zone", "education", NOW, "k")
    expect(r2.ok).toBe(false)
    if (r2.ok) return
    expect(r2.error.code).toBe("locked")
  })

  it("charges 1000 first time and more for repeats in the same specialization", () => {
    expect(epicStartCost({}, "education")).toBe(EPIC_FIRST_START_COST)
    expect(epicStartCost({ education: 1 }, "education")).toBe(EPIC_FIRST_START_COST + EPIC_REPEAT_START_COST_STEP)
    expect(epicStartCost({ education: 2 }, "transportation")).toBe(EPIC_FIRST_START_COST)
  })

  it("starts a 24h project with deterministic tasks and blocks a second", () => {
    const city = readyCity()
    const r = startEpicProject(city, "b-zone", "education", NOW, "k")
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const p = r.state.epic!.project!
    expect(p.endsAt - p.startedAt).toBe(EPIC_PROJECT_DURATION_MS)
    expect(p.points).toBe(0)
    expect(p.tier).toBe(0)
    expect(p.tasks.length).toBeGreaterThan(0)
    expect(r.state.simoleons).toBe(city.simoleons - EPIC_FIRST_START_COST)
    expect(r.state.epic!.specializationStarts?.education).toBe(1)

    const again = startEpicProject(r.state, "b-zone", "education", NOW, "k2")
    expect(again.ok).toBe(false)
    if (again.ok) return
    expect(again.error.code).toBe("invalid_state")

    // Deterministic regeneration.
    const regen = generateEpicTasks(city.buildings[1], city.buildings, "education", NOW)
    expect(regen.map((t) => [t.itemId, t.quantity, t.points])).toEqual(p.tasks.map((t) => [t.itemId, t.quantity, t.points]))
  })

  it("rejects uncovered zones and non-capable specializations", () => {
    const city = readyCity({
      buildings: [dept(), zone("b-zone"), spec("b-spec"), zone("b-far", { x: 60, y: 60 })],
    })
    const r = startEpicProject(city, "b-far", "education", NOW, "k")
    expect(r.ok).toBe(false)
    const r2 = startEpicProject(city, "b-zone", "parks", NOW, "k2")
    expect(r2.ok).toBe(false)
  })
})

describe("tasks and tiers", () => {
  function projectWithTasks(): { city: CityState; taskId: string; itemId: string; qty: number; points: number } {
    const city = readyCity()
    const r = startEpicProject(city, "b-zone", "education", NOW, "k")
    if (!r.ok) throw new Error("start failed")
    const task = r.state.epic!.project!.tasks[0]
    const stocked: CityState = {
      ...r.state,
      inventory: { ...r.state.inventory, [task.itemId]: (r.state.inventory[task.itemId] ?? 0) + task.quantity },
    }
    return { city: stocked, taskId: task.id, itemId: task.itemId, qty: task.quantity, points: task.points }
  }

  it("completing a task deducts items and adds points; tiers follow thresholds", () => {
    const { city, taskId, itemId, qty, points } = projectWithTasks()
    const inv = city.inventory as Record<string, number | undefined>
    const before = inv[itemId] ?? 0
    const r = completeEpicTask(city, taskId, NOW + 1, "task-1")
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect((r.state.inventory as Record<string, number | undefined>)[itemId]).toBe(before - qty)
    expect(r.state.epic!.project!.points).toBe(points)
    expect(r.state.epic!.project!.tasks[0].completedAt).toBe(NOW + 1)
    expect(epicTierForPoints(39)).toBe(0)
    expect(epicTierForPoints(40)).toBe(1)
    expect(epicTierForPoints(100)).toBe(2)
    expect(epicTierForPoints(200)).toBe(3)
    expect(EPIC_TIERS.map((t) => t.pointsRequired)).toEqual([40, 100, 200])
  })

  it("rejects tasks without items, twice, and after the deadline", () => {
    const { city, taskId } = projectWithTasks()
    const poor = { ...city, inventory: { ...city.inventory, [city.epic!.project!.tasks[0].itemId]: 0 } }
    const r1 = completeEpicTask(poor, taskId, NOW + 1, "task-poor")
    expect(r1.ok).toBe(false)
    if (r1.ok) return
    expect(r1.error.code).toBe("unaffordable")

    const r2 = completeEpicTask(city, taskId, NOW + 1, "task-ok")
    expect(r2.ok).toBe(true)
    if (!r2.ok) return
    const r3 = completeEpicTask(r2.state, taskId, NOW + 2, "task-again")
    expect(r3.ok).toBe(false)

    const late = completeEpicTask(city, taskId, NOW + EPIC_PROJECT_DURATION_MS + 1, "task-late")
    expect(late.ok).toBe(false)
  })

  it("reaching the Cheetah tier finishes the project early", () => {
    const city = readyCity()
    const r = startEpicProject(city, "b-zone", "education", NOW, "k")
    if (!r.ok) throw new Error("start failed")
    const project = r.state.epic!.project!
    // Craft a state already at 199 points with one 6-point task left, all items stocked.
    const task = { ...project.tasks[0], points: 6 }
    const stocked: CityState = {
      ...r.state,
      inventory: { ...r.state.inventory, [task.itemId]: 99 },
      epic: {
        ...r.state.epic,
        project: { ...project, points: 199, tier: 2, tasks: [task, ...project.tasks.slice(1)] },
      },
    }
    const done = completeEpicTask(stocked, task.id, NOW + 1, "k2")
    expect(done.ok).toBe(true)
    if (!done.ok) return
    expect(done.state.epic!.project!.points).toBe(205)
    expect(done.state.epic!.project!.tier).toBe(3)
    expect(done.state.epic!.project!.finishedAt).toBe(NOW + 1)
  })
})

describe("settle, upgrade and tokens", () => {
  it("settle ends a project whose timer ran out", () => {
    const city = readyCity()
    const r = startEpicProject(city, "b-zone", "education", NOW, "k")
    if (!r.ok) throw new Error("start failed")
    const after = settleEpic(r.state, NOW + EPIC_PROJECT_DURATION_MS + 1)
    expect(after.epic!.project!.finishedAt).toBe(r.state.epic!.project!.endsAt)
    // Upgrade then converts the zone.
    const up = upgradeEpicProject(after, NOW + EPIC_PROJECT_DURATION_MS + 2, "u")
    expect(up.ok).toBe(true)
    if (!up.ok) return
    const zoneB = up.state.buildings.find((b) => b.id === "b-zone")!
    expect(zoneB.epic).toBeDefined()
    expect(zoneB.epic!.tier).toBe(0)
    expect(zoneB.residents).toBe(Math.ceil(8 * EPIC_POPULATION_MULTIPLIER))
    expect(up.state.epic!.cooldownUntil).toBe(NOW + EPIC_PROJECT_DURATION_MS + 2 + EPIC_COOLDOWN_MS)
  })

  it("cooldown blocks a new project until it expires", () => {
    const city = readyCity()
    const r = startEpicProject(city, "b-zone", "education", NOW, "k")
    if (!r.ok) throw new Error("start failed")
    const finished = settleEpic(r.state, NOW + DAY + 1)
    const upgraded = upgradeEpicProject(finished, NOW + DAY + 2, "u")
    if (!upgraded.ok) throw new Error("upgrade failed")
    const during = startEpicProject(upgraded.state, "b-zone", "education", NOW + DAY + 3, "k2")
    expect(during.ok).toBe(false)
    // Same zone can't host again anyway (now epic); add a fresh eligible zone + spec.
    const city2 = {
      ...upgraded.state,
      buildings: [
        ...upgraded.state.buildings,
        zone("b-zone2", { x: 30, y: 30 }),
        spec("b-spec2", "spec_library", 32, 30),
      ],
    }
    const after = startEpicProject(city2, "b-zone2", "education", NOW + DAY + 2 + EPIC_COOLDOWN_MS + 1, "k3")
    expect(after.ok).toBe(true)
  })

  it("daily token parts accrue on epic buildings and collect moves them to special items", () => {
    const epicZone = zone("b-zone", {
      epic: { tier: 2, specializationId: "education", lastTokenAt: NOW, pendingParts: {} },
    })
    const city: CityState = { ...createInitialCity("epic-tok", NOW), buildings: [epicZone] }
    const settled = settleEpic(city, NOW + 2.5 * EPIC_TOKEN_PERIOD_MS)
    const parts = settled.buildings[0].epic!.pendingParts
    expect(parts.llama).toBe(2)
    const zoneB = settled.buildings[0]
    const stocked: CityState = {
      ...settled,
      buildings: settled.buildings.map((b) => (b.id === "b-zone" ? { ...b, epic: { ...b.epic!, pendingParts: { llama: 3 } } } : b)),
    }
    void zoneB
    const collected = collectEpicTokens(stocked, "b-zone", NOW + 3 * EPIC_TOKEN_PERIOD_MS, "c")
    expect(collected.ok).toBe(true)
    if (!collected.ok) return
    expect(collected.state.specialItems.epic_llama_part).toBe(3)
    expect(collected.state.buildings[0].epic!.pendingParts.llama ?? 0).toBe(0)
  })

  it("tier 0 epic buildings produce no parts", () => {
    const epicZone = zone("b-zone", {
      epic: { tier: 0, specializationId: "education", lastTokenAt: NOW, pendingParts: {} },
    })
    const city: CityState = { ...createInitialCity("epic-t0", NOW), buildings: [epicZone] }
    const settled = settleEpic(city, NOW + 5 * EPIC_TOKEN_PERIOD_MS)
    expect(settled.buildings[0].epic!.pendingParts).toEqual({})
  })
})

describe("engine integration", () => {
  it("settle() finishes expired projects", () => {
    const city = readyCity()
    const r = startEpicProject(city, "b-zone", "education", NOW, "k")
    if (!r.ok) throw new Error("start failed")
    const { state } = settle(r.state, NOW + EPIC_PROJECT_DURATION_MS + 5_000)
    expect(state.epic?.project?.finishedAt).toBeDefined()
  })
})
