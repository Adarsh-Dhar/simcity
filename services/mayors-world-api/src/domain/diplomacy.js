import { getDb, txn } from "../db.js"
import { assertMutable, requireAdmin, requireInstallation } from "../auth.js"
import {
  badRequest, conflict, dayKey, forbidden, newId, notFound, now,
} from "../util.js"
import { econInternals } from "./economy.js"
import { adjust as repAdjust } from "./reputation.js"
import { reputationView, reputationBoard as repBoard } from "./reputation.js"
import { setTreatyBenefitResolver } from "./treatyBenefits.js"
import { assertNotSanctioned } from "./sanctionState.js"

/**
 * Phase 4 — city-to-city diplomacy: invitations, missions, versioned treaties,
 * bounded benefits, violations and reputation.
 *
 * Documented policies
 * -------------------
 *  - Pair canonicalisation: city_a < city_b. Endpoint cities are the only
 *    actors; the installation asserts which city it is (installKey) and which
 *    member acted (memberRef) — the service records but cannot verify
 *    community roles; Devvit installations MUST only send approvals from
 *    authorised representatives.
 *  - Versions: every proposal/counterproposal writes a treaty_versions row
 *    and bumps treaties.version. Approvals and community votes bind to
 *    (treaty_id, version): a revision invalidates stale approvals by
 *    construction — clients must pass the current version explicitly.
 *  - Lifecycle (server-enforced):
 *      sent|negotiating --both approve--> (awaiting_community_approval
 *          --both attest--> | directly) active
 *      any open state --reject/withdraw/negotiation TTL--> rejected/cancelled/expired
 *      active --expires_at (server time)--> expired, or auto-renewed when
 *          renewal='auto' (new version row, fresh expiry)
 *      active --cancel request + notice_ms elapsed--> cancelled (+penalty)
 *      active --endpoint city suspended/deregistered--> suspended (auto),
 *          restored when the city is mutable again
 *      active --substantiated violation on this treaty--> suspended
 *          (manual; reinstated only if the violation is dismissed on appeal)
 *  - Benefits are a CLOSED key set, each bounded in basis points and only
 *    meaningful while the treaty is 'active':
 *      tradeFeeDiscountBps               0..5000  off the market fee
 *      tariffDiscountBps                 0..10000 off import/export tariffs
 *      transportMaintenanceDiscountBps   0..10000 off route maintenance fees
 *    They modify configured terms only — never mint CC, never bypass daily
 *    spend limits, restricted goods, or capacity rules.
 *  - Cancellation penalty: cancel_penalty_bps of terms.bondCc (integer CC,
 *    default 0) is charged to EACH endpoint city into reserve:fees when a
 *    cancellation request survives its notice period. No bond configured ->
 *    no penalty.
 *  - Violations: reporter != reported; evidence refs must point at real
 *    service objects (validated against known tables — fabricated refs are
 *    rejected). Admin resolves substantiated/dismissed; EITHER city may
 *    appeal a resolution exactly once. Reputation deltas are applied per the
 *    documented table in reputation.js and are idempotent per violation.
 *  - Community votes: when requires_community_vote=1 the treaty parks in
 *    awaiting_community_approval after both cities approve; each endpoint
 *    installation then attests its community poll passed. The service records
 *    attestations — the poll itself runs Devvit-side.
 */

const { balance, credit, debit, ledger, cityAccount, ensureBootstrap, cityRow } = econInternals

const KINDS = ["friendship", "trade", "transport", "economic_alliance", "exclusive_trade", "defence", "research"]
const TERMINAL = ["expired", "cancelled", "rejected"]
const OPEN_STATES = ["sent", "negotiating", "awaiting_community_approval"]
const RENEWALS = ["none", "auto"]

const KIND_LEVEL = {
  friendship: "friendly",
  research: "friendly",
  trade: "trade_partners",
  exclusive_trade: "trade_partners",
  transport: "trade_partners",
  defence: "allies",
  economic_alliance: "economic_union",
}
const LEVEL_RANK = { independent: 0, friendly: 1, trade_partners: 2, allies: 3, economic_union: 4 }

const BENEFIT_BOUNDS = {
  tradeFeeDiscountBps: [0, 5000],
  tariffDiscountBps: [0, 10000],
  transportMaintenanceDiscountBps: [0, 10000],
}

const EVIDENCE_TABLES = {
  trade: "trades",
  delivery: "deliveries",
  shipment: "shipments",
  route: "routes",
  order: "orders",
  project: "ip_projects",
  treaty: "treaties",
  violation: "violations",
}
const EVIDENCE_ID_COL = { trade: "trade_id", delivery: "delivery_id", shipment: "shipment_id", route: "route_id", order: "order_id", project: "project_id", treaty: "treaty_id", violation: "violation_id" }

function diploConfig(db = getDb()) {
  const get = (k, f) => {
    const r = db.prepare("SELECT value FROM config WHERE key = ?").get(k)
    return r ? r.value : f
  }
  return {
    negotiationTtlMs: Number(get("diplomacy.negotiation_ttl_ms", 30 * 24 * 3600 * 1000)),
    defaultInvitationTtlMs: Number(get("diplomacy.invitation_ttl_ms", 14 * 24 * 3600 * 1000)),
    maxTreatyTermBytes: Number(get("diplomacy.max_term_bytes", 4096)),
  }
}

// ---------------------------------------------------------------------------
// Parsing / validation
// ---------------------------------------------------------------------------

function parseJsonObject(value, field, maxBytes) {
  if (value === undefined || value === null) return {}
  if (typeof value !== "object" || Array.isArray(value)) throw badRequest(`${field} must be an object`)
  const s = JSON.stringify(value)
  if (s.length > maxBytes) throw badRequest(`${field} too large`)
  return value
}

function parseBenefits(value, maxBytes) {
  const obj = parseJsonObject(value, "benefits", maxBytes)
  const out = {}
  for (const [k, v] of Object.entries(obj)) {
    const bounds = BENEFIT_BOUNDS[k]
    if (!bounds) throw badRequest(`unknown benefit key: ${k}`, { allowed: Object.keys(BENEFIT_BOUNDS) })
    const n = Number(v)
    if (!Number.isInteger(n) || n < bounds[0] || n > bounds[1]) {
      throw badRequest(`benefit ${k} must be an integer ${bounds[0]}..${bounds[1]}`)
    }
    out[k] = n
  }
  return out
}

