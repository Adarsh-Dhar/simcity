"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { ITEM_IDS, MATERIAL_IDS } from "@/lib/game/config"
import type { CityState } from "@/lib/game/types"
import {
  api,
  defaultIdempotencyKey,
  type ApiClient,
  type MarketOrderView,
  type MarketStatsResult,
  type OrderBookResult,
  type TradeHistoryEntryView,
} from "@/lib/client/api"
import {
  formatAge,
  historyPageMapping,
  HISTORY_PAGE_SIZE_UI,
  MARKET_REFRESH_MS,
  MARKET_REQUEST_TIMEOUT_MS,
  parseWholeNumber,
  validateOrderInput,
} from "./marketplace-logic"
import { marketErrorMessage } from "./ui-logic"

export { validateOrderInput } from "./marketplace-logic"

export interface MarketplacePanelProps {
  city: CityState
  /** Called with the City returned by the Server after an order is placed or cancelled. */
  onCity: (city: CityState) => void
  client?: Pick<ApiClient, "getOrderBook" | "getMarketStats" | "listOrders" | "getTradeHistory" | "placeOrder" | "cancelOrder">
}

const TRADABLE: readonly string[] = [...MATERIAL_IDS, ...ITEM_IDS]
const label = (id: string) => id.replace(/_/g, " ")
const fmt = (n: number) => n.toLocaleString("en-US")

type Failure = { ok: false; error: string; message?: string; fields?: Record<string, string> }

/** Settles with a failure when `p` rejects or does not settle within the timeout (Req 1.12). */
function withTimeout<T extends { ok: boolean }>(p: Promise<T>, ms = MARKET_REQUEST_TIMEOUT_MS): Promise<T | Failure> {
  return new Promise((resolve) => {
    const h = setTimeout(() => resolve({ ok: false, error: "timeout", message: "The server took too long to respond." }), ms)
    p.then(
      (v) => {
        clearTimeout(h)
        resolve(v)
      },
      () => {
        clearTimeout(h)
        resolve({ ok: false, error: "network_error", message: "Network error." })
      },
    )
  })
}

