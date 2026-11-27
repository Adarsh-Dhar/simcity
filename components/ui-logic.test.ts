import { describe, expect, it } from "vitest"
import { FESTIVAL_SEASON } from "@/lib/game/festival"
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
  REGION_LOAD_TIMEOUT_MS,
  REGION_UNAVAILABLE_MESSAGE,
  loadRegionMap,
} from "./ui-logic"

function bld(type: string, overrides: Partial<Building> = {}): Building {
  return { id: `${type}-1`, type, x: 0, y: 0, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [], ...overrides } as Building
}

describe("Build_Menu categories (Req 19.1)", () => {
  it("has exactly the seven categories", () => {
    expect(BUILD_MENU_CATEGORIES.map((c) => c.id)).toEqual(["residential", "roads", "factories", "commercial", "services", "specializations", "storage"])
  })

  it("lists every placeable building in exactly one category", () => {
    const granted = BUILDINGS.filter((d) => d.designReward).map((d) => d.id)
    const groups = buildMenuGroups(undefined, granted, FESTIVAL_SEASON.startUtc)
    for (const def of BUILDINGS.filter((d) => !d.fixed && !d.retired)) {
      const holders = groups.filter((g) => g.items.some((i) => i.id === def.id))
      expect(holders, def.id).toHaveLength(1)
      expect(holders[0].id).toBe(buildMenuCategoryOf(def))
    }
  })

  it("lists Design_Challenge reward buildings only once granted (Req 14.9)", () => {
    const ids = (g: ReturnType<typeof buildMenuGroups>) => g.flatMap((x) => x.items.map((i) => i.id))
    expect(ids(buildMenuGroups())).not.toContain("bp_lantern_arch")
    expect(ids(buildMenuGroups(undefined, ["bp_lantern_arch"]))).toContain("bp_lantern_arch")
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
  it("networkPills returns all ten networks with their state", () => {
    const served = {} as Coverage["served"]
    const unserved = {} as Coverage["unserved"]
    for (const k of NET_KINDS) { served[k] = new Set(); unserved[k] = [] }
    served.power.add("h")
    unserved.water.push("h")
    const pills = networkPills({ served, unserved, load: {} }, "h")
    expect(pills).toHaveLength(10)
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

import { checkOrderForm, marketErrorMessage } from "./ui-logic"
describe("Marketplace order form (Req 15.2, 15.3)", () => {
  const base = { side: "sell" as const, itemId: "planks", quantity: 1, unitPrice: 6, held: 10, simoleons: 100 }
  it("accepts the range limits", () => {
    expect(checkOrderForm({ ...base, quantity: 999, held: 999 }).ok).toBe(true)
    expect(checkOrderForm({ ...base, unitPrice: 999_999, side: "buy", quantity: 1, simoleons: 999_999 }).ok).toBe(true)
  })
  it("rejects out-of-range, missing item and insufficient goods or coins", () => {
    expect(checkOrderForm({ ...base, quantity: 0 }).ok).toBe(false)
    expect(checkOrderForm({ ...base, quantity: 1000, held: 5000 }).ok).toBe(false)
    expect(checkOrderForm({ ...base, unitPrice: 1_000_000 }).ok).toBe(false)
    expect(checkOrderForm({ ...base, itemId: "" }).ok).toBe(false)
    expect(checkOrderForm({ ...base, quantity: 11 }).ok).toBe(false)
    expect(checkOrderForm({ ...base, side: "buy", quantity: 20, unitPrice: 6 }).ok).toBe(false)
  })
  it("names the reason for a rejected request", () => {
    expect(marketErrorMessage({ error: "listing_unavailable" })).toMatch(/no longer available/)
  })
})

import { vi } from "vitest"
import { historyChartPoints, loadWithTimeout, STATS_TIMEOUT_MS, STATS_UNAVAILABLE_MESSAGE } from "./ui-logic"

describe("price statistics loading (Req 17.6, 17.7)", () => {
  it("returns data when the request succeeds", async () => {
    const r = await loadWithTimeout(async () => ({ ok: true as const, stats: 1 }))
    expect(r.ok).toBe(true)
  })
  it("reports an error when the request fails or throws", async () => {
    expect(await loadWithTimeout(async () => ({ ok: false as const }))).toEqual({ ok: false, message: STATS_UNAVAILABLE_MESSAGE })
    expect((await loadWithTimeout(async () => Promise.reject(new Error("x")))).ok).toBe(false)
  })
  it("reports an error after 5 seconds and ignores a late result", async () => {
    vi.useFakeTimers()
    try {
      let resolveLate: (v: { ok: true }) => void = () => {}
      const p = loadWithTimeout(() => new Promise<{ ok: true }>((res) => (resolveLate = res)))
      await vi.advanceTimersByTimeAsync(STATS_TIMEOUT_MS - 1)
      let settled = false
      void p.then(() => (settled = true))
      await Promise.resolve()
      expect(settled).toBe(false)
      await vi.advanceTimersByTimeAsync(1)
      expect(await p).toEqual({ ok: false, message: STATS_UNAVAILABLE_MESSAGE })
      resolveLate({ ok: true })
    } finally {
      vi.useRealTimers()
    }
  })
  it("builds seven chart points with empty days as no value", () => {
    const pts = historyChartPoints([null, 10, null, 20, null, null, 5].map((averagePrice) => ({ averagePrice })))
    expect(pts).toHaveLength(7)
    expect(pts[0]).toMatchObject({ value: null, label: "–", height: 0 })
    expect(pts[3].height).toBe(100)
    expect(pts[1].height).toBe(50)
  })
})

describe("Region_Map panel logic (Req 19.3, 19.4)", () => {
  const good = { cities: [{ cityId: "a", ownerName: "Ann", level: 3, population: 1200.7 }] }
  it("lists owner, level and integer population", async () => {
    const o = await loadRegionMap(async () => ({ ok: true, region: good }))
    expect(o).toEqual({ ok: true, rows: [{ cityId: "a", ownerName: "Ann", level: 3, population: 1200 }] })
  })
  it("returns an error with no rows on failure, throw or malformed entry", async () => {
    expect(await loadRegionMap(async () => ({ ok: false }))).toEqual({ ok: false, message: REGION_UNAVAILABLE_MESSAGE })
    expect(await loadRegionMap(async () => { throw new Error("x") })).toEqual({ ok: false, message: REGION_UNAVAILABLE_MESSAGE })
    const bad = { cities: [good.cities[0], { cityId: "b", ownerName: "Bob", level: 1 }] }
    expect(await loadRegionMap(async () => ({ ok: true, region: bad }))).toEqual({ ok: false, message: REGION_UNAVAILABLE_MESSAGE })
  })
  it("errors when loading exceeds the 2 s timeout", async () => {
    vi.useFakeTimers()
    try {
      const p = loadRegionMap(() => new Promise(() => {}))
      await vi.advanceTimersByTimeAsync(REGION_LOAD_TIMEOUT_MS)
      expect(await p).toEqual({ ok: false, message: REGION_UNAVAILABLE_MESSAGE })
    } finally {
      vi.useRealTimers()
    }
  })
})

import { applyRankingsResult, parseRankings, rankingsView, RANKINGS_UNAVAILABLE_MESSAGE } from "./ui-logic"
describe("Rankings panel logic (Req 21.2-21.4, 21.7)", () => {
  const e = (id: string, rank: number, value = 10) => ({ accountId: id, rank, value, reachedAt: 0 })
  it("shows all players when fewer than 100 and marks own entry inline", () => {
    const d = parseRankings("level", "all", { top: [e("b", 2), e("a", 1)], own: e("b", 2) })!
    const v = rankingsView(d)
    expect(v.rows.map((r) => r.rank)).toEqual([1, 2])
    expect(v.rows[1].isOwn).toBe(true)
    expect(v.separateOwn).toBeNull()
  })
  it("limits to 100 and shows own rank separately when outside the top 100", () => {
    const top = Array.from({ length: 120 }, (_, i) => e(`p${i}`, i + 1))
    const v = rankingsView(parseRankings("level", "all", { top, own: e("me", 250) })!)
    expect(v.rows).toHaveLength(100)
    expect(v.separateOwn).toMatchObject({ accountId: "me", rank: 250 })
  })
  it("rejects malformed data", () => {
    expect(parseRankings("level", "all", { top: [{ accountId: "a", rank: 0, value: 1 }] })).toBeNull()
    expect(parseRankings("level", "all", null)).toBeNull()
  })
  it("keeps prior data on failure and clears the error on success", () => {
    const data = parseRankings("level", "all", { top: [e("a", 1)], own: null })!
    const ok = applyRankingsResult({ data: null, error: null }, { ok: true, data })
    const failed = applyRankingsResult(ok, { ok: false })
    expect(failed).toEqual({ data, error: RANKINGS_UNAVAILABLE_MESSAGE })
    expect(applyRankingsResult(failed, { ok: true, data }).error).toBeNull()
  })
})