function parseTreatyFields(body, { partial = false, maxBytes } = {}) {
  const cfg = diploConfig()
  const limit = maxBytes ?? cfg.maxTreatyTermBytes
  const out = {}
  if (body.kind !== undefined || !partial) {
    if (!KINDS.includes(body.kind)) throw badRequest(`kind must be one of ${KINDS.join(",")}`)
    out.kind = body.kind
  }
  const num = (v, field, { min = 0, max = Number.MAX_SAFE_INTEGER, allowNull = false } = {}) => {
    if (v === undefined && partial) return undefined
    if (v === null && allowNull) return null
    const n = Number(v)
    if (!Number.isInteger(n) || n < min || n > max) throw badRequest(`${field} must be an integer ${min}..${max}`)
    return n
  }
  if (body.terms !== undefined || !partial) out.terms = parseJsonObject(body.terms, "terms", limit)
  if (body.benefits !== undefined || !partial) out.benefits = parseBenefits(body.benefits, limit)
  if (body.obligations !== undefined || !partial) out.obligations = parseJsonObject(body.obligations, "obligations", limit)
  if (body.durationMs !== undefined || !partial) {
    out.durationMs = body.durationMs === undefined || body.durationMs === null
      ? null
      : num(body.durationMs, "durationMs", { min: 1, max: 100 * 365 * 24 * 3600 * 1000 })
  }
  if (body.renewal !== undefined) {
    if (!RENEWALS.includes(body.renewal)) throw badRequest(`renewal must be ${RENEWALS.join("|")}`)
    out.renewal = body.renewal
  }
  if (body.noticeMs !== undefined) out.noticeMs = num(body.noticeMs, "noticeMs", { min: 0, max: 365 * 24 * 3600 * 1000 })
  if (body.cancelPenaltyBps !== undefined) out.cancelPenaltyBps = num(body.cancelPenaltyBps, "cancelPenaltyBps", { min: 0, max: 10000 })
  if (body.requiresCommunityVote !== undefined) out.requiresCommunityVote = body.requiresCommunityVote ? 1 : 0
  if (body.bondCc !== undefined) {
    // bondCc lives inside terms; validated here for the penalty base.
    const n = num(body.bondCc, "bondCc", { min: 0, max: 1_000_000_000 })
    out.bondCc = n
  }
  return out
}

function pairOf(a, b) {
  return a < b ? [a, b] : [b, a]
}

function treatyEvent(db, treatyId, cityId, memberRefValue, action, detail, t) {
  db.prepare("INSERT INTO treaty_events (treaty_id, city_id, member_ref, action, detail, created_at) VALUES (?,?,?,?,?,?)")
    .run(treatyId, cityId ?? null, memberRefValue ?? null, action, detail ? JSON.stringify(detail).slice(0, 2000) : null, t)
}

