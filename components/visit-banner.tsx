"use client"

import { useEffect, useState } from "react"
import { SPECIAL_ITEMS, SPECIAL_ITEM_IDS, type SpecialItemId } from "@/lib/game/config"
import { REACTION_KINDS, REACTION_LABELS } from "@/lib/game/social"
import { api, type CitySocialView, type ReactionKindView } from "@/lib/client/api"
import type { CityState } from "@/lib/game/types"
import type { RegionListingView, VisitSnapshotView } from "@/lib/client/api"
import { ORDER_FORM_LIMITS } from "./ui-logic"

function itemLabel(itemId: string): string {
  return (SPECIAL_ITEM_IDS as readonly string[]).includes(itemId) ? SPECIAL_ITEMS[itemId as SpecialItemId].name : itemId.replace(/_/g, " ")
}

/** Banner shown during Visit_Mode: owner name, level, Population and the return control (Req 5.3). */
export function VisitBanner({ snapshot, onReturn, onGift }: { snapshot: VisitSnapshotView; onReturn: () => void; onGift?: () => void }) {
  const [social, setSocial] = useState<CitySocialView | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let cancelled = false
    setSocial(null)
    void api.getCitySocial(snapshot.cityId).then((r) => {
      if (!cancelled && r.ok) setSocial(r.social)
    })
    return () => {
      cancelled = true
    }
  }, [snapshot.cityId])
  const toggleFollow = async () => {
    if (!social || busy) return
    setBusy(true)
    const r = await api.setFollow(snapshot.ownerId, !social.following)
    setBusy(false)
    if (r.ok) setSocial({ ...social, following: r.following, followers: social.followers + (r.following ? 1 : -1) })
  }
  const react = async (kind: ReactionKindView) => {
    if (!social || busy) return
    setBusy(true)
    const r = await api.reactToCity(snapshot.cityId, social.ownReaction === kind ? null : kind)
    setBusy(false)
    if (r.ok) setSocial({ ...social, reactions: r.reactions, ownReaction: r.ownReaction })
  }
  return (
    <div className="mn-placing-bar" role="status" data-testid="visit-banner">
      <span>
        Visiting <b>{snapshot.ownerName}</b> · Level {snapshot.level} · Population {snapshot.population}
      </span>
      {social && (
        <>
          <button className="mn-btn small" disabled={busy} onClick={() => void toggleFollow()} data-testid="visit-follow">
            {social.following ? "Following" : "Follow"} ({social.followers})
          </button>
          {REACTION_KINDS.map((k) => (
            <button
              key={k}
              className={`mn-btn small${social.ownReaction === k ? " primary" : ""}`}
              disabled={busy}
              aria-pressed={social.ownReaction === k}
              aria-label={`React ${k}`}
              onClick={() => void react(k)}
            >
              {REACTION_LABELS[k]} {social.reactions[k]}
            </button>
          ))}
        </>
      )}
      {onGift && (
        <button className="mn-btn small" onClick={onGift}>
          Send daily gift
        </button>
      )}
      <button className="mn-btn small primary" onClick={onReturn} data-testid="visit-return">
        Return to my city
      </button>
    </div>
  )
}

/** The visited Account's listed goods with quantity and price; buying goes through the Marketplace API (Req 5.5, 5.6). */
export function VisitDepotPanel({
  listings,
  city,
  busy,
  message,
  onBuy,
  onClose,
}: {
  listings: RegionListingView[]
  city: CityState
  busy: boolean
  message: string | null
  onBuy: (listing: RegionListingView) => void
  onClose: () => void
}) {
  return (
    <section className="mn-card mn-panel" aria-label="Visited Trade Depot" data-testid="visit-depot">
      <h3 className="mn-card-title">Trade Depot</h3>
      {message ? <p role="status" data-testid="visit-depot-message">{message}</p> : null}
      {listings.length === 0 ? <p className="mn-muted">Nothing is listed for sale.</p> : null}
      {listings.map((l) => {
        const quantity = Math.min(l.quantity, ORDER_FORM_LIMITS.maxQuantity)
        const total = quantity * l.unitPrice
        return (
          <div className="mn-panel-row" key={l.id} data-testid={`visit-listing-${l.id}`}>
            <span className="mn-panel-name">
              {quantity} × {itemLabel(l.itemId)} @ {l.unitPrice}
            </span>
            <b>{total}</b>
            <button className="mn-panel-btn" disabled={busy || city.simoleons < total} onClick={() => onBuy(l)}>
              Buy
            </button>
          </div>
        )
      })}
      <button className="mn-btn small" onClick={onClose}>
        Close
      </button>
    </section>
  )
}
