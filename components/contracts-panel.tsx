"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { CONTRACT_MESSAGES, contractMessageLabel } from "@/lib/game/contractMessages"
import { STORABLE_IDS } from "@/lib/game/config"
import type { CityState } from "@/lib/game/types"
import {
  api,
  defaultIdempotencyKey,
  type AccountSearchResult,
  type ApiClient,
  type ContractMutationResult,
  type ContractStatusView,
  type ContractView,
} from "@/lib/client/api"
import {
  CONTRACT_EXPIRY_OPTIONS,
  canAct,
  describeShortfall,
  describeSide,
  effectiveStatus,
  formatRemaining,
  ownAccountIdFromCity,
  rejectionMessage,
  splitContracts,
  validateProposal,
} from "./contracts-logic"

export interface ContractsPanelProps {
  city: CityState
  /** Called with the City returned by the Server after a successful Contract mutation. */
  onCity: (city: CityState) => void
  client?: Pick<ApiClient, "listContracts" | "createContract" | "acceptContract" | "declineContract" | "cancelContract" | "searchAccounts" | "listFriends">
}

type Tab = "incoming" | "outgoing" | "history"
type Action = "accept" | "decline" | "cancel"
const TRADABLE: readonly string[] = STORABLE_IDS
const label = (id: string) => id.replace(/_/g, " ")
const whole = (t: string) => (/^\d+$/.test(t.trim()) ? Number(t.trim()) : 0)

