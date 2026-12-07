import { getDb, txn } from "../db.js"
import { requireAdmin, requireInstallation, requireMemberRef } from "../auth.js"
import {
  badRequest,
  conflict,
  HttpError,
  newId,
  notFound,
  now,
} from "../util.js"
import { SANCTION_KINDS } from "./sanctionState.js"

/**
 * Phase 6 — disputes, arbitration & sanctions.
 *
 * Flow: open -> evidence/response -> neutral review (COI-checked) ->
 * decision -> appeal -> closure.
 *  - public_summary is the privacy-safe projection; evidence stays
 *    confidential to parties + reviewer.
 *  - Reviewers are admin-appointed and cannot be a party to the dispute.
 *  - Sanctions are proportionate (bounded duration), reason-coded,
 *    appealable, and audited. They restrict GLOBAL participation only —
 *    never local assets or local currencies.
 */

const DISPUTE_KINDS = [
  "marketplace_order", "delivery", "treaty_violation", "route_funding",
  "project_contribution", "governance", "election", "other",
]
const RESPOND_WINDOW_MS = 7 * 24 * 3600 * 1000
const MAX_SANCTION_MS = 90 * 24 * 3600 * 1000

function disputeView(r, t = now()) {
  return {
    disputeId: r.dispute_id, kind: r.kind, openedByCity: r.opened_by_city,
    againstCity: r.against_city, refType: r.ref_type, refId: r.ref_id,
    summary: r.summary, publicSummary: r.public_summary, status: r.status,
    decision: r.decision, reviewer: r.reviewer,
    createdAt: r.created_at, updatedAt: r.updated_at, decidedAt: r.decided_at, closedAt: r.closed_at,
  }
}

function getDispute(db, id) {
  const r = db.prepare("SELECT * FROM disputes WHERE dispute_id = ?").get(id)
  if (!r) throw notFound("dispute not found")
  return r
}

function event(db, disputeId, actorCity, actorRole, kind, body, evidence, t) {
  db.prepare("INSERT INTO dispute_events (dispute_id, actor_city, actor_role, kind, body, evidence, created_at) VALUES (?,?,?,?,?,?,?)")
    .run(disputeId, actorCity ?? null, actorRole ?? null, kind, String(body ?? "").slice(0, 4000), evidence ? JSON.stringify(evidence).slice(0, 8000) : null, t)
}

export function openDispute(req, body) {
  const city = requireInstallation(req, { subredditId: body?.subredditId })
  const db = getDb()
  const kind = String(body.kind ?? "")
  if (!DISPUTE_KINDS.includes(kind)) throw badRequest(`kind must be one of ${DISPUTE_KINDS.join("|")}`)
  const summary = String(body.summary ?? "").trim()
  if (!summary) throw badRequest("summary required")
  const against = body.againstCityId ? String(body.againstCityId) : null
  if (against === city.city_id) throw badRequest("cannot dispute own city")
  if (against) {
    const other = db.prepare("SELECT city_id FROM cities WHERE city_id = ?").get(against)
    if (!other) throw notFound("counterparty city not found")
  }
  const idemKey = String(body.idempotencyKey ?? `disp:${city.city_id}:${kind}:${now()}`)
  const t = now()
  const memberRefValue = typeof body.memberRef === "string" ? requireMemberRef(body.memberRef, city.city_id).memberRef : null
  const id = newId("dsp")
  return txn(db, () => {
    const dup = db.prepare("SELECT * FROM disputes WHERE idem_key = ?").get(idemKey)
    if (dup) return { ok: true, idempotent: true, dispute: disputeView(dup, t) }
    db.prepare(
      `INSERT INTO disputes (dispute_id, kind, opened_by_city, against_city, ref_type, ref_id, summary, public_summary, status, idem_key, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,'open',?,?,?)`,
    ).run(id, kind, city.city_id, against, body.refType ? String(body.refType).slice(0, 40) : null, body.refId ? String(body.refId).slice(0, 80) : null,
      summary.slice(0, 4000), String(body.publicSummary ?? "").slice(0, 1000) || null, idemKey, t, t)
    event(db, id, city.city_id, "party", "opened", summary, body.evidence ?? null, t)
    void memberRefValue
    return { ok: true, dispute: disputeView(getDispute(db, id), t) }
  })
}

export function listDisputes(req, query = {}) {
  const city = requireInstallation(req, { subredditId: query.subredditId })
  const db = getDb()
  const where = ["(opened_by_city = ? OR against_city = ?)"]
  const args = [city.city_id, city.city_id]
  if (query.status) { where.push("status = ?"); args.push(String(query.status)) }
  const rows = db.prepare(`SELECT * FROM disputes WHERE ${where.join(" AND ")} ORDER BY created_at DESC LIMIT 200`).all(...args)
  return { ok: true, disputes: rows.map((r) => disputeView(r)), serverTime: now() }
}

