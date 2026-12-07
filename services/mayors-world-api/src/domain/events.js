import { getDb, txn } from "../db.js"
import { assertMutable, requireAdmin, requireInstallation, requireMemberRef } from "../auth.js"
import {
  badRequest,
  conflict,
  newId,
  notFound,
  now,
} from "../util.js"
import { econInternals } from "./economy.js"
import { adjust as repAdjust } from "./reputation.js"
import { assertNotSanctioned } from "./sanctionState.js"

/**
 * Phase 6 — world events engine.
 *
 * Events are shared, deterministic, time-bounded conditions. Every
 * installation sees identical definitions because config is stored
 * server-side at creation; effects are clear-scope, bounded and REVERTED
 * at settlement. No event mutates local CityState — integration is via
 * the same service records Phases 2-5 already consume.
 *
 * Templates (deterministic defaults, overridable via config):
 *  - route_disruption   : disrupt matching routes for the window
 *                         (shipments hold/reroute via Phase 3 tick)
 *  - market_modifier    : feeBpsDelta + restrictedItems aggregate into
 *                         economyConfig for the window (recession =
 *                         positive delta, trade_boom = negative,
 *                         commodity_shortage = restricted items)
 *  - research_campaign  : cities contribute CC to a shared target;
 *                         met -> rewards + reputation, unmet -> refunds
 *  - festival           : open participation; participants earn a share
 *                         of the reward pool + small reputation delta
 *
 * Scheduler: tickEvents activates due events, reverts expired effects,
 * settles ended events, distributes rewards AT MOST ONCE (deterministic
 * idem keys + reward_grants UNIQUE). Restart-safe by construction.
 */

export const EVENT_TEMPLATES = {
  route_disruption: {
    label: "Shipping disruption",
    config: { routeIds: [], allActive: false, durationMs: 24 * 3600 * 1000 },
  },
  market_modifier: {
    label: "Market condition",
    config: { feeBpsDelta: 0, restrictedItems: [], durationMs: 24 * 3600 * 1000 },
  },
  research_campaign: {
    label: "Research campaign",
    config: { targetCc: 100_000, rewardPoolCc: 0, durationMs: 7 * 24 * 3600 * 1000 },
  },
  festival: {
    label: "Festival / celebration",
    config: { rewardPoolCc: 10_000, durationMs: 3 * 24 * 3600 * 1000 },
  },
}
export const EVENT_KINDS = Object.keys(EVENT_TEMPLATES)

const escrowsAccount = (eventId) => `escrow:events:${eventId}`

function eventView(r) {
  return {
    eventId: r.event_id, template: r.template, title: r.title, description: r.description,
    status: r.status, startsAt: r.starts_at, endsAt: r.ends_at,
    config: JSON.parse(r.config || "{}"), scope: JSON.parse(r.scope || "{}"),
    rewardPoolCc: r.reward_pool_cc, proposalId: r.proposal_id,
    createdAt: r.created_at, activatedAt: r.activated_at, settledAt: r.settled_at,
  }
}

function getEvent(db, id) {
  const r = db.prepare("SELECT * FROM world_events WHERE event_id = ?").get(id)
  if (!r) throw notFound("event not found")
  return r
}

export function listEvents(query = {}) {
  const db = getDb()
  const where = []
  const args = []
  if (query.status) { where.push("status = ?"); args.push(String(query.status)) }
  if (query.template) { where.push("template = ?"); args.push(String(query.template)) }
  const rows = db.prepare(`SELECT * FROM world_events ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY starts_at DESC LIMIT 200`).all(...args)
  const t = now()
  return {
    ok: true,
    events: rows.map((r) => ({ ...eventView(r), live: r.status === "active" && r.starts_at <= t && r.ends_at > t })),
    serverTime: t,
  }
}

