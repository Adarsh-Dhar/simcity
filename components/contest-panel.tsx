"use client"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { api, defaultIdempotencyKey, type ContestChoiceView, type ContestResult, type ContestSlotView, type ContestView } from "@/lib/client/api"
import { assignmentDefById } from "@/lib/game/contest"
import type { CityState } from "@/lib/game/types"
import PanelLayout, { PanelSection } from "./panel-layout"
import { formatCountdown } from "./mechanics-panels-logic"
import { createKeyBook, storeErrorMessage } from "./store-logic"

export interface ContestPanelProps {
  /** Called with the City returned by the Server after a read, pick, reroll or claim. */
  onCity: (city: CityState) => void
  onClose: () => void
}

function formatDate(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10)
}

/** A slot whose timer ran out before the target was reached reads as failed until the Server reports it. */
function effectiveStatus(slot: ContestSlotView, progress: number, target: number, now: number): ContestSlotView["status"] {
  if (slot.status === "active" && slot.endsAt !== null && slot.endsAt <= now && progress < target) return "failed"
  return slot.status
}

/**
 * Weekly Assignments and Contest of Mayors: pick one choice per slot, watch its timer and reroll (Req 8.4, 8.5, 8.8).
 *
 * The picked choice, its timer and the reroll count are persisted by the Server and read from GET /api/contest. The
 * reroll limit and cost shown come from the same response. Picks that an older version kept in localStorage are
 * uploaded once on load (Req 8.13, 8.14).
 */
export default function ContestPanel({ onCity, onClose }: ContestPanelProps) {
  const [contest, setContest] = useState<ContestView | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const keys = useRef(createKeyBook(defaultIdempotencyKey))

  const apply = useCallback(
    (r: ContestResult) => {
      if (r.ok) {
        setContest(r.contest)
        onCity(r.city)
      }
    },
    [onCity],
  )

  useEffect(() => {
    let live = true
    void (async () => {
      let r = await api.getContest()
      if (!live) return
      if (!r.ok) {
        setMessage(storeErrorMessage(r))
        return
      }
      apply(r)
      const m = await api.migrateLegacyContestSlots(r.contest.week.index)
      if (!live) return
      if (!m.ok) setMessage(m.message)
      else if (m.uploaded > 0) {
        r = await api.getContest()
        if (live && r.ok) apply(r)
      }
    })()
    return () => {
      live = false
    }
  }, [apply])

  // One tick per second drives the assignment timers.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])

  const choiceById = useMemo(() => {
    const m = new Map<string, ContestChoiceView>()
    for (const s of contest?.slots ?? []) for (const c of s.choices) m.set(c.templateId, c)
    return m
  }, [contest])

  const run = async (op: string, call: (key: string) => Promise<ContestResult>, done: string) => {
    setBusy(true)
    const r = await call(keys.current.keyFor(op))
    keys.current.settle(op, r)
    setBusy(false)
    if (r.ok) {
      apply(r)
      setMessage(done)
    } else {
      setMessage(storeErrorMessage(r))
    }
  }

  const claim = (templateId: string) => run(`claim:${templateId}`, (k) => api.claimContestAssignment(templateId, k), "Assignment claimed.")
  const pick = (slotIndex: number, choiceId: string) => run(`pick:${slotIndex}:${choiceId}`, (k) => api.pickContestChoice(slotIndex, choiceId, k), "Assignment started.")
  const doReroll = (slotIndex: number) => {
    // Each reroll is a new action, so its key includes the slot's reroll count.
    const used = contest?.slots?.find((s) => s.slotIndex === slotIndex)?.slotRerollsUsed ?? 0
    return run(`reroll:${slotIndex}:${used}`, (k) => api.rerollContestSlot(slotIndex, k), "Rerolled.")
  }

  const remaining = contest?.rerollsRemaining ?? 0
  const rerollLabel = `Reroll${contest?.rerollCost !== undefined ? ` (${contest.rerollCost} Simoleons, ${remaining} left)` : ` (${remaining} left)`}`

  return (
    <PanelLayout title="Contest of Mayors" panelId="contest" onClose={onClose}>
      {message && <p role="status">{message}</p>}
      <PanelSection title="This week">
        {!contest && <p className="mn-muted">Loading…</p>}
        {contest && (
          <>
            <p>
              Week {contest.week.index} ({formatDate(contest.week.startsAt)} to {formatDate(contest.week.endsAt)}) · League <b>{contest.league}</b> · Points <b>{contest.points}</b>
            </p>
            <p data-testid="contest-rerolls">
              Rerolls left <b>{remaining}</b> / {contest.rerollLimit ?? remaining}
              {contest.rerollCost !== undefined ? ` · ${contest.rerollCost} Simoleons each` : ""}
              {contest.festivalActive ? " (Festival of Lights)" : ""} · Week ends in {formatCountdown(contest.week.endsAt - now)}
            </p>
          </>
        )}
      </PanelSection>
      {contest?.slots?.map((slot, i) => {
        const picked = slot.pickedId ? (choiceById.get(slot.pickedId) ?? null) : null
        const def = slot.pickedId ? assignmentDefById(slot.pickedId) : undefined
        const target = picked?.target ?? def?.target ?? 0
        const status = effectiveStatus(slot, picked?.progress ?? 0, target, now)
        return (
          <PanelSection key={slot.slotIndex} title={`Slot ${i + 1}`} testId="contest-slot">
            {status === "offered" || status === "failed" ? (
              <>
                {status === "failed" && <p className="mn-muted">The timer ended before the target was reached. Pick another assignment.</p>}
                {slot.choices.map((c) => {
                  const d = assignmentDefById(c.templateId)
                  return (
                    <div key={c.templateId} className="mn-row" data-testid="contest-choice">
                      <span>
                        {c.name ?? d?.name ?? c.templateId}
                        <br />
                        <small className="mn-muted">
                          target {c.target ?? d?.target} · {c.contestPoints} contest pts · {c.passPoints} pass pts{d ? ` · ${formatCountdown(d.durationMs)}` : ""}
                        </small>
                      </span>
                      <button className="mn-btn small primary" disabled={busy} onClick={() => void pick(slot.slotIndex, c.templateId)}>
                        Pick
                      </button>
                    </div>
                  )
                })}
                <button className="mn-btn small" disabled={busy || remaining < 1} onClick={() => void doReroll(slot.slotIndex)} data-testid="contest-reroll">
                  {rerollLabel}
                </button>
              </>
            ) : (
              <div className="mn-row" data-testid="contest-assignment" data-claimed={picked?.claimed ?? false} data-status={status}>
                <span>
                  {picked?.name ?? def?.name}
                  <br />
                  <small className="mn-muted">
                    {Math.min(picked?.progress ?? 0, target)} / {target} ·{" "}
                    {status === "active" && slot.endsAt !== null ? <span data-testid="contest-timer">{formatCountdown(slot.endsAt - now)} left</span> : "Completed"}
                  </small>
                </span>
                <span className="mn-row">
                  {status === "active" && (
                    <button className="mn-btn small" disabled={busy || remaining < 1} onClick={() => void doReroll(slot.slotIndex)} data-testid="contest-reroll">
                      {rerollLabel}
                    </button>
                  )}
                  <button
                    className="mn-btn small primary"
                    disabled={busy || !picked || picked.claimed || picked.progress < picked.target}
                    onClick={() => picked && void claim(picked.templateId)}
                  >
                    {picked?.claimed ? "Claimed" : picked && picked.progress >= picked.target ? "Claim" : "In progress"}
                  </button>
                </span>
              </div>
            )}
          </PanelSection>
        )
      })}
    </PanelLayout>
  )
}