export default function ContractsPanel({ city, onCity, client = api }: ContractsPanelProps) {
  const ownId = ownAccountIdFromCity(city.id)
  const [tab, setTab] = useState<Tab>("incoming")
  const [contracts, setContracts] = useState<ContractView[]>([])
  const [names, setNames] = useState<Record<string, string>>({})
  const [loadError, setLoadError] = useState<string | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [confirm, setConfirm] = useState<{ id: string; action: Action } | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  // Create form
  const [query, setQuery] = useState("")
  const [matches, setMatches] = useState<AccountSearchResult[]>([])
  const [recipient, setRecipient] = useState<{ id: string; name: string } | null>(null)
  const [offItem, setOffItem] = useState("")
  const [offQty, setOffQty] = useState("")
  const [offCoins, setOffCoins] = useState("")
  const [reqItem, setReqItem] = useState("")
  const [reqQty, setReqQty] = useState("")
  const [reqCoins, setReqCoins] = useState("")
  const [expiryMs, setExpiryMs] = useState<number | null>(null)
  const [messageCode, setMessageCode] = useState("")
  const [showErrors, setShowErrors] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const load = useCallback(async () => {
    const r = await client.listContracts().catch(() => null)
    if (!r || !r.ok) {
      setLoadError("Contracts could not be loaded.")
      return null
    }
    setLoadError(null)
    setContracts(r.contracts)
    setNow(Date.now())
    return r.contracts
  }, [client])

  useEffect(() => {
    void load()
    void client.listFriends().then((r) => {
      if (r.ok) setNames((p) => ({ ...p, ...Object.fromEntries(r.friends.map((f) => [f.accountId, f.username])) }))
    }, () => {})
  }, [load, client])
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  useEffect(() => {
    if (query.trim().length < 2) return setMatches([])
    const h = setTimeout(() => {
      void client.searchAccounts(query.trim()).then((r) => setMatches(r.ok ? r.results.filter((a) => a.accountId !== ownId) : []), () => setMatches([]))
    }, 300)
    return () => clearTimeout(h)
  }, [query, client, ownId])

  const side = (item: string, qty: string, coins: string) => ({
    items: item && whole(qty) > 0 ? { [item]: whole(qty) } : {},
    simoleons: whole(coins),
  })
  const offered = side(offItem, offQty, offCoins)
  const requested = side(reqItem, reqQty, reqCoins)
  const check = validateProposal(
    { recipientAccountId: recipient?.id ?? "", offered, requested, expiryMs },
    { simoleons: city.simoleons, inventory: city.inventory as Record<string, number | undefined> },
  )
  const partyName = (c: ContractView, id: string) =>
    (id === c.proposerAccountId ? c.proposerUsername : c.recipientUsername) || nameOf(id)
  const nameOf = (id: string) => names[id] ?? recipient?.name ?? `Player ${id.slice(0, 6)}`
  const tabs = useMemo(() => splitContracts(contracts, ownId, now), [contracts, ownId, now])

  const submit = async () => {
    setShowErrors(true)
    setFormError(null)
    if (!check.ok || expiryMs === null || !recipient) return
    setBusy(true)
    const r = await client
      .createContract({ recipientAccountId: recipient.id, offered, requested, expiresAt: Date.now() + expiryMs, messageCode: messageCode || null }, defaultIdempotencyKey())
      .catch((): ContractMutationResult => ({ ok: false, error: "network_error" }))
    setBusy(false)
    if (!r.ok) return setFormError(rejectionMessage(r))
    onCity(r.city)
    setNames((p) => ({ ...p, [recipient.id]: recipient.name }))
    setContracts((p) => [r.contract, ...p.filter((c) => c.id !== r.contract.id)])
    setShowErrors(false)
    setOffItem(""); setOffQty(""); setOffCoins(""); setReqItem(""); setReqQty(""); setReqCoins("")
    setNotice("Contract created. Your offer is in escrow.")
    setTab("outgoing")
  }

  const act = async (c: ContractView, action: Action) => {
    setConfirm(null)
    setNotice(null)
    setBusy(true)
    const fn = { accept: client.acceptContract, decline: client.declineContract, cancel: client.cancelContract }[action]
    const r = await fn(c.id).catch((): ContractMutationResult => ({ ok: false, error: "network_error" }))
    if (r.ok) {
      onCity(r.city)
      setContracts((p) => p.map((x) => (x.id === c.id ? r.contract : x))) // settled Contracts move to History
      setNotice(`Contract ${r.contract.status}.`)
    } else {
      // Show the Contract's current status after a stale action (Req 3.10).
      const fresh = (await load())?.find((x) => x.id === c.id)
      const status = fresh ? effectiveStatus(fresh, Date.now()) : undefined
      setNotice(rejectionMessage(r, status && status !== "pending" ? status : undefined))
    }
    setBusy(false)
  }

  const renderRow = (c: ContractView, t: Tab) => {
    const status: ContractStatusView = effectiveStatus(c, now)
    const incoming = c.recipientAccountId === ownId
    const pending = confirm?.id === c.id
    const otherId = incoming ? c.proposerAccountId : c.recipientAccountId
    const otherLevel = incoming ? c.proposerLevel : c.recipientLevel
    const actions: Action[] = t === "incoming" ? ["accept", "decline"] : t === "outgoing" ? ["cancel"] : []
    return (
      <tr key={c.id} data-testid={`contract-${c.id}`}>
        <td>{incoming ? "From " : "To "}{partyName(c, otherId)} <small className="mn-muted">· Level {otherLevel}</small>{contractMessageLabel(c.messageCode) ? <div className="mn-muted"><small>“{contractMessageLabel(c.messageCode)}”</small></div> : null}</td>
        <td>{describeSide(c.offered)}</td>
        <td>{describeSide(c.requested)}</td>
        <td>
          {t === "history" ? status : <span>{formatRemaining(c.expiresAt, now)} left</span>}
          {t === "outgoing" ? <b data-testid="in-escrow"> In escrow</b> : null}
        </td>
        <td>
          {canAct(c, now) && t !== "history" && !pending
            ? actions.map((a) => (
                <button key={a} className="mn-panel-btn" disabled={busy} onClick={() => setConfirm({ id: c.id, action: a })}>
                  {a[0].toUpperCase() + a.slice(1)}
                </button>
              ))
            : null}
          {canAct(c, now) && pending && confirm ? (
            <span data-testid="confirm-step">
              {confirm.action[0].toUpperCase() + confirm.action.slice(1)} this contract?{" "}
              <button className="mn-btn primary" disabled={busy} onClick={() => void act(c, confirm.action)}>Confirm</button>{" "}
              <button className="mn-panel-btn" onClick={() => setConfirm(null)}>Back</button>
            </span>
          ) : null}
        </td>
      </tr>
    )
  }

  const rows = tabs[tab]
  return (
    <div className="mn-grid cols-2" data-testid="contracts-panel">
      <section className="mn-card" aria-label="Contracts">
        <h3 className="mn-card-title">Contracts</h3>
        <div role="tablist" className="mn-panel-toggles">
          {(["incoming", "outgoing", "history"] as const).map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} className={`mn-panel-btn${tab === t ? " active" : ""}`} onClick={() => { setTab(t); setConfirm(null) }}>
              {t[0].toUpperCase() + t.slice(1)} ({tabs[t].length})
            </button>
          ))}
        </div>
        {loadError ? <p className="mn-error" role="alert">{loadError} <button className="mn-panel-btn" onClick={() => void load()}>Retry</button></p> : null}
        {notice ? <p role="status" data-testid="contract-notice">{notice}</p> : null}
        <div className="mn-table-wrap">
          <table className="mn-table">
            <thead><tr><th>Player</th><th>Offered</th><th>Requested</th><th>{tab === "history" ? "Status" : "Time left"}</th><th /></tr></thead>
            <tbody>
              {rows.length === 0 ? <tr><td colSpan={5} className="mn-empty">No {tab} contracts</td></tr> : null}
              {rows.map((c) => renderRow(c, tab))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mn-card" aria-label="Create contract">
        <h3 className="mn-card-title">New contract</h3>
        <label className="mn-muted">Recipient{" "}
          <input value={recipient ? recipient.name : query} aria-label="Recipient" onChange={(e) => { setRecipient(null); setQuery(e.target.value) }} placeholder="Search by name" />
        </label>
        {!recipient && matches.length > 0 ? (
          <ul>{matches.map((m) => (
            <li key={m.accountId}><button className="mn-panel-btn" onClick={() => { setRecipient({ id: m.accountId, name: m.username }); setMatches([]) }}>{m.username} (Lv {m.level})</button></li>
          ))}</ul>
        ) : null}
        {showErrors && check.errors.recipient ? <p className="mn-error" role="alert">{check.errors.recipient}</p> : null}

        {([
          ["Offer", offItem, setOffItem, offQty, setOffQty, offCoins, setOffCoins, check.errors.offered],
          ["Request", reqItem, setReqItem, reqQty, setReqQty, reqCoins, setReqCoins, check.errors.requested],
        ] as const).map(([name, item, setItem, qty, setQty, coins, setCoins, err]) => (
          <fieldset key={name}>
            <legend>{name}</legend>
            <select value={item} onChange={(e) => setItem(e.target.value)} aria-label={`${name} item`}>
              <option value="">No item</option>
              {TRADABLE.map((id) => <option key={id} value={id}>{label(id)}</option>)}
            </select>{" "}
            <input inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} aria-label={`${name} quantity`} placeholder="Qty" />{" "}
            <input inputMode="numeric" value={coins} onChange={(e) => setCoins(e.target.value)} aria-label={`${name} simoleons`} placeholder="Simoleons" />
            {showErrors && err ? <p className="mn-error" role="alert">{err}</p> : null}
          </fieldset>
        ))}

        <label className="mn-muted">Expires in{" "}
          <select value={expiryMs ?? ""} onChange={(e) => setExpiryMs(e.target.value ? Number(e.target.value) : null)} aria-label="Expiry">
            <option value="">Choose…</option>
            {CONTRACT_EXPIRY_OPTIONS.map((o) => <option key={o.ms} value={o.ms}>{o.label}</option>)}
          </select>
        </label>
        <label className="mn-muted">Message{" "}
          <select value={messageCode} onChange={(e) => setMessageCode(e.target.value)} aria-label="Message">
            <option value="">No message</option>
            {CONTRACT_MESSAGES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
          </select>
        </label>
        {showErrors && check.errors.expiry ? <p className="mn-error" role="alert">{check.errors.expiry}</p> : null}

        {check.shortfalls.length > 0 ? (
          <ul className="mn-error" role="alert" data-testid="shortfall">
            {check.shortfalls.map((s) => <li key={s.id}>{describeShortfall(s)}</li>)}
          </ul>
        ) : null}
        <button className="mn-btn primary" disabled={busy || check.shortfalls.length > 0} onClick={() => void submit()}>Propose contract</button>
        {formError ? <p className="mn-error" role="alert" data-testid="contract-error">{formError}</p> : null}
      </section>
    </div>
  )
}