function treatyVersionRow(db, t, byCity, memberRefValue, createdAt) {
  db.prepare(
    `INSERT INTO treaty_versions (treaty_id, version, terms, benefits, obligations, duration_ms, renewal, notice_ms, cancel_penalty_bps, requires_community_vote, status, created_by_city, member_ref, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  ).run(t.treaty_id, t.version, t.terms, t.benefits, t.obligations, t.duration_ms, t.renewal, t.notice_ms, t.cancel_penalty_bps, t.requires_community_vote, t.status, byCity, memberRefValue ?? null, createdAt)
}

// ---------------------------------------------------------------------------
// Views
// ---------------------------------------------------------------------------

function treatyView(db, t) {
  const approvals = db.prepare("SELECT city_id, version, decision, member_ref, created_at FROM treaty_approvals WHERE treaty_id = ? AND version = ? ORDER BY created_at").all(t.treaty_id, t.version)
  const votes = db.prepare("SELECT city_id, version, member_ref, created_at FROM treaty_community_votes WHERE treaty_id = ? AND version = ? ORDER BY created_at").all(t.treaty_id, t.version)
  const versions = db.prepare("SELECT version, status, created_at FROM treaty_versions WHERE treaty_id = ? ORDER BY version").all(t.treaty_id)
  return {
    treatyId: t.treaty_id,
    kind: t.kind,
    cityA: t.city_a,
    cityB: t.city_b,
    proposerCity: t.proposer_city,
    version: t.version,
    status: t.status,
    terms: JSON.parse(t.terms || "{}"),
    benefits: JSON.parse(t.benefits || "{}"),
    obligations: JSON.parse(t.obligations || "{}"),
    durationMs: t.duration_ms,
    renewal: t.renewal,
    noticeMs: t.notice_ms,
    cancelPenaltyBps: t.cancel_penalty_bps,
    requiresCommunityVote: !!t.requires_community_vote,
    activatedAt: t.activated_at,
    expiresAt: t.expires_at,
    cancelRequestedAt: t.cancel_requested_at,
    suspendedReason: t.suspended_reason,
    createdAt: t.created_at,
    updatedAt: t.updated_at,
    approvals: approvals.map((a) => ({ cityId: a.city_id, version: a.version, decision: a.decision, memberRef: a.member_ref, at: a.created_at })),
    communityVotes: votes.map((v) => ({ cityId: v.city_id, version: v.version, memberRef: v.member_ref, at: v.created_at })),
    versions: versions.map((v) => ({ version: v.version, status: v.status, at: v.created_at })),
  }
}

function invitationView(i) {
  return {
    invitationId: i.invitation_id,
    fromCity: i.from_city,
    toCity: i.to_city,
    kind: i.kind,
    message: i.message,
    status: i.status,
    memberRef: i.member_ref,
    treatyId: i.treaty_id,
    expiresAt: i.expires_at,
    createdAt: i.created_at,
    updatedAt: i.updated_at,
  }
}

function missionView(m) {
  return {
    missionId: m.mission_id,
    treatyId: m.treaty_id,
    fromCity: m.from_city,
    toCity: m.to_city,
    memberRef: m.member_ref,
    purpose: m.purpose,
    status: m.status,
    createdAt: m.created_at,
    updatedAt: m.updated_at,
    respondedAt: m.responded_at,
  }
}

function violationView(v) {
  return {
    violationId: v.violation_id,
    treatyId: v.treaty_id,
    reporterCity: v.reporter_city,
    reportedCity: v.reported_city,
    reporterMember: v.reporter_member,
    category: v.category,
    description: v.description,
    evidence: JSON.parse(v.evidence || "[]"),
    status: v.status,
    reviewer: v.reviewer,
    outcome: v.outcome,
    createdAt: v.created_at,
    updatedAt: v.updated_at,
    resolvedAt: v.resolved_at,
  }
}

// ---------------------------------------------------------------------------
// Relationships (derived — never stored/settable)
// ---------------------------------------------------------------------------

export function relationshipLevel(db, cityA, cityB) {
  const [a, b] = pairOf(cityA, cityB)
  const rows = db.prepare(
    "SELECT kind FROM treaties WHERE city_a = ? AND city_b = ? AND status = 'active'",
  ).all(a, b)
  let best = "independent"
  for (const r of rows) {
    const lvl = KIND_LEVEL[r.kind] ?? "friendly"
    if (LEVEL_RANK[lvl] > LEVEL_RANK[best]) best = lvl
  }
  return best
}

export function listRelations(req, query = {}) {
  const city = requireInstallation(req, { subredditId: query.subredditId, cityId: query.cityId })
  return relationsForCity(getDb(), city.city_id)
}

export function relationsForCity(db, cityId) {
  const rows = db.prepare(
    `SELECT * FROM treaties WHERE (city_a = ? OR city_b = ?) AND status != 'rejected' ORDER BY updated_at DESC LIMIT 200`,
  ).all(cityId, cityId)
  const pairs = new Map()
  for (const t of rows) {
    const other = t.city_a === cityId ? t.city_b : t.city_a
    if (!pairs.has(other)) pairs.set(other, { cityId: other, level: "independent", treaties: [] })
    const p = pairs.get(other)
    p.treaties.push({ treatyId: t.treaty_id, kind: t.kind, status: t.status, version: t.version, myRole: t.proposer_city === cityId ? "proposer" : "counterparty" })
  }
  for (const p of pairs.values()) p.level = relationshipLevel(db, cityId, p.cityId)
  const pendingInvites = db.prepare(
    "SELECT * FROM diplo_invitations WHERE (from_city = ? OR to_city = ?) AND status = 'pending' ORDER BY created_at DESC LIMIT 50",
  ).all(cityId, cityId)
  return {
    ok: true,
    cityId,
    relationships: [...pairs.values()].sort((x, y) => LEVEL_RANK[y.level] - LEVEL_RANK[x.level] || x.cityId.localeCompare(y.cityId)),
    pendingInvitations: pendingInvites.map(invitationView),
    serverTime: now(),
  }
}

export function relationPair(cityA, cityB) {
  cityRow(getDb(), cityA)
  cityRow(getDb(), cityB)
  const db = getDb()
  const [a, b] = pairOf(cityA, cityB)
  const treaties = db.prepare("SELECT * FROM treaties WHERE city_a = ? AND city_b = ? ORDER BY created_at DESC LIMIT 50").all(a, b)
  return {
    ok: true,
    cityA: a,
    cityB: b,
    level: relationshipLevel(db, a, b),
    treaties: treaties.map((t) => treatyView(db, t)),
    serverTime: now(),
  }
}

// ---------------------------------------------------------------------------
// Treaty lifecycle
// ---------------------------------------------------------------------------

export function listTreaties(query = {}) {
  const db = getDb()
  const clauses = []
  const args = []
  if (typeof query.cityId === "string" && query.cityId) {
    clauses.push("(city_a = ? OR city_b = ?)")
    args.push(query.cityId, query.cityId)
  }
  if (typeof query.status === "string" && query.status) {
    clauses.push("status = ?")
    args.push(query.status)
  }
  if (typeof query.kind === "string" && KINDS.includes(query.kind)) {
    clauses.push("kind = ?")
    args.push(query.kind)
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : ""
  const rows = db.prepare(`SELECT * FROM treaties ${where} ORDER BY updated_at DESC LIMIT 200`).all(...args)
  return { ok: true, treaties: rows.map((t) => treatyView(db, t)), serverTime: now() }
}

export function treatyDetail(treatyId) {
  const db = getDb()
  const t = db.prepare("SELECT * FROM treaties WHERE treaty_id = ?").get(treatyId)
  if (!t) throw notFound("treaty not found")
  const events = db.prepare("SELECT city_id, member_ref, action, detail, created_at FROM treaty_events WHERE treaty_id = ? ORDER BY created_at DESC LIMIT 100").all(treatyId)
  return { ok: true, treaty: treatyView(db, t), events: events.map((e) => ({ cityId: e.city_id, memberRef: e.member_ref, action: e.action, detail: e.detail ? JSON.parse(e.detail) : null, at: e.created_at })), serverTime: now() }
}

function treatyForCity(db, treatyId, cityId) {
  const t = db.prepare("SELECT * FROM treaties WHERE treaty_id = ?").get(treatyId)
  if (!t) throw notFound("treaty not found")
  if (t.city_a !== cityId && t.city_b !== cityId) throw forbidden("only endpoint cities can act on this treaty")
  return t
}

function mergeTreatyFields(old, fields) {
  return {
    kind: fields.kind ?? old.kind,
    terms: fields.terms ?? JSON.parse(old.terms || "{}"),
    benefits: fields.benefits ?? JSON.parse(old.benefits || "{}"),
    obligations: fields.obligations ?? JSON.parse(old.obligations || "{}"),
    durationMs: fields.durationMs !== undefined ? fields.durationMs : old.duration_ms,
    renewal: fields.renewal ?? old.renewal,
    noticeMs: fields.noticeMs ?? old.notice_ms,
    cancelPenaltyBps: fields.cancelPenaltyBps ?? old.cancel_penalty_bps,
    requiresCommunityVote: fields.requiresCommunityVote ?? old.requires_community_vote,
    bondCc: fields.bondCc,
  }
}

function applyBond(terms, bondCc) {
  const t = { ...terms }
  if (bondCc !== undefined) {
    if (bondCc > 0) t.bondCc = bondCc
    else delete t.bondCc
  }
  return t
}

function activateTreaty(db, t, tnow, byCity, memberRefValue) {
  const expires = t.duration_ms ? tnow + t.duration_ms : null
  db.prepare(
    `UPDATE treaties SET status = 'active', activated_at = ?, expires_at = ?, cancel_requested_at = NULL, updated_at = ? WHERE treaty_id = ?`,
  ).run(tnow, expires, tnow, t.treaty_id)
  treatyEvent(db, t.treaty_id, byCity, memberRefValue, "activated", { version: t.version }, tnow)
  repAdjust(db, t.city_a, 1, "treaty_activated", "treaty", `${t.treaty_id}:v${t.version}`, null, tnow)
  repAdjust(db, t.city_b, 1, "treaty_activated", "treaty", `${t.treaty_id}:v${t.version}`, null, tnow)
}

export function proposeTreaty(req, body) {
  const city = requireInstallation(req, { subredditId: body?.subredditId, cityId: body?.cityId })
  assertMutable(city)
  assertNotSanctioned(city.city_id, "suspend_treaties")
  const toCityId = String(body.toCityId ?? "")
  if (!toCityId) throw badRequest("toCityId required")
  const memberRefValue = typeof body.memberRef === "string" ? body.memberRef : null
  const fields = parseTreatyFields(body)
  const idemKey = String(body.idempotencyKey ?? "")
  if (!idemKey || idemKey.length > 128) throw badRequest("idempotencyKey required")
  const db = getDb()
  const t = now()
  const to = cityRow(db, toCityId)
  const [cityA, cityB] = pairOf(city.city_id, toCityId)
  if (cityA === cityB) throw badRequest("cannot propose a treaty with your own city")
  if (to.status === "suspended" || to.status === "deregistered") throw conflict("counterparty city cannot host treaties")

  return txn(db, () => {
    const dup = db.prepare("SELECT * FROM treaties WHERE idem_key = ?").get(idemKey)
    if (dup) return { ok: true, idempotent: true, treaty: treatyView(db, dup) }
    const dupe = db.prepare(
      `SELECT treaty_id FROM treaties WHERE city_a = ? AND city_b = ? AND kind = ? AND status IN ('sent','negotiating','awaiting_community_approval','active','suspended') LIMIT 1`,
    ).get(cityA, cityB, fields.kind)
    if (dupe) throw conflict("an unresolved treaty of this kind already exists for the pair", { treatyId: dupe.treaty_id })

    const treatyId = newId("trt")
    const terms = applyBond(fields.terms, fields.bondCc)
    db.prepare(
      `INSERT INTO treaties (treaty_id, kind, city_a, city_b, proposer_city, version, status,
        terms, benefits, obligations, duration_ms, renewal, notice_ms, cancel_penalty_bps,
        requires_community_vote, idem_key, created_by, created_at, updated_at)
       VALUES (?,?,?,?,?,1,'sent',?,?,?,?,?,?,?,?,?,?,?,?)`,
    ).run(treatyId, fields.kind, cityA, cityB, city.city_id, JSON.stringify(terms), JSON.stringify(fields.benefits),
      JSON.stringify(fields.obligations), fields.durationMs ?? null, fields.renewal ?? "none",
      fields.noticeMs ?? 0, fields.cancelPenaltyBps ?? 0, fields.requiresCommunityVote ?? 0,
      idemKey, memberRefValue, t, t)
    const row = db.prepare("SELECT * FROM treaties WHERE treaty_id = ?").get(treatyId)
    treatyVersionRow(db, row, city.city_id, memberRefValue, t)
    treatyEvent(db, treatyId, city.city_id, memberRefValue, "proposed", { kind: fields.kind, version: 1 }, t)
    return { ok: true, idempotent: false, treaty: treatyView(db, row) }
  })
}

/** Counterproposal: archives nothing new — bumps version, resets approvals. */
export function reviseTreaty(req, treatyId, body) {
  const city = requireInstallation(req, { subredditId: body?.subredditId, cityId: body?.cityId })
  assertMutable(city)
  assertNotSanctioned(city.city_id, "suspend_treaties")
  const memberRefValue = typeof body.memberRef === "string" ? body.memberRef : null
  const fields = parseTreatyFields(body, { partial: true })
  const db = getDb()
  const t = now()
  return txn(db, () => {
    const old = treatyForCity(db, treatyId, city.city_id)
    if (!OPEN_STATES.includes(old.status)) throw conflict(`treaty is ${old.status}`)
    const merged = mergeTreatyFields(old, fields)
    const terms = applyBond(merged.terms, merged.bondCc)
    const newVersion = old.version + 1
    const newStatus = city.city_id === old.proposer_city ? "sent" : "negotiating"
    db.prepare(
      `UPDATE treaties SET kind = ?, version = ?, status = ?, terms = ?, benefits = ?, obligations = ?,
        duration_ms = ?, renewal = ?, notice_ms = ?, cancel_penalty_bps = ?, requires_community_vote = ?,
        activated_at = NULL, expires_at = NULL, cancel_requested_at = NULL, updated_at = ?
       WHERE treaty_id = ?`,
    ).run(merged.kind, newVersion, newStatus, JSON.stringify(terms), JSON.stringify(merged.benefits),
      JSON.stringify(merged.obligations), merged.durationMs, merged.renewal, merged.noticeMs,
      merged.cancelPenaltyBps, merged.requiresCommunityVote, t, treatyId)
    const row = db.prepare("SELECT * FROM treaties WHERE treaty_id = ?").get(treatyId)
    treatyVersionRow(db, row, city.city_id, memberRefValue, t)
    treatyEvent(db, treatyId, city.city_id, memberRefValue, "revised", { version: newVersion }, t)
    return { ok: true, treaty: treatyView(db, row) }
  })
}

export function decideTreaty(req, treatyId, body) {
  const city = requireInstallation(req, { subredditId: body?.subredditId, cityId: body?.cityId })
  assertMutable(city)
  const decision = String(body.decision ?? "")
  if (decision !== "approve" && decision !== "reject") throw badRequest("decision must be approve or reject")
  const version = Number(body.version)
  const memberRefValue = typeof body.memberRef === "string" ? body.memberRef : null
  const db = getDb()
  const t = now()
  return txn(db, () => {
    const tr = treatyForCity(db, treatyId, city.city_id)
    if (!OPEN_STATES.includes(tr.status)) throw conflict(`treaty is ${tr.status}`)
    if (!Number.isInteger(version) || version !== tr.version) {
      throw conflict("stale treaty version", { currentVersion: tr.version })
    }
    db.prepare(
      `INSERT INTO treaty_approvals (treaty_id, version, city_id, decision, member_ref, created_at)
       VALUES (?,?,?,?,?,?)
       ON CONFLICT(treaty_id, version, city_id) DO UPDATE SET decision = excluded.decision, member_ref = excluded.member_ref, created_at = excluded.created_at`,
    ).run(treatyId, tr.version, city.city_id, decision, memberRefValue, t)
    treatyEvent(db, treatyId, city.city_id, memberRefValue, decision === "approve" ? "approved" : "rejected", { version: tr.version }, t)

    if (decision === "reject") {
      db.prepare("UPDATE treaties SET status = 'rejected', updated_at = ? WHERE treaty_id = ?").run(t, treatyId)
      return { ok: true, treaty: treatyView(db, db.prepare("SELECT * FROM treaties WHERE treaty_id = ?").get(treatyId)) }
    }
    const approved = db.prepare(
      "SELECT COUNT(DISTINCT city_id) AS n FROM treaty_approvals WHERE treaty_id = ? AND version = ? AND decision = 'approve'",
    ).get(treatyId, tr.version).n
    const cur = db.prepare("SELECT * FROM treaties WHERE treaty_id = ?").get(treatyId)
    if (approved >= 2 && cur.status !== "active" && cur.status !== "awaiting_community_approval") {
      if (cur.requires_community_vote) {
        db.prepare("UPDATE treaties SET status = 'awaiting_community_approval', updated_at = ? WHERE treaty_id = ?").run(t, treatyId)
        treatyEvent(db, treatyId, null, null, "awaiting_community_approval", { version: tr.version }, t)
      } else {
        activateTreaty(db, cur, t, city.city_id, memberRefValue)
      }
    }
    return { ok: true, treaty: treatyView(db, db.prepare("SELECT * FROM treaties WHERE treaty_id = ?").get(treatyId)) }
  })
}

/** Endpoint installation attests its community poll passed for the current version. */
export function communityApproveTreaty(req, treatyId, body) {
  const city = requireInstallation(req, { subredditId: body?.subredditId, cityId: body?.cityId })
  const memberRefValue = typeof body.memberRef === "string" ? body.memberRef : null
  const db = getDb()
  const t = now()
  return txn(db, () => {
    const tr = treatyForCity(db, treatyId, city.city_id)
    if (tr.status !== "awaiting_community_approval") throw conflict(`treaty is ${tr.status}`)
    const version = Number(body.version)
    if (!Number.isInteger(version) || version !== tr.version) throw conflict("stale treaty version", { currentVersion: tr.version })
    db.prepare(
      `INSERT INTO treaty_community_votes (treaty_id, version, city_id, member_ref, created_at)
       VALUES (?,?,?,?,?)
       ON CONFLICT(treaty_id, version, city_id) DO UPDATE SET member_ref = excluded.member_ref, created_at = excluded.created_at`,
    ).run(treatyId, tr.version, city.city_id, memberRefValue, t)
    const voted = db.prepare(
      "SELECT COUNT(DISTINCT city_id) AS n FROM treaty_community_votes WHERE treaty_id = ? AND version = ?",
    ).get(treatyId, tr.version).n
    if (voted >= 2) {
      activateTreaty(db, tr, t, city.city_id, memberRefValue)
    }
    return { ok: true, treaty: treatyView(db, db.prepare("SELECT * FROM treaties WHERE treaty_id = ?").get(treatyId)) }
  })
}

export function withdrawTreaty(req, treatyId, body) {
  const city = requireInstallation(req, { subredditId: body?.subredditId, cityId: body?.cityId })
  const memberRefValue = typeof body.memberRef === "string" ? body.memberRef : null
  const db = getDb()
  const t = now()
  return txn(db, () => {
    const tr = db.prepare("SELECT * FROM treaties WHERE treaty_id = ?").get(treatyId)
    if (!tr) throw notFound("treaty not found")
    if (tr.proposer_city !== city.city_id) throw forbidden("only the proposer city can withdraw")
    if (tr.status === "active" || tr.status === "suspended") throw conflict("use cancel for an active treaty")
    if (TERMINAL.includes(tr.status) || tr.status === "rejected") throw conflict(`treaty is ${tr.status}`)
    db.prepare("UPDATE treaties SET status = 'cancelled', updated_at = ? WHERE treaty_id = ?").run(t, treatyId)
    treatyEvent(db, treatyId, city.city_id, memberRefValue, "withdrawn", { version: tr.version }, t)
    return { ok: true, treaty: treatyView(db, db.prepare("SELECT * FROM treaties WHERE treaty_id = ?").get(treatyId)) }
  })
}

/**
 * Cancels an ACTIVE treaty: records the request; the treaty stays active until
 * cancel_requested_at + notice_ms elapses (tick applies the penalty + closes).
 * Either endpoint city may request; the notice period is symmetric.
 */
export function cancelTreaty(req, treatyId, body) {
  const city = requireInstallation(req, { subredditId: body?.subredditId, cityId: body?.cityId })
  const memberRefValue = typeof body.memberRef === "string" ? body.memberRef : null
  const db = getDb()
  const t = now()
  return txn(db, () => {
    const tr = treatyForCity(db, treatyId, city.city_id)
    if (tr.status === "active") {
      if (tr.cancel_requested_at) {
        return { ok: true, idempotent: true, treaty: treatyView(db, tr) }
      }
      db.prepare("UPDATE treaties SET cancel_requested_at = ?, updated_at = ? WHERE treaty_id = ?").run(t, t, treatyId)
      treatyEvent(db, treatyId, city.city_id, memberRefValue, "cancel_requested", { noticeMs: tr.notice_ms, effectiveAt: t + tr.notice_ms }, t)
    } else if (OPEN_STATES.includes(tr.status)) {
      db.prepare("UPDATE treaties SET status = 'cancelled', updated_at = ? WHERE treaty_id = ?").run(t, treatyId)
      treatyEvent(db, treatyId, city.city_id, memberRefValue, "cancelled", { version: tr.version }, t)
    } else {
      throw conflict(`treaty is ${tr.status}`)
    }
    return { ok: true, treaty: treatyView(db, db.prepare("SELECT * FROM treaties WHERE treaty_id = ?").get(treatyId)) }
  })
}

// ---------------------------------------------------------------------------
// Invitations & missions
// ---------------------------------------------------------------------------

export function invite(req, body) {
  const city = requireInstallation(req, { subredditId: body?.subredditId, cityId: body?.cityId })
  assertMutable(city)
  assertNotSanctioned(city.city_id, "suspend_treaties")
  const toCityId = String(body.toCityId ?? "")
  const kind = String(body.kind ?? "mission")
  if (!["mission", "treaty_interest"].includes(kind)) throw badRequest("kind must be mission|treaty_interest")
  if (!toCityId) throw badRequest("toCityId required")
  const memberRefValue = typeof body.memberRef === "string" ? body.memberRef : null
  const idemKey = String(body.idempotencyKey ?? "")
  if (!idemKey || idemKey.length > 128) throw badRequest("idempotencyKey required")
  const message = typeof body.message === "string" ? body.message.slice(0, 1000) : null
  const db = getDb()
  const cfg = diploConfig(db)
  const t = now()
  const to = cityRow(db, toCityId)
  const [a, b] = pairOf(city.city_id, toCityId)
  if (a === b) throw badRequest("cannot invite your own city")
  if (to.status === "suspended" || to.status === "deregistered") throw conflict("city cannot receive invitations")
  const expiresAt = body.expiresAt != null ? Number(body.expiresAt) : t + cfg.defaultInvitationTtlMs
  if (!Number.isFinite(expiresAt) || expiresAt <= t) throw badRequest("expiresAt must be in the future")

  return txn(db, () => {
    const dup = db.prepare("SELECT * FROM diplo_invitations WHERE idem_key = ?").get(idemKey)
    if (dup) return { ok: true, idempotent: true, invitation: invitationView(dup) }
    const pending = db.prepare(
      "SELECT invitation_id FROM diplo_invitations WHERE from_city = ? AND to_city = ? AND status = 'pending' LIMIT 1",
    ).get(city.city_id, toCityId)
    if (pending) throw conflict("a pending invitation already exists", { invitationId: pending.invitation_id })
    const invitationId = newId("inv")
    db.prepare(
      `INSERT INTO diplo_invitations (invitation_id, from_city, to_city, kind, message, status, member_ref, idem_key, expires_at, created_at, updated_at)
       VALUES (?,?,?,?,?,'pending',?,?,?,?,?)`,
    ).run(invitationId, city.city_id, toCityId, kind, message, memberRefValue, idemKey, expiresAt, t, t)
    let mission = null
    if (kind === "mission") {
      const missionId = newId("msn")
      db.prepare(
        "INSERT INTO diplo_missions (mission_id, from_city, to_city, member_ref, purpose, status, created_at, updated_at) VALUES (?,?,?,?,?,'proposed',?,?)",
      ).run(missionId, city.city_id, toCityId, memberRefValue, message, t, t)
      db.prepare("UPDATE diplo_invitations SET treaty_id = ? WHERE invitation_id = ?").run(missionId, invitationId)
      mission = missionView(db.prepare("SELECT * FROM diplo_missions WHERE mission_id = ?").get(missionId))
    }
    return { ok: true, idempotent: false, invitation: invitationView(db.prepare("SELECT * FROM diplo_invitations WHERE invitation_id = ?").get(invitationId)), mission }
  })
}

export function listInvitations(req, query = {}) {
  const city = requireInstallation(req, { subredditId: query.subredditId, cityId: query.cityId })
  const db = getDb()
  const dir = query.direction === "sent" ? "from_city" : query.direction === "received" ? "to_city" : null
  const status = typeof query.status === "string" ? query.status : null
  const clauses = ["(from_city = ? OR to_city = ?)"]
  const args = [city.city_id, city.city_id]
  if (dir) { clauses.push(`${dir} = ?`); args.push(city.city_id) }
  if (status) { clauses.push("status = ?"); args.push(status) }
  const rows = db.prepare(`SELECT * FROM diplo_invitations WHERE ${clauses.join(" AND ")} ORDER BY created_at DESC LIMIT 100`).all(...args)
  return { ok: true, invitations: rows.map(invitationView), serverTime: now() }
}

export function respondInvitation(req, invitationId, body) {
  const city = requireInstallation(req, { subredditId: body?.subredditId, cityId: body?.cityId })
  const accept = body.accept === true
  const db = getDb()
  const t = now()
  return txn(db, () => {
    const inv = db.prepare("SELECT * FROM diplo_invitations WHERE invitation_id = ?").get(invitationId)
    if (!inv) throw notFound("invitation not found")
    if (inv.to_city !== city.city_id) throw forbidden("only the recipient city can respond")
    if (inv.status !== "pending") throw conflict(`invitation is ${inv.status}`)
    if (inv.expires_at && inv.expires_at <= t) {
      db.prepare("UPDATE diplo_invitations SET status = 'expired', updated_at = ? WHERE invitation_id = ?").run(t, invitationId)
      throw conflict("invitation expired")
    }
    const status = accept ? "accepted" : "declined"
    db.prepare("UPDATE diplo_invitations SET status = ?, updated_at = ? WHERE invitation_id = ?").run(status, t, invitationId)
    if (inv.treaty_id) {
      const action = accept ? "accepted" : "cancelled"
      db.prepare("UPDATE diplo_missions SET status = ?, responded_at = ?, updated_at = ? WHERE mission_id = ?").run(action, t, t, inv.treaty_id)
    }
    return { ok: true, invitation: invitationView(db.prepare("SELECT * FROM diplo_invitations WHERE invitation_id = ?").get(invitationId)) }
  })
}

export function cancelInvitation(req, invitationId, body) {
  const city = requireInstallation(req, { subredditId: body?.subredditId, cityId: body?.cityId })
  const db = getDb()
  const t = now()
  return txn(db, () => {
    const inv = db.prepare("SELECT * FROM diplo_invitations WHERE invitation_id = ?").get(invitationId)
    if (!inv) throw notFound("invitation not found")
    if (inv.from_city !== city.city_id) throw forbidden("only the sender city can cancel")
    if (inv.status !== "pending") throw conflict(`invitation is ${inv.status}`)
    db.prepare("UPDATE diplo_invitations SET status = 'cancelled', updated_at = ? WHERE invitation_id = ?").run(t, invitationId)
    if (inv.treaty_id) db.prepare("UPDATE diplo_missions SET status = 'cancelled', updated_at = ? WHERE mission_id = ?").run(t, inv.treaty_id)
    return { ok: true, invitation: invitationView(db.prepare("SELECT * FROM diplo_invitations WHERE invitation_id = ?").get(invitationId)) }
  })
}

export function listMissions(req, query = {}) {
  const city = requireInstallation(req, { subredditId: query.subredditId, cityId: query.cityId })
  const db = getDb()
  const status = typeof query.status === "string" ? query.status : null
  const rows = db.prepare(
    `SELECT * FROM diplo_missions WHERE (from_city = ? OR to_city = ?) ${status ? "AND status = ?" : ""} ORDER BY created_at DESC LIMIT 100`,
  ).all(...(status ? [city.city_id, city.city_id, status] : [city.city_id, city.city_id]))
  return { ok: true, missions: rows.map(missionView), serverTime: now() }
}

export function updateMission(req, missionId, body) {
  const city = requireInstallation(req, { subredditId: body?.subredditId, cityId: body?.cityId })
  const action = String(body.action ?? "")
  if (!["accept", "complete", "cancel"].includes(action)) throw badRequest("action must be accept|complete|cancel")
  const memberRefValue = typeof body.memberRef === "string" ? body.memberRef : null
  const db = getDb()
  const t = now()
  return txn(db, () => {
    const m = db.prepare("SELECT * FROM diplo_missions WHERE mission_id = ?").get(missionId)
    if (!m) throw notFound("mission not found")
    const isHost = m.to_city === city.city_id
    const isSender = m.from_city === city.city_id
    if (!isHost && !isSender) throw forbidden("only mission parties can act")
    let next = null
    if (action === "accept") {
      if (!isHost) throw forbidden("only the host city accepts")
      if (m.status !== "proposed") throw conflict(`mission is ${m.status}`)
      next = "accepted"
    } else if (action === "complete") {
      if (m.status !== "accepted") throw conflict(`mission is ${m.status}`)
      next = "completed"
    } else {
      if (m.status === "completed" || m.status === "cancelled") throw conflict(`mission is ${m.status}`)
      if (!isSender && !isHost) throw forbidden("only mission parties can cancel")
      next = "cancelled"
    }
    db.prepare("UPDATE diplo_missions SET status = ?, responded_at = COALESCE(responded_at, ?), updated_at = ? WHERE mission_id = ?").run(next, t, t, missionId)
    return { ok: true, mission: missionView(db.prepare("SELECT * FROM diplo_missions WHERE mission_id = ?").get(missionId)) }
  })
}

// ---------------------------------------------------------------------------
// Violations
// ---------------------------------------------------------------------------

const VIOLATION_CATEGORIES = ["treaty_breach", "trade_default", "shipment_loss", "sabotage", "other"]

function parseEvidence(value) {
  if (value === undefined || value === null) return []
  if (!Array.isArray(value) || value.length > 10) throw badRequest("evidence must be an array of at most 10 refs")
  return value.map((e) => {
    if (!e || typeof e !== "object") throw badRequest("evidence entries must be {type,id}")
    const type = String(e.type ?? "")
    const id = String(e.id ?? "")
    const table = EVIDENCE_TABLES[type]
    if (!table || !id || id.length > 128) throw badRequest(`invalid evidence ref type: ${type}`)
    return { type, id }
  })
}

function verifyEvidence(db, refs) {
  for (const r of refs) {
    const col = EVIDENCE_ID_COL[r.type]
    const row = db.prepare(`SELECT ${col} AS id FROM ${EVIDENCE_TABLES[r.type]} WHERE ${col} = ?`).get(r.id)
    if (!row) throw badRequest(`evidence ref not found: ${r.type}:${r.id}`)
  }
}

export function reportViolation(req, body) {
  const city = requireInstallation(req, { subredditId: body?.subredditId, cityId: body?.cityId })
  assertMutable(city)
  const reportedCity = String(body.reportedCityId ?? "")
  if (!reportedCity) throw badRequest("reportedCityId required")
  const category = String(body.category ?? "")
  if (!VIOLATION_CATEGORIES.includes(category)) throw badRequest(`category must be one of ${VIOLATION_CATEGORIES.join(",")}`)
  const description = String(body.description ?? "").trim()
  if (!description || description.length > 2000) throw badRequest("description required (<=2000 chars)")
  const memberRefValue = typeof body.memberRef === "string" ? body.memberRef : null
  const evidence = parseEvidence(body.evidence)
  const idemKey = String(body.idempotencyKey ?? "")
  if (!idemKey || idemKey.length > 128) throw badRequest("idempotencyKey required")
  const db = getDb()
  const t = now()
  const reported = cityRow(db, reportedCity)
  if (reportedCity === city.city_id) throw badRequest("cannot report your own city")
  if (reported.status === "suspended" || reported.status === "deregistered") throw conflict("city cannot be reported in its current state")

  return txn(db, () => {
    const dup = db.prepare("SELECT * FROM violations WHERE idem_key = ?").get(idemKey)
    if (dup) return { ok: true, idempotent: true, violation: violationView(dup) }
    verifyEvidence(db, evidence)
    let treatyId = null
    if (body.treatyId != null && body.treatyId !== "") {
      const tr = db.prepare("SELECT treaty_id, city_a, city_b FROM treaties WHERE treaty_id = ?").get(String(body.treatyId))
      if (!tr) throw badRequest("treatyId not found")
      const [a, b] = pairOf(city.city_id, reportedCity)
      if (tr.city_a !== a || tr.city_b !== b) throw badRequest("treaty does not cover this city pair")
      treatyId = tr.treaty_id
    }
    const violationId = newId("vio")
    db.prepare(
      `INSERT INTO violations (violation_id, treaty_id, reporter_city, reported_city, reporter_member, category, description, evidence, status, idem_key, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,'open',?,?,?)`,
    ).run(violationId, treatyId, city.city_id, reportedCity, memberRefValue, category, description, JSON.stringify(evidence), idemKey, t, t)
    return { ok: true, idempotent: false, violation: violationView(db.prepare("SELECT * FROM violations WHERE violation_id = ?").get(violationId)) }
  })
}

export function listViolations(req, query = {}) {
  const city = requireInstallation(req, { subredditId: query.subredditId, cityId: query.cityId })
  const db = getDb()
  const status = typeof query.status === "string" ? query.status : null
  const role = query.role === "reported" ? "reported_city" : query.role === "reported_by" ? "reporter_city" : null
  const clauses = []
  const args = []
  if (role) { clauses.push(`${role} = ?`); args.push(city.city_id) }
  else { clauses.push("(reporter_city = ? OR reported_city = ?)"); args.push(city.city_id, city.city_id) }
  if (status) { clauses.push("status = ?"); args.push(status) }
  const rows = db.prepare(`SELECT * FROM violations WHERE ${clauses.join(" AND ")} ORDER BY created_at DESC LIMIT 100`).all(...args)
  return { ok: true, violations: rows.map(violationView), serverTime: now() }
}

export function violationDetail(violationId) {
  const db = getDb()
  const v = db.prepare("SELECT * FROM violations WHERE violation_id = ?").get(violationId)
  if (!v) throw notFound("violation not found")
  return { ok: true, violation: violationView(v), serverTime: now() }
}

export function appealViolation(req, violationId, body) {
  const city = requireInstallation(req, { subredditId: body?.subredditId, cityId: body?.cityId })
  const db = getDb()
  const t = now()
  return txn(db, () => {
    const v = db.prepare("SELECT * FROM violations WHERE violation_id = ?").get(violationId)
    if (!v) throw notFound("violation not found")
    if (v.reporter_city !== city.city_id && v.reported_city !== city.city_id) throw forbidden("only involved cities can appeal")
    if (!["substantiated", "dismissed"].includes(v.status)) throw conflict(`violation is ${v.status} (not appealable)`)
    db.prepare("UPDATE violations SET status = 'appealed', updated_at = ? WHERE violation_id = ?").run(t, violationId)
    return { ok: true, violation: violationView(db.prepare("SELECT * FROM violations WHERE violation_id = ?").get(violationId)) }
  })
}

/**
 * Admin resolution. outcome: 'substantiated' | 'dismissed'.
 * Reputation deltas are transition-aware so an appeal re-resolution applies
 * only the correction, never double-counts:
 *   first 'substantiated'  -> reported -5; linked treaty suspended
 *   first 'dismissed'      -> reporter -1
 *   appealed -> 'dismissed'-> reported +4 (appeal_overturned), reporter -1
 *   appealed -> 'substantiated' -> reported -5 (was never penalised), treaty suspended
 */
export function adminResolveViolation(req, violationId, body) {
  requireAdmin(req)
  const outcome = String(body.outcome ?? "")
  if (!["substantiated", "dismissed"].includes(outcome)) throw badRequest("outcome must be substantiated|dismissed")
  const note = typeof body.note === "string" ? body.note.slice(0, 1000) : null
  const db = getDb()
  const t = now()
  return txn(db, () => {
    const v = db.prepare("SELECT * FROM violations WHERE violation_id = ?").get(violationId)
    if (!v) throw notFound("violation not found")
    if (!["open", "under_review", "appealed"].includes(v.status)) throw conflict(`violation is ${v.status}`)
    const wasAppealed = v.status === "appealed"
    const priorOutcome = v.outcome

    if (outcome === "substantiated") {
      if (priorOutcome !== "substantiated") {
        repAdjust(db, v.reported_city, -5, "substantiated_violation", "violation", violationId, null, t)
      }
      if (v.treaty_id) suspendTreatyForViolation(db, v.treaty_id, violationId, t)
    } else {
      if (priorOutcome !== "dismissed") {
        repAdjust(db, v.reporter_city, -1, "unsubstantiated_report", "violation", violationId, null, t)
      }
      if (wasAppealed) {
        repAdjust(db, v.reported_city, 4, "appeal_overturned", "violation", violationId, null, t)
      }
    }
    db.prepare(
      "UPDATE violations SET status = ?, reviewer = 'admin', outcome = ?, updated_at = ?, resolved_at = ? WHERE violation_id = ?",
    ).run(outcome, outcome, t, t, violationId)
    db.prepare("INSERT INTO admin_audit (actor, action, city_id, detail, created_at) VALUES (?,?,?,?,?)")
      .run("admin", `violation_${outcome}`, v.reported_city, JSON.stringify({ violationId, note, wasAppealed, priorOutcome }), t)
    return { ok: true, violation: violationView(db.prepare("SELECT * FROM violations WHERE violation_id = ?").get(violationId)) }
  })
}

export function adminListViolations(req, query = {}) {
  requireAdmin(req)
  const db = getDb()
  const status = typeof query.status === "string" ? query.status : null
  const rows = db.prepare(`SELECT * FROM violations ${status ? "WHERE status = ?" : ""} ORDER BY created_at DESC LIMIT 200`).all(...(status ? [status] : []))
  return { ok: true, violations: rows.map(violationView), serverTime: now() }
}

function suspendTreatyForViolation(db, treatyId, violationId, t) {
  const tr = db.prepare("SELECT * FROM treaties WHERE treaty_id = ?").get(treatyId)
  if (!tr || tr.status !== "active") return
  db.prepare("UPDATE treaties SET status = 'suspended', suspended_reason = ?, auto_suspended = 0, updated_at = ? WHERE treaty_id = ?")
    .run(`violation:${violationId}`, t, treatyId)
  treatyEvent(db, treatyId, null, null, "suspended", { reason: "substantiated_violation", violationId }, t)
}

// When a violation-suspended treaty's violation is dismissed on appeal, the
// treaty resumes (only if it was suspended BY that violation).
export function maybeReinstateTreaty(db, violationId, t) {
  const rows = db.prepare("SELECT * FROM treaties WHERE suspended_reason = ?").all(`violation:${violationId}`)
  for (const tr of rows) {
    if (tr.status !== "suspended") continue
    const expired = tr.expires_at && tr.expires_at <= t
    db.prepare("UPDATE treaties SET status = ?, suspended_reason = NULL, updated_at = ? WHERE treaty_id = ?")
      .run(expired ? "expired" : "active", t, tr.treaty_id)
    treatyEvent(db, tr.treaty_id, null, null, expired ? "expired" : "resumed", { reason: "violation_dismissed", violationId }, t)
  }
}

// ---------------------------------------------------------------------------
// Reputation views
// ---------------------------------------------------------------------------

export function reputationForCity(cityId) {
  const db = getDb()
  cityRow(db, cityId)
  return reputationView(db, cityId)
}

export function reputationBoard(query = {}) {
  const db = getDb()
  return repBoard(db, { limit: Number(query.limit) || 50 })
}

// ---------------------------------------------------------------------------
// Scheduler reconciliation — server time only, idempotent
// ---------------------------------------------------------------------------

export function tickDiplomacy(t = now()) {
  const db = getDb()
  const cfg = diploConfig(db)
  const out = { negotiationsExpired: 0, treatiesExpired: 0, treatiesRenewed: 0, treatiesCancelled: 0, treatiesSuspended: 0, treatiesResumed: 0, invitationsExpired: 0 }
  return txn(db, () => {
    // 1. Stale negotiations: latest version untouched for negotiationTtlMs.
    const open = db.prepare("SELECT * FROM treaties WHERE status IN ('sent','negotiating','awaiting_community_approval')").all()
    for (const tr of open) {
      const last = db.prepare("SELECT MAX(created_at) AS m FROM treaty_versions WHERE treaty_id = ?").get(tr.treaty_id).m ?? tr.created_at
      if (t - last > cfg.negotiationTtlMs) {
        db.prepare("UPDATE treaties SET status = 'expired', updated_at = ? WHERE treaty_id = ?").run(t, tr.treaty_id)
        treatyEvent(db, tr.treaty_id, null, null, "expired", { reason: "negotiation_timeout" }, t)
        out.negotiationsExpired++
      }
    }

    // 2. Active treaties: effective cancels, expiry/auto-renewal.
    const active = db.prepare("SELECT * FROM treaties WHERE status IN ('active','suspended')").all()
    for (const tr of active) {
      const cur = db.prepare("SELECT * FROM treaties WHERE treaty_id = ?").get(tr.treaty_id)
      // Pending cancellation whose notice elapsed.
      if (cur.status === "active" && cur.cancel_requested_at && t - cur.cancel_requested_at >= cur.notice_ms) {
        applyCancellation(db, cur, t)
        out.treatiesCancelled++
        continue
      }
      if (cur.status === "suspended") {
        if (cur.expires_at && cur.expires_at <= t) {
          db.prepare("UPDATE treaties SET status = 'expired', suspended_reason = NULL, updated_at = ? WHERE treaty_id = ?").run(t, cur.treaty_id)
          treatyEvent(db, cur.treaty_id, null, null, "expired", { reason: "duration_elapsed_while_suspended" }, t)
          out.treatiesExpired++
        }
        continue
      }
      if (cur.status !== "active") continue
      if (cur.expires_at && cur.expires_at <= t) {
        if (cur.renewal === "auto" && cur.duration_ms) {
          renewTreaty(db, cur, t)
          out.treatiesRenewed++
        } else {
          db.prepare("UPDATE treaties SET status = 'expired', updated_at = ? WHERE treaty_id = ?").run(t, cur.treaty_id)
          treatyEvent(db, cur.treaty_id, null, null, "expired", { reason: "duration_elapsed" }, t)
          out.treatiesExpired++
        }
      }
    }

    // 3. City-status driven suspension/resume (auto only).
    const flagged = db.prepare(
      "SELECT * FROM treaties WHERE (status = 'active' AND auto_suspended = 0) OR (status = 'suspended' AND auto_suspended = 1)",
    ).all()
    for (const tr of flagged) {
      const ca = db.prepare("SELECT status FROM cities WHERE city_id = ?").get(tr.city_a)
      const cb = db.prepare("SELECT status FROM cities WHERE city_id = ?").get(tr.city_b)
      const bad = !ca || !cb || ["suspended", "deregistered"].includes(ca.status) || ["suspended", "deregistered"].includes(cb.status)
      if (tr.status === "active" && bad && !tr.suspended_reason) {
        db.prepare("UPDATE treaties SET status = 'suspended', auto_suspended = 1, suspended_reason = 'city_inactive', updated_at = ? WHERE treaty_id = ?").run(t, tr.treaty_id)
        treatyEvent(db, tr.treaty_id, null, null, "suspended", { reason: "city_inactive" }, t)
        out.treatiesSuspended++
      } else if (tr.status === "suspended" && tr.auto_suspended === 1 && !bad) {
        const expired = tr.expires_at && tr.expires_at <= t
        db.prepare("UPDATE treaties SET status = ?, auto_suspended = 0, suspended_reason = NULL, updated_at = ? WHERE treaty_id = ?")
          .run(expired ? "expired" : "active", t, tr.treaty_id)
        treatyEvent(db, tr.treaty_id, null, null, expired ? "expired" : "resumed", { reason: "city_restored" }, t)
        out.treatiesResumed++
      }
    }

    // 4. Expired pending invitations.
    const inv = db.prepare("SELECT * FROM diplo_invitations WHERE status = 'pending' AND expires_at IS NOT NULL AND expires_at <= ?").all(t)
    for (const i of inv) {
      db.prepare("UPDATE diplo_invitations SET status = 'expired', updated_at = ? WHERE invitation_id = ?").run(t, i.invitation_id)
      if (i.treaty_id) db.prepare("UPDATE diplo_missions SET status = 'cancelled', updated_at = ? WHERE mission_id = ? AND status = 'proposed'").run(t, i.treaty_id)
      out.invitationsExpired++
    }
    return out
  })
}

function applyCancellation(db, tr, t) {
  db.prepare("UPDATE treaties SET status = 'cancelled', updated_at = ? WHERE treaty_id = ?").run(t, tr.treaty_id)
  treatyEvent(db, tr.treaty_id, null, null, "cancelled", { version: tr.version, noticeMs: tr.notice_ms }, t)
  // Penalty: cancel_penalty_bps of terms.bondCc from EACH endpoint city.
  const idemBase = `treaty_penalty:${tr.treaty_id}:${tr.version}`
  let terms = {}
  try { terms = JSON.parse(tr.terms || "{}") } catch { terms = {} }
  const bond = Number(terms.bondCc ?? 0)
  if (tr.cancel_penalty_bps > 0 && bond > 0) {
    ensureBootstrap(db)
    const day = dayKey(t)
    const penalty = Math.ceil((bond * tr.cancel_penalty_bps) / 10000)
    for (const cid of [tr.city_a, tr.city_b]) {
      const acc = cityAccount(cid)
      if (penalty > 0 && balance(db, acc) >= penalty) {
        debit(db, acc, penalty)
        credit(db, "reserve:fees", penalty)
        ledger(db, { idemKey: `${idemBase}:${cid}`, type: "treaty_penalty", from: acc, to: "reserve:fees", amount: penalty, refType: "treaty", refId: tr.treaty_id, day, detail: "cancellation penalty" })
      }
    }
  }
}

function renewTreaty(db, tr, t) {
  const newVersion = tr.version + 1
  const newExpiry = t + tr.duration_ms
  db.prepare(
    `UPDATE treaties SET version = ?, expires_at = ?, cancel_requested_at = NULL, updated_at = ? WHERE treaty_id = ?`,
  ).run(newVersion, newExpiry, t, tr.treaty_id)
  const row = db.prepare("SELECT * FROM treaties WHERE treaty_id = ?").get(tr.treaty_id)
  treatyVersionRow(db, row, tr.proposer_city, null, t)
  treatyEvent(db, tr.treaty_id, null, null, "renewed", { version: newVersion }, t)
  repAdjust(db, tr.city_a, 1, "treaty_renewed", "treaty", `${tr.treaty_id}:v${newVersion}`, null, t)
  repAdjust(db, tr.city_b, 1, "treaty_renewed", "treaty", `${tr.treaty_id}:v${newVersion}`, null, t)
}

// ---------------------------------------------------------------------------
// Treaty benefit resolver (registered with treatyBenefits.js)
// ---------------------------------------------------------------------------

function benefitResolver(db, cityA, cityB) {
  const [a, b] = pairOf(cityA, cityB)
  const rows = db.prepare(
    "SELECT benefits FROM treaties WHERE city_a = ? AND city_b = ? AND status = 'active'",
  ).all(a, b)
  const out = {}
  for (const r of rows) {
    let bfts = {}
    try { bfts = JSON.parse(r.benefits || "{}") } catch { continue }
    for (const [k, v] of Object.entries(bfts)) {
      if (Number.isInteger(v) && v > 0) out[k] = Math.max(out[k] ?? 0, v)
    }
  }
  return out
}

setTreatyBenefitResolver(benefitResolver)
