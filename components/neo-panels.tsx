"use client"

import { useState } from "react"
import type { CityState } from "@/lib/game/types"
import { NEO_MALL_TYPE, SKY_BRIDGE_COST, SKY_BRIDGE_MAX_SPAN, SKY_BRIDGE_QUALIFYING_LEVEL } from "@/lib/game/omega.catalogue"
import { neoMallUnitPrice, omegaOf } from "@/lib/game/omega"
import PanelLayout, { PanelSection, type PanelAct } from "./panel-layout"
import { neoBankView, skyBridgeAnchors } from "./transit-panels-logic"

interface NeoPanelProps {
  city: CityState
  act: PanelAct
  onClose: () => void
}

const label = (id: string) => id.replace(/_/g, " ")

/** NeoMall: sell goods for NeoSimoleons, credited to the NeoBank accrual (Req 7.1, 7.2). */
export function NeoMallPanel({ city, act, onClose }: NeoPanelProps) {
  const malls = city.buildings.filter((b) => b.type === NEO_MALL_TYPE && b.status === "active")
  const goods = Object.entries(city.inventory as Record<string, number | undefined>)
    .filter(([id, n]) => (n ?? 0) > 0 && neoMallUnitPrice(id) !== null)
    .map(([id, n]) => ({ id, stock: n ?? 0, price: neoMallUnitPrice(id) as number }))
  const [goodId, setGoodId] = useState("")
  const [qty, setQty] = useState("1")
  const good = goods.find((g) => g.id === goodId) ?? goods[0]
  const q = Number(qty)
  const valid = !!good && Number.isInteger(q) && q >= 1 && q <= good.stock
  const bank = neoBankView(city)
  return (
    <PanelLayout title="NeoMall" panelId="neomall" onClose={onClose}>
      <PanelSection title="Sell goods" testId="neomall-sell">
        {malls.length === 0 && <p className="mn-muted">Build and finish a NeoMall to sell goods for NeoSimoleons.</p>}
        {malls.length > 0 && goods.length === 0 && <p className="mn-muted">You have no goods the NeoMall buys.</p>}
        {malls.length > 0 && good && (
          <div className="mn-row">
            <select aria-label="Good" value={good.id} onChange={(e) => setGoodId(e.target.value)}>
              {goods.map((g) => (
                <option key={g.id} value={g.id}>
                  {label(g.id)} ({g.stock}) · {g.price} N each
                </option>
              ))}
            </select>
            <input aria-label="Quantity" type="number" min={1} max={good.stock} value={qty} onChange={(e) => setQty(e.target.value)} style={{ width: 80 }} />
            <button className="mn-btn small primary" disabled={!valid} onClick={() => void act("sellToNeoMall", { buildingId: malls[0].id, goodId: good.id, qty: q }, "Goods sold.")}>
              Sell for {valid ? (good.price * q).toLocaleString() : 0} N
            </button>
          </div>
        )}
        <p className="mn-muted" data-testid="neomall-accrual">
          NeoBank accrual: {bank.accrual.toLocaleString()} / {bank.capacity.toLocaleString()}
        </p>
      </PanelSection>
    </PanelLayout>
  )
}

/** NeoBank: accrued NeoSimoleons and collection (Req 7.3, 7.4). */
export function NeoBankPanel({ city, act, onClose }: NeoPanelProps) {
  const bank = neoBankView(city)
  return (
    <PanelLayout title="NeoBank" panelId="neobank" onClose={onClose}>
      <PanelSection title="Accrual" testId="neobank-accrual">
        <p data-testid="neobank-accrued">
          Accrued: {bank.accrual.toLocaleString()} / {bank.capacity.toLocaleString()} NeoSimoleons
        </p>
        <p data-testid="neobank-balance">NeoSimoleons balance: {bank.balance.toLocaleString()}</p>
        <button className="mn-btn primary" disabled={!bank.canCollect} onClick={() => void act("collectNeoBank", {}, "NeoSimoleons collected.")}>
          Collect
        </button>
        {!bank.canCollect && <p className="mn-muted">Nothing to collect.</p>}
      </PanelSection>
    </PanelLayout>
  )
}

/** Sky Bridge: link two OMEGA buildings at the qualifying level (Req 8.3). */
export function SkyBridgePanel({ city, act, onClose }: NeoPanelProps) {
  const anchors = skyBridgeAnchors(city)
  const [a, setA] = useState("")
  const [b, setB] = useState("")
  const from = a || anchors[0]?.building.id || ""
  const to = b || anchors[1]?.building.id || ""
  const bridges = omegaOf(city).skyBridges
  const nameOf = (id: string) => label(city.buildings.find((x) => x.id === id)?.type ?? id)
  const options = anchors.map(({ building, level }) => (
    <option key={building.id} value={building.id}>
      {label(building.type)} · level {level} · ({building.x}, {building.y})
    </option>
  ))
  return (
    <PanelLayout title="Sky Bridge" panelId="sky-bridge" onClose={onClose}>
      <PanelSection title="Build a Sky Bridge" testId="skybridge-build">
        <p className="mn-muted">
          Both buildings need OMEGA level {SKY_BRIDGE_QUALIFYING_LEVEL}+ and lie within {SKY_BRIDGE_MAX_SPAN} tiles. Cost {SKY_BRIDGE_COST.toLocaleString()} Simoleons.
        </p>
        {anchors.length < 2 ? (
          <p className="mn-muted">Upgrade two OMEGA buildings to level {SKY_BRIDGE_QUALIFYING_LEVEL} first.</p>
        ) : (
          <div className="mn-row">
            <select aria-label="First building" value={from} onChange={(e) => setA(e.target.value)}>
              {options}
            </select>
            <select aria-label="Second building" value={to} onChange={(e) => setB(e.target.value)}>
              {options}
            </select>
            <button className="mn-btn small primary" disabled={!from || !to || from === to || city.simoleons < SKY_BRIDGE_COST} onClick={() => void act("requestSkyBridge", { anchorA: from, anchorB: to }, "Sky Bridge built.")}>
              Build
            </button>
          </div>
        )}
      </PanelSection>
      <PanelSection title="Existing bridges" testId="skybridge-list">
        {bridges.length === 0 && <p className="mn-muted">No Sky Bridges yet.</p>}
        {bridges.map((s) => (
          <div key={s.id} className="mn-row">
            <span>
              {nameOf(s.fromBuildingId)} ↔ {nameOf(s.toBuildingId)}
            </span>
          </div>
        ))}
      </PanelSection>
    </PanelLayout>
  )
}
