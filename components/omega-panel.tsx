"use client"

import { useState } from "react"
import type { CityState } from "@/lib/game/types"
import { OMEGA_BUILDING_TYPES, OMEGA_COMPONENTS, OMEGA_LAB_PRODUCTION_COST, OMEGA_LAB_TYPE, OMEGA_MAX_LEVEL, OMEGA_RESEARCH_CENTER_TYPE, OMEGA_RESEARCH_ITEMS, OMEGA_RESEARCH_TIER_ITEM_IDS } from "@/lib/game/omega.catalogue"
import { omegaLevelOf, omegaOf } from "@/lib/game/omega"
import PanelLayout, { PanelSection, type PanelAct } from "./panel-layout"
import { formatDuration, omegaResidentials, omegaUpgradeView, secondsLeft } from "./transit-panels-logic"

export type OmegaSubPanel = "neomall" | "neobank" | "skybridge"

export interface OmegaPanelProps {
  city: CityState
  act: PanelAct
  now: number
  onClose: () => void
  /** Opens the NeoMall, NeoBank or Sky Bridge panel. */
  onOpen: (panel: OmegaSubPanel) => void
}

const label = (id: string) => id.replace(/_/g, " ")
const TIER_NAMES = new Map(Object.entries(OMEGA_RESEARCH_TIER_ITEM_IDS).map(([tier, id]) => [id, `Any tier ${tier} research item`]))
const nameOf = (id: string) => TIER_NAMES.get(id) ?? [...OMEGA_COMPONENTS, ...OMEGA_RESEARCH_ITEMS].find((i) => i.id === id)?.name ?? label(id)

/** OMEGA: placement, upgrades with their requirements, and Lab / Research Center production. */
export default function OmegaPanel({ city, act, now, onClose, onOpen }: OmegaPanelProps) {
  const omega = omegaOf(city)
  const [type, setType] = useState(OMEGA_BUILDING_TYPES[0])
  const [x, setX] = useState(0)
  const [y, setY] = useState(0)
  const labs = city.buildings.filter((b) => b.type === OMEGA_LAB_TYPE)
  const centers = city.buildings.filter((b) => b.type === OMEGA_RESEARCH_CENTER_TYPE)
  const held = (rec: Readonly<Record<string, number>> | undefined) => Object.entries(rec ?? {}).filter(([, n]) => n > 0)
  return (
    <PanelLayout title="OMEGA" panelId="omega" onClose={onClose}>
      <PanelSection title="Place building" testId="omega-place">
        <div className="mn-row">
          <select aria-label="OMEGA building" value={type} onChange={(e) => setType(e.target.value)}>
            {OMEGA_BUILDING_TYPES.map((t) => (
              <option key={t} value={t}>
                {label(t)}
              </option>
            ))}
          </select>
          <label>
            X <input type="number" aria-label="Tile X" value={x} onChange={(e) => setX(Number(e.target.value))} style={{ width: 64 }} />
          </label>
          <label>
            Y <input type="number" aria-label="Tile Y" value={y} onChange={(e) => setY(Number(e.target.value))} style={{ width: 64 }} />
          </label>
          <button className="mn-btn small primary" disabled={!Number.isInteger(x) || !Number.isInteger(y)} onClick={() => void act("placeOmegaBuilding", { type, x, y }, "OMEGA building placed.")}>
            Place
          </button>
        </div>
      </PanelSection>
      <PanelSection title="Residential upgrades" testId="omega-upgrades">
        {omegaResidentials(city).length === 0 && <p className="mn-muted">No OMEGA residential buildings yet.</p>}
        {omegaResidentials(city).map((b) => {
          const v = omegaUpgradeView(city, b)
          return (
            <div key={b.id} className="mn-row" data-testid={`omega-building-${b.id}`}>
              <span>
                <b>{label(b.type)}</b> · level {omegaLevelOf(city, b)}/{OMEGA_MAX_LEVEL}
                <br />
                <small className="mn-muted">
                  {v.nextLevel === null
                    ? "Max level"
                    : [`${v.simoleonCost.toLocaleString()} Simoleons`, ...v.needs.map((n) => `${n.required}× ${nameOf(n.itemId)} (have ${n.held})`)].join(" · ")}
                </small>
              </span>
              <button className="mn-btn small primary" disabled={v.nextLevel === null || !v.affordable} onClick={() => void act("upgradeOmegaBuilding", { buildingId: b.id }, "OMEGA building upgraded.")}>
                Upgrade
              </button>
            </div>
          )
        })}
      </PanelSection>
      <PanelSection title="Holdings" testId="omega-holdings">
        {held(omega.components).length + held(omega.research).length === 0 && <p className="mn-muted">No OMEGA components or research items.</p>}
        {[...held(omega.components), ...held(omega.research)].map(([id, n]) => (
          <div key={id} className="mn-row">
            <span>{nameOf(id)}</span>
            <b>{n}</b>
          </div>
        ))}
      </PanelSection>
      <PanelSection title="Production" testId="omega-production">
        {labs.length + centers.length === 0 && <p className="mn-muted">Build an OMEGA Lab or Research Center to produce components.</p>}
        {labs.map((b) => (
          <ProductionRow key={b.id} title="OMEGA Lab" detail={`${OMEGA_LAB_PRODUCTION_COST.toLocaleString()} Simoleons`} options={OMEGA_COMPONENTS} onStart={(id) => act("startLabProduction", { buildingId: b.id, componentId: id }, "Production started.")} />
        ))}
        {centers.map((b) => (
          <ProductionRow key={b.id} title="Research Center" detail="Consumes one component" options={OMEGA_COMPONENTS} onStart={(id) => act("startResearch", { buildingId: b.id, componentId: id }, "Research started.")} />
        ))}
        {(omega.slots ?? []).map((s) => (
          <div key={s.id} className="mn-row" data-testid={`omega-slot-${s.id}`}>
            <span>{nameOf(s.outputId)}</span>
            <span className="mn-muted">{s.blocked ? "Blocked: storage full" : s.endsAt <= now ? "Done" : formatDuration(secondsLeft(s.endsAt, now))}</span>
          </div>
        ))}
      </PanelSection>
      <PanelSection title="OMEGA services" testId="omega-links">
        <div className="mn-row">
          <button className="mn-btn" onClick={() => onOpen("neomall")}>
            NeoMall
          </button>
          <button className="mn-btn" onClick={() => onOpen("neobank")}>
            NeoBank
          </button>
          <button className="mn-btn" onClick={() => onOpen("skybridge")}>
            Sky Bridge
          </button>
        </div>
      </PanelSection>
    </PanelLayout>
  )
}

function ProductionRow({ title, detail, options, onStart }: { title: string; detail: string; options: readonly { id: string; name: string }[]; onStart: (id: string) => Promise<boolean> }) {
  const [id, setId] = useState(options[0].id)
  return (
    <div className="mn-row">
      <span>
        <b>{title}</b>
        <br />
        <small className="mn-muted">{detail}</small>
      </span>
      <span>
        <select aria-label={`${title} component`} value={id} onChange={(e) => setId(e.target.value)}>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
        <button className="mn-btn small primary" onClick={() => void onStart(id)}>
          Start
        </button>
      </span>
    </div>
  )
}
