"use client"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { api, defaultIdempotencyKey, type ContestChoiceView, type ContestResult, type ContestView } from "@/lib/client/api"
import { assignmentDefById, rerollsPerWeek } from "@/lib/game/contest"
import type { CityState } from "@/lib/game/types"
import PanelLayout, { PanelSection } from "./panel-layout"
import { formatCountdown, initialContestSlots, pickSlot, rerollSlot, rerollsRemaining, syncSlotProgress, type ContestSlotsState } from "./mechanics-panels-logic"
import { createKeyBook, storeErrorMessage } from "./store-logic"

export interface ContestPanelProps {
  /** Called with the City returned by the Server after a read or claim. */
  onCity: (city: CityState) => void
  onClose: () => void
}

function formatDate(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10)
}

const storageKey = (week: number, league: number) => `contest-slots:${week}:${league}`

function loadSlots(view: ContestView): ContestSlotsState {
  const fresh = initialContestSlots(view.week.index, view.league, view.festivalActive ?? false, view.slots?.length ?? 0)
  try {
    const raw = typeof localStorage === "undefined" ? null : localStorage.getItem(storageKey(view.week.index, view.league))
    if (!raw) return fresh
    const parsed = JSON.parse(raw) as ContestSlotsState
    if (parsed.weekIndex === fresh.weekIndex && parsed.league === fresh.league && parsed.slots?.length === fresh.slots.length) return parsed
  } catch {
    /* fall through to a fresh state */
  }
  return fresh
}

/**
 * Weekly Assignments and Contest of Mayors: pick one choice per slot, watch its timer and reroll (Req 10.2, 10.3, 10.6).
 *
 * Limitation: the server exposes the offered choices and progress but has no pick or reroll endpoint yet, so the
 * picked choice, its timer and the reroll count are held on this device (localStorage, per week and League).
 * Claims are still validated and credited by the server. See docs/parity-changes.md.
 */
export default function ContestPanel({ onCity, onClose }: ContestPanelProps) {
  const [contest, setContest] = useState<ContestView | null>(null)
  const [slotState, setSlotState] = useState<ContestSlotsState | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const keys = useRef(createKeyBook(defaultIdempotencyKey))

  const apply = useCallback(
    (r: ContestResult) => {
      if (r.ok) {
        setContest(r.contest)
        setSlotState((prev) => (prev && prev.weekIndex === r.contest.week.index && prev.league === r.contest.league ? prev : loadSlots(r.contest)))
        onCity(r.city)
      }
    },
    [onCity],
  )

  useEffect(() => {
    let live = true
    void api.getContest().then((r) => {
      if (!live) return
      if (r.ok) apply(r)
      else setMessage(storeErrorMessage(r))
    })
    return () => {
      live = false
    }
  }, [apply])

  // One tick per second drives the assignment timers.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])

  useEffect(() => {
    if (!slotState) return
    try {
      localStorage.setItem(storageKey(slotState.weekIndex, slotState.league), JSON.stringify(slotState))
    } catch {
      /* storage unavailable */
    }
  }, [slotState])

  const choiceById = useMemo(() => {
    const m = new Map<string, ContestChoiceView>()
    for (const s of contest?.slots ?? []) for (const c of s.choices) m.set(c.templateId, c)
    return m
  }, [contest])

  const claim = async (templateId: string) => {
    const op = `claim:${templateId}`
    setBusy(true)
    const r = await api.claimContestAssignment(templateId, keys.current.keyFor(op))
    keys.current.settle(op, r)
    setBusy(false)
    if (r.ok) {
      apply(r)
      setMessage("Assignment claimed.")
    } else {
      setMessage(storeErrorMessage(r))
    }
  }

  const pick = (slotIndex: number, choiceId: string) => {
    if (!slotState) return
    const r = pickSlot(slotState, slotIndex, choiceId, Date.now())
    setSlotState(r.state)
    setMessage(r.error ?? "Assignment started.")
  }
  const doReroll = (slotIndex: number) => {
    if (!slotState) return
    const r = rerollSlot(slotState, slotIndex)
    setSlotState(r.state)
    setMessage(r.error ?? "Rerolled.")
  }

  return (
    <PanelLayout title="Contest of Mayors" panelId="contest" onClose={onClose}>
      {message && <p role="status">{message}</p>}
      <PanelSection title="This week">
        {(!contest || !slotState) && <p className="mn-muted">Loading…</p>}
        {contest && slotState && (
          <>
            <p>
              Week {contest.week.index} ({formatDate(contest.week.startsAt)} to {formatDate(contest.week.endsAt)}) · League <b>{contest.league}</b> · Points <b>{contest.points}</b>
            </p>
            <p data-testid="contest-rerolls">
              Rerolls left <b>{rerollsRemaining(slotState)}</b> / {rerollsPerWeek(slotState.festivalActive)}
              {slotState.festivalActive ? " (Festival of Lights)" : ""} · Week ends in {formatCountdown(contest.week.endsAt - now)}
            </p>
          </>
        )}
      </PanelSection>
      {contest &&
        slotState &&
        slotState.slots.map((slot, i) => {
          const live = syncSlotProgress(slot, slot.pickedId ? (choiceById.get(slot.pickedId)?.progress ?? 0) : 0, now)
          const picked = live.pickedId ? (choiceById.get(live.pickedId) ?? null) : null
          const def = live.pickedId ? assignmentDefById(live.pickedId) : undefined
          return (
            <PanelSection key={slot.slotIndex} title={`Slot ${i + 1}`} testId="contest-slot">
              {live.status === "offered" || live.status === "failed" ? (
                <>
                  {live.status === "failed" && <p className="mn-muted">The timer ended before the target was reached. Pick another assignment.</p>}
                  {live.offered.map((id) => {
                    const c = choiceById.get(id)
                    const d = assignmentDefById(id)
                    return (
                      <div key={id} className="mn-row" data-testid="contest-choice">
                        <span>
                          {c?.name ?? d?.name ?? id}
                          <br />
                          <small className="mn-muted">
                            target {c?.target ?? d?.target} · {c?.contestPoints} contest pts · {c?.passPoints} pass pts{d ? ` · ${formatCountdown(d.durationMs)}` : ""}
                          </small>
                        </span>
                        <button className="mn-btn small primary" onClick={() => pick(i, id)}>
                          Pick
                        </button>
                      </div>
                    )
                  })}
                  <button className="mn-btn small" disabled={rerollsRemaining(slotState) < 1} onClick={() => doReroll(i)} data-testid="contest-reroll">
                    Reroll ({rerollsRemaining(slotState)} left)
                  </button>
                </>
              ) : (
                <div className="mn-row" data-testid="contest-assignment" data-claimed={picked?.claimed ?? false} data-status={live.status}>
                  <span>
                    {picked?.name ?? def?.name}
                    <br />
                    <small className="mn-muted">
                      {Math.min(picked?.progress ?? 0, live.target ?? 0)} / {live.target} ·{" "}
                      {live.status === "active" && live.endsAt !== undefined ? <span data-testid="contest-timer">{formatCountdown(live.endsAt - now)} left</span> : "Completed"}
                    </small>
                  </span>
                  <span className="mn-row">
                    {live.status === "active" && (
                      <button className="mn-btn small" disabled={rerollsRemaining(slotState) < 1} onClick={() => doReroll(i)} data-testid="contest-reroll">
                        Reroll ({rerollsRemaining(slotState)} left)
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
