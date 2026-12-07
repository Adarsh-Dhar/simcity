"use client"

import { useCallback, useEffect, useState } from "react"
import { api, type FollowedMayorView, type RegionListingView, type ShowcaseEntryView, type VisitSnapshotView } from "@/lib/client/api"
import { SHOWCASE_CAPTION_MAX } from "@/lib/game/social"

/** Showcase gallery plus the mayors the player follows. Visiting reuses the same Visit_Mode as the Friends panel. */
export default function ShowcasePanel({ onVisit }: { onVisit?: (snapshot: VisitSnapshotView, listings: RegionListingView[]) => void }) {
  const [scope, setScope] = useState<"region" | "all">("region")
  const [showcases, setShowcases] = useState<ShowcaseEntryView[]>([])
  const [following, setFollowing] = useState<FollowedMayorView[]>([])
  const [caption, setCaption] = useState("")
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const [s, f] = await Promise.all([api.getShowcases(scope), api.getFollowing()])
    if (s.ok) setShowcases(s.showcases)
    if (f.ok) setFollowing(f.following)
    if (!s.ok || !f.ok) setMessage("Could not load the showcase.")
  }, [scope])

  useEffect(() => {
    void load()
  }, [load])

  const visit = async (cityId: string) => {
    const r = await api.getVisit(cityId)
    if (r.ok) onVisit?.(r.snapshot, r.listings)
    else setMessage("That city could not be opened.")
  }
  const publish = async (publishIt: boolean) => {
    setBusy(true)
    const r = await api.setShowcase(publishIt, caption)
    setBusy(false)
    setMessage(r.ok ? (r.published ? "Your city is on the showcase." : "Your city was removed from the showcase.") : "Could not update your showcase.")
    if (r.ok) void load()
  }
  const unfollow = async (accountId: string) => {
    const r = await api.setFollow(accountId, false)
    if (r.ok) setFollowing((p) => p.filter((m) => m.accountId !== accountId))
  }

  return (
    <div className="mn-stack">
    <section className="mn-card">
      <h3 className="mn-card-title">City showcase</h3>
      <div className="mn-row">
        <input
          aria-label="Showcase caption"
          maxLength={SHOWCASE_CAPTION_MAX}
          placeholder="Caption (optional)"
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
        />
        <button className="mn-btn primary" disabled={busy} onClick={() => void publish(true)}>
          Publish my city
        </button>
        <button className="mn-btn" disabled={busy} onClick={() => void publish(false)}>
          Remove
        </button>
      </div>
      {message ? <p role="status">{message}</p> : null}
      <div className="mn-row">
        <select aria-label="Showcase scope" value={scope} onChange={(e) => setScope(e.target.value as "region" | "all")}>
          <option value="region">My region</option>
          <option value="all">All regions</option>
        </select>
      </div>
      {showcases.length === 0 ? <p className="mn-muted">No cities are on the showcase yet.</p> : null}
      {showcases.map((c) => (
        <div className="mn-item-row" key={c.accountId}>
          <div className="mn-item-main">
            <b>{c.ownerName}</b>
            <small>
              Lv {c.level} · Pop {c.population} · ❤ {c.reactions}
              {c.caption ? ` — “${c.caption}”` : ""}
            </small>
          </div>
          <span className="mn-item-side">
            <button className="mn-btn small primary" disabled={!onVisit} onClick={() => void visit(c.cityId)}>
              Visit
            </button>
          </span>
        </div>
      ))}
      <h3 className="mn-card-title">Following</h3>
      {following.length === 0 ? <p className="mn-muted">Visit a city and press Follow to see it here.</p> : null}
      {following.map((m) => (
        <div className="mn-item-row" key={m.accountId}>
          <div className="mn-item-main">
            <b>{m.username}</b>
            <small>
              Lv {m.level} · Pop {m.population}
            </small>
          </div>
          <span className="mn-item-side">
            <button className="mn-btn small primary" disabled={!m.cityId || !onVisit} onClick={() => m.cityId && void visit(m.cityId)}>
              Visit
            </button>
            <button className="mn-btn small" onClick={() => void unfollow(m.accountId)}>
              Unfollow
            </button>
          </span>
        </div>
      ))}
    </section>
    </div>
  )
}
