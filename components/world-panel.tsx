"use client"

import { useCallback, useEffect, useState } from "react"
import { api, type GlobalCityView, type GlobalProfileResult, type GlobalReviewsResult, type VisitSnapshotView } from "@/lib/client/api"
import { WorldDiplomacy, WorldProjects } from "./world-diplomacy"
import { WorldCompetitions } from "./world-competitions"
import { WorldGovernance } from "./world-governance"
import { MATERIAL_IDS } from "@/lib/game/config"
import type { MarketplaceDelivery, MarketplaceListing, MarketplacePurchase, MarketplaceReturn } from "@/lib/shared/marketplace"
import { MARKETPLACE_MIN_TRADE_RANK_LABEL, marketplaceCanTrade } from "@/lib/shared/marketplace"
import { RANK_LABEL, type CommunityRank } from "@/lib/shared/reputation"
import type {
  GlobalBookResult,
  GlobalDeliveriesResult,
  GlobalEconomyBalance,
  GlobalMarketStatsResult,
  GlobalOrdersResult,
  GlobalOrderView,
  GlobalProposalView,
  GlobalRouteView,
  GlobalRoutesResult,
  GlobalShipmentView,
  GlobalShipmentsResult,
  RegionListingView,
} from "@/lib/client/api"

const fmt = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 0 })

/**
 * Mayor's World — global city network panel.
 * Directory, public profiles, read-only visits, bookmarks, follows, reviews
 * and side-by-side comparison. All data comes from the shared service via
 * /api/global/*; local gameplay is unaffected when it is unavailable.
 */

const CATEGORIES = ["", "trading", "industry", "residential", "services", "mixed"] as const
const STATUSES = ["", "active", "inactive", "pending", "suspended"] as const

function freshness(city: GlobalCityView, now: number): string {
  if (city.status === "suspended") return "Suspended"
  if (city.status === "deregistered") return "Deregistered"
  if (!city.online) return "Offline"
  if (city.lastHeartbeatAt == null) return "Never seen"
  const mins = Math.max(0, Math.round((now - city.lastHeartbeatAt) / 60000))
  return mins < 60 ? `Online · ${mins}m ago` : `Online · ${Math.round(mins / 60)}h ago`
}

function snapshotAge(city: GlobalCityView, now: number): string {
  if (city.lastSnapshotAt == null) return "no snapshot"
  const mins = Math.max(0, Math.round((now - city.lastSnapshotAt) / 60000))
  return mins < 60 ? `${mins}m old` : mins < 1440 ? `${Math.round(mins / 60)}h old` : `${Math.round(mins / 1440)}d old`
}

