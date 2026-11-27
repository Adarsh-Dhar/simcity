"use client"

import { useState } from "react"
import type { CityState } from "@/lib/game/types"
import type { SlotTask } from "@/lib/game/railDispatch"
import PanelLayout, { PanelSection, type PanelAct } from "./panel-layout"
import TransitSummary from "./transit-summary"
import { formatDuration, requirementLabel, secondsLeft } from "./transit-panels-logic"

export interface DeliveryTasksPanelProps {
  city: CityState
  act: PanelAct
  now: number
  onClose: () => void
}

/** Delivery_Tasks: the Delivery_Slots of each Rail_Line and dispatch controls, with rank, Rail_Tokens and Train_Pass (Req 4.1, 5.10). */
export default function DeliveryTasksPanel({ city, act, now, onClose }: DeliveryTasksPanelProps) {
  const lineIds = Object.keys(city.rail?.lines ?? {})
  return (
    <PanelLayout title="Delivery Tasks" panelId="delivery-tasks" onClose={onClose}>
      <TransitSummary city={city} act={act} />
      {lineIds.length === 0 && (
        <PanelSection title="Delivery tasks">
          <p className="mn-muted">Buy a Train on a connected Rail_Line to receive Delivery_Tasks.</p>
        </PanelSection>
      )}
      {lineIds.map((lineId, i) => (
        <LineTasks key={lineId} city={city} lineId={lineId} index={i} act={act} now={now} />
      ))}
    </PanelLayout>
  )
}

function LineTasks({ city, lineId, index, act, now }: { city: CityState; lineId: string; index: number; act: PanelAct; now: number }) {
  const line = city.rail?.lines[lineId]
  const tasks = ((city.deliverySlots?.[lineId] ?? []) as SlotTask[]).slice().sort((a, b) => a.slotIndex - b.slotIndex)
  const [pick, setPick] = useState<Record<number, string>>({})
  const trains = line?.trains ?? []
  return (
    <PanelSection title={`Line ${index + 1}`} testId={`delivery-line-${lineId}`}>
      {tasks.length === 0 && <p className="mn-muted">No Delivery_Tasks yet.</p>}
      {tasks.map((task) => {
        const away = task.dispatch !== undefined
        const available = trains.filter((t) => t.awayUntil === undefined || t.awayUntil <= now)
        const chosen = pick[task.slotIndex] ?? available[0]?.id ?? ""
        return (
          <div key={task.slotIndex} className="mn-row" data-testid={`delivery-task-${lineId}-${task.slotIndex}`}>
            <span>
              <b>Slot {task.slotIndex + 1}</b> · {task.requirements.map(requirementLabel).join(" + ")}
              <br />
              <small className="mn-muted">
                Reward {task.reward.toLocaleString()} Simoleons ·{" "}
                {away && task.dispatch ? `Train returns in ${formatDuration(secondsLeft(task.dispatch.returnsAt, now))}` : `Expires in ${formatDuration(secondsLeft(task.expiresAt, now))}`}
              </small>
            </span>
            {!away && (
              <span>
                <select aria-label="Train" value={chosen} onChange={(e) => setPick({ ...pick, [task.slotIndex]: e.target.value })}>
                  {available.map((t, n) => (
                    <option key={t.id} value={t.id}>
                      Train {n + 1} ({t.config?.carIds.length ?? 0} cars)
                    </option>
                  ))}
                </select>
                <button className="mn-btn small primary" disabled={!chosen} onClick={() => void act("dispatchTrain", { lineId, trainId: chosen, slotIndex: task.slotIndex }, "Train dispatched.")}>
                  Dispatch
                </button>
              </span>
            )}
          </div>
        )
      })}
    </PanelSection>
  )
}