export function eventDetail(eventId) {
  const db = getDb()
  const e = getEvent(db, eventId)
  const participants = db.prepare("SELECT city_id, contribution_cc, joined_at FROM event_participants WHERE event_id = ? ORDER BY contribution_cc DESC").all(eventId)
  const effects = db.prepare("SELECT kind, target, applied_at, reverted_at FROM event_effects WHERE event_id = ? ORDER BY seq").all(eventId)
  const rewards = db.prepare("SELECT city_id, kind, amount_cc, granted_at FROM reward_grants WHERE season_id = ?").all(eventId)
  return {
    ok: true,
    event: eventView(e),
    participants: participants.map((p) => ({ cityId: p.city_id, contributionCc: p.contribution_cc, joinedAt: p.joined_at })),
    effects: effects.map((x) => ({ kind: x.kind, target: JSON.parse(x.target || "{}"), appliedAt: x.applied_at, revertedAt: x.reverted_at })),
    rewards: rewards.map((r) => ({ cityId: r.city_id, kind: r.kind, amountCc: r.amount_cc, at: r.granted_at })),
    serverTime: now(),
  }
}

/** Admin creates an event directly (council proposals also land here). */
export function createEvent(req, body) {
  requireAdmin(req)
  const template = String(body.template ?? "")
  if (!EVENT_KINDS.includes(template)) throw badRequest(`template must be one of ${EVENT_KINDS.join("|")}`)
  const title = String(body.title ?? EVENT_TEMPLATES[template].label).trim().slice(0, 140)
  const startsAt = Number(body.startsAt)
  const endsAt = Number(body.endsAt)
  if (!Number.isInteger(startsAt) || !Number.isInteger(endsAt) || endsAt <= startsAt) throw badRequest("invalid window")
  if (endsAt - startsAt > 366 * 24 * 3600 * 1000) throw badRequest("event too long")
  const cfg = { ...EVENT_TEMPLATES[template].config, ...(body.config && typeof body.config === "object" ? body.config : {}) }
  const pool = Math.max(0, Number(body.rewardPoolCc ?? cfg.rewardPoolCc ?? 0))
  const t = now()
  const idemKey = String(body.idempotencyKey ?? `evt:${template}:${title}:${startsAt}`)
  const db = getDb()
  const id = newId("evt")
  return txn(db, () => {
    const dup = db.prepare("SELECT * FROM world_events WHERE idem_key = ?").get(idemKey)
    if (dup) return { ok: true, idempotent: true, event: eventView(dup) }
    db.prepare(
      `INSERT INTO world_events (event_id, template, title, description, status, starts_at, ends_at, config, scope, reward_pool_cc, created_by, idem_key, created_at)
       VALUES (?,?,?,?,'scheduled',?,?,?,?,?,?,?,?)`,
    ).run(id, template, title, String(body.description ?? "").slice(0, 2000), startsAt, endsAt,
      JSON.stringify(cfg).slice(0, 8000), JSON.stringify(body.scope ?? {}).slice(0, 2000), pool, "admin", idemKey, t)
    newsRow(db, "world_event", `World event scheduled: ${title}`, `${template} · ${new Date(startsAt).toISOString()} → ${new Date(endsAt).toISOString()}`, { seasonId: id })
    return { ok: true, event: eventView(getEvent(db, id)) }
  })
}

function newsRow(db, kind, title, body, ref = {}) {
  db.prepare("INSERT INTO world_news (kind, title, body, city_id, season_id, ref_type, ref_id, created_at) VALUES (?,?,?,?,?,?,?,?)")
    .run(kind, title, body ?? null, ref.cityId ?? null, ref.seasonId ?? null, ref.refType ?? null, ref.refId ?? null, now())
}

