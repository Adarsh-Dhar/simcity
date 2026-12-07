"use client"

import { useCallback, useEffect, useState, type ReactNode } from "react"
import { api, type RegionEventView, type RegionListingView, type RegionProjectView, type VisitSnapshotView } from "@/lib/client/api"
import { useServerNow } from "@/lib/client/clock"
import {
  REGION_REFRESH_MS,
  checkContributeForm,
  contributeErrorMessage,
  eventRowView,
  itemLabel,
  loadRegionMap,
  projectRowView,
  type RegionLoadOutcome,
} from "./ui-logic"
import { visitActionControls, visitErrorMessage } from "./visit-logic"

type LoadState = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; rows: Extract<RegionLoadOutcome, { ok: true }>["rows"] }

/** Section wrapper so later tasks (visits, projects, events) can add sections to the panel. */
export function RegionSection({ title, children, className = "" }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section className={`mn-card ${className}`}>
      <h3 className="mn-card-title">{title}</h3>
      {children}
    </section>
  )
}

/** Region_Map: owner name, level and integer Population of every City in the Region (Req 19.3, 19.4). */
function RegionMapSection() {
  const [state, setState] = useState<LoadState>({ status: "loading" })

  const load = useCallback(() => {
    let cancelled = false
    setState({ status: "loading" })
    void loadRegionMap(() => api.getRegion()).then((o) => {
      if (cancelled) return
      setState(o.ok ? { status: "ready", rows: o.rows } : { status: "error", message: o.message })
    })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => load(), [load])

  return (
    <RegionSection title="Region map">
      {state.status === "loading" && <p className="mn-muted">Loading region…</p>}
      {state.status === "error" && (
        <div role="alert">
          <p>{state.message}</p>
          <button className="mn-btn" onClick={() => load()}>
            Retry
          </button>
        </div>
      )}
      {state.status === "ready" && (
        <div>
          {state.rows.map((r) => (
            <div key={r.cityId} className="mn-item-row">
              <div className="mn-item-main">
                <b>{r.ownerName}</b>
              </div>
              <span className="mn-item-side">
                <small>
                  Level {r.level} · Pop {r.population}
                </small>
              </span>
            </div>
          ))}
        </div>
      )}
    </RegionSection>
  )
}

// --- Visit (Req 20.1-20.4, 20.10, 20.11) ---
/** Visit view: a read-only City snapshot with every Action control disabled until closed. */
function VisitSection({ onVisit }: { onVisit?: (snapshot: VisitSnapshotView, listings: RegionListingView[]) => void }) {
  const [cities, setCities] = useState<{ cityId: string; ownerName: string }[]>([])
  const [visit, setVisit] = useState<VisitSnapshotView | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  useEffect(() => {
    let cancelled = false
    void api.getRegion().then((r) => {
      if (!cancelled && r.ok) setCities(r.region.cities.map((c) => ({ cityId: c.cityId, ownerName: c.ownerName })))
    })
    return () => {
      cancelled = true
    }
  }, [])
  const open = async (cityId: string) => {
    setMessage(null)
    const r = await api.getVisit(cityId)
    if (r.ok) {
      if (onVisit) onVisit(r.snapshot, r.listings)
      else setVisit(r.snapshot)
    }
    else setMessage(visitErrorMessage(r.error, "visit"))
  }
  const gift = async () => {
    if (!visit) return
    const r = await api.giftFriend(visit.ownerId)
    setMessage(r.ok ? `Gift sent: +${r.reward} Simoleons for you and ${visit.ownerName}.` : visitErrorMessage(r.error, "gift"))
  }
  return (
    <RegionSection title="Visit">
      {message && <p role="status">{message}</p>}
      {!visit && (
        <div>
          {cities.map((c) => (
            <div key={c.cityId} className="mn-item-row">
              <div className="mn-item-main">
                <b>{c.ownerName}</b>
              </div>
              <span className="mn-item-side">
                <button className="mn-btn small" onClick={() => void open(c.cityId)}>
                  Visit
                </button>
              </span>
            </div>
          ))}
        </div>
      )}
      {visit && (
        <div>
          <p>
            <b>{visit.ownerName}</b> · Level {visit.level} · Pop {visit.population} · {visit.buildings.length} buildings
          </p>
          <div className="mn-row">
            {visitActionControls().map((c) => (
              <button key={c.label} className="mn-btn" disabled aria-disabled="true">
                {c.label}
              </button>
            ))}
          </div>
          <button className="mn-btn" onClick={() => void gift()}>
            Send daily gift
          </button>
          <button className="mn-btn" onClick={() => setVisit(null)}>
            Close visit
          </button>
        </div>
      )}
    </RegionSection>
  )
}
// --- end Visit ---

// --- Projects (Req 22.7) ---
function ProjectCard({ project, now, onChanged }: { project: RegionProjectView; now: number; onChanged: () => void }) {
  const view = projectRowView(project, now)
  const [itemId, setItemId] = useState(view.items[0]?.itemId ?? "")
  const [quantity, setQuantity] = useState("1")
  const [message, setMessage] = useState<string | null>(null)
  const submit = async () => {
    const held = Number((api.getCity()?.inventory as Record<string, number> | undefined)?.[itemId] ?? 0)
    const check = checkContributeForm(view, { itemId, quantity: Number(quantity), held })
    if (!check.ok) {
      setMessage(check.message)
      return
    }
    const r = await api.contributeToProject(project.id, itemId, check.quantity)
    if (r.ok) {
      setMessage(r.completed ? `Accepted ${r.accepted}. Project complete!` : `Accepted ${r.accepted}.`)
      onChanged()
    } else {
      setMessage(contributeErrorMessage(r))
    }
  }
  return (
    <div className="mn-subcard">
      <p className="mn-muted">{view.secondsLeft} s remaining</p>
      {view.items.map((i) => (
        <div key={i.itemId} className="mn-item-row">
          <div className="mn-item-main">
            <b>{itemLabel(i.itemId)}</b>
          </div>
          <span className="mn-item-side">
            <small>
              {i.contributed} / {i.required}
            </small>
          </span>
        </div>
      ))}
      <h4>Contributors</h4>
      {view.contributors.length === 0 && <p className="mn-muted">No contributions yet.</p>}
      {view.contributors.map((c) => (
        <div key={c.accountId} className="mn-item-row">
          <div className="mn-item-main">
            <b>{c.label}</b>
          </div>
          <span className="mn-item-side">
            <small>{c.total}</small>
          </span>
        </div>
      ))}
      <div className="mn-row">
        <select aria-label="Item" value={itemId} onChange={(e) => setItemId(e.target.value)}>
          {view.items.map((i) => (
            <option key={i.itemId} value={i.itemId}>
              {itemLabel(i.itemId)}
            </option>
          ))}
        </select>
        <input aria-label="Quantity" type="number" min={1} value={quantity} onChange={(e) => setQuantity(e.target.value)} />
        <button className="mn-btn" onClick={() => void submit()}>
          Contribute
        </button>
      </div>
      {message && <p role="status">{message}</p>}
    </div>
  )
}

function ProjectsSection() {
  const [projects, setProjects] = useState<RegionProjectView[] | null>(null)
  const [error, setError] = useState(false)
  const now = useServerNow()
  const load = useCallback(async () => {
    const r = await api.getRegionProjects().catch(() => null)
    if (r?.ok) {
      setProjects(r.projects)
      setError(false)
    } else setError(true)
  }, [])
  useEffect(() => {
    void load()
    const h = setInterval(() => void load(), REGION_REFRESH_MS)
    return () => clearInterval(h)
  }, [load])
  return (
    <RegionSection title="Regional projects">
      {error && <p role="alert">Projects could not be loaded.</p>}
      {projects && projects.length === 0 && <p className="mn-muted">No active projects.</p>}
      {projects?.map((p) => <ProjectCard key={p.id} project={p} now={now} onChanged={() => void load()} />)}
    </RegionSection>
  )
}
// --- end Projects ---

// --- Events (Req 23.5, 23.8) ---
function EventsSection() {
  const [events, setEvents] = useState<RegionEventView[] | null>(null)
  const [error, setError] = useState(false)
  const now = useServerNow()
  useEffect(() => {
    let cancelled = false
    const load = async () => {
      const r = await api.getRegionEvents().catch(() => null)
      if (cancelled) return
      if (r?.ok) {
        setEvents(r.events)
        setError(false)
      } else setError(true)
    }
    void load()
    const h = setInterval(() => void load(), REGION_REFRESH_MS)
    return () => {
      cancelled = true
      clearInterval(h)
    }
  }, [])
  return (
    <RegionSection title="Regional events">
      {error && <p role="alert">Events could not be loaded.</p>}
      {events && events.length === 0 && <p className="mn-muted">No active event.</p>}
      {events?.map((e) => {
        const v = eventRowView(e, now)
        return (
          <div key={v.id} className="mn-subcard">
            <div className="mn-item-row">
              <b>{v.name}</b>
              <span className="mn-item-side">
                <small>{v.secondsLeft} s left</small>
              </span>
            </div>
            <p>Your score: {v.ownScore}</p>
            {v.top.map((t) => (
              <div key={t.accountId} className="mn-item-row">
                <div className="mn-item-main">
                  <small>
                    #{t.rank} {t.label}
                  </small>
                </div>
                <span className="mn-item-side">
                  <b>{t.score}</b>
                </span>
              </div>
            ))}
          </div>
        )
      })}
    </RegionSection>
  )
}
// --- end Events ---

export default function RegionPanel({ onVisit }: { onVisit?: (snapshot: VisitSnapshotView, listings: RegionListingView[]) => void } = {}) {
  return (
    <div className="mn-grid cols-2">
      <RegionMapSection />
      <VisitSection onVisit={onVisit} />
      <ProjectsSection />
      <EventsSection />
    </div>
  )
}
