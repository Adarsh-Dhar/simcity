import { describe, expect, it } from "vitest"
import { TRAIN_CARS } from "@/lib/game/trains.catalogue"
import { TRAIN_PASS_TIERS } from "@/lib/game/massTransit.catalogue"
import type { CityState } from "@/lib/game/types"
import { panelPresentationForWidth, panelWidthCss } from "./panel-layout-logic"
import { neoBankView, shopEntries, transitSummary } from "./transit-panels-logic"

const city = (extra: Partial<CityState> = {}): CityState => ({ simoleons: 100_000, cityCash: 0, buildings: [], inventory: {}, ...extra }) as unknown as CityState

describe("panel layout", () => {
  it("uses a full-width sheet below 768 px only", () => {
    expect(panelPresentationForWidth(767)).toBe("sheet")
    expect(panelPresentationForWidth(768)).toBe("panel")
    expect(panelWidthCss("sheet")).toBe("100%")
  })
})

describe("transit views", () => {
  it("lists the train and all 11 cars with price, currency and unlock", () => {
    const entries = shopEntries(city())
    expect(entries).toHaveLength(1 + TRAIN_CARS.length)
    expect(TRAIN_CARS).toHaveLength(11)
    for (const e of entries) expect(e.unlock && e.currency && e.price > 0).toBeTruthy()
  })
  it("marks rank-gated entries locked and Rail_Token entries unaffordable without tokens", () => {
    const luxury = shopEntries(city()).find((e) => e.id === "passenger_luxury")
    expect(luxury).toMatchObject({ locked: true, affordable: false })
  })
  it("reports rank, tokens and pass tiers by status", () => {
    const s = transitSummary(city({ massTransit: { rankProgress: 0, rank: 2, railTokens: 7, passProgress: TRAIN_PASS_TIERS[1].threshold, passClaims: [1] } }))
    expect(s.rank).toBe(2)
    expect(s.railTokens).toBe(7)
    expect(s.tiers.map((t) => t.status).slice(0, 3)).toEqual(["claimed", "claimable", "locked"])
  })
  it("disables NeoBank collection at zero accrual", () => {
    expect(neoBankView(city()).canCollect).toBe(false)
    const omega = { buildings: {}, neoSimoleons: 0, neoBankAccrual: 12, skyBridges: [], drones: [] }
    expect(neoBankView(city({ omega })).canCollect).toBe(true)
  })
})
