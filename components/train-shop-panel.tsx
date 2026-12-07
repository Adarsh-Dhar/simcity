"use client"

import { useState } from "react"
import type { CityState } from "@/lib/game/types"
import { findRailLines } from "@/lib/game/rail"
import { PanelSection, type PanelAct } from "./panel-layout"
import TransitSummary from "./transit-summary"
import { shopEntries } from "./transit-panels-logic"

export interface TrainShopPanelProps {
  city: CityState
  act: PanelAct
}

const label = (id: string) => id.replace(/_/g, " ")

/** Train_Shop: the Train and the 11 Train_Cars with price, currency and unlock (Req 3.1), plus rank, Rail_Tokens and Train_Pass (Req 5.10). */
export default function TrainShopPanel({ city, act }: TrainShopPanelProps) {
  const lines = findRailLines(city.buildings)
  const [lineId, setLineId] = useState("")
  const target = lineId || lines[0]?.id || ""
  const entries = shopEntries(city)
  return (
    <div className="mn-grid">
      <TransitSummary city={city} act={act} />
      <PanelSection title="Shop" testId="train-shop-entries">
        {lines.length > 0 && (
          <label className="mn-row">
            Rail line
            <select aria-label="Rail line" value={target} onChange={(e) => setLineId(e.target.value)}>
              {lines.map((l, i) => (
                <option key={l.id} value={l.id}>
                  Line {i + 1}
                </option>
              ))}
            </select>
          </label>
        )}
        {entries.map((e) => {
          const isTrain = e.kind === "train"
          const disabled = e.locked || !e.affordable || (isTrain && !target)
          return (
            <div key={e.id} className="mn-item-row" data-testid={`shop-entry-${e.id}`}>
              <div className="mn-item-main">
                <b>
                  {isTrain ? "Train" : label(e.id)}
                  {!isTrain && (
                    <small>
                      {" "}
                      · {e.kind} · capacity {e.capacity}
                    </small>
                  )}
                </b>
                <small>
                  {e.price.toLocaleString()} {e.currency} · {e.unlock} · owned {e.owned}
                </small>
              </div>
              <span className="mn-item-side">
                <button
                  className="mn-btn small primary"
                  disabled={disabled}
                  onClick={() => void (isTrain ? act("buyTrain", { lineId: target }, "Train bought.") : act("purchaseTrainCar", { carId: e.id }, `${label(e.id)} bought.`))}
                >
                  Buy
                </button>
              </span>
            </div>
          )
        })}
        {lines.length === 0 && <p className="mn-muted">Connect two train stations with track to buy a Train.</p>}
      </PanelSection>
      <TrainConfigSection city={city} act={act} />
    </div>
  )
}

/** Assign owned cars to each Train so it can be dispatched. */
function TrainConfigSection({ city, act }: { city: CityState; act: PanelAct }) {
  const [pick, setPick] = useState<Record<string, string>>({})
  const inv = city.trainCarInventory ?? {}
  const trains = Object.entries(city.rail?.lines ?? {}).flatMap(([lineId, l]) => l.trains.map((t) => ({ lineId, train: t })))
  const inUse: Record<string, number> = {}
  for (const { train } of trains) for (const id of train.config?.carIds ?? []) inUse[id] = (inUse[id] ?? 0) + 1
  const free = Object.keys(inv).filter((id) => (inv[id] ?? 0) - (inUse[id] ?? 0) > 0)
  return (
    <PanelSection title="Your trains" testId="train-configs">
      {trains.length === 0 && <p className="mn-muted">No trains yet.</p>}
      {trains.map(({ lineId, train }, i) => {
        const carIds = train.config?.carIds ?? []
        const chosen = pick[train.id] ?? free[0] ?? ""
        return (
          <div key={train.id} className="mn-item-row" data-testid={`train-config-${train.id}`}>
            <div className="mn-item-main">
              <b>Train {i + 1}</b>
              <small>{carIds.length ? carIds.map(label).join(", ") : "no cars"}</small>
            </div>
            <span className="mn-item-side">
              <select aria-label="Car" value={chosen} onChange={(e) => setPick({ ...pick, [train.id]: e.target.value })}>
                {free.map((id) => (
                  <option key={id} value={id}>
                    {label(id)}
                  </option>
                ))}
              </select>
              <button className="mn-btn small" disabled={!chosen} onClick={() => void act("setTrainConfig", { lineId, trainId: train.id, carIds: [...carIds, chosen] }, "Train updated.")}>
                Add car
              </button>
              <button className="mn-btn small" disabled={carIds.length <= 1} onClick={() => void act("setTrainConfig", { lineId, trainId: train.id, carIds: carIds.slice(0, -1) }, "Train updated.")}>
                Remove last
              </button>
            </span>
          </div>
        )
      })}
    </PanelSection>
  )
}