/** City joins an event (participation recorded; research/festival only). */
export function participate(req, eventId, body = {}) {
  const city = requireInstallation(req, { subredditId: body?.subredditId })
  assertMutable(city)
  assertNotSanctioned(city.city_id, "suspend_participation")
  const db = getDb()
  const t = now()
  return txn(db, () => {
    const e = getEvent(db, eventId)
    if (e.status !== "active" || t < e.starts_at || t > e.ends_at) throw conflict("event is not active", { status: e.status })
    const cfg = JSON.parse(e.config || "{}")
    const amount = Math.max(0, Number(body.amountCc ?? 0))
    if (e.template === "research_campaign" && amount <= 0) throw badRequest("research_campaign requires amountCc")
    if (e.template !== "research_campaign" && e.template !== "festival" && amount > 0) {
      throw badRequest("this event does not accept contributions")
    }
    const existing = db.prepare("SELECT contribution_cc FROM event_participants WHERE event_id = ? AND city_id = ?").get(eventId, city.city_id)
    if (existing && existing.contribution_cc > 0 && amount === 0) {
      return { ok: true, idempotent: true, contributionCc: existing.contribution_cc }
    }
    if (amount > 0) {
      // CC contributions escrow into escrow:events:<id> via audited ledger.
      econInternals.ensureBootstrap(db)
      econInternals.assertSpendAllowed(db, city.city_id, null, null, amount, new Date(t).toISOString().slice(0, 10))
      econInternals.debit(db, econInternals.cityAccount(city.city_id), amount)
      econInternals.credit(db, escrowsAccount(eventId), amount)
      econInternals.ledger(db, {
        idemKey: `event_contrib:${eventId}:${city.city_id}:${t}`,
        type: "event_contribution",
        from: econInternals.cityAccount(city.city_id),
        to: escrowsAccount(eventId),
        amount,
        refType: "event",
        refId: eventId,
        day: new Date(t).toISOString().slice(0, 10),
        detail: `contribution to ${e.title}`,
      })
      econInternals.recordSpend(db, city.city_id, null, new Date(t).toISOString().slice(0, 10), amount)
    }
    db.prepare(
      `INSERT INTO event_participants (event_id, city_id, contribution_cc, joined_at) VALUES (?,?,?,?)
       ON CONFLICT(event_id, city_id) DO UPDATE SET contribution_cc = contribution_cc + excluded.contribution_cc`,
    ).run(eventId, city.city_id, amount, t)
    return { ok: true, contributionCc: (existing?.contribution_cc ?? 0) + amount }
  })
}

// ---------------------------------------------------------------------------
// Effect application / reversion
// ---------------------------------------------------------------------------

function applyMarketModifier(db, e, t) {
  const cfg = JSON.parse(e.config || "{}")
  const delta = Number(cfg.feeBpsDelta ?? 0)
  const items = Array.isArray(cfg.restrictedItems) ? cfg.restrictedItems.map(String) : []
  // Record the effect, then recompute the aggregate config keys from ALL
  // active market_modifier events — deterministic and self-healing.
  const seq = (db.prepare("SELECT COALESCE(MAX(seq),0) AS s FROM event_effects WHERE event_id = ?").get(e.event_id).s) + 1
  db.prepare("INSERT INTO event_effects (event_id, seq, kind, target, applied_at) VALUES (?,?,?,?,?)")
    .run(e.event_id, seq, "market_modifier", JSON.stringify({ feeBpsDelta: delta, restrictedItems: items }), t)
  recomputeMarketModifiers(db, t)
}

