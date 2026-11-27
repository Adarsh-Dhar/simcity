"use client"
import { useState } from "react"
import type { CityState } from "@/lib/game/types"
import { SPECIAL_ITEMS, type SpecialItemId } from "@/lib/game/config"
import { VU_TOWER } from "@/lib/game/tuning"
import { vuStateOf, vuUpgradeCost, type VuDisasterType } from "@/lib/game/vu"
import { RegionSection } from "./region-panel"

export interface VuTowerPanelProps {
  city: CityState
  /** Sends an Action through the shared `act()` in game-app; resolves true when applied. */
  act: (kind: "launchVuDisaster" | "upgradeVuTower", payload: Record<string, string | number>, okMessage?: string) => Promise<boolean>
  /** Current time in ms; defaults to Date.now(). */
  now?: number
}

const DISASTER_LABEL: Record<VuDisasterType, string> = {
  vu_blackout: "Blackout",
  vu_tremor: "Tremor",
  vu_meltdown: "Meltdown",
}

const itemName = (id: string) => SPECIAL_ITEMS[id as SpecialItemId]?.name ?? id

/** Vu Tower: Vu_Points, level, upgrade and disaster launch controls (Req 7.19). */
export default function VuTowerPanel({ city, act, now }: VuTowerPanelProps) {
  const tower = city.buildings.find((b) => b.type === VU_TOWER.buildingId)
  const [x, setX] = useState<number>(tower?.x ?? 0)
  const [y, setY] = useState<number>(tower?.y ?? 0)
  if (!tower) {
    return (
      <RegionSection title="Vu Tower">
        <p className="mn-muted">Build a Vu Tower (population {VU_TOWER.unlockPopulation.toLocaleString()}) to launch disasters.</p>
      </RegionSection>
    )
  }
  const vu = vuStateOf(city)
  const cost = vuUpgradeCost(vu.level)
  const t = now ?? Date.now()
  const cooldownLeft = vu.lastLaunchAt === undefined ? 0 : Math.max(0, VU_TOWER.cooldownMs - (t - vu.lastLaunchAt))
  const types = Object.keys(VU_TOWER.disasters) as VuDisasterType[]
  return (
    <div className="mn-grid">
      <RegionSection title="Vu Tower">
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
      </RegionSection>
      <RegionSection title="Launch disaster">
        <div className="mn-row">
          <label>
            X <input type="number" aria-label="Target X" value={x} onChange={(e) => setX(Number(e.target.value))} style={{ width: 64 }} />
          </label>
          <label>
            Y <input type="number" aria-label="Target Y" value={y} onChange={(e) => setY(Number(e.target.value))} style={{ width: 64 }} />
          </label>
        </div>
        {cooldownLeft > 0 && (
          <p className="mn-muted" data-testid="vu-cooldown">
            Cooling down: {Math.ceil(cooldownLeft / 60_000)} min left
          </p>
        )}
        {types.map((id) => {
          const spec = VU_TOWER.disasters[id]
          const locked = vu.level < spec.requiredLevel
          const short = Object.entries(spec.items).some(([item, qty]) => (city.specialItems[item as keyof CityState["specialItems"]] ?? 0) < qty)
          return (
            <div key={id} className="mn-row" data-testid={`vu-disaster-${id}`}>
              <span>
                <b>{DISASTER_LABEL[id]}</b> · radius {spec.radius}
                <br />
                <small className="mn-muted">
                  {locked ? `Requires level ${spec.requiredLevel} · ` : ""}
                  Needs {Object.entries(spec.items).map(([item, qty]) => `${qty}× ${itemName(item)}`).join(", ")}
                </small>
              </span>
              <button
                className="mn-btn small primary"
                disabled={locked || short || cooldownLeft > 0 || !Number.isFinite(x) || !Number.isFinite(y)}
                onClick={() => void act("launchVuDisaster", { disasterType: id, x, y }, `${DISASTER_LABEL[id]} launched.`)}
              >
                Launch
              </button>
            </div>
          )
        })}
      </RegionSection>
    </div>
  )
}
