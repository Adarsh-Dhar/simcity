"use client"

import { useEffect } from "react"
import { exportHqRegionId, officialRegionById } from "@/lib/game/regions"
import { truckPresent } from "@/lib/game/exportHQ"
import type { CityState } from "@/lib/game/types"

export interface ExportHqPanelProps {
  city: CityState
  buildingId: string
  now: number
  /** Sends an Action through the shared `act()` in game-app; resolves true when applied. */
  act: (
    kind: "refreshExportHq" | "exportHqLoadCell",
    payload: Record<string, string | number>,
    okMessage?: string,
  ) => Promise<boolean>
}

function fmtCountdown(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`
}

/** Export HQ: 3 shipment rows of 3 required goods, truck timers, Regional_Currency rewards. */
export default function ExportHqPanel({ city, buildingId, now, act }: ExportHqPanelProps) {
  const regionId = (() => {
    const b = city.buildings.find((x) => x.id === buildingId)
    return b ? exportHqRegionId(b.type) : null
  })()
  const region = regionId ? officialRegionById(regionId) : undefined
  const shipment = city.exportHq?.[buildingId]?.shipment ?? null

  // Ensure the first shipment exists and advance any expired truck cycle.
  useEffect(() => {
    void act("refreshExportHq", {}, undefined)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buildingId])

  if (!region) return null
  const currencyName = region.currency.name
  const present = shipment ? truckPresent(shipment, now) : false

  return (
    <section className="mn-card mn-panel" aria-label="Export HQ" data-testid="export-hq-panel">
      <h3 className="mn-card-title">{region.name} Export HQ</h3>
      {!shipment ? (
        <p className="mn-muted">Waiting for the first truck…</p>
      ) : (
        <>
          <p className="mn-muted" data-testid="export-hq-truck">
            {present
              ? `Truck leaves in ${fmtCountdown(shipment.truck.departsAt - now)}`
              : `Next truck in ${fmtCountdown(shipment.truck.nextArrivalAt - now)}`}
            {shipment.provenance === "community_reference_unverified" ? " · rewards unverified" : ""}
          </p>
          {shipment.rows.map((row, r) => (
            <div className="mn-panel-block" key={r} data-testid={`export-hq-row-${r}`}>
              <span className="mn-kicker">
                Row {r + 1} · reward {row.reward} {currencyName}
                {row.completed ? " · COMPLETED" : ""}
              </span>
              {row.cells.map((cell, c) => {
                const held = (city.inventory as Record<string, number | undefined>)[cell.goodId] ?? 0
                const affordable = held >= cell.quantity
                return (
                  <div className="mn-panel-row" key={c} data-testid={`export-hq-cell-${r}-${c}`}>
                    <span className="mn-panel-name">
                      {cell.quantity} × {cell.goodId.replace(/_/g, " ")}
                      <small className="mn-muted"> ({held} held)</small>
                    </span>
                    {cell.loaded ? (
                      <b className="mn-ok">Loaded</b>
                    ) : (
                      <button
                        className="mn-panel-btn"
                        disabled={!present || row.completed || !affordable}
                        onClick={() => void act("exportHqLoadCell", { buildingId, row: r, cell: c }, "Goods loaded.")}
                      >
                        Load
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          ))}
          <p className="mn-muted">
            Full shipment bonus: {shipment.bonusPaid ? "paid" : `${shipment.fullBonus} ${currencyName}`}
          </p>
        </>
      )}
    </section>
  )
}