export default function WorldPanel({ onVisit }: { onVisit?: (snapshot: VisitSnapshotView, listings: RegionListingView[]) => void }) {
  const [search, setSearch] = useState("")
  const [category, setCategory] = useState("")
  const [status, setStatus] = useState("")
  const [sort, setSort] = useState("registered")
  const [cities, setCities] = useState<GlobalCityView[] | null>(null)
  const [total, setTotal] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [profile, setProfile] = useState<GlobalProfileResult | null>(null)
  const [profileLoading, setProfileLoading] = useState(false)
  const [compareIds, setCompareIds] = useState<string[]>([])
  const [compareResult, setCompareResult] = useState<Awaited<ReturnType<typeof api.compareGlobalCities>> | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [bookmarked, setBookmarked] = useState<Set<string>>(new Set())
  const [following, setFollowing] = useState<Set<string>>(new Set())
  const now = Date.now()

  const load = useCallback(async () => {
    setError(null)
    const r = await api.getGlobalCities({ search: search || undefined, category: category || undefined, status: status || undefined, sort, order: "desc", limit: 50 })
    if (r.ok) {
      setCities(r.cities)
      setTotal(r.total)
    } else {
      setCities(null)
      setError(r.error === "database_unavailable" ? "The global network is unavailable right now." : "Could not load the city directory.")
    }
  }, [search, category, status, sort])

  useEffect(() => {
    void load()
  }, [load])

  // Load the member's bookmarks/follows once for button states.
  useEffect(() => {
    void Promise.all([api.getGlobalBookmarks(), api.getGlobalFollowing()]).then(([b, f]) => {
      if (b.ok) setBookmarked(new Set(b.bookmarks.map((x) => x.cityId)))
      if (f.ok) setFollowing(new Set(f.following.map((x) => x.cityId)))
    })
  }, [])

  const openProfile = async (cityId: string) => {
    setProfileLoading(true)
    setCompareResult(null)
    const r = await api.getGlobalProfile(cityId)
    setProfileLoading(false)
    if (r.ok) setProfile(r)
    else setMessage("That city profile could not be loaded.")
  }

  const visit = async (cityId: string) => {
    const r = await api.visitGlobalCity(cityId)
    if (!r.ok) {
      setMessage(r.error === "database_unavailable" ? "The global network is unavailable." : "That city could not be opened.")
      return
    }
    const p = r.snapshot.payload
    const snap: VisitSnapshotView = {
      cityId: r.city.cityId,
      ownerId: `global:${r.city.cityId}`,
      ownerName: p.cityName ?? r.city.displayName,
      level: p.level ?? r.city.level ?? 1,
      population: p.population ?? r.city.population ?? 0,
      buildings: (p.buildings ?? []).map((b) => ({ id: b.id, type: b.type, x: b.x, y: b.y, rotation: b.rotation, level: b.level })),
    }
    onVisit?.(snap, [])
  }

  const toggleBookmark = async (cityId: string) => {
    const save = !bookmarked.has(cityId)
    const r = await api.setGlobalBookmark(cityId, save)
    if (r.ok) {
      setBookmarked((s) => {
        const n = new Set(s)
        if (save) n.add(cityId)
        else n.delete(cityId)
        return n
      })
      setMessage(save ? "City bookmarked." : "Bookmark removed.")
    } else setMessage("Could not update the bookmark.")
  }

  const toggleFollow = async (cityId: string) => {
    const follow = !following.has(cityId)
    const r = await api.setGlobalFollow(cityId, follow)
    if (r.ok) {
      setFollowing((s) => {
        const n = new Set(s)
        if (follow) n.add(cityId)
        else n.delete(cityId)
        return n
      })
      setMessage(follow ? "Now following this city." : "Unfollowed.")
    } else setMessage("Could not update the follow.")
  }

  const toggleCompare = (cityId: string) => {
    setCompareIds((ids) => {
      if (ids.includes(cityId)) return ids.filter((x) => x !== cityId)
      if (ids.length >= 4) return ids
      return [...ids, cityId]
    })
  }

  const runCompare = async () => {
    if (compareIds.length < 2) return
    const r = await api.compareGlobalCities(compareIds)
    setCompareResult(r)
    if (!r.ok) setMessage("Comparison failed.")
  }

  const cityRow = (c: GlobalCityView) => (
    <div className="mn-row" key={c.cityId} data-testid={`global-city-${c.cityId}`}>
      <span>
        <b>{c.displayName}</b>
        <small className="mn-muted"> r/{c.subredditName} · {freshness(c, now)} · snapshot {snapshotAge(c, now)}</small>
        <small className="mn-muted">
          {" "}· Lv {c.level ?? "—"} · Pop {c.population != null ? fmt(c.population) : "—"}
          {c.category ? ` · ${c.category}` : ""}
          {c.status !== "active" ? ` · ${c.status}` : ""}
        </small>
      </span>
      <button className="mn-btn small primary" disabled={!onVisit || !c.online || c.status === "suspended" || c.status === "deregistered"} onClick={() => void visit(c.cityId)}>
        Visit
      </button>
      <button className="mn-btn small" onClick={() => void openProfile(c.cityId)}>Profile</button>
      <button className="mn-btn small" onClick={() => void toggleBookmark(c.cityId)}>{bookmarked.has(c.cityId) ? "Saved" : "Save"}</button>
      <button className="mn-btn small" onClick={() => void toggleFollow(c.cityId)}>{following.has(c.cityId) ? "Following" : "Follow"}</button>
      <button className="mn-btn small" onClick={() => toggleCompare(c.cityId)}>{compareIds.includes(c.cityId) ? "Comparing" : "+ Compare"}</button>
    </div>
  )

  return (
    <div className="mn-stack">
    <section className="mn-card" data-testid="world-panel">
      <h3 className="mn-card-title">World cities</h3>
      <p className="mn-muted">Cities shared by other Mayor&apos;s World installations. Visits are read-only.</p>
      {message ? <p role="status">{message}</p> : null}

      <div className="mn-row">
        <input aria-label="Search cities" placeholder="Search city or subreddit…" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select aria-label="Category" value={category} onChange={(e) => setCategory(e.target.value)}>
          {CATEGORIES.map((c) => <option key={c} value={c}>{c || "All categories"}</option>)}
        </select>
        <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
          {STATUSES.map((s) => <option key={s} value={s}>{s || "All statuses"}</option>)}
        </select>
        <select aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="registered">Newest</option>
          <option value="heartbeat">Recently online</option>
          <option value="snapshot">Recently updated</option>
          <option value="level">Level</option>
          <option value="population">Population</option>
          <option value="name">Name</option>
        </select>
      </div>

      {error ? <p role="alert">{error}</p> : null}
      {cities === null && !error ? <p className="mn-muted">Loading…</p> : null}
      {cities !== null && cities.length === 0 ? <p className="mn-muted">No cities match.</p> : null}
      {cities?.map(cityRow)}
      {cities && total > cities.length ? <p className="mn-muted">Showing {cities.length} of {total}.</p> : null}

      {compareIds.length > 0 && (
        <div className="mn-row">
          <span>{compareIds.length}/4 selected for comparison</span>
          <button className="mn-btn small primary" disabled={compareIds.length < 2} onClick={() => void runCompare()}>Compare</button>
          <button className="mn-btn small" onClick={() => { setCompareIds([]); setCompareResult(null) }}>Clear</button>
        </div>
      )}

      {compareResult && compareResult.ok && (
        <div className="mn-table-wrap">
        <table className="mn-table" data-testid="global-compare">
          <thead>
            <tr><th>City</th><th>Level</th><th>Population</th><th>Happiness</th><th>Specialisation</th><th>Buildings</th><th>Status</th></tr>
          </thead>
          <tbody>
            {compareResult.cities.map((c) => (
              <tr key={c.cityId ?? c.error}>
                <td>{c.city?.displayName ?? c.cityId ?? "—"}</td>
                <td>{c.level ?? "—"}</td>
                <td>{c.population != null ? fmt(c.population) : "—"}</td>
                <td>{c.happiness != null ? `${c.happiness}%` : "—"}</td>
                <td>{c.specialisation ?? "—"}</td>
                <td>{c.buildings ?? "—"}</td>
                <td>{c.city ? `${c.city.status}${c.city.online ? " · online" : ""}` : c.error}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      )}
    </section>

    {profileLoading ? <p className="mn-muted">Loading profile…</p> : null}
    {profile && !profileLoading && <CityProfile profile={profile} onVisit={() => void visit(profile.city.cityId)} bookmarked={bookmarked.has(profile.city.cityId)} following={following.has(profile.city.cityId)} onBookmark={() => void toggleBookmark(profile.city.cityId)} onFollow={() => void toggleFollow(profile.city.cityId)} onClose={() => setProfile(null)} />}

    <WorldEconomy />
    <WorldMarketplace />
    <WorldLogistics />
    <WorldDiplomacy />
    <WorldProjects />
    <WorldCompetitions />
    <WorldGovernance />
    </div>
  )
}

/**
 * Phase 2 — global CC economy: treasury balance + daily limits, order
 * placement, order book, own orders, delivery claims. All values come from
 * the shared service; nothing is optimistic.
 */
function WorldEconomy() {
  const [balance, setBalance] = useState<GlobalEconomyBalance | null>(null)
  const [orders, setOrders] = useState<GlobalOrdersResult | null>(null)
  const [deliveries, setDeliveries] = useState<GlobalDeliveriesResult | null>(null)
  const [book, setBook] = useState<GlobalBookResult | null>(null)
  const [stats, setStats] = useState<GlobalMarketStatsResult | null>(null)
  const [econError, setEconError] = useState<string | null>(null)
  const [econMsg, setEconMsg] = useState<string | null>(null)
  const [itemId, setItemId] = useState("wood")
  const [side, setSide] = useState<"buy" | "sell">("buy")
  const [quantity, setQuantity] = useState("10")
  const [price, setPrice] = useState("50")
  const [busy, setBusy] = useState(false)

  const econUnavailable = (e: string) => (e === "database_unavailable" ? "Global economy unavailable." : e === "unauthenticated" ? "Log in to trade." : "Request failed.")

  const loadEconomy = useCallback(async () => {
    setEconError(null)
    const [b, o, d] = await Promise.all([api.getGlobalEconomyBalance(), api.getGlobalMyOrders(), api.getGlobalDeliveries("buyer")])
    if (b.ok) setBalance(b)
    else setEconError(econUnavailable(b.error))
    if (o.ok) setOrders(o)
    if (d.ok) setDeliveries(d)
    void api.getGlobalMarketStats().then((s) => { if (s.ok) setStats(s) })
  }, [])

  useEffect(() => {
    void loadEconomy()
  }, [loadEconomy])

  const loadBook = async () => {
    if (!itemId.trim()) return
    const r = await api.getGlobalOrderBook(itemId.trim(), side)
    setBook(r.ok ? r : null)
    if (!r.ok) setEconMsg("Order book unavailable.")
  }

  const placeOrder = async () => {
    const qty = Number(quantity)
    const pr = Number(price)
    if (!Number.isInteger(qty) || qty <= 0 || !Number.isInteger(pr) || pr <= 0) {
      setEconMsg("Quantity and price must be positive whole numbers (CC minor units).")
      return
    }
    setBusy(true)
    setEconMsg(null)
    const r = await api.placeGlobalOrder(
      side === "sell"
        ? { side, itemId: itemId.trim(), quantity: qty, unitPrice: pr }
        : { side, itemId: itemId.trim(), quantity: qty, maxUnitPrice: pr },
    )
    setBusy(false)
    if (r.ok) {
      setEconMsg(`Order ${r.order.orderId} ${r.order.status === "open" ? "placed" : `→ ${r.order.status}`} (${r.order.filledQuantity}/${r.order.quantity} filled).`)
      void loadEconomy()
      void loadBook()
    } else {
      setEconMsg(econUnavailable(r.error))
    }
  }

  const cancelOrder = async (orderId: string) => {
    const r = await api.cancelGlobalOrder(orderId)
    setEconMsg(r.ok ? "Order cancelled." : econUnavailable(r.error))
    if (r.ok) void loadEconomy()
  }

  const ackDelivery = async (deliveryId: string, outcome: "delivered" | "failed") => {
    const r = await api.ackGlobalDelivery(deliveryId, outcome)
    setEconMsg(r.ok ? `Delivery ${outcome}.` : econUnavailable(r.error))
    if (r.ok) void loadEconomy()
  }

  const pendingDeliveries = deliveries?.deliveries.filter((d) => d.state === "pending" || d.state === "in_transit") ?? []

  return (
    <div className="mn-card" data-testid="world-economy">
      <h3 className="mn-card-title">Global economy (CC)</h3>
      <p className="mn-muted">International currency and marketplace. CC is separate from the city's local currencies.</p>
      {econError ? <p role="alert">{econError}</p> : null}
      {econMsg ? <p role="status">{econMsg}</p> : null}

      {balance && (
        <div className="mn-stat-list">
          <div><span>CC balance</span><b>{fmt(balance.balanceCc)}</b></div>
          <div><span>Daily city limit</span><b>{fmt(balance.daily.cityRemaining)} / {fmt(balance.daily.cityLimit)}</b></div>
          {balance.daily.memberLimit != null && (
            <div><span>Your daily limit</span><b>{fmt(balance.daily.memberRemaining ?? 0)} / {fmt(balance.daily.memberLimit)}</b></div>
          )}
          <div><span>UTC day</span><b>{balance.daily.day}</b></div>
        </div>
      )}

      {deliveries && deliveries.deliveries.some((d) => d.state === "pending") && (
        <p className="mn-muted">Pending deliveries can be shipped via Routes &amp; logistics below.</p>
      )}

      <div className="mn-row">
        <input aria-label="Item" placeholder="Item id (e.g. wood)" value={itemId} onChange={(e) => setItemId(e.target.value)} />
        <select aria-label="Order side" value={side} onChange={(e) => setSide(e.target.value as "buy" | "sell")}>
          <option value="buy">Buy</option>
          <option value="sell">Sell</option>
        </select>
        <input aria-label="Quantity" placeholder="Qty" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
        <input aria-label="Price" placeholder={side === "sell" ? "Unit price" : "Max price"} value={price} onChange={(e) => setPrice(e.target.value)} />
        <button className="mn-btn small primary" disabled={busy} onClick={() => void placeOrder()}>Place order</button>
        <button className="mn-btn small" onClick={() => void loadBook()}>Order book</button>
        <button className="mn-btn small" onClick={() => void loadEconomy()}>Refresh</button>
      </div>

      {book && (
        <table className="mn-table" data-testid="global-order-book">
          <thead><tr><th>Price (CC)</th><th>Quantity</th><th>Orders</th></tr></thead>
          <tbody>
            {book.levels.length === 0 && <tr><td colSpan={3} className="mn-muted">No open orders.</td></tr>}
            {book.levels.map((l) => (
              <tr key={l.price}><td>{fmt(l.price)}</td><td>{fmt(l.quantity)}</td><td>{l.orders}</td></tr>
            ))}
          </tbody>
        </table>
      )}

      {orders && orders.orders.length > 0 && (
        <div>
          <h4 className="mn-card-title">My orders</h4>
          {orders.orders.slice(0, 20).map((o) => <OrderRow key={o.orderId} order={o} onCancel={() => void cancelOrder(o.orderId)} />)}
        </div>
      )}

      {pendingDeliveries.length > 0 && (
        <div>
          <h4 className="mn-card-title">Incoming deliveries</h4>
          {pendingDeliveries.map((d) => (
            <div className="mn-row" key={d.deliveryId} data-testid={`delivery-${d.deliveryId}`}>
              <span>
                <b>{d.quantity}× {d.itemId}</b>
                <small className="mn-muted"> from {d.sellerCity} · {d.state}</small>
              </span>
              <button className="mn-btn small primary" onClick={() => void ackDelivery(d.deliveryId, "delivered")}>Received</button>
              <button className="mn-btn small" onClick={() => void ackDelivery(d.deliveryId, "failed")}>Report failed</button>
            </div>
          ))}
        </div>
      )}

      {stats && stats.priceIndex != null && (
        <p className="mn-muted">Global price index: {fmt(stats.priceIndex)} CC · {stats.points.length} daily price point{stats.points.length === 1 ? "" : "s"}.</p>
      )}
    </div>
  )
}

/** Rank + eligibility line for the marketplace; fails closed until rank is verified. */
export function MarketplaceRankNotice({ rank, rankState }: { rank: CommunityRank | null; rankState: "loading" | "ok" | "error" }) {
  const canTrade = rankState === "ok" && marketplaceCanTrade(rank)
  return (
    <p className="mn-muted" data-testid="marketplace-rank">
      {rankState === "ok" && rank
        ? `Your rank: ${RANK_LABEL[rank]}. ${canTrade ? "You can buy and sell here." : `Trading unlocks at ${MARKETPLACE_MIN_TRADE_RANK_LABEL}; you can still browse.`}`
        : rankState === "error"
          ? "Couldn't verify your rank — refresh to enable buying and selling. Browsing stays available."
          : "Checking your rank…"}
    </p>
  )
}

export function WorldMarketplace() {
  const [tab, setTab] = useState<"browse" | "mine" | "history">("browse")
  const [listings, setListings] = useState<MarketplaceListing[] | null>(null)
  const [myListings, setMyListings] = useState<MarketplaceListing[] | null>(null)
  const [purchases, setPurchases] = useState<MarketplacePurchase[] | null>(null)
  const [sales, setSales] = useState<MarketplacePurchase[] | null>(null)
  const [history, setHistory] = useState<MarketplacePurchase[] | null>(null)
  const [deliveries, setDeliveries] = useState<MarketplaceDelivery[] | null>(null)
  const [returns, setReturns] = useState<MarketplaceReturn[] | null>(null)
  const [search, setSearch] = useState("")
  const [materialFilter, setMaterialFilter] = useState("")
  const [cityFilter, setCityFilter] = useState("")
  const [buyQty, setBuyQty] = useState("1")
  const [materialId, setMaterialId] = useState<string>(MATERIAL_IDS[0] ?? "")
  const [quantity, setQuantity] = useState("10")
  const [price, setPrice] = useState("2")
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [rank, setRank] = useState<CommunityRank | null>(null)
  const [rankState, setRankState] = useState<"loading" | "ok" | "error">("loading")
  const city = api.getCity()
  const held = materialId ? city?.inventory[materialId as keyof NonNullable<typeof city>["inventory"]] ?? 0 : 0

  const loadBrowse = useCallback(async () => {
    const r = await api.getGlobalMarketplaceListings({
      search: search || undefined,
      materialId: materialFilter || undefined,
      cityId: cityFilter || undefined,
      limit: 50,
    })
    if (r.ok) setListings(r.listings)
    else setListings([])
  }, [search, materialFilter, cityFilter])

  const loadMine = useCallback(async () => {
    const [l, p, s, d, ret] = await Promise.all([
      api.getGlobalMarketplaceMyListings(),
      api.getGlobalMarketplaceMyPurchases("buyer"),
      api.getGlobalMarketplaceMySales(),
      api.getGlobalMarketplaceDeliveries("buyer", "pending"),
      api.getGlobalMarketplaceReturns("pending"),
    ])
    if (l.ok) setMyListings(l.listings)
    if (p.ok) setPurchases(p.purchases)
    if (s.ok) setSales(s.purchases)
    if (d.ok) setDeliveries(d.deliveries)
    if (ret.ok) setReturns(ret.returns)
  }, [])

  const loadHistory = useCallback(async () => {
    const r = await api.getGlobalMarketplaceHistory()
    if (r.ok) setHistory(r.purchases)
    else setHistory([])
  }, [])

  useEffect(() => {
    void loadBrowse()
  }, [loadBrowse])

  useEffect(() => {
    let cancelled = false
    void api.communityActivity().then((r) => {
      if (cancelled) return
      if (r.ok) {
        setRank(r.profile.rank)
        setRankState("ok")
      } else {
        setRank(null)
        setRankState("error")
      }
    })
    return () => {
      cancelled = true
    }
  }, [])

  // Fail closed: trade controls stay disabled until the server-confirmed rank
  // is known to meet the threshold. Browsing is never gated.
  const canTrade = rankState === "ok" && marketplaceCanTrade(rank)

  useEffect(() => {
    if (tab === "mine") void loadMine()
    if (tab === "history") void loadHistory()
  }, [tab, loadMine, loadHistory])

  const marketError = (error: string) => {
    switch (error) {
      case "insufficient_cc": return "Not enough CC."
      case "insufficient_stock": return "The seller no longer has enough stock."
      case "listing_unavailable": return "That listing is no longer available."
      case "storage_full": return "Warehouse is full; deliveries stay pending."
      case "spend_limit": return "Daily CC spending limit reached."
      case "unauthenticated": return "Log in to trade."
      case "forbidden": return "Your rank cannot trade."
      case "marketplace_rank_required": return `Reach ${MARKETPLACE_MIN_TRADE_RANK_LABEL} to buy or sell in the Global Marketplace.`
      case "database_unavailable": return "Global marketplace unavailable."
      default: return "Marketplace request failed."
    }
  }

  const createListing = async () => {
    const qty = Number(quantity)
    const unitPrice = Number(price)
    if (!materialId || !Number.isInteger(qty) || qty <= 0 || !Number.isInteger(unitPrice) || unitPrice <= 0) {
      setMsg("Choose a material and enter whole-number quantity and price.")
      return
    }
    setBusy(true)
    setMsg(null)
    const r = await api.createGlobalMarketplaceListing({ materialId, quantity: qty, unitPriceCc: unitPrice, idempotencyKey: crypto.randomUUID() })
    setBusy(false)
    if (r.ok) {
      setMsg(`Listed ${qty}× ${materialId} at ${unitPrice} CC.`)
      setQuantity("")
      void loadBrowse()
      void loadMine()
    } else setMsg(marketError(r.error))
  }

  const cancelListing = async (listingId: string) => {
    setBusy(true)
    const r = await api.cancelGlobalMarketplaceListing(listingId, crypto.randomUUID())
    setBusy(false)
    if (r.ok) {
      setMsg("Listing cancelled; escrowed units are returning.")
      void loadBrowse()
      void loadMine()
    } else setMsg(marketError(r.error))
  }

  const buy = async (listing: MarketplaceListing) => {
    const qty = Number(buyQty)
    if (!Number.isInteger(qty) || qty <= 0) {
      setMsg("Enter a whole purchase quantity.")
      return
    }
    setBusy(true)
    setMsg(null)
    const r = await api.purchaseGlobalMarketplaceListing(listing.listingId, { quantity: qty, idempotencyKey: crypto.randomUUID() })
    setBusy(false)
    if (r.ok) {
      const purchase = r.purchase as { quantity?: number; totalCc?: number } | undefined
      setMsg(`Bought ${purchase?.quantity ?? qty}× ${listing.materialId} for ${fmt(purchase?.totalCc ?? qty * listing.unitPriceCc)} CC.`)
      void loadBrowse()
      void loadMine()
    } else setMsg(marketError(r.error))
  }

  const listingRow = (l: MarketplaceListing, mine = false) => (
    <div className="mn-row" key={l.listingId} data-testid={`marketplace-listing-${l.listingId}`}>
      <span>
        <b>{l.remaining}× {l.materialId}</b>
        <small className="mn-muted"> seller {l.sellerName || l.sellerCityId} · {l.unitPriceCc} CC each · {l.status}</small>
      </span>
      {!mine && l.status === "open" && l.remaining > 0 && (
        <>
          <input aria-label={`Quantity for ${l.listingId}`} value={buyQty} onChange={(e) => setBuyQty(e.target.value)} />
          <button className="mn-btn small primary" disabled={busy || !canTrade} onClick={() => void buy(l)}>Buy</button>
        </>
      )}
      {mine && l.status === "open" && (
        <button className="mn-btn small" disabled={busy} onClick={() => void cancelListing(l.listingId)}>Cancel</button>
      )}
    </div>
  )

  const purchaseRow = (p: MarketplacePurchase, role: "buyer" | "seller") => (
    <div className="mn-row" key={p.purchaseId} data-testid={`marketplace-purchase-${p.purchaseId}`}>
      <span>
        <b>{p.quantity}× {p.materialId}</b>
        <small className="mn-muted"> {role === "buyer" ? `from ${p.sellerCityId}` : `to ${p.buyerCityId}`} · {fmt(p.totalCc)} CC · {new Date(p.createdAt).toLocaleString()}</small>
      </span>
      <span className="mn-muted">{p.status}</span>
    </div>
  )

  return (
    <div className="mn-card" data-testid="world-marketplace">
      <h3 className="mn-card-title">Global material marketplace</h3>
      <p className="mn-muted">One international market for every subreddit city. Purchases use CC and deliver into the shared warehouse.</p>
      <MarketplaceRankNotice rank={rank} rankState={rankState} />
      {msg ? <p role="status">{msg}</p> : null}
      <div className="mn-row">
        <button className={`mn-btn small${tab === "browse" ? " primary" : ""}`} onClick={() => setTab("browse")}>Browse</button>
        <button className={`mn-btn small${tab === "mine" ? " primary" : ""}`} onClick={() => setTab("mine")}>My trades</button>
        <button className={`mn-btn small${tab === "history" ? " primary" : ""}`} onClick={() => setTab("history")}>History</button>
      </div>

      {tab === "browse" && (
        <>
          <div className="mn-row">
            <input aria-label="Search marketplace" placeholder="Search material or city…" value={search} onChange={(e) => setSearch(e.target.value)} />
            <select aria-label="Marketplace material" value={materialFilter} onChange={(e) => setMaterialFilter(e.target.value)}>
              <option value="">All materials</option>
              {MATERIAL_IDS.map((id) => <option key={id} value={id}>{id}</option>)}
            </select>
            <input aria-label="Seller city" placeholder="Seller city id" value={cityFilter} onChange={(e) => setCityFilter(e.target.value)} />
          </div>
          {listings === null ? <p className="mn-muted">Loading listings…</p> : listings.length === 0 ? <p className="mn-muted">No active listings.</p> : listings.map((l) => listingRow(l))}
        </>
      )}

      {tab === "mine" && (
        <>
          <h4 className="mn-card-title">Create listing</h4>
          <div className="mn-row">
            <select aria-label="Material to sell" value={materialId} onChange={(e) => setMaterialId(e.target.value)}>
              {MATERIAL_IDS.map((id) => <option key={id} value={id}>{id} ({fmt(city?.inventory[id as keyof NonNullable<typeof city>["inventory"]] ?? 0)} held)</option>)}
            </select>
            <input aria-label="Listing quantity" placeholder="Qty" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
            <input aria-label="Price per unit" placeholder="CC / unit" value={price} onChange={(e) => setPrice(e.target.value)} />
            <button className="mn-btn small primary" disabled={busy || held <= 0 || !canTrade} onClick={() => void createListing()}>List for sale</button>
          </div>
          <p className="mn-muted">Warehouse stock: {fmt(held)} {materialId}.</p>
          {!canTrade && rankState === "ok" && rank ? (
            <p className="mn-muted" data-testid="marketplace-trade-lock">Trading unlocks at {MARKETPLACE_MIN_TRADE_RANK_LABEL}.</p>
          ) : null}

          <h4 className="mn-card-title">My listings</h4>
          {myListings === null ? <p className="mn-muted">Loading…</p> : myListings.length === 0 ? <p className="mn-muted">No listings yet.</p> : myListings.map((l) => listingRow(l, true))}

          <h4 className="mn-card-title">My purchases</h4>
          {purchases === null ? <p className="mn-muted">Loading…</p> : purchases.length === 0 ? <p className="mn-muted">No purchases yet.</p> : purchases.map((p) => purchaseRow(p, "buyer"))}
          {(deliveries?.length ?? 0) > 0 && <p className="mn-muted">{deliveries!.length} inbound delivery{deliveries!.length === 1 ? "" : "ies"} pending warehouse space.</p>}
          {(returns?.length ?? 0) > 0 && <p className="mn-muted">{returns!.length} cancelled-listing return{returns!.length === 1 ? "" : "s"} pending.</p>}

          <h4 className="mn-card-title">My sales</h4>
          {sales === null ? <p className="mn-muted">Loading…</p> : sales.length === 0 ? <p className="mn-muted">No sales yet.</p> : sales.map((p) => purchaseRow(p, "seller"))}
        </>
      )}

      {tab === "history" && (
        <>
          {history === null ? <p className="mn-muted">Loading history…</p> : history.length === 0 ? <p className="mn-muted">No completed trades yet.</p> : history.slice(0, 50).map((p) => purchaseRow(p, "buyer"))}
        </>
      )}
    </div>
  )
}

function OrderRow({ order, onCancel }: { order: GlobalOrderView; onCancel: () => void }) {
  const price = order.side === "sell" ? order.unitPrice : order.maxUnitPrice
  return (
    <div className="mn-row" data-testid={`global-order-${order.orderId}`}>
      <span>
        <b>{order.side === "buy" ? "BUY" : "SELL"} {order.remaining}/{order.quantity}× {order.itemId}</b>
        <small className="mn-muted">
          {" "}· {price != null ? `${fmt(price)} CC` : "—"} · {order.status}
          {order.filledQuantity > 0 ? ` · ${order.filledQuantity} filled` : ""}
        </small>
      </span>
      {(order.status === "open" || order.status === "partially_filled") && (
        <button className="mn-btn small" onClick={onCancel}>Cancel</button>
      )}
    </div>
  )
}

function CityProfile({ profile, onVisit, bookmarked, following, onBookmark, onFollow, onClose }: {
  profile: GlobalProfileResult
  onVisit: () => void
  bookmarked: boolean
  following: boolean
  onBookmark: () => void
  onFollow: () => void
  onClose: () => void
}) {
  const [reviews, setReviews] = useState<GlobalReviewsResult | null>(null)
  const [rating, setRating] = useState(5)
  const [title, setTitle] = useState("")
  const [body, setBody] = useState("")
  const [msg, setMsg] = useState<string | null>(null)
  const c = profile.city
  const snap = profile.snapshot

  const loadReviews = useCallback(async () => {
    const r = await api.getGlobalReviews(c.cityId)
    if (r.ok) setReviews(r)
  }, [c.cityId])
  useEffect(() => {
    void loadReviews()
  }, [loadReviews])

  const submitReview = async () => {
    const r = await api.upsertGlobalReview(c.cityId, { rating, title: title || undefined, body: body || undefined })
    setMsg(r.ok ? "Review saved." : "Could not save the review.")
    if (r.ok) {
      setTitle("")
      setBody("")
      void loadReviews()
    }
  }
  const removeReview = async () => {
    const r = await api.deleteGlobalReview(c.cityId)
    setMsg(r.ok ? "Review removed." : "Could not remove the review.")
    if (r.ok) void loadReviews()
  }

  return (
    <div className="mn-card" data-testid="global-profile">
      <h3 className="mn-card-title">{snap?.cityName ?? c.displayName}</h3>
      <p className="mn-muted">
        r/{c.subredditName} · {c.status}
        {c.online ? " · online" : " · offline"}
        {snap?.publishedAt ? ` · snapshot ${Math.max(0, Math.round((Date.now() - snap.publishedAt) / 60000))}m old (v${snap.version})` : " · no snapshot yet"}
      </p>
      <div className="mn-row">
        <button className="mn-btn small primary" disabled={!c.online || c.status === "suspended" || c.status === "deregistered"} onClick={onVisit}>Visit (read-only)</button>
        <button className="mn-btn small" onClick={onBookmark}>{bookmarked ? "Saved ✓" : "Save"}</button>
        <button className="mn-btn small" onClick={onFollow}>{following ? "Following ✓" : "Follow"}</button>
        <button className="mn-btn small" onClick={onClose}>Close</button>
      </div>
      {snap && (
        <div className="mn-stat-list">
          <div><span>Level</span><b>{snap.level ?? "—"}</b></div>
          <div><span>Population</span><b>{snap.population != null ? fmt(snap.population) : "—"}</b></div>
          <div><span>Happiness</span><b>{snap.happiness != null ? `${snap.happiness}%` : "—"}</b></div>
          <div><span>Specialisation</span><b>{snap.specialisation ?? "—"}</b></div>
          <div><span>Reviews</span><b>{profile.reviews.count}{profile.reviews.averageRating != null ? ` · ★${profile.reviews.averageRating}` : ""}</b></div>
          <div><span>Unique visitors</span><b>{profile.visitors.uniqueVisitors}</b></div>
        </div>
      )}
      {snap && snap.milestones.length > 0 && (
        <p className="mn-muted">Milestones: {snap.milestones.slice(0, 8).join(", ")}{snap.milestones.length > 8 ? "…" : ""}</p>
      )}
      {snap && snap.activity.length > 0 && (
        <div>
          <h4 className="mn-card-title">Recent activity</h4>
          {snap.activity.slice(0, 10).map((a, i) => (
            <p key={i} className="mn-muted">{a.summary}</p>
          ))}
        </div>
      )}
      <div>
        <h4 className="mn-card-title">Reviews</h4>
        {reviews?.reviews.length === 0 && <p className="mn-muted">No reviews yet.</p>}
        {reviews?.reviews.map((r) => (
          <div className="mn-row" key={r.reviewId}>
            <span><b>{"★".repeat(r.rating)}</b> {r.title && <b>{r.title}</b>} <small className="mn-muted">{r.username}</small>{r.body ? <><br /><small>{r.body}</small></> : null}</span>
          </div>
        ))}
        <div className="mn-row">
          <select aria-label="Rating" value={rating} onChange={(e) => setRating(Number(e.target.value))}>
            {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} ★</option>)}
          </select>
          <input aria-label="Review title" placeholder="Title (optional)" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div className="mn-row">
          <input aria-label="Review body" placeholder="Your review…" maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} />
          <button className="mn-btn small primary" onClick={() => void submitReview()}>Post review</button>
          <button className="mn-btn small" onClick={() => void removeReview()}>Delete mine</button>
        </div>
        {msg ? <p role="status">{msg}</p> : null}
      </div>
    </div>
  )
}

