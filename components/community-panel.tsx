"use client"

import { useCallback, useEffect, useState } from "react"
import { api } from "@/lib/client/api"
import { COMMUNITY_ROLES, type ActivityEntry, type CommunityMe, type CommunityRole } from "@/lib/shared/community"

const fmt = (n: number) => Math.floor(n).toLocaleString()
const ROLE_LABEL: Record<CommunityRole, string> = {
  builder: "Builder",
  planner: "Planner",
  entrepreneur: "Entrepreneur",
  engineer: "Engineer",
}

type LeaderboardEntry = { playerId: string; username: string; spent: number }

function timeLabel(at: number): string {
  return new Date(at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })
}

/** Community City panel: wallet, daily work orders, role, activity feed and contribution leaderboard. */
export default function CommunityPanel() {
  const [me, setMe] = useState<CommunityMe | null>(null)
  const [activity, setActivity] = useState<ActivityEntry[]>([])
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [busyRole, setBusyRole] = useState<CommunityRole | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true)
    const [m, f] = await Promise.all([api.communityMe(), api.communityFeed(50)])
    if (m.ok) setMe(m.me)
    if (f.ok) {
      setActivity(f.activity)
      setLeaderboard(f.leaderboard)
    }
    if (!m.ok || !f.ok) setMessage("Could not load community data.")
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

  return (
    <div className="mn-grid cols-2">
      <section className="mn-card" aria-label="Community wallet" data-testid="community-wallet">
        <h3 className="mn-card-title">Community wallet</h3>
        {loading && !me ? <p className="mn-muted">Loading…</p> : null}
        {me ? (
          <div className="mn-stat-list">
            <div><span>Wallet</span><b>${fmt(me.wallet)}</b></div>
            <div><span>Work orders</span><b>{me.workOrdersLeft} / {me.workOrdersPerDay} left today</b></div>
            <div><span>Buildings placed</span><b>{fmt(me.stats.built)}</b></div>
            <div><span>Total spent</span><b>${fmt(me.stats.spent)}</b></div>
            <div><span>Role</span><b>{ROLE_LABEL[me.role]}</b></div>
            {me.isModerator ? <div><span>Access</span><b>Moderator</b></div> : null}
          </div>
        ) : null}
        <p className="mn-muted">Building spends from your wallet, not the city treasury. Work orders reset at 00:00 UTC.</p>
        <button className="mn-btn small" onClick={() => void load()} disabled={loading}>
          Refresh
        </button>
        {message ? <p role="status" className="mn-muted">{message}</p> : null}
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
            {entry.cost ? <b>${fmt(entry.cost)}</b> : null}
          </div>
        ))}
      </section>

      <section className="mn-card" aria-label="Community leaderboard" data-testid="community-leaderboard">
        <h3 className="mn-card-title">Top contributors</h3>
        {leaderboard.length === 0 ? <p className="mn-muted">No contributions yet.</p> : null}
        {leaderboard.map((row, i) => (
          <div className="mn-panel-row" key={row.playerId}>
            <span className="mn-panel-name">#{i + 1} {row.username}</span>
            <b>${fmt(row.spent)}</b>
          </div>
        ))}
      </section>
    </div>
  )
}
