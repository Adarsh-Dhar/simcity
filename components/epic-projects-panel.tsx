"use client"
import { useCallback, useEffect, useRef, useState } from "react"
import { api, defaultIdempotencyKey, type EpicProjectsView } from "@/lib/client/api"
import type { CityState } from "@/lib/game/types"
import PanelLayout, { PanelSection } from "./panel-layout"
import { createKeyBook, storeErrorMessage } from "./store-logic"
import { itemLabel } from "./ui-logic"

export interface EpicProjectsPanelProps {
  /** Called with the City returned by the Server after a read or mutation. */
  onCity: (city: CityState) => void
  onClose: () => void
}

function fmtRemaining(ms: number): string {
  if (ms <= 0) return "now"
  const h = Math.floor(ms / 3_600_000)
  const m = Math.floor((ms % 3_600_000) / 60_000)
  return h > 0 ? `${h}h ${m}m` : `${m}m`
}

/** Epic Projects: helmet selection, 24h project, Epic Tasks, tiers and Epic Building tokens. */
export default function EpicProjectsPanel({ onCity, onClose }: EpicProjectsPanelProps) {
  const [epic, setEpic] = useState<EpicProjectsView | null>(null)
  const [durationMs, setDurationMs] = useState(24 * 3_600_000)
  const [cooldownMs, setCooldownMs] = useState(24 * 3_600_000)
  const [city, setCity] = useState<CityState | null>(null)
  const [serverTime, setServerTime] = useState(0)
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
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
        setEpic(r.epic)
        setDurationMs(r.durationMs)
        setCooldownMs(r.cooldownMs)
        setServerTime(r.serverTime)
        adopt(r.city)
      } else setMessage(storeErrorMessage(r))
    })
    return () => {
      live = false
    }
  }, [adopt])

  const run = async (op: string, call: (key: string) => Promise<{ ok: boolean } & Record<string, unknown>>, ok: string) => {
    setBusy(true)
    const r = (await call(keys.current.keyFor(op))) as { ok: boolean; city?: CityState; message?: string }
    keys.current.settle(op, r as never)
    setBusy(false)
    if (r.ok && r.city) {
      adopt(r.city)
      setMessage(ok)
      void api.getEpicProjects().then((g) => {
        if (g.ok) {
          setEpic(g.epic)
          setServerTime(g.serverTime)
        }
      })
    } else setMessage(r.message ?? storeErrorMessage(r as never))
  }

  const inventory = (city?.inventory ?? {}) as Record<string, number | undefined>
  const now = serverTime || Date.now()
  const project = epic?.project ?? null
  const finished = project?.finishedAt !== undefined && project?.upgradedAt === undefined
  const cooldownLeft = epic?.cooldownUntil ? Math.max(0, epic.cooldownUntil - now) : 0
  const projectLeft = project && !finished ? Math.max(0, project.endsAt - now) : 0

  return (
    <PanelLayout title="Epic Projects" panelId="epic-projects" onClose={onClose}>
      <PanelSection title="Department" testId="epic-department">
        {message && <p role="status" data-testid="epic-message">{message}</p>}
        {!epic && !message && <p className="mn-muted">Loading…</p>}
        {epic && (
          <p className="mn-muted" data-testid="epic-department-status">
            {epic.departmentBuilt
              ? "Department of Epic Projects built."
              : "Build the Department of Epic Projects (Government - Services, level 16) to start Epic Projects."}
          </p>
        )}
        {epic && !epic.departmentBuilt && <p className="mn-muted">Epic Projects unlock at city level 24.</p>}
      </PanelSection>

      {epic?.departmentBuilt && (
        <PanelSection title="Eligible zones" testId="epic-targets">
          {epic.eligibleTargets.length === 0 && <p className="mn-muted">No fully upgraded residential zone is covered by an Epic-capable Specialization.</p>}
          {epic.eligibleTargets.map((t) => {
            const selected = epic.selection?.buildingId === t.buildingId
            return (
              <div key={t.buildingId} className="mn-card" data-testid={`epic-target-${t.buildingId}`} data-selected={selected || undefined}>
                <div className="mn-row" style={{ justifyContent: "space-between" }}>
                  <b>{itemLabel(t.buildingId)}</b>
                  <span className="mn-muted">{t.specializationIds.map((s) => itemLabel(s)).join(", ")}</span>
                </div>
                {!project && (
                  <div className="mn-row">
                    {t.specializationIds.map((spec) => (
                      <button
                        key={spec}
                        className="mn-btn small"
                        disabled={busy || cooldownLeft > 0}
                        data-testid={`epic-select-${t.buildingId}-${spec}`}
                        onClick={() =>
                          void run(
                            `epic-select:${t.buildingId}:${spec}`,
                            (k) => api.selectEpicTarget(t.buildingId, spec, k) as never,
                            "Helmet placed.",
                          )
                        }
                      >
                        {selected && epic.selection?.specializationId === spec ? "Selected" : `Use ${itemLabel(spec)}`}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
          {epic.selection && !project && (
            <p className="mn-muted" data-testid="epic-hat-cost">
              Helmet on {itemLabel(epic.selection.buildingId)} ({itemLabel(epic.selection.specializationId)})
              {epic.hatMoveCost ? ` · next move costs ${epic.hatMoveCost} Simoleons` : ""}
            </p>
          )}
          {!project && epic.selection && cooldownLeft <= 0 && (
            <button
              className="mn-btn small primary"
              disabled={busy}
              data-testid="epic-start"
              onClick={() =>
                void run(
                  `epic-start:${epic.selection!.buildingId}:${epic.selection!.specializationId}`,
                  (k) => api.startEpicProject(epic.selection!.buildingId, epic.selection!.specializationId, k) as never,
                  "Epic Project started.",
                )
              }
            >
              Start Epic Project
            </button>
          )}
          {!project && cooldownLeft > 0 && (
            <p className="mn-muted" data-testid="epic-cooldown">Cooldown: {fmtRemaining(cooldownLeft)}</p>
          )}
        </PanelSection>
      )}

      {project && (
        <PanelSection title="Active project" testId="epic-active">
          <p data-testid="epic-progress">
            {itemLabel(project.buildingId)} · {itemLabel(project.specializationId)} · {project.points} Epic Points
            {projectLeft > 0 && ` · ${fmtRemaining(projectLeft)} left`}
          </p>
          <div className="mn-row">
            {epic?.tiers.map((t, i) => (
              <span
                key={t.id}
                className="mn-muted"
                data-testid={`epic-tier-${t.id}`}
                data-reached={project.tier > i || undefined}
              >
                {t.name} {t.pointsRequired}
              </span>
            ))}
          </div>
          {!finished && (
            <p className="mn-muted">Complete Epic Tasks on the Specialization buildings to earn points. The Cheetah tier ends the project early.</p>
          )}
          {project.tasks.map((t) => {
            const held = inventory[t.itemId] ?? 0
            return (
              <div key={t.id} className="mn-row" data-testid={`epic-task-${t.id}`} data-done={t.completedAt !== undefined || undefined}>
                <span>
                  {itemLabel(t.itemId)} ×{t.quantity} → {t.points} pts{" "}
                  <small className="mn-muted">(have {held})</small>
                </span>
                <button
                  className="mn-btn small"
                  disabled={busy || t.completedAt !== undefined || finished || held < t.quantity}
                  onClick={() => void run(`epic-task:${t.id}`, (k) => api.completeEpicTask(t.id, k) as never, "Task complete.")}
                >
                  {t.completedAt !== undefined ? "Done" : "Complete"}
                </button>
              </div>
            )
          })}
          {finished && (
            <button
              className="mn-btn small primary"
              disabled={busy}
              data-testid="epic-upgrade"
              onClick={() => void run("epic-upgrade", (k) => api.upgradeEpicProject(k) as never, "Epic Building created.")}
            >
              Upgrade to Epic Building
            </button>
          )}
        </PanelSection>
      )}

      {epic && epic.epicBuildings.length > 0 && (
        <PanelSection title="Epic Buildings" testId="epic-buildings">
          {epic.epicBuildings.map((b) => {
            const total = Object.values(b.pendingParts).reduce((s, n) => s + n, 0)
            const tierName = epic.tiers[b.tier - 1]?.name ?? "None"
            return (
              <div key={b.buildingId} className="mn-card" data-testid={`epic-building-${b.buildingId}`}>
                <div className="mn-row" style={{ justifyContent: "space-between" }}>
                  <b>{itemLabel(b.buildingId)}</b>
                  <span className="mn-muted">{tierName} tier</span>
                </div>
                <p className="mn-muted" data-testid={`epic-parts-${b.buildingId}`}>
                  {total > 0
                    ? Object.entries(b.pendingParts)
                        .filter(([, n]) => n > 0)
                        .map(([tierId, n]) => `${n}× ${itemLabel(b.tokenItemIds[tierId] ?? tierId)}`)
                        .join(", ")
                    : "No Speed-Up Token Parts yet — a new part arrives every 24 hours."}
                </p>
                <button
                  className="mn-btn small"
                  disabled={busy || total <= 0}
                  data-testid={`epic-collect-${b.buildingId}`}
                  onClick={() => void run(`epic-collect:${b.buildingId}`, (k) => api.collectEpicTokens(b.buildingId, k) as never, "Parts collected.")}
                >
                  Collect parts
                </button>
              </div>
            )
          })}
        </PanelSection>
      )}
    </PanelLayout>
  )
}