/**
 * Phase 3 — global transport: route graph, bilateral proposals, CC-funded
 * construction, shipments. All state comes from the shared service.
 */
function WorldLogistics() {
  const [routes, setRoutes] = useState<GlobalRoutesResult | null>(null)
  const [proposals, setProposals] = useState<GlobalProposalView[] | null>(null)
  const [shipments, setShipments] = useState<GlobalShipmentsResult | null>(null)
  const [pendingDlv, setPendingDlv] = useState<GlobalDeliveriesResult | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [toCityId, setToCityId] = useState("")
  const [mode, setMode] = useState("road")
  const [capacity, setCapacity] = useState("5")
  const [durationH, setDurationH] = useState("1")
  const [costCc, setCostCc] = useState("10000")

  const load = useCallback(async () => {
    const [r, p, s, d] = await Promise.all([
      api.getGlobalRoutes(),
      api.getGlobalProposals(),
      api.getGlobalShipments(),
      api.getGlobalDeliveries("buyer", "pending"),
    ])
    if (r.ok && "routes" in r) setRoutes(r)
    if (p.ok) setProposals(p.proposals.filter((x) => ["open", "approved", "funded"].includes(x.status)))
    if (s.ok) setShipments(s)
    if (d.ok) setPendingDlv(d)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const fail = (e: string) => setMsg(e === "database_unavailable" ? "Global network unavailable." : e === "unauthenticated" ? "Log in to manage routes." : "Request failed.")

  const act = async (fn: () => Promise<{ ok: boolean; error?: string }>) => {
    setBusy(true)
    setMsg(null)
    const r = await fn()
    setBusy(false)
    if (r.ok) {
      setMsg("Done.")
      void load()
    } else fail(r.error ?? "error")
  }

  const propose = () =>
    act(async () => {
      const r = await api.proposeGlobalRoute({
        toCityId: toCityId.trim(),
        mode,
        capacity: Number(capacity),
        durationMs: Math.round(Number(durationH) * 3600_000),
        costCc: Number(costCc),
      })
      return r.ok ? { ok: true } : { ok: false, error: r.error }
    })

  const openProps = proposals ?? []
  const activeShips = (shipments?.shipments ?? []).filter((s) => ["booked", "in_transit", "held"].includes(s.state))

  return (
    <div className="mn-card" data-testid="world-logistics">
      <h3 className="mn-card-title">Routes &amp; logistics</h3>
      <p className="mn-muted">Shared transport network. Routes are funded jointly in CC; shipments track server-side ETAs.</p>
      {msg ? <p role="status">{msg}</p> : null}

      {routes && (
        <div>
          <h4 className="mn-card-title">Routes ({routes.routes.length})</h4>
          {routes.routes.length === 0 && <p className="mn-muted">No routes yet — propose one below.</p>}
          {routes.routes.slice(0, 15).map((r) => (
            <div className="mn-row" key={r.routeId} data-testid={`global-route-${r.routeId}`}>
              <span>
                <b>{r.mode}</b> {r.cityA.slice(0, 10)}… ↔ {r.cityB.slice(0, 10)}…
                <small className="mn-muted"> · {r.status} · cap {r.reserved}/{r.capacity} · {Math.round(r.durationMs / 60000)}min</small>
                {r.status === "maintenance_overdue" || r.status === "suspended" ? <small className="mn-muted"> · maint due</small> : null}
              </span>
              {r.status === "active" && (
                <>
                  <button className="mn-btn small" disabled={busy} onClick={() => void act(() => api.setGlobalRouteStatus(r.routeId, "disrupt", "manual"))}>Disrupt</button>
                  <button className="mn-btn small" disabled={busy} onClick={() => void act(() => api.payGlobalRouteMaintenance(r.routeId, r.maintenanceFeeCc || 1))}>Maintain</button>
                </>
              )}
              {r.status === "disrupted" && (
                <button className="mn-btn small" disabled={busy} onClick={() => void act(() => api.setGlobalRouteStatus(r.routeId, "restore"))}>Restore</button>
              )}
              {["active", "suspended", "disrupted", "maintenance_overdue"].includes(r.status) && (
                <button className="mn-btn small" disabled={busy} onClick={() => void act(() => api.setGlobalRouteStatus(r.routeId, "retire"))}>Retire</button>
              )}
            </div>
          ))}
        </div>
      )}

      <div>
        <h4 className="mn-card-title">Proposals ({openProps.length})</h4>
        {openProps.length === 0 && <p className="mn-muted">No open proposals.</p>}
        {openProps.slice(0, 10).map((p) => (
          <div className="mn-row" key={p.proposalId} data-testid={`global-proposal-${p.proposalId}`}>
            <span>
              <b>v{p.version} {p.mode}</b> {p.cityA.slice(0, 10)}… ↔ {p.cityB.slice(0, 10)}…
              <small className="mn-muted"> · {p.status} · {fmt(p.fundedCc)}/{fmt(p.costCc)} CC · cap {p.capacity}</small>
            </span>
            {p.status === "open" && (
              <>
                <button className="mn-btn small primary" disabled={busy} onClick={() => void act(() => api.decideGlobalProposal(p.proposalId, "approve", p.version))}>Approve</button>
                <button className="mn-btn small" disabled={busy} onClick={() => void act(() => api.decideGlobalProposal(p.proposalId, "reject", p.version))}>Reject</button>
              </>
            )}
            {p.status === "approved" && p.fundedCc < p.costCc && (
              <button className="mn-btn small primary" disabled={busy} onClick={() => void act(() => api.contributeGlobalProposal(p.proposalId, p.costCc - p.fundedCc))}>
                Fund {fmt(p.costCc - p.fundedCc)} CC
              </button>
            )}
            {p.status === "approved" && (
              <button className="mn-btn small" disabled={busy} onClick={() => void act(() => api.withdrawGlobalProposal(p.proposalId))}>Withdraw</button>
            )}
          </div>
        ))}
      </div>

      <div className="mn-row">
        <input aria-label="Destination city id" placeholder="To city id (cty_…)" value={toCityId} onChange={(e) => setToCityId(e.target.value)} />
        <select aria-label="Mode" value={mode} onChange={(e) => setMode(e.target.value)}>
          {["road", "railway", "sea", "air", "bridge"].map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
        <input aria-label="Capacity" placeholder="Cap" value={capacity} onChange={(e) => setCapacity(e.target.value)} />
        <input aria-label="Duration hours" placeholder="Hours" value={durationH} onChange={(e) => setDurationH(e.target.value)} />
        <input aria-label="Cost CC" placeholder="Cost CC" value={costCc} onChange={(e) => setCostCc(e.target.value)} />
        <button className="mn-btn small primary" disabled={busy || !toCityId.trim()} onClick={() => void propose()}>Propose route</button>
      </div>

      {pendingDlv && pendingDlv.deliveries.length > 0 && (
        <div>
          <h4 className="mn-card-title">Pending deliveries</h4>
          {pendingDlv.deliveries.slice(0, 10).map((d) => (
            <div className="mn-row" key={d.deliveryId}>
              <span><b>{d.quantity}× {d.itemId}</b><small className="mn-muted"> from {d.sellerCity.slice(0, 10)}…</small></span>
              <button className="mn-btn small primary" disabled={busy} onClick={() => void act(() => api.proposeGlobalShipment(d.deliveryId))}>Ship</button>
            </div>
          ))}
        </div>
      )}

      {activeShips.length > 0 && (
        <div>
          <h4 className="mn-card-title">Active shipments</h4>
          {activeShips.map((s) => <ShipmentRow key={s.shipmentId} s={s} busy={busy} onCancel={() => void act(() => api.cancelGlobalShipment(s.shipmentId))} />)}
        </div>
      )}
    </div>
  )
}

function ShipmentRow({ s, busy, onCancel }: { s: GlobalShipmentView; busy: boolean; onCancel: () => void }) {
  const eta = new Date(s.eta).toLocaleString()
  return (
    <div className="mn-row" data-testid={`global-shipment-${s.shipmentId}`}>
      <span>
        <b>{s.state}</b> → {s.sellerCity.slice(0, 10)}…
        <small className="mn-muted"> · ETA {eta} · {s.edges.length} edge{s.edges.length === 1 ? "" : "s"}</small>
        {s.edges.some((e) => e.routeStatus !== "active") && <small className="mn-muted"> · disrupted edge</small>}
      </span>
      {["booked", "in_transit", "held"].includes(s.state) && (
        <button className="mn-btn small" disabled={busy} onClick={onCancel}>Cancel</button>
      )}
    </div>
  )
}