export function disputeDetail(req, disputeId, query = {}) {
  const city = requireInstallation(req, { subredditId: query.subredditId, cityId: query.cityId })
  const db = getDb()
  const d = getDispute(db, disputeId)
  const isParty = d.opened_by_city === city.city_id || d.against_city === city.city_id
  if (!isParty) throw new HttpError(403, "forbidden", "not a party to this dispute")
  const events = db.prepare("SELECT * FROM dispute_events WHERE dispute_id = ? ORDER BY created_at").all(disputeId)
  return {
    ok: true,
    dispute: disputeView(d),
    events: events.map((e) => ({
      actorCity: e.actor_city, actorRole: e.actor_role, kind: e.kind, body: e.body,
      // Evidence visible to parties + reviewer only — still returned here
      // because this endpoint is party-scoped.
      evidence: e.evidence ? JSON.parse(e.evidence) : null, at: e.created_at,
    })),
    serverTime: now(),
  }
}

export function publicDispute(disputeId) {
  const db = getDb()
  const d = getDispute(db, disputeId)
  // Privacy-safe: no evidence, no full summary unless public_summary set.
  return {
    ok: true,
    dispute: {
      disputeId: d.dispute_id, kind: d.kind, status: d.status,
      publicSummary: d.public_summary ?? "(details restricted)",
      createdAt: d.created_at, decidedAt: d.decided_at,
    },
    serverTime: now(),
  }
}

/** Counterparty response / evidence within the response window. */
export function respondDispute(req, disputeId, body) {
  const city = requireInstallation(req, { subredditId: body?.subredditId })
  const db = getDb()
  const t = now()
  return txn(db, () => {
    const d = getDispute(db, disputeId)
    if (d.against_city !== city.city_id) throw new HttpError(403, "forbidden", "only the respondent may respond")
    if (!["open", "responded"].includes(d.status)) throw conflict("dispute not accepting responses", { status: d.status })
    if (t > d.created_at + RESPOND_WINDOW_MS && d.status === "open") throw conflict("response window expired")
    event(db, disputeId, city.city_id, "party", "response", String(body.body ?? ""), body.evidence ?? null, t)
    db.prepare("UPDATE disputes SET status = 'responded', updated_at = ? WHERE dispute_id = ?").run(t, disputeId)
    return { ok: true, status: "responded" }
  })
}

/** Admin assigns a neutral reviewer (COI: reviewer != either party). */
export function assignReviewer(req, disputeId, body) {
  requireAdmin(req)
  const db = getDb()
  const reviewer = String(body.reviewer ?? "").trim()
  if (!reviewer) throw badRequest("reviewer required")
  const t = now()
  return txn(db, () => {
    const d = getDispute(db, disputeId)
    if (!["open", "responded"].includes(d.status)) throw conflict("dispute not reviewable", { status: d.status })
    if (reviewer === d.opened_by_city || reviewer === d.against_city) {
      throw conflict("reviewer conflict of interest: cannot arbitrate own dispute")
    }
    db.prepare("UPDATE disputes SET status = 'under_review', reviewer = ?, updated_at = ? WHERE dispute_id = ?").run(reviewer, t, disputeId)
    event(db, disputeId, reviewer, "reviewer", "assigned", null, null, t)
    return { ok: true, status: "under_review", reviewer }
  })
}

