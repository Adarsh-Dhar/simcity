"use client"
import { useCallback, useEffect, useState } from "react"
import { api, type AccountSearchResult, type FriendListView, type RegionListingView, type VisitSnapshotView } from "@/lib/client/api"
import { GIFT_REWARD_SIMOLEONS } from "@/lib/game/friends"
import { RegionSection } from "./region-panel"
import { phaseEErrorMessage } from "./phase-e-logic"
import { visitErrorMessage } from "./visit-logic"

const SEARCH_DEBOUNCE_MS = 350
const SEARCH_MIN_CHARS = 2
/** Each Friend can be gifted once per UTC day (Req 20.10, 20.11). */
const DAILY_GIFT_LIMIT_PER_FRIEND = 1

const utcDayKey = () => new Date().toISOString().slice(0, 10)

/** Friends: search, requests, Friend list, remove and the daily gift (Req 4). */
export default function FriendsPanel({
  username,
  onVisit,
}: {
  username: string
  onVisit?: (snapshot: VisitSnapshotView, listings: RegionListingView[]) => void
}) {
  const [lists, setLists] = useState<FriendListView>({ friends: [], incoming: [], outgoing: [] })
  const [loaded, setLoaded] = useState(false)
  const [query, setQuery] = useState("")
  const [results, setResults] = useState<AccountSearchResult[] | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null)
  const [gifted, setGifted] = useState<{ day: string; ids: string[] }>({ day: utcDayKey(), ids: [] })

  const load = useCallback(async () => {
    const r = await api.listFriends()
    if (r.ok) {
      setLists({ friends: r.friends, incoming: r.incoming, outgoing: r.outgoing })
      setLoaded(true)
    } else setError(phaseEErrorMessage(r))
  }, [])
  useEffect(() => {
    void load()
  }, [load])

  // Debounced search; only called with at least 2 characters.
  useEffect(() => {
    const q = query.trim()
    if (q.length < SEARCH_MIN_CHARS) {
      setResults(null)
      return
    }
    let cancelled = false
    const id = setTimeout(() => {
      void api.searchAccounts(q).then((r) => {
        if (cancelled) return
        if (r.ok) {
          setResults(r.results.slice(0, 20))
          setError(null)
        } else setError(phaseEErrorMessage(r)) // keep the typed query
      })
    }, SEARCH_DEBOUNCE_MS)
    return () => {
      cancelled = true
      clearTimeout(id)
    }
  }, [query])

  const today = utcDayKey()
  const giftedIds = gifted.day === today ? gifted.ids : []
  const giftsRemaining = lists.friends.filter((f) => !giftedIds.includes(f.accountId)).length * DAILY_GIFT_LIMIT_PER_FRIEND
  const friendIds = new Set(lists.friends.map((f) => f.accountId))
  const outgoingIds = new Set(lists.outgoing.map((f) => f.accountId))
  const incomingIds = new Set(lists.incoming.map((f) => f.accountId))

  const run = async (p: Promise<{ ok: true } | { ok: false; error: string; message?: string }>) => {
    const r = await p
    if (!r.ok) {
      setError(phaseEErrorMessage(r))
      return false
    }
    setError(null)
    await load()
    return true
  }
  const sendRequest = async (t: AccountSearchResult) => {
    if (await run(api.sendFriendRequest({ accountId: t.accountId }))) setMessage(`Request sent to ${t.username}.`)
  }
  const gift = async (accountId: string, name: string) => {
    const r = await api.giftFriend(accountId)
    if (r.ok) {
      setError(null)
      setMessage(`Gift sent: +${r.reward || GIFT_REWARD_SIMOLEONS} Simoleons for you and ${name}.`)
    } else {
      setError(visitErrorMessage(r.error, "gift"))
      if (r.error !== "gift_unavailable") return
    }
    setGifted((g) => ({ day: today, ids: [...(g.day === today ? g.ids : []), accountId] }))
  }
  const visit = async (cityId: string) => {
    const r = await api.getVisit(cityId)
    if (r.ok) {
      setError(null)
      onVisit?.(r.snapshot, r.listings)
    } else setError(visitErrorMessage(r.error, "visit"))
  }
  const sendDisabledReason = (t: AccountSearchResult): string | null => {
    if (t.username.toLowerCase() === username.toLowerCase()) return "You"
    if (friendIds.has(t.accountId)) return "Friend"
    if (outgoingIds.has(t.accountId)) return "Request sent"
    if (incomingIds.has(t.accountId)) return "Pending"
    return null
  }

  return (
    <div className="mn-grid">
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      <RegionSection title="Find players">
        <input
          className="mn-panel-input"
          placeholder="Search by username (2+ characters)"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {results !== null && results.length === 0 && <p className="mn-muted">No players found.</p>}
        {(results ?? []).map((t) => {
          const reason = sendDisabledReason(t)
          return (
            <div key={t.accountId} className="mn-row">
              <span>
                {t.username} · Level {t.level}
              </span>
              <button className="mn-btn small" disabled={reason !== null} onClick={() => void sendRequest(t)}>
                {reason ?? "Send request"}
              </button>
            </div>
          )
        })}
      </RegionSection>
      <RegionSection title="Requests">
        {lists.incoming.length === 0 && lists.outgoing.length === 0 && <p className="mn-muted">No pending requests.</p>}
        {lists.incoming.map((f) => (
          <div key={f.accountId} className="mn-row">
            <span>{f.username} wants to be friends</span>
            <button className="mn-btn small primary" onClick={() => void run(api.acceptFriendRequest(f.accountId))}>
              Accept
            </button>
            <button className="mn-btn small" onClick={() => void run(api.rejectFriendRequest(f.accountId))}>
              Reject
            </button>
          </div>
        ))}
        {lists.outgoing.map((f) => (
          <div key={f.accountId} className="mn-row">
            <span>{f.username}</span>
            <small className="mn-muted">Request sent</small>
          </div>
        ))}
      </RegionSection>
      <RegionSection title="Friends">
        <small className="mn-muted">
          Daily gift: {DAILY_GIFT_LIMIT_PER_FRIEND} per Friend per day (UTC), {giftsRemaining} remaining today.
        </small>
        {!loaded && <p className="mn-muted">Loading…</p>}
        {loaded && lists.friends.length === 0 && <p className="mn-muted">You have no Friends yet. Search for players above.</p>}
        {lists.friends.map((f) => {
          const done = giftedIds.includes(f.accountId)
          return (
            <div key={f.accountId} className="mn-row">
              <span>
                {f.username} · Level {f.level} · Pop {f.population.toLocaleString("en-US")}
                {f.lastActiveAt && <small className="mn-muted"> · Active {new Date(f.lastActiveAt).toLocaleDateString("en-US")}</small>}
              </span>
              <button className="mn-btn small primary" disabled={!f.cityId || !onVisit} onClick={() => f.cityId && void visit(f.cityId)}>
                Visit
              </button>
              <button className="mn-btn small" disabled={done} onClick={() => void gift(f.accountId, f.username)}>
                {done ? "Gifted today" : "Send gift"}
              </button>
              {confirmRemove === f.accountId ? (
                <>
                  <button
                    className="mn-btn small danger"
                    onClick={() => {
                      setConfirmRemove(null)
                      void run(api.removeFriend(f.accountId))
                    }}
                  >
                    Confirm remove
                  </button>
                  <button className="mn-btn small" onClick={() => setConfirmRemove(null)}>
                    Cancel
                  </button>
                </>
              ) : (
                <button className="mn-btn small danger" onClick={() => setConfirmRemove(f.accountId)}>
                  Remove
                </button>
              )}
            </div>
          )
        })}
      </RegionSection>
    </div>
  )
}
