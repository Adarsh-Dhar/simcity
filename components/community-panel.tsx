"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { api } from "@/lib/client/api"
import { COMMUNITY_ROLES, type ActivityEntry, type CommunityMe, type CommunityRole } from "@/lib/shared/community"
import { RANK_LABEL, type ActivityLeaderRow, type ActivityProfile, type LeaderboardBoard } from "@/lib/shared/reputation"
import type { TreasuryView } from "@/lib/shared/treasury"
import { CURRENCY_LABELS, STORAGE_EXPANSION } from "@/lib/game/config"
import { storageCapacity, storageFree, storageUsed } from "@/lib/game/engine"

const fmt = (n: number) => Math.floor(n).toLocaleString()
const money = (n: number) => `${fmt(n)} ${CURRENCY_LABELS.simoleons}`
const ROLE_LABEL: Record<CommunityRole, string> = {
  builder: "Builder",
  planner: "Planner",
  entrepreneur: "Entrepreneur",
  engineer: "Engineer",
}

const BOARD_LABEL: Record<LeaderboardBoard, string> = { "30d": "30 days", week: "This week", all: "All time", newcomers: "Newcomers" }
const BOARDS: LeaderboardBoard[] = ["30d", "week", "all", "newcomers"]

function timeLabel(at: number): string {
  return new Date(at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })
}

