import { describe, expect, it } from "vitest"
import { BUILDINGS } from "@/lib/game/config"
import { NET_KINDS, type Coverage } from "@/lib/game/coverage"
import { speedupCost } from "@/lib/game/engine"
import type { Building } from "@/lib/game/types"
import {
  BUILD_MENU_CATEGORIES,
  PANEL_IDS,
  buildMenuCategoryOf,
  buildMenuGroups,
  complaintRows,
  networkPills,
  planStageView,
  speedupButtonState,
  togglePanel,
} from "./ui-logic"

function bld(type: string, overrides: Partial<Building> = {}): Building {
  return { id: `${type}-1`, type, x: 0, y: 0, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [], ...overrides } as Building
}

describe("Build_Menu categories (Req 19.1)", () => {
  it("has exactly the seven categories", () => {
    expect(BUILD_MENU_CATEGORIES.map((c) => c.id)).toEqual(["residential", "roads", "factories", "commercial", "services", "specializations", "storage"])
  })

  it("lists every placeable building in exactly one category", () => {
    const groups = buildMenuGroups()
    for (const def of BUILDINGS.filter((d) => !d.fixed)) {
      const holders = groups.filter((g) => g.items.some((i) => i.id === def.id))
      expect(holders, def.id).toHaveLength(1)
      expect(holders[0].id).toBe(buildMenuCategoryOf(def))
    }
  })
})

describe("panels (Req 19.3, 19.4)", () => {
  const empty = { buildings: [] as Building[] }

  it("opens one panel at a time and closes on re-toggle", () => {
    expect(togglePanel(null, "inventory", empty)).toEqual({ open: "inventory" })
    expect(togglePanel("inventory", "events", empty).open).toBe("events")
    expect(togglePanel("events", "events", empty).open).toBeNull()
    expect(PANEL_IDS).toHaveLength(5)
  })

  it("refuses Trade_Depot and Global_Trade_HQ without a placed building", () => {
    const a = togglePanel("inventory", "trade_depot", empty)
    expect(a.open).toBe("inventory")
    expect(a.message).toContain("Trade Depot")
    const b = togglePanel(null, "global_trade_hq", empty)
    expect(b.open).toBeNull()
    expect(b.message).toBeTruthy()
  })

  it("opens gated panels once the building is placed", () => {
    expect(togglePanel(null, "trade_depot", { buildings: [bld("trade_depot")] }).open).toBe("trade_depot")
    expect(togglePanel(null, "global_trade_hq", { buildings: [bld("global_trade_hq")] }).open).toBe("global_trade_hq")
    expect(togglePanel(null, "trade_depot", { buildings: [bld("global_trade_hq")] }).open).toBeNull()
  })
})

describe("speedupButtonState (Req 19.7)", () => {
  const ms = 3 * 3600_000
  it("is disabled and shows the cost when City_Cash is short", () => {
    const cost = speedupCost(ms)
    const s = speedupButtonState(cost - 1, ms)
    expect(s.disabled).toBe(true)
    expect(s.cost).toBe(cost)
    expect(s.label).toContain(String(cost))
  })
  it("is enabled when City_Cash covers the cost", () => {
    expect(speedupButtonState(speedupCost(ms), ms).disabled).toBe(false)
  })
})

describe("info panel helpers", () => {
  it("networkPills returns all nine networks with their state", () => {
    const served = {} as Coverage["served"]
    const unserved = {} as Coverage["unserved"]
    for (const k of NET_KINDS) { served[k] = new Set(); unserved[k] = [] }
    served.power.add("h")
    unserved.water.push("h")
    const pills = networkPills({ served, unserved, load: {} }, "h")
    expect(pills).toHaveLength(9)
    expect(pills.find((p) => p.kind === "power")?.state).toBe("served")
    expect(pills.find((p) => p.kind === "water")?.state).toBe("unserved")
    expect(pills.find((p) => p.kind === "sewage")?.state).toBe("not_needed")
  })

  it("complaintRows sorts oldest first and maps the fixing category", () => {
    const rows = complaintRows({
      complaints: [
        { id: "b", type: "no_park", buildingId: "h", createdAt: 20 },
        { id: "a", type: "no_power", buildingId: "h", createdAt: 10 },
      ],
    })
    expect(rows.map((r) => r.id)).toEqual(["a", "b"])
    expect(rows[0].menuCategory).toBe("services")
    expect(complaintRows({})).toEqual([])
  })

  it("planStageView reports required and delivered materials of the active stage", () => {
    expect(planStageView({})).toBeNull()
    const view = planStageView({
      plan: {
        tier: "low",
        stage: 1,
        stages: [{ materials: { wood: 4, nails: 0 }, delivered: { wood: 9 }, durationSeconds: 10, startedAt: null, endsAt: null }],
      },
    } as unknown as Pick<Building, "plan">)
    expect(view).toMatchObject({ stage: 1, stageCount: 1, started: false })
    expect(view?.rows).toEqual([{ material: "wood", required: 4, delivered: 4 }])
  })
})
