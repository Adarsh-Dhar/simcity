"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { api, type RegionLinkKindView, type RegionLinksView, type RegionMapEntryView } from "@/lib/client/api"

const SIZE = 320
/** Deterministic spiral layout (golden angle) so a city keeps its place between visits. */
function position(index: number, total: number): { x: number; y: number } {
  const angle = index * 2.399963
  const radius = total <= 1 ? 0 : 18 + (SIZE / 2 - 30) * Math.sqrt(index / Math.max(1, total - 1))
  return { x: SIZE / 2 + Math.cos(angle) * radius, y: SIZE / 2 + Math.sin(angle) * radius }
}

const errorText = (code: string): string =>
  code === "insufficient_funds" ? "Not enough Simoleons."
  : code === "limit_exceeded" ? "No free link slots."
  : code === "invalid_request" ? "That link isn't allowed (level, region or already linked)."
  : "Could not update the link."

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mn-card">
      <h3 className="mn-card-title">{title}</h3>
      {children}
    </section>
  )
}

/** Region map with road and rail links between cities. Linked cities pay lower market fees to each other. */
export default function RegionLinksSection() {
  const [cities, setCities] = useState<RegionMapEntryView[]>([])
  const [links, setLinks] = useState<RegionLinksView | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const [region, l] = await Promise.all([api.getRegion(), api.getRegionLinks()])
    if (region.ok) setCities(region.region.cities)
    if (l.ok) setLinks(l.links)
    else setMessage("Could not load links.")
  }, [])
  useEffect(() => {
    void load()
  }, [load])

  const points = useMemo(() => new Map(cities.map((c, i) => [c.cityId, position(i, cities.length)])), [cities])
  const own = links?.ownCityId ?? null
  const linkWith = (cityId: string) => links?.links.find((l) => (l.cityA === cityId && l.cityB === own) || (l.cityB === cityId && l.cityA === own))
  const target = selected ? cities.find((c) => c.cityId === selected) : undefined
  const existing = selected ? linkWith(selected) : undefined

  const change = async (kind: RegionLinkKindView | null) => {
    if (!selected || busy) return
    setBusy(true)
    const r = await api.setRegionLink(selected, kind)
    setBusy(false)
    setMessage(r.ok ? (kind ? `Built a ${kind} link.` : "Link removed.") : errorText(r.error))
    if (r.ok) void load()
  }

  return (
    <Section title="Road and rail links">
      <p className="mn-muted">
        Link your city to a neighbour to cut the market fee between you (road 15%, rail 30% lower). Links used: {links ? `${links.slots.used}/${links.slots.max}` : "…"}.
      </p>
      <div style={{ overflowX: "auto" }}>
        <svg viewBox={`0 0 ${SIZE} ${SIZE}`} width="100%" style={{ maxWidth: 420 }} role="img" aria-label="Region map with road and rail links">
          {links?.links.map((l) => {
            const a = points.get(l.cityA)
            const b = points.get(l.cityB)
            if (!a || !b) return null
            return (
              <line
                key={`${l.cityA}-${l.cityB}`}
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                stroke="currentColor"
                strokeWidth={l.kind === "rail" ? 2.5 : 1.2}
                strokeDasharray={l.kind === "road" ? "4 3" : undefined}
                opacity={l.cityA === own || l.cityB === own ? 0.9 : 0.35}
              />
            )
          })}
          {cities.map((c) => {
            const p = points.get(c.cityId)!
            const isOwn = c.cityId === own
            const isSel = c.cityId === selected
            return (
              <g key={c.cityId} onClick={() => !isOwn && setSelected(c.cityId)} style={{ cursor: isOwn ? "default" : "pointer" }}>
                <title>{`${c.ownerName} · Level ${c.level} · Pop ${c.population}`}</title>
                <circle cx={p.x} cy={p.y} r={isOwn ? 7 : 5} fill={isOwn ? "#2e7d32" : isSel ? "#f9a825" : "#607d8b"} stroke="currentColor" strokeWidth={isSel ? 2 : 0.5} />
              </g>
            )
          })}
        </svg>
      </div>
      {!target ? <p className="mn-muted">Select a neighbouring city on the map. Green is you.</p> : null}
      {target && links ? (
        <div>
          <p>
            <b>{target.ownerName}</b> · Level {target.level} · Pop {target.population}
            {existing ? ` · linked by ${existing.kind}` : ""}
          </p>
          <div className="mn-row">
            <button className="mn-btn small primary" disabled={busy || existing?.kind === "road" || existing?.kind === "rail"} onClick={() => void change("road")}>
              Build road ({links.costs.road})
            </button>
            <button className="mn-btn small primary" disabled={busy || existing?.kind === "rail"} onClick={() => void change("rail")}>
              {existing?.kind === "road" ? "Upgrade to rail" : "Build rail"} ({links.costs.rail})
            </button>
            <button className="mn-btn small" disabled={busy || !existing} onClick={() => void change(null)}>
              Remove link
            </button>
          </div>
          <p className="mn-muted">Road needs level {links.minLevels.road}, rail level {links.minLevels.rail} (both cities). Removing a link gives no refund.</p>
        </div>
      ) : null}
      {message ? <p role="status">{message}</p> : null}
    </Section>
  )
}