/** Reviewer decision: upholds | dismisses | sanctions (with sanction spec). */
export function decideDispute(req, disputeId, body) {
  requireAdmin(req)
  const db = getDb()
  const t = now()
  const outcome = String(body.outcome ?? "")
  if (!["upholds", "dismisses", "sanctions"].includes(outcome)) throw badRequest("outcome must be upholds|dismisses|sanctions")
  return txn(db, () => {
    const d = getDispute(db, disputeId)
    if (d.status !== "under_review") throw conflict("dispute not under review", { status: d.status })
    const targetCity = outcome === "dismisses" ? d.opened_by_city : (d.against_city ?? d.opened_by_city)
    if (outcome === "sanctions") {
      const spec = body.sanction ?? {}
      const kind = String(spec.kind ?? "suspend_participation")
      if (!SANCTION_KINDS.includes(kind)) throw badRequest(`sanction kind must be one of ${SANCTION_KINDS.join("|")}`)
      const durationMs = Math.min(MAX_SANCTION_MS, Math.max(3600_000, Number(spec.durationMs ?? 7 * 24 * 3600 * 1000)))
      const reasonCode = String(spec.reasonCode ?? "dispute").slice(0, 60)
      db.prepare(
        `INSERT INTO sanctions (sanction_id, city_id, dispute_id, kind, reason_code, detail, starts_at, ends_at, status, created_by, created_at)
         VALUES (?,?,?,?,?,?,?,?, 'active', ?,?)`,
      ).run(newId("snc"), targetCity, disputeId, kind, reasonCode, String(spec.detail ?? "").slice(0, 500), t, t + durationMs, "reviewer:" + (d.reviewer ?? "admin"), t)
      event(db, disputeId, d.reviewer ?? "admin", "reviewer", "sanction_imposed", JSON.stringify({ city: targetCity, kind, reasonCode, durationMs }), null, t)
    }
    db.prepare("UPDATE disputes SET status = 'decided', decision = ?, public_summary = COALESCE(?, public_summary), updated_at = ?, decided_at = ? WHERE dispute_id = ?")
      .run(outcome, body.publicSummary ? String(body.publicSummary).slice(0, 1000) : null, t, t, disputeId)
    event(db, disputeId, d.reviewer ?? "admin", "reviewer", "decision", outcome, null, t)
    return { ok: true, status: "decided", outcome, sanctionedCity: outcome === "sanctions" ? targetCity : null }
  })
}

/** Either party may appeal a decision once. */
export function appealDispute(req, disputeId, body) {
  const city = requireInstallation(req, { subredditId: body?.subredditId })
  const db = getDb()
  const t = now()
  return txn(db, () => {
    const d = getDispute(db, disputeId)
    if (!["decided"].includes(d.status)) throw conflict("only decided disputes can be appealed", { status: d.status })
    if (d.opened_by_city !== city.city_id && d.against_city !== city.city_id) {
      throw new HttpError(403, "forbidden", "not a party")
    }
    const priorAppeal = db.prepare("SELECT COUNT(*) AS n FROM dispute_events WHERE dispute_id = ? AND kind = 'appeal'").get(disputeId).n
    if (priorAppeal > 0) throw conflict("appeal already filed")
    event(db, disputeId, city.city_id, "party", "appeal", String(body.body ?? "").slice(0, 2000), null, t)
    db.prepare("UPDATE disputes SET status = 'appealed', updated_at = ? WHERE dispute_id = ?").run(t, disputeId)
    return { ok: true, status: "appealed" }
  })
}

/** Admin closes an appealed/decided dispute. */
export function closeDispute(req, disputeId) {
  requireAdmin(req)
  const db = getDb()
  const t = now()
  return txn(db, () => {
    const d = getDispute(db, disputeId)
    if (!["decided", "appealed"].includes(d.status)) throw conflict("dispute not closable", { status: d.status })
    db.prepare("UPDATE disputes SET status = 'closed', closed_at = ?, updated_at = ? WHERE dispute_id = ?").run(t, t, disputeId)
    event(db, disputeId, "admin", "admin", "closed", null, null, t)
    return { ok: true, status: "closed" }
  })
}

/** Lift an active sanction early (admin). */
export function liftSanction(req, sanctionId) {
  requireAdmin(req)
  const db = getDb()
  const t = now()
  const r = db.prepare("UPDATE sanctions SET status = 'lifted', lifted_at = ? WHERE sanction_id = ? AND status = 'active'").run(t, sanctionId)
  if (!r.changes) throw notFound("active sanction not found")
  return { ok: true, lifted: sanctionId }
}

export function listSanctions(query = {}) {
  const db = getDb()
  const where = []
  const args = []
  if (query.cityId) { where.push("city_id = ?"); args.push(String(query.cityId)) }
  if (query.status) { where.push("status = ?"); args.push(String(query.status)) }
  const rows = db.prepare(`SELECT * FROM sanctions ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY created_at DESC LIMIT 200`).all(...args)
  return {
    ok: true,
    sanctions: rows.map((s) => ({ sanctionId: s.sanction_id, cityId: s.city_id, disputeId: s.dispute_id, kind: s.kind, reasonCode: s.reason_code, detail: s.detail, startsAt: s.starts_at, endsAt: s.ends_at, status: s.status, createdAt: s.created_at })),
    serverTime: now(),
  }
}

/** Admin/reviewer case list (all disputes, not just own). */
export function adminListDisputes(req, query = {}) {
  requireAdmin(req)
  const db = getDb()
  const where = []
  const args = []
  if (query.status) { where.push("status = ?"); args.push(String(query.status)) }
  const rows = db.prepare(`SELECT * FROM disputes ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY created_at DESC LIMIT 200`).all(...args)
  return { ok: true, disputes: rows.map((r) => disputeView(r)), serverTime: now() }
}
