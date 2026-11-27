"use client"
import { useState } from "react"
import type { CityState } from "@/lib/game/types"
import { SPECIAL_ITEMS, type SpecialItemId } from "@/lib/game/config"
import { VU_TOWER } from "@/lib/game/tuning"
import { vuCooldownRemainingMs, vuStateOf, vuUpgradeCost } from "@/lib/game/vu"
import { DISASTER_CATALOGUE } from "@/lib/game/vu.catalogue"
import PanelLayout, { PanelSection } from "./panel-layout"
import { formatCountdown, recoveryRows } from "./mechanics-panels-logic"

export interface VuTowerPanelProps {
  city: CityState
  /** Sends an Action through the shared `act()` in game-app; resolves true when applied. */
  onClose: () => void
  act: (kind: "launchVuDisaster" | "upgradeVuTower" | "completeRecoveryAction", payload: Record<string, string | number>, okMessage?: string) => Promise<boolean>
  /** Current time in ms; defaults to Date.now(). */
  now?: number
}

const titleCase = (s: string) => s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
const ROMAN = ["I", "II", "III"] as const

const itemName = (id: string) => SPECIAL_ITEMS[id as SpecialItemId]?.name ?? id

/** Vu Tower: Vu_Points, level, upgrade and disaster launch controls (Req 7.19). */
export default function VuTowerPanel({ city, act, now, onClose }: VuTowerPanelProps) {
  const tower = city.buildings.find((b) => b.type === VU_TOWER.buildingId)
  const [x, setX] = useState<number>(tower?.x ?? 0)
  const [y, setY] = useState<number>(tower?.y ?? 0)
  if (!tower) {
    return (
      <PanelLayout title="Dr. Vu Tower" panelId="vu-tower" onClose={onClose}>
        <PanelSection title="Vu Tower">
          <p className="mn-muted">Build a Vu Tower (population {VU_TOWER.unlockPopulation.toLocaleString()}) to launch disasters.</p>
        </PanelSection>
      </PanelLayout>
    )
  }
  const vu = vuStateOf(city)
  const cost = vuUpgradeCost(vu.level)
  const t = now ?? Date.now()
  return (
    <PanelLayout title="Dr. Vu Tower" panelId="vu-tower" onClose={onClose}>
      <PanelSection title="Vu Tower">
        <p data-testid="vu-status">
          Level {vu.level}/{VU_TOWER.maxLevel} · Vu_Points {Math.floor(vu.points).toLocaleString()}
        </p>
        <button
          className="mn-btn primary"
          disabled={cost === null || vu.points < cost}
          onClick={() => void act("upgradeVuTower", {}, "Vu Tower upgraded.")}
        >
          {cost === null ? "Max level" : `Upgrade (${cost.toLocaleString()} Vu_Points)`}
        </button>
      </PanelSection>
      <PanelSection title="Launch disaster" testId="vu-catalogue">
        <div className="mn-row">
          <label>
            X <input type="number" aria-label="Target X" value={x} onChange={(e) => setX(Number(e.target.value))} style={{ width: 64 }} />
          </label>
          <label>
            Y <input type="number" aria-label="Target Y" value={y} onChange={(e) => setY(Number(e.target.value))} style={{ width: 64 }} />
          </label>
        </div>
        {DISASTER_CATALOGUE.map((spec) => {
          const id = spec.id
          const label = `${titleCase(spec.family)} ${ROMAN[spec.tier - 1]}`
          const cooldownLeft = vuCooldownRemainingMs(vu, id, spec.cooldownMs, t)
          const locked = vu.level < spec.requiredTowerLevel
          const short = Object.entries(spec.requiredItems).some(([item, qty]) => (city.specialItems[item as keyof CityState["specialItems"]] ?? 0) < qty)
          return (
            <div key={id} className="mn-row" data-testid={`vu-disaster-${id}`}>
              <span>
                <b>{label}</b> · radius {spec.radius} · cooldown {formatCountdown(spec.cooldownMs)}
                <br />
                <small className="mn-muted">
                  {locked ? `Requires level ${spec.requiredTowerLevel} · ` : ""}
                  {cooldownLeft > 0 ? `Cooling down ${Math.ceil(cooldownLeft / 60_000)} min · ` : ""}
                  Needs {Object.entries(spec.requiredItems).map(([item, qty]) => `${qty}× ${itemName(item)}`).join(", ")}
                  <br />
                  Rewards {spec.rewards.vuPoints} Vu_Points{Object.entries(spec.rewards.items).map(([item, qty]) => `, ${qty}× ${itemName(item)}`).join("")}
                </small>
              </span>
              <button
                className="mn-btn small primary"
                disabled={locked || short || cooldownLeft > 0 || !Number.isFinite(x) || !Number.isFinite(y)}
                onClick={() => void act("launchVuDisaster", { disasterType: id, x, y }, `${label} launched.`)}
              >
                Launch
              </button>
            </div>
          )
        })}
      </PanelSection>
      <PanelSection title="Recovery loop" testId="vu-recovery">
        {recoveryRows(city).length === 0 && <p className="mn-muted">No buildings are waiting for recovery.</p>}
        {recoveryRows(city).map((row) => (
          <div key={row.buildingId} data-testid="vu-recovery-building">
            <b>{titleCase(row.buildingType)}</b> <small className="mn-muted">· reward {row.rewardSimoleons.toLocaleString()} § on completion</small>
            {row.actions.map((a) => (
              <div key={a.id} className="mn-row" data-testid="vu-recovery-action" data-done={a.done}>
                <span>
                  Deliver {a.quantity}× {titleCase(a.materialId)}
                </span>
                <button
                  className="mn-btn small primary"
                  disabled={a.done || !a.affordable}
                  onClick={() => void act("completeRecoveryAction", { buildingId: row.buildingId, actionId: a.id }, "Recovery step complete.")}
                >
                  {a.done ? "Done" : a.affordable ? "Complete" : "Not enough materials"}
                </button>
              </div>
            ))}
          </div>
        ))}
      </PanelSection>
    </PanelLayout>
  )
}
