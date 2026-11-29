"use client"
import { CURRENCY_LABELS } from "@/lib/game/config"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { api, type AttackActionView, type CityWarData, type CombatResultView, type WarMonsterView } from "@/lib/client/api"
import { ATTACK_ACTIONS, DISASTER_CARDS, repairCost, type DisasterEffect } from "@/lib/game/cityWars"
import { RegionSection } from "./region-panel"
import { cityWarStatus, itemName, phaseEErrorMessage } from "./phase-e-logic"

/** Refresh interval while a round is active (Req 6.5: 5 seconds or less). */
export const CITY_WAR_REFRESH_MS = 5000

export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const pad = (n: number) => String(n).padStart(2, "0")
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`
}

function costText(a: AttackActionView): string {
  const parts: string[] = []
  if (a.cost.simoleons) parts.push(`${a.cost.simoleons} Simoleons`)
  if (a.cost.cityCash) parts.push(`${a.cost.cityCash} ${CURRENCY_LABELS.cityCash}`)
  return parts.join(" + ") || "Free"
}

interface LogEntry {
  at: number
  text: string
}

/** City_Wars battle interface: matchmaking, scores, attacks, disaster cards, repair and Monster_Trouble (Req 6-9, 30.3). */
export default function CityWarsPanel() {
  const [war, setWar] = useState<CityWarData | null | undefined>(undefined)
  const [message, setMessage] = useState<string | null>(null)
  const [searching, setSearching] = useState(false)
  const [busy, setBusy] = useState(false)
  const [target, setTarget] = useState<string>("")
  const [monster, setMonster] = useState<WarMonsterView | null>(null)
  const [effects, setEffects] = useState<DisasterEffect[]>([])
  const [log, setLog] = useState<LogEntry[]>([])
  const [lastUsed, setLastUsed] = useState<Record<string, number>>({})
  const [skew, setSkew] = useState(0)
  const [now, setNow] = useState(() => Date.now())
  const [hitAt, setHitAt] = useState(0)
  const [, setCityTick] = useState(0)
  const keyRef = useRef<string | null>(null)

  const serverNow = now + skew
  const actions = useMemo(() => Object.values(ATTACK_ACTIONS).map((a) => ({ id: a.id, name: a.name, kind: a.kind, cost: { ...a.cost }, points: a.points, cooldownMs: a.cooldownMs })) as AttackActionView[], [])

  const load = useCallback(async () => {
    const r = await api.getCityWar()
    if (r.ok) {
      setWar(r.war)
      if (r.serverTime) setSkew(r.serverTime - Date.now())
      if (r.war) setSearching(false)
      setMessage(null)
    } else setMessage(phaseEErrorMessage(r))
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  // Clock tick for countdowns and cooldowns.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])

  // Poll while a round is live (preparation or attack) or while searching for a match.
  const polling = war?.active === true || war?.phase === "preparing" || searching
  useEffect(() => {
    if (!polling) return
    const t = setInterval(() => void load(), CITY_WAR_REFRESH_MS)
    return () => clearInterval(t)
  }, [polling, load])

  const note = (text: string) => setLog((l) => [{ at: serverNow, text }, ...l].slice(0, 10))

  const apply = (label: string, actionId: string | null, r: CombatResultView) => {
    if (!r.ok) {
      setMessage(phaseEErrorMessage(r))
      return
    }
    setMessage(null)
    if (actionId) setLastUsed((u) => ({ ...u, [actionId]: r.serverTime || serverNow }))
    if (r.effect) setEffects((e) => [...e.filter((x) => x.cardId !== r.effect!.cardId), r.effect!])
    if (r.monster) {
      setMonster(r.monster)
      setHitAt(Date.now())
    }
    note(`${label}${r.points ? ` (+${r.points})` : ""}`)
    setCityTick((n) => n + 1)
    void load()
  }

  const run = async (label: string, actionId: string | null, fn: () => Promise<CombatResultView>) => {
    if (busy) return
    setBusy(true)
    try {
      apply(label, actionId, await fn())
    } finally {
      setBusy(false)
    }
  }

  const join = async () => {
    setBusy(true)
    const r = await api.matchmakeCityWar()
    setBusy(false)
    if (!r.ok) return setMessage(phaseEErrorMessage(r))
    setMessage(null)
    if (r.war) {
      setWar(r.war)
      setSearching(false)
    } else setSearching(r.searching)
  }
  const cancel = async () => {
    setBusy(true)
    const r = await api.cancelCityWarMatchmaking()
    setBusy(false)
    if (!r.ok) return setMessage(phaseEErrorMessage(r))
    setSearching(false)
    setMessage(null)
  }

  const city = api.getCity()
  const rivals = war?.rivals ?? []
  const effectiveTarget = rivals.some((m) => m.accountId === target) ? target : (rivals[0]?.accountId ?? "")
  const opponent = war?.clubs.find((c) => c.clubId !== war.ownClubId)
  const own = war?.clubs.find((c) => c.clubId === war.ownClubId)
  const active = war?.active === true
  const damaged = Object.entries(city?.damagedBuildings ?? {}).filter(([, d]) => d > 0)
  const cards = Object.entries(city?.disasterCards ?? {}).filter(([id, n]) => n > 0 && id in DISASTER_CARDS)
  const liveEffects = effects.filter((e) => e.endsAt > serverNow)
  const cooldownLeft = (a: AttackActionView) => Math.max(0, (lastUsed[a.id] ?? 0) + a.cooldownMs - serverNow)

  return (
    <RegionSection title="City wars">
      {message && <p role="status">{message}</p>}
      {war === undefined && !message && <p className="mn-muted">Loading…</p>}

      {/* Matchmaking (Req 6.2, 6.3); hidden while a round is live */}
      {war !== undefined && war?.phase !== "preparing" && war?.phase !== "attack" && (
        <div className="mn-row">
          {searching ? (
            <>
              <span role="status">Searching…</span>
              <button className="mn-btn small" disabled={busy} onClick={() => void cancel()}>
                Cancel
              </button>
            </>
          ) : (
            <button className="mn-btn small" disabled={busy} onClick={() => void join()}>
              Find a match
            </button>
          )}
        </div>
      )}
      {war === null && !searching && <p className="mn-muted">Your Club has no City war round yet.</p>}

      {war && (
        <>
          <p>
            {cityWarStatus(war)}
            {opponent && <> · Opponent: {opponent.name}</>}
          </p>
          <p className="mn-muted">
            Starts {new Date(war.startsAt).toLocaleString()}
            {serverNow < war.startsAt && <> · begins in {formatCountdown(war.startsAt - serverNow)}</>}
            {war.phase === "preparing" && <> · attack begins in {formatCountdown(war.attackStartsAt - serverNow)}</>}
            {war.phase === "attack" && <> · ends in {formatCountdown(war.endsAt - serverNow)}</>}
          </p>
          <div className="mn-row">
            <span>{own?.name ?? "Your Club"}</span>
            <b>{war.ownScore}</b>
          </div>
          {opponent && (
            <div className="mn-row">
              <span>{opponent.name}</span>
              <b>{opponent.score}</b>
            </div>
          )}

          {active && (
            <>
              <h4 className="mn-card-title">Attack</h4>
              {rivals.length === 0 ? (
                <p className="mn-muted">No rival Cities yet.</p>
              ) : (
                <label>
                  Target City{" "}
                  <select value={effectiveTarget} onChange={(e) => setTarget(e.target.value)}>
                    {rivals.map((m) => (
                      <option key={m.accountId} value={m.accountId}>
                        {m.username}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {actions.map((a) => {
                const cd = cooldownLeft(a)
                const needsTarget = a.kind === "attack"
                return (
                  <div key={a.id} className="mn-row">
                    <span>
                      {a.name} · {costText(a)} · +{a.points}
                    </span>
                    <button
                      className="mn-btn small"
                      disabled={busy || cd > 0 || (needsTarget && !effectiveTarget)}
                      onClick={() => void run(a.name, a.id, () => (needsTarget ? api.performAttack(effectiveTarget, a.id) : api.performAttack(undefined, a.id)))}
                    >
                      {cd > 0 ? `Ready in ${formatCountdown(cd)}` : a.kind === "attack" ? "Attack" : "Defend"}
                    </button>
                  </div>
                )
              })}

              <h4 className="mn-card-title">Disaster cards</h4>
              {cards.length === 0 && <p className="mn-muted">You hold no Disaster cards.</p>}
              {cards.map(([id, n]) => (
                <div key={id} className="mn-row">
                  <span>
                    {DISASTER_CARDS[id].name} ×{n} · +{DISASTER_CARDS[id].points}
                  </span>
                  <button className="mn-btn small" disabled={busy || !effectiveTarget} onClick={() => void run(DISASTER_CARDS[id].name, null, () => api.playDisasterCard(id, effectiveTarget))}>
                    Play
                  </button>
                </div>
              ))}
              {liveEffects.map((e) => (
                <p key={e.cardId} className="mn-muted">
                  <span aria-hidden>⚠</span> {DISASTER_CARDS[e.cardId]?.name ?? e.cardId} active · {formatCountdown(e.endsAt - serverNow)} left
                </p>
              ))}

              {monster && (
                <>
                  <h4 className="mn-card-title">Monster</h4>
                  <div className={now - hitAt < 2000 ? "mn-monster mn-monster-hit" : "mn-monster"}>
                    <span aria-hidden>👹</span> {monster.status}
                  </div>
                  <progress max={monster.maxHealth} value={monster.health} aria-label="Monster health" />
                  <span> {monster.health}/{monster.maxHealth}</span>
                  {actions
                    .filter((a) => a.kind === "defence" && monster.health > 0)
                    .map((a) => (
                      <div key={a.id} className="mn-row">
                        <span>Hit with {a.name}</span>
                        <button className="mn-btn small" disabled={busy || cooldownLeft(a) > 0} onClick={() => void run(`${a.name} on monster`, a.id, () => api.attackMonster(a.id))}>
                          {cooldownLeft(a) > 0 ? `Ready in ${formatCountdown(cooldownLeft(a))}` : "Strike"}
                        </button>
                      </div>
                    ))}
                  {monster.contributions.map((c) => (
                    <div key={c.accountId} className="mn-row">
                      <span>{c.username}</span>
                      <b>{c.damage}</b>
                    </div>
                  ))}
                </>
              )}
            </>
          )}

          {damaged.length > 0 && (
            <>
              <h4 className="mn-card-title">Damaged buildings</h4>
              {damaged.map(([id, d]) => {
                const cost = repairCost(d)
                const b = city?.buildings.find((x) => x.id === id)
                return (
                  <div key={id} className="mn-row">
                    <span>
                      {b ? itemName(b.type) : id} · damage {d}
                    </span>
                    <button className="mn-btn small" disabled={busy || (city?.simoleons ?? 0) < cost} onClick={() => void run(`Repaired ${b ? itemName(b.type) : id}`, null, () => api.repairDamage(id))}>
                      Repair {cost}
                    </button>
                  </div>
                )
              })}
            </>
          )}

          {log.length > 0 && (
            <>
              <h4 className="mn-card-title">Recent actions</h4>
              {log.map((l, i) => (
                <div key={`${l.at}-${i}`} className="mn-row">
                  <span>{l.text}</span>
                </div>
              ))}
            </>
          )}

          <h4 className="mn-card-title">Your Club members</h4>
          {war.members.filter((m) => m.clubId === war.ownClubId).map((m) => (
            <div key={m.accountId} className="mn-row">
              <span>{m.username}</span>
              <b>{m.points}</b>
            </div>
          ))}
          {war.settled && (
            <>
              <h4 className="mn-card-title">Result: {cityWarStatus(war)}</h4>
              {war.members.map((m) => (
                <div key={m.accountId} className="mn-row">
                  <span>{m.username}</span>
                  <b>{m.points}</b>
                </div>
              ))}
            </>
          )}
          {war.rewards.length > 0 && (
            <p className="mn-muted">Rewards: {war.rewards.map((r) => `${r.simoleons} (${r.status})`).join(", ")}</p>
          )}
          <button className="mn-btn small" onClick={() => void load()}>
            Refresh
          </button>
        </>
      )}
    </RegionSection>
  )
}
