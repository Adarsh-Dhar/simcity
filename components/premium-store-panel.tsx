"use client"
import { useCallback, useEffect, useRef, useState } from "react"
import { api, defaultIdempotencyKey, type StoreCatalogueItem, type StoreMutationResult, type StoreView } from "@/lib/client/api"
import { CURRENCY_LABELS, SPECIAL_ITEMS, type SpecialItemId } from "@/lib/game/config"
import type { CityState } from "@/lib/game/types"
import { RegionSection } from "./region-panel"
import SpecialItemsPanel from "./special-items-panel"
import { createKeyBook, SIMULATED_LABEL, storeErrorMessage } from "./store-logic"

export interface PremiumStorePanelProps {
  city: CityState
  /** Called with the City returned by the Server after a purchase, exchange or item use. */
  onCity: (city: CityState) => void
}

const SECTIONS: { id: string; label: string }[] = [
  { id: "keys", label: "Keys" },
  { id: "storage", label: "Storage" },
  { id: "land", label: "Land" },
  { id: "passes", label: "Passes" },
  { id: "bundles", label: "Bundles" },
  { id: "regional", label: "Regional goods" },
]

function priceText(i: StoreCatalogueItem): string {
  if (i.currency === "cityCash") return `${i.price} ${CURRENCY_LABELS.cityCash}`
  if (i.currency === "simoleons") return `${i.price.toLocaleString()} §`
  return `${i.price} ${i.priceResource.replace(/^regional:/, "")} currency`
}

function grantText(i: StoreCatalogueItem): string {
  const parts = Object.entries(i.specialItems ?? {}).map(([id, q]) => `${q} × ${SPECIAL_ITEMS[id as SpecialItemId]?.name ?? id}`)
  if (i.passTrack) parts.push(`Mayor's Pass ${i.passTrack === "premium" ? "Premium" : "Premium Plus"} track`)
  return parts.join(", ")
}

/** Premium_Store: keys, storage, land, passes and bundles. Every purchase is labelled Simulated (Req 17.1, 17.2). */
export default function PremiumStorePanel({ city, onCity }: PremiumStorePanelProps) {
  const [store, setStore] = useState<StoreView | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [plotId, setPlotId] = useState("")
  const [amounts, setAmounts] = useState<Record<string, number>>({})
  const keys = useRef(createKeyBook(defaultIdempotencyKey))

  const refresh = useCallback(async () => {
    const r = await api.getStore()
    if (r.ok) {
      setStore(r)
      onCity(r.city)
    } else setMessage(storeErrorMessage(r))
  }, [onCity])
  useEffect(() => {
    void refresh()
  }, [refresh])

  const run = async (op: string, call: (key: string) => Promise<StoreMutationResult>, done: (r: Extract<StoreMutationResult, { ok: true }>) => string) => {
    setBusy(true)
    const r = await call(keys.current.keyFor(op))
    keys.current.settle(op, r)
    if (r.ok) {
      onCity(r.city)
      setMessage(done(r))
      await refresh()
    } else {
      setMessage(storeErrorMessage(r))
    }
    setBusy(false)
  }

  const rewardText = (r: Extract<StoreMutationResult, { ok: true }>) => {
    const reward = r.reward as { id?: string; simoleons?: number; cityCash?: number; specialItems?: Record<string, number> } | undefined
    if (!reward) return "Opened."
    const parts: string[] = []
    if (reward.simoleons) parts.push(`${reward.simoleons.toLocaleString()} §`)
    if (reward.cityCash) parts.push(`${reward.cityCash} ${CURRENCY_LABELS.cityCash}`)
    for (const [id, q] of Object.entries(reward.specialItems ?? {})) parts.push(`${q} × ${SPECIAL_ITEMS[id as SpecialItemId]?.name ?? id}`)
    return `Reward: ${parts.join(", ") || (reward.id ?? "item")}.`
  }

  return (
    <div className="mn-grid">
      {message && <p role="status">{message}</p>}
      <RegionSection title="Premium Store">
        <p>
          <b>{SIMULATED_LABEL}</b>: purchases use in-game {CURRENCY_LABELS.cityCash} only. No real money, card or payment is involved.
        </p>
        {!store && <p className="mn-muted">Loading…</p>}
        {store && (
          <p>
            {CURRENCY_LABELS.cityCash} <b>{city.cityCash}</b> · Storage {store.storage.capacity} (expanded {store.storage.used}/{store.storage.maxUses} times, +{store.storage.amountPerUse} each)
          </p>
        )}
      </RegionSection>
      {store &&
        SECTIONS.map((s) => {
          const items = store.items.filter((i) => i.section === s.id)
          if (items.length === 0) return null
          return (
            <RegionSection key={s.id} title={s.label}>
              {items.map((i) => (
                <div key={i.id} className="mn-row" data-testid="store-item">
                  <span>
                    {i.name} <small className="mn-muted">({SIMULATED_LABEL})</small>
                    <br />
                    <small className="mn-muted">{grantText(i)}</small>
                  </span>
                  <button
                    className="mn-btn small primary"
                    disabled={busy}
                    onClick={() =>
                      void run(
                        `buy:${i.id}`,
                        (k) => (i.passTrack ? api.purchasePassTrack(i.passTrack, k) : api.purchaseStoreItem(i.id, k)),
                        () => `Bought ${i.name}.`,
                      )
                    }
                  >
                    Buy · {priceText(i)}
                  </button>
                </div>
              ))}
            </RegionSection>
          )
        })}
      {store && (
        <RegionSection title="Regional currency exchange">
          <p className="mn-muted">
            1 regional currency = {store.exchange.simoleonsPerUnit} §. Daily limit {store.exchange.dailyLimit} per region. Currency earned in a region stays in that region.
          </p>
          {store.exchange.regions.map((r) => {
            const max = Math.min(r.balance, r.remainingToday)
            const amount = Math.min(Math.max(1, amounts[r.regionId] ?? 1), Math.max(1, max))
            return (
              <div key={r.regionId} className="mn-row" data-testid="exchange-region">
                <span>
                  {r.currency}: <b>{r.balance}</b>
                  <br />
                  <small className="mn-muted">{r.remainingToday} left to exchange today</small>
                </span>
                <input
                  type="number"
                  min={1}
                  max={Math.max(1, max)}
                  value={amount}
                  aria-label={`Amount of ${r.currency} to exchange`}
                  onChange={(e) => setAmounts({ ...amounts, [r.regionId]: Math.floor(Number(e.target.value)) || 1 })}
                  style={{ width: 70 }}
                />
                <button
                  className="mn-btn small primary"
                  disabled={busy || max < 1}
                  onClick={() =>
                    void run(`exchange:${r.regionId}:${amount}`, (k) => api.exchangeRegionalCurrency(r.regionId, amount, k), (res) => `Received ${String(res.simoleonsGranted ?? 0)} §.`)
                  }
                >
                  Exchange
                </button>
              </div>
            )
          })}
        </RegionSection>
      )}
      <SpecialItemsPanel
        city={city}
        busy={busy}
        plotId={plotId}
        onPlotChange={setPlotId}
        onOpenKey={(tier) => void run(`key:${tier}`, (k) => api.openKey(tier, k), rewardText)}
        onExpandStorage={() => void run("storage", (k) => api.useStorageExpansion(k), (r) => `Storage grew by ${String(r.capacityAdded ?? 0)}.`)}
        onExpandLand={(id) => void run(`land:${id}`, (k) => api.useLandExpansion(id, k), () => `Unlocked ${id}.`)}
      />
    </div>
  )
}