export default function MarketplacePanel({ city, onCity, client = api }: MarketplacePanelProps) {
  const [itemId, setItemId] = useState<string>(TRADABLE[0])
  const [book, setBook] = useState<OrderBookResult["book"] | null>(null)
  const [stats, setStats] = useState<MarketStatsResult | null>(null)
  const [orders, setOrders] = useState<MarketOrderView[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)
  const [now, setNow] = useState(() => Date.now())

  const [side, setSide] = useState<"buy" | "sell">("buy")
  const [quantityText, setQuantityText] = useState("1")
  const [priceText, setPriceText] = useState("")
  const [fieldErrors, setFieldErrors] = useState<{ quantity?: string; price?: string }>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [cancelError, setCancelError] = useState<string | null>(null)

  const [historyPage, setHistoryPage] = useState(0)
  const [history, setHistory] = useState<{ entries: TradeHistoryEntryView[]; hasMore: boolean } | null>(null)
  const [historyError, setHistoryError] = useState<string | null>(null)

  // Responses for an older item or page are ignored.
  const itemRef = useRef(itemId)
  itemRef.current = itemId
  const pageRef = useRef(historyPage)
  pageRef.current = historyPage

  const loadMarket = useCallback(async () => {
    const id = itemRef.current
    const [b, s, o] = await Promise.all([
      withTimeout(client.getOrderBook(id)),
      withTimeout(client.getMarketStats(id)),
      withTimeout(client.listOrders("open")),
    ])
    if (id !== itemRef.current) return
    let error: string | null = null
    // Failed parts keep the last loaded data (Req 1.12).
    if (b.ok) setBook((b as OrderBookResult).book)
    else error = marketErrorMessage(b as Failure)
    if (s.ok) setStats(s as MarketStatsResult)
    else error ??= marketErrorMessage(s as Failure)
    if (o.ok) setOrders((o as { orders: MarketOrderView[] }).orders)
    else error ??= marketErrorMessage(o as Failure)
    setLoadError(error)
    setNow(Date.now())
  }, [client])

  const loadHistory = useCallback(async () => {
    const page = pageRef.current
    const m = historyPageMapping(page)
    const r = await withTimeout(client.getTradeHistory(m.serverPage))
    if (page !== pageRef.current) return
    if (r.ok) {
      const h = r as { entries: TradeHistoryEntryView[]; hasMore: boolean }
      setHistory({ entries: h.entries.slice(m.start, m.end), hasMore: h.entries.length > m.end || (m.end >= 50 && h.hasMore) })
      setHistoryError(null)
    } else {
      setHistoryError(marketErrorMessage(r as Failure))
    }
  }, [client])

  // Switching item clears the previous item's book so it is never shown under the wrong name.
  useEffect(() => {
    setBook(null)
    setStats(null)
    void loadMarket()
  }, [itemId, loadMarket])
  useEffect(() => {
    void loadHistory()
  }, [historyPage, loadHistory])

  // Refresh while the tab is visible; stop as soon as it is hidden (Req 1.11).
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null
    const stop = () => {
      if (timer !== null) clearInterval(timer)
      timer = null
    }
    const start = () => {
      stop()
      timer = setInterval(() => {
        void loadMarket()
        void loadHistory()
      }, MARKET_REFRESH_MS)
    }
    const onVis = () => {
      if (document.hidden) stop()
      else {
        void loadMarket()
        void loadHistory()
        start()
      }
    }
    if (!document.hidden) start()
    document.addEventListener("visibilitychange", onVis)
    return () => {
      stop()
      document.removeEventListener("visibilitychange", onVis)
    }
  }, [loadMarket, loadHistory])

  const retry = () => {
    void loadMarket()
    void loadHistory()
  }

  const submit = async () => {
    const quantity = parseWholeNumber(quantityText)
    const unitPrice = parseWholeNumber(priceText)
    const check = validateOrderInput(quantity, unitPrice)
    setFieldErrors({ quantity: check.quantity, price: check.price })
    setFormError(null)
    setStatus(null)
    if (!check.ok) return // blocked: no request is sent (Req 1.6)
    setBusy(true)
    const r = await withTimeout(client.placeOrder({ side, itemId, quantity, unitPrice, idempotencyKey: defaultIdempotencyKey() }))
    setBusy(false)
    if (!r.ok) {
      // Entered values stay; the City is untouched (Req 1.7).
      setFormError(marketErrorMessage(r as Failure))
      return
    }
    const placed = r as { order: MarketOrderView; city: CityState }
    onCity(placed.city)
    setStatus(
      placed.order.status === "filled"
        ? `Order filled: ${fmt(placed.order.filledQuantity)} of ${fmt(placed.order.quantity)}.`
        : `Order ${placed.order.status}: ${fmt(placed.order.filledQuantity)} of ${fmt(placed.order.quantity)} filled.`,
    )
    void loadMarket()
    void loadHistory()
  }

  const cancel = async (o: MarketOrderView) => {
    setCancelError(null)
    const r = await withTimeout(client.cancelOrder(o.id))
    if (!r.ok) {
      setCancelError(marketErrorMessage(r as Failure))
      return
    }
    setOrders((prev) => prev.filter((x) => x.id !== o.id))
    onCity((r as { city: CityState }).city)
    void loadMarket()
  }

  const bestBuy = book?.buys[0]
  const bestSell = book?.sells[0]
  const rows = book
    ? [
        ...book.sells.map((l) => ({ side: "sell" as const, l })),
        ...book.buys.map((l) => ({ side: "buy" as const, l })),
      ]
    : []

  return (
    <div className="mn-grid cols-2" data-testid="marketplace-panel">
      <section className="mn-card" aria-label="Order book">
        <h3 className="mn-card-title">Order book</h3>
        <label className="mn-muted">
          Item{" "}
          <select value={itemId} onChange={(e) => setItemId(e.target.value)} aria-label="Item">
            {TRADABLE.map((id) => (
              <option key={id} value={id}>{label(id)}</option>
            ))}
          </select>
        </label>
        {loadError ? (
          <div data-testid="market-load-error">
            <p className="mn-error" role="alert">{loadError}</p>
            <button className="mn-panel-btn" onClick={retry}>Retry</button>
          </div>
        ) : null}
        <p data-testid="best-prices">
          Best buy: {bestBuy ? `${fmt(bestBuy.unitPrice)}c` : <span className="mn-muted" data-testid="empty-buy">No buy orders</span>}
          {" · "}
          Best sell: {bestSell ? `${fmt(bestSell.unitPrice)}c` : <span className="mn-muted" data-testid="empty-sell">No sell orders</span>}
        </p>
        {stats ? (
          <small className="mn-muted" data-testid="market-stats">
            Last {fmt(stats.stats.last)} · Day high {fmt(stats.stats.dailyHigh)} · Day low {fmt(stats.stats.dailyLow)} · Day volume {fmt(stats.stats.dailyVolume)} · 7-day avg {Math.round(stats.stats.weeklyAverage * 100) / 100}
          </small>
        ) : null}
        <div className="mn-table-wrap">
          <table className="mn-table">
            <thead><tr><th>Side</th><th>Quantity</th><th>Unit price</th><th>Age</th></tr></thead>
            <tbody>
              {rows.map(({ side: s, l }) => (
                <tr key={`${s}-${l.unitPrice}`}>
                  <td>{s}</td>
                  <td>{fmt(l.quantity)}</td>
                  <td>{fmt(l.unitPrice)}c</td>
                  <td>{l.oldestCreatedAt ? formatAge(l.oldestCreatedAt, now) : "—"}</td>
                </tr>
              ))}
              {book && book.sells.length === 0 ? <tr><td colSpan={4} className="mn-empty">No sell orders</td></tr> : null}
              {book && book.buys.length === 0 ? <tr><td colSpan={4} className="mn-empty">No buy orders</td></tr> : null}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mn-card" aria-label="Place order">
        <h3 className="mn-card-title">Place order · {fmt(city.simoleons)} simoleons · {fmt(city.inventory[itemId as keyof CityState["inventory"]] ?? 0)} {label(itemId)} held</h3>
        <label className="mn-muted">
          Side{" "}
          <select value={side} onChange={(e) => setSide(e.target.value as "buy" | "sell")} aria-label="Side">
            <option value="buy">Buy</option>
            <option value="sell">Sell</option>
          </select>
        </label>
        <label className="mn-muted">
          Quantity{" "}
          <input inputMode="numeric" value={quantityText} onChange={(e) => setQuantityText(e.target.value)} aria-label="Quantity" aria-invalid={!!fieldErrors.quantity} />
        </label>
        {fieldErrors.quantity ? <p className="mn-error" role="alert" data-testid="quantity-error">{fieldErrors.quantity}</p> : null}
        <label className="mn-muted">
          Unit price{" "}
          <input inputMode="numeric" value={priceText} onChange={(e) => setPriceText(e.target.value)} aria-label="Unit price" aria-invalid={!!fieldErrors.price} />
        </label>
        {fieldErrors.price ? <p className="mn-error" role="alert" data-testid="price-error">{fieldErrors.price}</p> : null}
        <button className="mn-btn primary" disabled={busy} onClick={() => void submit()}>{busy ? "Submitting…" : `Submit ${side} order`}</button>
        {formError ? <p className="mn-error" role="alert" data-testid="order-error">{formError}</p> : null}
        {status ? <p data-testid="order-status">{status}</p> : null}

        <h4>Your open orders</h4>
        {cancelError ? <p className="mn-error" role="alert" data-testid="cancel-error">{cancelError}</p> : null}
        <div className="mn-table-wrap">
          <table className="mn-table">
            <thead><tr><th>Item</th><th>Side</th><th>Filled</th><th>Unit price</th><th /></tr></thead>
            <tbody>
              {orders.length === 0 ? <tr><td colSpan={5} className="mn-empty">No open orders</td></tr> : null}
              {orders.map((o) => (
                <tr key={o.id} data-testid={`open-order-${o.id}`}>
                  <td>{label(o.itemId)}</td>
                  <td>{o.side}</td>
                  <td>{fmt(o.filledQuantity)}/{fmt(o.quantity)}</td>
                  <td>{fmt(o.unitPrice)}c</td>
                  <td><button className="mn-panel-btn danger" onClick={() => void cancel(o)}>Cancel</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mn-card" aria-label="Transaction history" style={{ gridColumn: "1 / -1" }}>
        <h3 className="mn-card-title">Transaction history</h3>
        {historyError ? (
          <div data-testid="history-error">
            <p className="mn-error" role="alert">{historyError}</p>
            <button className="mn-panel-btn" onClick={() => void loadHistory()}>Retry</button>
          </div>
        ) : null}
        <div className="mn-table-wrap">
          <table className="mn-table">
            <thead><tr><th>Item</th><th>Quantity</th><th>Unit price</th><th>Counterparty</th><th>Time</th></tr></thead>
            <tbody>
              {history && history.entries.length === 0 ? <tr><td colSpan={5} className="mn-empty">No trades yet</td></tr> : null}
              {(history?.entries ?? []).map((e) => (
                <tr key={`${e.kind}-${e.id}`}>
                  <td>{e.kind === "execution" && e.itemId ? label(e.itemId) : `Contract (${e.status ?? "—"})`}</td>
                  <td>{e.quantity !== undefined ? fmt(e.quantity) : "—"}</td>
                  <td>{e.unitPrice !== undefined ? `${fmt(e.unitPrice)}c` : "—"}</td>
                  <td>{e.counterpartyName ?? "—"}</td>
                  <td>{new Date(e.serverTime).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div>
          <button className="mn-panel-btn" disabled={historyPage === 0} onClick={() => setHistoryPage((p) => Math.max(0, p - 1))}>Newer</button>{" "}
          <span className="mn-muted">Page {historyPage + 1} ({HISTORY_PAGE_SIZE_UI} per page)</span>{" "}
          <button className="mn-panel-btn" disabled={!history?.hasMore} onClick={() => setHistoryPage((p) => p + 1)}>Older</button>
        </div>
      </section>
    </div>
  )
}
