"use client"
import { useCallback, useEffect, useRef, useState } from "react"
import { api, defaultIdempotencyKey, type EpicProjectView } from "@/lib/client/api"
import type { CityState } from "@/lib/game/types"
import { EPIC_DEPARTMENT_UNLOCK_LEVEL, EPIC_MATERIAL_QTY_MAX, EPIC_MATERIAL_QTY_MIN } from "@/lib/game/epicProjects.catalogue"
import PanelLayout, { PanelSection } from "./panel-layout"
import { createKeyBook, storeErrorMessage } from "./store-logic"
import { itemLabel } from "./ui-logic"

export interface EpicProjectsPanelProps {
  /** Called with the City returned by the Server after a read or mutation. */
  onCity: (city: CityState) => void
  onClose: () => void
}

/** Parses a quantity field; null unless it is a whole number from 1 to 999,999 (Req 16.14). */
export function parseEpicQuantity(text: string): number | null {
  if (!/^\d+$/.test(text.trim())) return null
  const n = Number(text.trim())
  return n >= EPIC_MATERIAL_QTY_MIN && n <= EPIC_MATERIAL_QTY_MAX ? n : null
}

/** Epic Projects: unlock levels, per-stage requirements and progress, contribute, start and claim (Req 16). */
export default function EpicProjectsPanel({ onCity, onClose }: EpicProjectsPanelProps) {
  const [projects, setProjects] = useState<EpicProjectView[] | null>(null)
  const [city, setCity] = useState<CityState | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [qty, setQty] = useState<Record<string, string>>({})
  const keys = useRef(createKeyBook(defaultIdempotencyKey))

  const adopt = useCallback(
    (c: CityState) => {
      setCity(c)
      onCity(c)
    },
    [onCity],
  )
  useEffect(() => {
    let live = true
    void api.getEpicProjects().then((r) => {
      if (!live) return
      if (r.ok) {
        setProjects(r.projects)
        adopt(r.city)
      } else setMessage(storeErrorMessage(r))
    })
    return () => {
      live = false
    }
  }, [adopt])

  const run = async (op: string, call: (key: string) => ReturnType<typeof api.startEpicProject>, ok: string) => {
    setBusy(true)
    const r = await call(keys.current.keyFor(op))
    keys.current.settle(op, r)
    setBusy(false)
    if (r.ok) {
      adopt(r.city)
      setMessage(ok)
    } else setMessage(storeErrorMessage(r))
  }

  const inventory = (city?.inventory ?? {}) as Record<string, number | undefined>

  return (
    <PanelLayout title="Epic Projects" panelId="epic-projects" onClose={onClose}>
      <PanelSection title="Projects" testId="epic-projects-list">
        {message && <p role="status" data-testid="epic-message">{message}</p>}
        <p className="mn-muted">Department of Epic Projects unlocks at level {EPIC_DEPARTMENT_UNLOCK_LEVEL}.</p>
        {!projects && !message && <p className="mn-muted">Loading…</p>}
        {projects?.map((p) => {
          const prog = city?.epicProjects?.[p.id]
          const level = city?.level ?? 0
          const locked = level < p.unlockLevel
          const complete = prog?.completedAt !== undefined
          const claimed = prog?.claimedAt !== undefined
          const stageDef = prog && !complete ? p.stages[prog.stage - 1] : undefined
          const text = qty[p.id] ?? "1"
          const parsed = parseEpicQuantity(text)
          return (
            <div key={p.id} className="mn-card" data-testid={`epic-${p.id}`} data-status={claimed ? "claimed" : complete ? "complete" : prog ? "active" : locked ? "locked" : "available"}>
              <div className="mn-row" style={{ justifyContent: "space-between" }}>
                <b>{itemLabel(p.id)}</b>
                <span className="mn-muted" data-testid={`epic-${p.id}-unlock`}>Unlocks at level {p.unlockLevel}</span>
              </div>
              <p className="mn-muted">
                Reward: {p.reward.amount.toLocaleString()} {itemLabel(p.reward.resource)} · {p.stages.length} stage{p.stages.length === 1 ? "" : "s"}
              </p>
              {!prog && (
                <button className="mn-btn small primary" data-testid={`epic-${p.id}-start`} disabled={busy || locked} onClick={() => void run(`epic-start:${p.id}`, (k) => api.startEpicProject(p.id, k), "Project started.")}>
                  {locked ? `Requires level ${p.unlockLevel}` : "Start"}
                </button>
              )}
              {stageDef && prog && (
                <div data-testid={`epic-${p.id}-stage`}>
                  <p>
                    Stage {prog.stage} of {p.stages.length}
                  </p>
                  <label>
                    Quantity ({EPIC_MATERIAL_QTY_MIN}–{EPIC_MATERIAL_QTY_MAX.toLocaleString()})
                    <input
                      className="mn-panel-input"
                      type="number"
                      inputMode="numeric"
                      min={EPIC_MATERIAL_QTY_MIN}
                      max={EPIC_MATERIAL_QTY_MAX}
                      step={1}
                      value={text}
                      data-testid={`epic-${p.id}-qty`}
                      onChange={(e) => setQty((q) => ({ ...q, [p.id]: e.target.value }))}
                    />
                  </label>
                  {parsed === null && <p className="mn-error" role="alert">Enter a whole number from 1 to 999,999.</p>}
                  {Object.entries(stageDef.materials).map(([itemId, need]) => {
                    const have = prog.progress[itemId] ?? 0
                    const held = inventory[itemId] ?? 0
                    return (
                      <div key={itemId} className="mn-row" data-testid={`epic-${p.id}-${itemId}`}>
                        <span>
                          {itemLabel(itemId)}: {have.toLocaleString()} / {need.toLocaleString()} <small className="mn-muted">(you have {held.toLocaleString()})</small>
                        </span>
                        <button
                          className="mn-btn small"
                          disabled={busy || parsed === null || have >= need}
                          onClick={() => parsed !== null && void run(`epic-contribute:${p.id}:${itemId}`, (k) => api.contributeEpicProject(p.id, itemId, parsed, k), "Materials contributed.")}
                        >
                          Contribute
                        </button>
                      </div>
                    )
                  })}
                </div>
              )}
              {complete && (
                <button className="mn-btn small primary" data-testid={`epic-${p.id}-claim`} disabled={busy || claimed} onClick={() => void run(`epic-claim:${p.id}`, (k) => api.claimEpicProject(p.id, k), "Reward claimed.")}>
                  {claimed ? "Claimed" : "Claim reward"}
                </button>
              )}
            </div>
          )
        })}
      </PanelSection>
    </PanelLayout>
  )
}
