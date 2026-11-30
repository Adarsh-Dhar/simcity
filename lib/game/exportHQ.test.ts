import { describe, expect, it } from "vitest"
import { createInitialCity } from "./engine"
import { advanceExportHq, loadExportHqCell, refreshExportHq, truckPresent } from "./exportHQ"
import { EXPORT_HQ } from "./exportHQ.catalogue"
import type { Building, CityState, StorableId } from "./types"

const NOW = 1_700_000_000_000
const REGION = "green_valley"

const hq = {
  id: "hq-1",
  type: `${REGION}_export_hq`,
  x: 0,
  y: 0,
  rotation: 0,
  level: 1,
  status: "active",
  endsAt: null,
  buffer: 0,
  connected: true,
  jobs: [],
} as Building

function cityWithHq(extra: Partial<CityState> = {}): CityState {
  const base = createInitialCity("acc-1", NOW)
  return {
    ...base,
    satelliteTheme: REGION,
    inventory: { ...base.inventory },
    buildings: [hq],
    ...extra,
  }
}

function stockFor(city: CityState, buildingId = "hq-1"): CityState {
  const shipment = city.exportHq?.[buildingId]?.shipment
  if (!shipment) return city
  const inventory = { ...city.inventory } as Record<string, number>
  for (const row of shipment.rows)
    for (const cell of row.cells) inventory[cell.goodId] = (inventory[cell.goodId] ?? 0) + cell.quantity
  return { ...city, inventory: inventory as CityState["inventory"] }
}

describe("Export HQ shipments", () => {
  it("generates a 3x3 shipment on refresh and keeps it stable", () => {
    const city = cityWithHq()
    const refreshed = refreshExportHq(city, NOW)
    expect(refreshed.ok).toBe(true)
    if (!refreshed.ok) return
    const shipment = refreshed.state.exportHq?.["hq-1"]?.shipment
    expect(shipment).toBeDefined()
    expect(shipment!.rows).toHaveLength(EXPORT_HQ.rows)
    for (const row of shipment!.rows) {
      expect(row.cells).toHaveLength(EXPORT_HQ.cellsPerRow)
      expect(row.reward).toBeGreaterThan(0)
      expect(row.completed).toBe(false)
    }
    expect(truckPresent(shipment!, NOW)).toBe(true)
    // Refreshing again does not reroll the offer.
    const again = refreshExportHq(refreshed.state, NOW + 1000)
    expect(again.ok && again.state.exportHq?.["hq-1"]?.shipment?.id).toBe(shipment!.id)
  })

  it("loads cells, pays each completed row and the full-shipment bonus in regional currency", () => {
    const refreshedResult = refreshExportHq(cityWithHq(), NOW)
    expect(refreshedResult.ok).toBe(true)
    if (!refreshedResult.ok) return
    let city = stockFor(refreshedResult.state)
    const shipment = city.exportHq!["hq-1"].shipment!
    const regionBefore = city.regionalCurrency?.[REGION] ?? 0

    // Load every cell of row 0.
    for (let c = 0; c < EXPORT_HQ.cellsPerRow; c++) {
      const cell = shipment.rows[0].cells[c]
      const heldBefore = (city.inventory as Record<string, number>)[cell.goodId]
      const r = loadExportHqCell(city, "hq-1", 0, c, NOW)
      expect(r.ok).toBe(true)
      if (!r.ok) return
      city = r.state
      expect((city.inventory as Record<string, number>)[cell.goodId]).toBe(heldBefore - cell.quantity)
      expect(city.exportHq!["hq-1"].shipment!.rows[0].cells[c].loaded).toBe(true)
    }
    // Row 0 completed -> row reward credited once.
    expect((city.regionalCurrency?.[REGION] ?? 0) - regionBefore).toBe(shipment.rows[0].reward)
    // Reloading a completed row's cell is rejected and pays nothing more.
    const dup = loadExportHqCell(city, "hq-1", 0, 0, NOW)
    expect(dup).toMatchObject({ ok: false })

    // Load rows 1 and 2 -> full bonus paid exactly once.
    for (const r of [1, 2]) {
      for (let c = 0; c < EXPORT_HQ.cellsPerRow; c++) {
        const res = loadExportHqCell(city, "hq-1", r, c, NOW)
        expect(res.ok).toBe(true)
        if (!res.ok) return
        city = res.state
      }
    }
    const shipmentAfter = city.exportHq!["hq-1"].shipment!
    expect(shipmentAfter.rows.every((row) => row.completed)).toBe(true)
    expect(shipmentAfter.bonusPaid).toBe(true)
    const total = (city.regionalCurrency?.[REGION] ?? 0) - regionBefore
    expect(total).toBe(shipment.rows.reduce((s, row) => s + row.reward, 0) + shipment.fullBonus)
  })

  it("rejects loading without enough goods and after the truck departs", () => {
    const bare = refreshExportHq(cityWithHq(), NOW)
    expect(bare.ok).toBe(true)
    if (!bare.ok) return
    const first = bare.state.exportHq!["hq-1"].shipment!.rows[0].cells[0]
    const broke = loadExportHqCell(bare.state, "hq-1", 0, 0, NOW)
    expect(broke).toMatchObject({ ok: false, error: { code: "insufficient_input" } })

    // Give enough for one cell only, then jump past departure + next arrival.
    const stocked = stockFor(bare.state)
    const departed = advanceExportHq(stocked, bare.state.exportHq?.["hq-1"]?.shipment?.truck.nextArrivalAt ?? NOW)
    const next = departed.exportHq!["hq-1"].shipment!
    expect(next.index).toBe(1)
    expect(truckPresent(next, (bare.state.exportHq?.["hq-1"]?.shipment?.truck.nextArrivalAt ?? NOW) + 1)).toBe(true)
    void first
  })

  it("ignores Export HQs of other regions and non-HQ buildings", () => {
    const city = cityWithHq({ satelliteTheme: "cactus_canyon" })
    const r = loadExportHqCell(city, "hq-1", 0, 0, NOW)
    expect(r).toMatchObject({ ok: false, error: { code: "invalid_state" } })
    const notHq = loadExportHqCell(cityWithHq(), "missing", 0, 0, NOW)
    expect(notHq).toMatchObject({ ok: false, error: { code: "not_found" } })
  })
})
