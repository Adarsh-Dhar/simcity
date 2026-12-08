"use client"

import { useEffect, useRef, useState } from "react"
import { Search } from "lucide-react"
import { api, type GlobalCityView, type VisitSnapshotView } from "@/lib/client/api"
import { globalVisitToSnapshot } from "./visit-logic"

export interface CitySearchProps {
  /** Called with the visited city's snapshot once the visit is opened. */
  onVisit: (snapshot: VisitSnapshotView) => void
  /** Shows a failure message (e.g. via toast) instead of inline. */
  onError?: (message: string) => void
}

function visitable(c: GlobalCityView): boolean {
  return c.online && c.status !== "suspended" && c.status !== "deregistered"
}

/** Header search over the Mayor's World city directory; selecting a city opens it in Visit_Mode. */
export default function CitySearch({ onVisit, onError }: CitySearchProps) {
  const [query, setQuery] = useState("")
  const [results, setResults] = useState<GlobalCityView[] | null>(null)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const boxRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) {
      setResults(null)
      return
    }
    const q = query.trim()
    let cancelled = false
    const t = setTimeout(() => {
      void api.getGlobalCities({ search: q || undefined, online: "1", limit: 8 }).then((r) => {
        if (cancelled) return
        if (r.ok) {
          setResults(r.cities)
          setError(null)
        } else {
          setResults([])
          setError(r.error === "database_unavailable" ? "The global network is unavailable." : "City search failed.")
        }
      })
    }, 300)
    return () => {
      cancelled = true
      clearTimeout(t)
    }
  }, [query, open])

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener("mousedown", onDown)
    return () => document.removeEventListener("mousedown", onDown)
  }, [])

  const visit = async (cityId: string) => {
    setBusy(true)
    setError(null)
    const r = await api.visitGlobalCity(cityId)
    setBusy(false)
    if (!r.ok) {
      const msg = r.error === "database_unavailable" ? "The global network is unavailable." : "That city could not be opened."
      if (onError) onError(msg)
      else setError(msg)
      return
    }
    setOpen(false)
    setQuery("")
    setResults(null)
    onVisit(globalVisitToSnapshot(r))
  }

  const showDropdown = open

  return (
    <div className="mn-city-search" ref={boxRef}>
      <Search size={14} aria-hidden />
      <input
        aria-label="Search other cities"
        placeholder="Search cities…"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setOpen(false)
        }}
      />
      {showDropdown && (
        <div className="mn-city-search-results" role="listbox">
          {error ? <p className="mn-error" role="alert">{error}</p> : null}
          {results === null && !error ? <p className="mn-muted">Searching…</p> : null}
          {results !== null && results.length === 0 && !error ? <p className="mn-muted">No cities match.</p> : null}
          {results?.map((c) => (
            <button
              key={c.cityId}
              type="button"
              role="option"
              aria-selected="false"
              className="mn-city-search-item"
              disabled={busy || !visitable(c)}
              onClick={() => void visit(c.cityId)}
            >
              <b>{c.displayName}</b>
              <small className="mn-muted">
                {" "}r/{c.subredditName} · Lv {c.level ?? "—"}
                {c.online ? "" : " · offline"}
                {c.status !== "active" ? ` · ${c.status}` : ""}
              </small>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