/** Recompute aggregate event market modifiers from active events. */
function recomputeMarketModifiers(db, t) {
  const active = db
    .prepare("SELECT event_id, config FROM world_events WHERE template = 'market_modifier' AND status = 'active' AND starts_at <= ? AND ends_at > ?")
    .all(t, t)
  let feeDelta = 0
  const items = new Set()
  for (const r of active) {
    const cfg = JSON.parse(r.config || "{}")
    feeDelta += Number(cfg.feeBpsDelta ?? 0)
    for (const i of cfg.restrictedItems ?? []) items.add(String(i))
  }
  db.prepare("INSERT INTO config (key, value) VALUES ('event.fee_bps_delta', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(String(feeDelta))
  db.prepare("INSERT INTO config (key, value) VALUES ('event.restricted_items', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(JSON.stringify([...items]))
}

function applyRouteDisruption(db, e, t) {
  const cfg = JSON.parse(e.config || "{}")
  const reason = `event:${e.event_id}`
  let routes
  if (Array.isArray(cfg.routeIds) && cfg.routeIds.length) {
    const marks = cfg.routeIds.map(() => "?").join(",")
    routes = db.prepare(`SELECT route_id FROM routes WHERE status = 'active' AND route_id IN (${marks})`).all(...cfg.routeIds)
  } else if (cfg.allActive) {
    routes = db.prepare("SELECT route_id FROM routes WHERE status = 'active'").all()
  } else {
    routes = []
  }
  const upd = db.prepare("UPDATE routes SET status = 'disrupted', disruption_reason = ?, updated_at = ? WHERE route_id = ? AND status = 'active'")
  const seq = (db.prepare("SELECT COALESCE(MAX(seq),0) AS s FROM event_effects WHERE event_id = ?").get(e.event_id).s) + 1
  for (const r of routes) {
    upd.run(reason, t, r.route_id)
    db.prepare("INSERT INTO event_effects (event_id, seq, kind, target, applied_at) VALUES (?,?,?,?,?)")
      .run(e.event_id, seq, "route_disruption", JSON.stringify({ routeId: r.route_id }), t)
  }
  return routes.length
}

function revertEventEffects(db, e, t) {
  const cfg = JSON.parse(e.config || "{}")
  if (e.template === "route_disruption") {
    // Restore ONLY routes this event disrupted (disruption_reason match) —
    // routes disrupted by other causes are untouched.
    const reason = `event:${e.event_id}`
    const rows = db.prepare("SELECT target FROM event_effects WHERE event_id = ? AND kind = 'route_disruption' AND reverted_at IS NULL").all(e.event_id)
    const upd = db.prepare("UPDATE routes SET status = 'active', disruption_reason = NULL, updated_at = ? WHERE route_id = ? AND status = 'disrupted' AND disruption_reason = ?")
    for (const r of rows) {
      const target = JSON.parse(r.target)
      upd.run(t, target.routeId, reason)
      db.prepare("UPDATE event_effects SET reverted_at = ? WHERE event_id = ? AND kind = 'route_disruption' AND target = ?").run(t, e.event_id, r.target)
    }
  }
  if (e.template === "market_modifier") {
    recomputeMarketModifiers(db, t) // event no longer 'active' -> excluded
    db.prepare("UPDATE event_effects SET reverted_at = ? WHERE event_id = ? AND reverted_at IS NULL").run(t, e.event_id)
  }
  void cfg
}

// ---------------------------------------------------------------------------
// Settlement & rewards
// ---------------------------------------------------------------------------

function grantEventRewards(db, e, t) {
  const cfg = JSON.parse(e.config || "{}")
  const pool = e.reward_pool_cc
  const participants = db.prepare("SELECT city_id, contribution_cc FROM event_participants WHERE event_id = ?").all(e.event_id)
  if (!participants.length || pool <= 0) return { granted: 0 }
  const escrow = escrowsAccount(e.event_id)
  const totalContrib = participants.reduce((a, p) => a + p.contribution_cc, 0)
  const day = new Date(t).toISOString().slice(0, 10)
  let granted = 0
  // Equal split for festivals; pro-rata by contribution for campaigns.
  const proRata = e.template === "research_campaign" && totalContrib > 0
  let paid = 0
  participants.forEach((p, i) => {
    const share = proRata ? Math.floor((pool * p.contribution_cc) / totalContrib) : Math.floor(pool / participants.length)
    const isLast = i === participants.length - 1
    const amount = isLast ? pool - paid : share // remainder to last => exact conservation
    if (amount <= 0) return
    const idemKey = `event_reward:${e.event_id}:${p.city_id}`
    if (db.prepare("SELECT grant_id FROM reward_grants WHERE idem_key = ?").get(idemKey)) return
    if (econInternals.balance(db, escrow) < amount) return
    econInternals.debit(db, escrow, amount)
    econInternals.credit(db, econInternals.cityAccount(p.city_id), amount)
    econInternals.ledger(db, {
      idemKey, type: "event_reward", from: escrow, to: econInternals.cityAccount(p.city_id),
      amount, refType: "event", refId: e.event_id, day, detail: `${e.title} participation reward`,
    })
    db.prepare(
      `INSERT INTO reward_grants (grant_id, idem_key, season_id, city_id, kind, rank, amount_cc, reason, granted_at)
       VALUES (?,?,?,?, 'event', NULL, ?,?,?)`,
    ).run(newId("grt"), idemKey, e.event_id, p.city_id, amount, `${e.title} — participation`, t)
    repAdjust(db, p.city_id, e.template === "festival" ? 1 : 2, "event_completed", "event", e.event_id, null, t)
    granted++
    paid += amount
  })
  return { granted }
}

function settleResearchCampaign(db, e, t) {
  const cfg = JSON.parse(e.config || "{}")
  const target = Number(cfg.targetCc ?? 0)
  const raised = db.prepare("SELECT COALESCE(SUM(contribution_cc),0) AS s FROM event_participants WHERE event_id = ?").get(e.event_id).s
  const met = target <= 0 || raised >= target
  if (!met) {
    // Refund every contribution from escrow, once (ledger idem keys).
    const escrow = escrowsAccount(e.event_id)
    const day = new Date(t).toISOString().slice(0, 10)
    for (const p of db.prepare("SELECT city_id, contribution_cc FROM event_participants WHERE event_id = ? AND contribution_cc > 0").all(e.event_id)) {
      const idemKey = `event_refund:${e.event_id}:${p.city_id}`
      if (db.prepare("SELECT id FROM ledger WHERE idem_key = ?").get(idemKey)) continue
      econInternals.debit(db, escrow, p.contribution_cc)
      econInternals.credit(db, econInternals.cityAccount(p.city_id), p.contribution_cc)
      econInternals.ledger(db, {
        idemKey, type: "event_refund", from: escrow, to: econInternals.cityAccount(p.city_id),
        amount: p.contribution_cc, refType: "event", refId: e.event_id, day, detail: `${e.title} target missed — refund`,
      })
    }
    return { met: false, raised, refunded: true }
  }
  return { met: true, raised }
}

function settleEvent(db, e, t) {
  revertEventEffects(db, e, t)
  let extra = {}
  if (e.template === "research_campaign") extra = settleResearchCampaign(db, e, t)
  const g = grantEventRewards(db, e, t)
  // Leftover escrow (unpaid pool remainder or refunds already handled) returns
  // to reserve:unallocated — conservation.
  const escrow = escrowsAccount(e.event_id)
  const leftover = econInternals.balance(db, escrow)
  if (leftover > 0) {
    econInternals.debit(db, escrow, leftover)
    econInternals.credit(db, "reserve:unallocated", leftover)
    econInternals.ledger(db, {
      idemKey: `event_leftover:${e.event_id}`, type: "event_refund", from: escrow, to: "reserve:unallocated",
      amount: leftover, refType: "event", refId: e.event_id, day: new Date(t).toISOString().slice(0, 10), detail: "unallocated event pool returned",
    })
  }
  db.prepare("UPDATE world_events SET status = 'settled', settled_at = ? WHERE event_id = ?").run(t, e.event_id)
  newsRow(db, "world_event_settled", `${e.title} concluded`, `${e.template} · ${g.granted} reward(s) granted${extra.met === false ? " · target missed, contributions refunded" : ""}`, { seasonId: e.event_id })
  return { rewardsGranted: g.granted, ...extra }
}

/** Activate a scheduled event: escrow pool + apply start effects. */
export function activateEvent(eventId, t = now()) {
  const db = getDb()
  return txn(db, () => {
    const e = getEvent(db, eventId)
    if (e.status !== "scheduled") return { ok: true, idempotent: true }
    if (t < e.starts_at) throw conflict("event has not started", { startsAt: e.starts_at })
    econInternals.ensureBootstrap(db)
    if (e.reward_pool_cc > 0) {
      const reserve = econInternals.balance(db, "reserve:unallocated")
      if (reserve < e.reward_pool_cc) throw conflict("insufficient reserve for event pool", { needed: e.reward_pool_cc, available: reserve })
      econInternals.debit(db, "reserve:unallocated", e.reward_pool_cc)
      econInternals.credit(db, escrowsAccount(e.event_id), e.reward_pool_cc)
      econInternals.ledger(db, {
        idemKey: `event_reserve:${e.event_id}`, type: "reward_reserve", from: "reserve:unallocated",
        to: escrowsAccount(e.event_id), amount: e.reward_pool_cc, refType: "event", refId: e.event_id,
        day: new Date(t).toISOString().slice(0, 10), detail: `event pool for ${e.title}`,
      })
      db.prepare("UPDATE world_events SET escrow_account = ? WHERE event_id = ?").run(escrowsAccount(e.event_id), e.event_id)
    }
    // Mark active BEFORE applying effects: market_modifier aggregation and
    // any status-scoped lookups must see this event as live. All inside the
    // same transaction, so a failure rolls back cleanly.
    db.prepare("UPDATE world_events SET status = 'active', activated_at = ? WHERE event_id = ?").run(t, e.event_id)
    let affected = 0
    if (e.template === "route_disruption") affected = applyRouteDisruption(db, e, t)
    if (e.template === "market_modifier") applyMarketModifier(db, e, t)
    newsRow(db, "world_event_started", `${e.title} is now live`, `${e.template}${affected ? ` · ${affected} route(s) affected` : ""}`, { seasonId: e.event_id })
    return { ok: true, affected }
  })
}

export function settleEventNow(eventId, t = now()) {
  const db = getDb()
  const e = getEvent(db, eventId)
  if (["settled", "cancelled"].includes(e.status)) return { ok: true, idempotent: true }
  if (e.status === "scheduled") {
    if (t < e.starts_at) throw conflict("event has not started")
    activateEvent(eventId, t) // own transaction
  }
  const cur = getEvent(db, eventId)
  if (cur.status === "settled" || cur.status === "cancelled") return { ok: true, idempotent: true }
  if (t < cur.ends_at) throw conflict("event has not ended", { endsAt: cur.ends_at })
  return txn(db, () => ({ ok: true, ...settleEvent(db, getEvent(db, eventId), t) }))
}

/** Scheduler: activate due, settle ended. Idempotent across restarts. */
export function tickEvents(t = now()) {
  const db = getDb()
  const out = { activated: 0, settled: 0, errors: [] }
  for (const r of db.prepare("SELECT event_id FROM world_events WHERE status = 'scheduled' AND starts_at <= ?").all(t)) {
    try { activateEvent(r.event_id, t); out.activated++ } catch (e) { out.errors.push(`activate ${r.event_id}: ${e.message}`) }
  }
  for (const r of db.prepare("SELECT event_id FROM world_events WHERE status = 'active' AND ends_at <= ?").all(t)) {
    try { settleEventNow(r.event_id, t); out.settled++ } catch (e) { out.errors.push(`settle ${r.event_id}: ${e.message}`) }
  }
  return { ok: true, ...out }
}

/** Admin cancellation: revert effects, refund pool + contributions. */
export function cancelEvent(req, eventId) {
  requireAdmin(req)
  const db = getDb()
  const t = now()
  return txn(db, () => {
    const e = getEvent(db, eventId)
    if (["settled", "cancelled"].includes(e.status)) return { ok: true, idempotent: true }
    if (e.status === "active") revertEventEffects(db, e, t)
    // Refund contributions + remaining pool.
    const escrow = escrowsAccount(e.event_id)
    const day = new Date(t).toISOString().slice(0, 10)
    for (const p of db.prepare("SELECT city_id, contribution_cc FROM event_participants WHERE event_id = ? AND contribution_cc > 0").all(e.event_id)) {
      const idemKey = `event_cancel_refund:${e.event_id}:${p.city_id}`
      if (db.prepare("SELECT id FROM ledger WHERE idem_key = ?").get(idemKey)) continue
      econInternals.debit(db, escrow, p.contribution_cc)
      econInternals.credit(db, econInternals.cityAccount(p.city_id), p.contribution_cc)
      econInternals.ledger(db, { idemKey, type: "event_refund", from: escrow, to: econInternals.cityAccount(p.city_id), amount: p.contribution_cc, refType: "event", refId: e.event_id, day, detail: "event cancelled — refund" })
    }
    const leftover = econInternals.balance(db, escrow)
    if (leftover > 0) {
      econInternals.debit(db, escrow, leftover)
      econInternals.credit(db, "reserve:unallocated", leftover)
      econInternals.ledger(db, { idemKey: `event_cancel_pool:${e.event_id}`, type: "event_refund", from: escrow, to: "reserve:unallocated", amount: leftover, refType: "event", refId: e.event_id, day, detail: "cancelled event pool returned" })
    }
    db.prepare("UPDATE world_events SET status = 'cancelled', settled_at = ? WHERE event_id = ?").run(t, e.event_id)
    newsRow(db, "world_event_cancelled", `${e.title} cancelled`, null, { seasonId: e.event_id })
    return { ok: true, status: "cancelled" }
  })
}