/** Community City panel: wallet, daily work orders, role, activity feed and contribution leaderboard. */
export default function CommunityPanel() {
  const [me, setMe] = useState<CommunityMe | null>(null)
  const [activity, setActivity] = useState<ActivityEntry[]>([])
  const [profile, setProfile] = useState<ActivityProfile | null>(null)
  const [treasury, setTreasury] = useState<TreasuryView | null>(null)
  const [board, setBoard] = useState<LeaderboardBoard>("30d")
  const [rows, setRows] = useState<ActivityLeaderRow[]>([])
  const [loading, setLoading] = useState(true)
  const [busyRole, setBusyRole] = useState<CommunityRole | null>(null)
  const [busyStorage, setBusyStorage] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const boardRef = useRef<LeaderboardBoard>("30d")

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true)
    const [m, f, a, b, t] = await Promise.all([
      api.communityMe(),
      api.communityFeed(50),
      api.communityActivity(),
      api.communityLeaderboard(boardRef.current, 20),
      api.communityTreasury(),
    ])
    if (m.ok) setMe(m.me)
    if (f.ok) setActivity(f.activity)
    if (a.ok) setProfile(a.profile)
    if (b.ok) setRows(b.rows)
    if (t.ok) setTreasury(t.treasury)
    if (!m.ok || !f.ok || !a.ok || !b.ok || !t.ok) setMessage("Could not load community data.")
    else setMessage(null)
    setLoading(false)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  // Keep the feed reasonably fresh while the screen is open; silent refresh avoids flicker.
  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") void load(true)
    }, 15000)
    return () => window.clearInterval(id)
  }, [load])

  const chooseBoard = async (next: LeaderboardBoard) => {
    boardRef.current = next
    setBoard(next)
    const r = await api.communityLeaderboard(next, 20)
    if (r.ok && boardRef.current === next) setRows(r.rows)
  }

  const chooseRole = async (role: CommunityRole) => {
    if (!me || me.role === role || busyRole) return
    setBusyRole(role)
    const r = await api.setCommunityRole(role)
    setBusyRole(null)
    if (r.ok) {
      setMe(r.me)
      setMessage(`Role set to ${ROLE_LABEL[role]}.`)
    } else {
      setMessage(r.message ?? "Could not update your role.")
    }
  }

  const expandStorage = async () => {
    if (busyStorage) return
    setBusyStorage(true)
    const r = await api.expandCommunityStorage()
    setBusyStorage(false)
    if (r.ok) {
      setMessage(`Warehouse grew by ${STORAGE_EXPANSION.amountPerUse} storage.`)
      void load(true)
    } else {
      setMessage(r.message ?? "Could not expand storage.")
    }
  }

  const city = api.getCity()
  const storage = city
    ? { used: storageUsed(city.inventory), capacity: storageCapacity(city), free: storageFree(city), expansions: city.storageExpansionsUsed ?? 0 }
    : null

  return (
    <div className="mn-grid cols-2">
      <section className="mn-card" aria-label="Community wallet" data-testid="community-wallet">
        <h3 className="mn-card-title">Community wallet</h3>
        {loading && !me ? <p className="mn-muted">Loading…</p> : null}
        {me ? (
          <div className="mn-stat-list">
            <div><span>Daily allowance left</span><b data-testid="community-allowance">{money(me.allowance.remaining)} / {money(me.allowance.limit + me.allowance.carry)}</b></div>
            {me.allowance.carry > 0 ? <div><span>Rolled over from yesterday</span><b>{money(me.allowance.carry)}</b></div> : null}
            <div><span>Wallet</span><b>{money(me.wallet)}</b></div>
            <div><span>Work orders</span><b>{me.workOrdersLeft} / {me.workOrdersPerDay} left today</b></div>
            <div><span>Buildings placed</span><b>{fmt(me.stats.built)}</b></div>
            <div><span>Total spent</span><b>{money(me.stats.spent)}</b></div>
            <div><span>Rank</span><b data-testid="community-rank">{RANK_LABEL[me.rank]}</b></div>
            <div><span>Role</span><b>{ROLE_LABEL[me.role]}</b></div>
            {me.isModerator ? <div><span>Access</span><b>Moderator</b></div> : null}
          </div>
        ) : null}
        <p className="mn-muted">Building is paid from the community treasury, up to your daily allowance. Allowances and work orders reset at 00:00 UTC; up to two days of unused allowance roll over.</p>
        <button className="mn-btn small" onClick={() => void load()} disabled={loading}>
          Refresh
        </button>
        {message ? <p role="status" className="mn-muted">{message}</p> : null}
      </section>

      <section className="mn-card" aria-label="Community treasury" data-testid="community-treasury">
        <h3 className="mn-card-title">Community treasury</h3>
        {!treasury ? <p className="mn-muted">Loading…</p> : null}
        {treasury ? (
          <>
            <div className="mn-stat-list">
              <div><span>Treasury</span><b>{money(treasury.treasury)}</b></div>
              <div><span>Spendable today ({treasury.spendRatePct}% over {treasury.periodDays} days)</span><b>{money(treasury.dailyBudget)}</b></div>
              <div><span>Spent today</span><b>{money(treasury.spentToday)}</b></div>
              <div><span>Remaining today</span><b>{money(treasury.remainingBudget)}</b></div>
              <div><span>Distributed to members</span><b>{money(treasury.allocated)}</b></div>
              <div><span>Roster / late joiners</span><b>{money(treasury.rosterAllocated)} / {money(treasury.lateAllocated)}</b></div>
              <div><span>Late-joiner reserve left</span><b>{money(treasury.lateRemaining)}</b></div>
              <div><span>Unallocated remainder</span><b>{money(treasury.unallocated)}</b></div>
              <div><span>Protected reserve</span><b>{money(treasury.reserveFloor)}</b></div>
            </div>
            <h4 className="mn-card-title">Daily allowance by rank</h4>
            {treasury.byRank.some((row) => row.count > 0) ? (
              treasury.byRank.filter((row) => row.count > 0).map((row) => (
                <div className="mn-panel-row" key={row.rank}>
                  <span className="mn-panel-name">{RANK_LABEL[row.rank]} <small className="mn-muted">{row.count} members</small></span>
                  <b>{row.perMember === row.perMemberMax ? money(row.perMember) : `${fmt(row.perMember)}–${fmt(row.perMemberMax)} ${CURRENCY_LABELS.simoleons}`}</b>
                </div>
              ))
            ) : (
              <p className="mn-muted">No active members in today's allocation yet.</p>
            )}
            <p className="mn-muted">Limits are fixed at 00:00 UTC from the treasury and the ranks of active members. Rollover spend still counts toward today's community budget.</p>
          </>
        ) : null}
      </section>

      <section className="mn-card" aria-label="Community warehouse" data-testid="community-warehouse">
        <h3 className="mn-card-title">Community warehouse</h3>
        {!storage ? <p className="mn-muted">Loading…</p> : null}
        {storage ? (
          <div className="mn-stat-list">
            <div><span>Storage used</span><b>{fmt(storage.used)} / {fmt(storage.capacity)}</b></div>
            <div><span>Free space</span><b>{fmt(storage.free)}</b></div>
            <div><span>Expansions used</span><b>{fmt(storage.expansions)} / {fmt(STORAGE_EXPANSION.maxUses)}</b></div>
          </div>
        ) : null}
        <p className="mn-muted">Every member shares this warehouse: factory output, crafted goods and delivered materials all land here.</p>
        {me?.isModerator ? (
          <button className="mn-btn small" onClick={() => void expandStorage()} disabled={busyStorage || !storage || storage.expansions >= STORAGE_EXPANSION.maxUses}>
            Expand storage (+{fmt(STORAGE_EXPANSION.amountPerUse)})
          </button>
        ) : null}
      </section>

      <section className="mn-card" aria-label="Community role" data-testid="community-role">
        <h3 className="mn-card-title">Choose a role</h3>
        <p className="mn-muted">Roles are specialisations, not permissions.</p>
        <div className="mn-row" style={{ flexWrap: "wrap" }}>
          {COMMUNITY_ROLES.map((role) => (
            <button
              key={role}
              className={`mn-btn small ${me?.role === role ? "primary" : ""}`}
              disabled={!me || me.role === role || busyRole !== null}
              onClick={() => void chooseRole(role)}
              data-testid={`community-role-${role}`}
            >
              {ROLE_LABEL[role]}
            </button>
          ))}
        </div>
        {me?.isModerator ? <p className="mn-muted">Moderators can also expand the city and moderate shared buildings.</p> : null}
      </section>

      <section className="mn-card" aria-label="Community activity" data-testid="community-activity">
        <h3 className="mn-card-title">Recent activity</h3>
        {activity.length === 0 ? <p className="mn-muted">No community actions yet.</p> : null}
        {activity.slice(0, 30).map((entry) => (
          <div className="mn-panel-row" key={entry.id}>
            <div>
              <b>{entry.username}</b>
              <small className="mn-muted"> {entry.summary} · {entry.kind.replace(/_/g, " ")} · {timeLabel(entry.at)}</small>
            </div>
            {entry.cost ? <b>{money(entry.cost)}</b> : null}
          </div>
        ))}
      </section>

      <section className="mn-card" aria-label="Rank progress" data-testid="community-progress">
        <h3 className="mn-card-title">Your activity</h3>
        {!profile ? <p className="mn-muted">Loading…</p> : null}
        {profile ? (
          <>
            <div className="mn-stat-list">
              <div><span>Rank</span><b>{RANK_LABEL[profile.rank]}</b></div>
              <div><span>Points (30 days)</span><b>{fmt(profile.points30)}</b></div>
              <div><span>Verified / rejected</span><b>{profile.verified} / {profile.rejected}</b></div>
              <div><span>Waiting for check</span><b>{profile.pending}</b></div>
              <div><span>Can vote</span><b>{profile.votingEligible ? "Yes" : "Not yet"}</b></div>
            </div>
            {profile.frozen ? <p className="mn-muted">A moderator has frozen your rank.</p> : null}
            {profile.nextRank ? (
              <>
                <h4 className="mn-card-title">Next: {RANK_LABEL[profile.nextRank]}</h4>
                {profile.progress.map((item) => (
                  <div className="mn-panel-row" key={item.label}>
                    <span className="mn-panel-name">{item.met ? "✓" : "•"} {item.label}</span>
                    <b>{item.have} / {item.need}</b>
                  </div>
                ))}
                {profile.needsAppointment ? <p className="mn-muted">Stewards are appointed by moderators once these are met.</p> : null}
              </>
            ) : (
              <p className="mn-muted">You have reached the highest rank.</p>
            )}
            <p className="mn-muted">A building counts after it is still standing and working 24 hours later. Roads don't count.</p>
          </>
        ) : null}
      </section>

      <section className="mn-card" aria-label="Community leaderboard" data-testid="community-leaderboard">
        <h3 className="mn-card-title">Top contributors</h3>
        <div className="mn-row" style={{ flexWrap: "wrap" }}>
          {BOARDS.map((b) => (
            <button key={b} className={`mn-btn small ${board === b ? "primary" : ""}`} aria-pressed={board === b} onClick={() => void chooseBoard(b)}>
              {BOARD_LABEL[b]}
            </button>
          ))}
        </div>
        {rows.length === 0 ? <p className="mn-muted">No verified activity yet.</p> : null}
        {rows.map((row, i) => (
          <div className="mn-panel-row" key={row.playerId}>
            <span className="mn-panel-name">#{i + 1} {row.username} <small className="mn-muted">{RANK_LABEL[row.rank]}</small></span>
            <b>{fmt(row.score)}</b>
          </div>
        ))}
      </section>
    </div>
  )
}
