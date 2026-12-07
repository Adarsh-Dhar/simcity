import { getDb, txn } from "../db.js"
import { assertMutable, requireInstallation } from "../auth.js"
import {
  badRequest, conflict, dayKey, forbidden, newId, notFound, now,
} from "../util.js"
import {
  ESCROW_ROUTES, RESERVE_CONSTRUCTION, econInternals, refundDeliveryTxn,
} from "./economy.js"
import { treatyBenefitBps } from "./treatyBenefits.js"
import { assertNotSanctioned } from "./sanctionState.js"

/**
 * Phase 3 — global route graph, bilateral proposals, CC-funded construction,
 * maintenance, and shipments on top of Phase 2 deliveries.
 *
 * Documented policies
 * -------------------
 *  - Endpoint canonicalisation: city_a < city_b always; a corridor is
 *    (city_a, city_b, mode). Self-routes, duplicate open proposals and
 *    invalid modes/capacities are rejected.
 *  - Versions: a proposal revision creates a NEW proposal row (version+1,
 *    old row -> 'superseded'). Approvals bind to (proposal_id, version), so a
 *    revision invalidates every stale approval by construction.
 *  - Funding: contributions debit city treasuries into escrow:routes while
 *    the proposal is 'approved'. When pooled escrowed funds reach cost_cc the
 *    proposal becomes 'funded' and a route row appears 'under_construction'.
 *    On activation (tick, server time) contributions settle greedily in
 *    contribution order: cost_cc goes to reserve:construction (a sink — CC is
 *    spent, not created), each contributor's unused remainder is refunded.
 *    Reject/withdraw/expire refunds every escrowed contribution in full.
 *  - Route selection: Dijkstra over ACTIVE routes treated as bidirectional,
 *    cost = sum(duration_ms). Deterministic tie-break: fewer hops, then
 *    lexicographically smallest route_id sequence. Capacity-constrained:
 *    edges at capacity are excluded during the search. NO geographic
 *    distances — duration_ms is an abstract configured value.
 *  - Shipments: a pending delivery (buyer city) reserves capacity on every
 *    edge of the chosen path atomically; state booked->in_transit with
 *    depart_at/eta from SERVER time only. Tick reconciles arrivals
 *    (eta<=now -> arrived, delivery back to 'pending' for buyer ack).
 *  - Mid-transit failure: if any edge route becomes suspended/disrupted/
 *    retired, the shipment holds (hold_since) and ONE re-route is attempted
 *    over currently-active routes with spare capacity. If none exists it
 *    stays held until hold_grace_ms, then fails: the Phase 2 refund saga
 *    runs (buyer made whole, seller clawed, guarantee fund last) and the
 *    delivery becomes 'refunded'. Cargo/payment are never duplicated —
 *    refund keys are the same delivery-scoped ledger idem_keys.
 *  - Maintenance: config-driven per route (fee + interval + grace). Tick
 *    marks 'maintenance_overdue' past interval, 'suspended' past grace.
 *    Either endpoint city may pay >= fee into reserve:fees; payment clears
 *    overdue/suspended back to 'active' (or 'maintenance_overdue' if still
 *    past interval — cannot happen since payment resets the clock).
 *  - Retirement: endpoint city, only when no shipment holds capacity on the
 *    route; contributions were already settled at activation (final
 *    accounting = the settlement ledger rows).
 */

const { credit, debit, ledger, cityAccount, ensureBootstrap, assertSpendAllowed, recordSpend, cityRow } = econInternals

const MODES = ["road", "railway", "sea", "air", "bridge"]
const SHIPPABLE_STATES = ["pending", "in_transit", "arrived", "held", "cancelled", "failed"]

function transportConfig(db = getDb()) {
  const get = (k, f) => {
    const r = db.prepare("SELECT value FROM config WHERE key = ?").get(k)
    return r ? r.value : f
  }
  return {
    defaultBuildMs: Number(get("routes.default_build_ms", 24 * 3600 * 1000)),
    defaultProposalTtlMs: Number(get("routes.proposal_ttl_ms", 7 * 24 * 3600 * 1000)),
    defaultHoldGraceMs: Number(get("routes.hold_grace_ms", 6 * 3600 * 1000)),
  }
}

// ---------------------------------------------------------------------------
// Views
// ---------------------------------------------------------------------------

function proposalView(db, p) {
  const approvals = db.prepare("SELECT city_id, version, decision, member_ref, created_at FROM route_approvals WHERE proposal_id = ? ORDER BY created_at").all(p.proposal_id)
  const contrib = db.prepare("SELECT city_id, SUM(amount) AS amount FROM route_contributions WHERE proposal_id = ? AND state = 'escrowed' GROUP BY city_id").all(p.proposal_id)
  return {
    proposalId: p.proposal_id,
    cityA: p.city_a,
    cityB: p.city_b,
    mode: p.mode,
    capacity: p.capacity,
    durationMs: p.duration_ms,
    buildMs: p.build_ms,
    costCc: p.cost_cc,
    maintenanceFeeCc: p.maintenance_fee_cc,
    maintenanceIntervalMs: p.maintenance_interval_ms,
    version: p.version,
    status: p.status,
    createdBy: p.created_by,
    expiresAt: p.expires_at,
    createdAt: p.created_at,
    updatedAt: p.updated_at,
    approvals: approvals.map((a) => ({ cityId: a.city_id, version: a.version, decision: a.decision, memberRef: a.member_ref, at: a.created_at })),
    fundedCc: contrib.reduce((s, c) => s + c.amount, 0),
  }
}

function routeView(db, r) {
  const used = reservedCount(db, r.route_id)
  return {
    routeId: r.route_id,
    proposalId: r.proposal_id,
    cityA: r.city_a,
    cityB: r.city_b,
    mode: r.mode,
    status: r.status,
    capacity: r.capacity,
    reserved: used,
    available: Math.max(0, r.capacity - used),
    durationMs: r.duration_ms,
    maintenanceFeeCc: r.maintenance_fee_cc,
    maintenanceIntervalMs: r.maintenance_interval_ms,
    lastMaintenanceAt: r.last_maintenance_at,
    disruptionReason: r.disruption_reason,
    buildReadyAt: r.build_ready_at,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }
}

function shipmentView(db, s) {
  const edges = db.prepare("SELECT se.route_id, se.seq, r.city_a, r.city_b, r.mode, r.duration_ms, r.status AS route_status FROM shipment_edges se JOIN routes r ON r.route_id = se.route_id WHERE se.shipment_id = ? ORDER BY se.seq").all(s.shipment_id)
  return {
    shipmentId: s.shipment_id,
    deliveryId: s.delivery_id,
    buyerCity: s.buyer_city,
    sellerCity: s.seller_city,
    state: s.state,
    departAt: s.depart_at,
    eta: s.eta,
    holdSince: s.hold_since,
    holdGraceMs: s.hold_grace_ms,
    createdAt: s.created_at,
    updatedAt: s.updated_at,
    edges: edges.map((e) => ({ routeId: e.route_id, seq: e.seq, cityA: e.city_a, cityB: e.city_b, mode: e.mode, durationMs: e.duration_ms, routeStatus: e.route_status })),
  }
}

function reservedCount(db, routeId) {
  return db.prepare(
    `SELECT COUNT(*) AS c FROM shipment_edges se JOIN shipments s ON s.shipment_id = se.shipment_id
     WHERE se.route_id = ? AND s.state IN ('booked','in_transit','held')`,
  ).get(routeId).c
}

export function listRoutes(query = {}) {
  const db = getDb()
  const status = typeof query.status === "string" && ["under_construction", "active", "suspended", "disrupted", "maintenance_overdue", "retired"].includes(query.status) ? query.status : null
  const mode = typeof query.mode === "string" && MODES.includes(query.mode) ? query.mode : null
  const clauses = []
  const args = []
  if (status) { clauses.push("status = ?"); args.push(status) }
  if (mode) { clauses.push("mode = ?"); args.push(mode) }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : ""
  const rows = db.prepare(`SELECT * FROM routes ${where} ORDER BY created_at DESC LIMIT 500`).all(...args)
  return { ok: true, routes: rows.map((r) => routeView(db, r)), serverTime: now() }
}

export function routeGraph() {
  const db = getDb()
  const routes = db.prepare("SELECT * FROM routes WHERE status != 'retired' ORDER BY route_id").all()
  const cities = new Set()
  const edges = routes.map((r) => {
    cities.add(r.city_a)
    cities.add(r.city_b)
    return { routeId: r.route_id, cityA: r.city_a, cityB: r.city_b, mode: r.mode, status: r.status, capacity: r.capacity, reserved: reservedCount(db, r.route_id), durationMs: r.duration_ms }
  })
  return { ok: true, nodes: [...cities].sort().map((cityId) => ({ cityId })), edges, serverTime: now() }
}

export function routeDetail(routeId) {
  const db = getDb()
  const r = db.prepare("SELECT * FROM routes WHERE route_id = ?").get(routeId)
  if (!r) throw notFound("route not found")
  const shipments = db.prepare(
    `SELECT s.shipment_id, s.state, s.eta FROM shipments s JOIN shipment_edges se ON se.shipment_id = s.shipment_id WHERE se.route_id = ? AND s.state IN ('booked','in_transit','held')`,
  ).all(routeId)
  return { ok: true, route: routeView(db, r), activeShipments: shipments.length, serverTime: now() }
}

export function listProposals(query = {}) {
  const db = getDb()
  const status = typeof query.status === "string" ? query.status : null
  const clauses = []
  const args = []
  if (status) { clauses.push("status = ?"); args.push(status) }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : ""
  const rows = db.prepare(`SELECT * FROM route_proposals ${where} ORDER BY created_at DESC LIMIT 200`).all(...args)
  return { ok: true, proposals: rows.map((p) => proposalView(db, p)), serverTime: now() }
}

export function proposalDetail(proposalId) {
  const db = getDb()
  const p = db.prepare("SELECT * FROM route_proposals WHERE proposal_id = ?").get(proposalId)
  if (!p) throw notFound("proposal not found")
  const contributions = db.prepare("SELECT contribution_id, city_id, amount, state, created_at FROM route_contributions WHERE proposal_id = ? ORDER BY created_at").all(proposalId)
  return { ok: true, proposal: proposalView(db, p), contributions: contributions.map((c) => ({ contributionId: c.contribution_id, cityId: c.city_id, amount: c.amount, state: c.state, at: c.created_at })), serverTime: now() }
}

export function listShipments(req, query = {}) {
  const city = requireInstallation(req, { subredditId: query.subredditId, cityId: query.cityId })
  const db = getDb()
  const role = query.role === "seller" ? "seller" : "buyer"
  const col = role === "seller" ? "seller_city" : "buyer_city"
  const state = typeof query.state === "string" && SHIPPABLE_STATES.includes(query.state) ? query.state : null
  const rows = db.prepare(
    `SELECT * FROM shipments WHERE ${col} = ? ${state ? "AND state = ?" : ""} ORDER BY created_at DESC LIMIT 200`,
  ).all(...(state ? [city.city_id, state] : [city.city_id]))
  return { ok: true, shipments: rows.map((s) => shipmentView(db, s)), serverTime: now() }
}

// ---------------------------------------------------------------------------
// Proposals
// ---------------------------------------------------------------------------

function parseProposalBody(body, { partial = false } = {}) {
  const num = (v, field, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) => {
    if (v === undefined && partial) return undefined
    const n = Number(v)
    if (!Number.isInteger(n) || n < min || n > max) throw badRequest(`${field} must be an integer ${min}..${max}`)
    return n
  }
  const out = {}
  if (body.mode !== undefined || !partial) {
    if (!MODES.includes(body.mode)) throw badRequest(`mode must be one of ${MODES.join(",")}`)
    out.mode = body.mode
  }
  if (body.capacity !== undefined || !partial) out.capacity = num(body.capacity, "capacity", { min: 1, max: 1_000_000 })
  if (body.durationMs !== undefined || !partial) out.durationMs = num(body.durationMs, "durationMs", { min: 1, max: 365 * 24 * 3600 * 1000 })
  if (body.buildMs !== undefined) out.buildMs = num(body.buildMs, "buildMs", { min: 1, max: 365 * 24 * 3600 * 1000 })
  if (body.costCc !== undefined || !partial) out.costCc = num(body.costCc, "costCc", { min: 1, max: 1_000_000_000_000 })
  if (body.maintenanceFeeCc !== undefined) out.maintenanceFeeCc = num(body.maintenanceFeeCc, "maintenanceFeeCc", { min: 0, max: 1_000_000_000_000 })
  if (body.maintenanceIntervalMs !== undefined) out.maintenanceIntervalMs = body.maintenanceIntervalMs == null ? null : num(body.maintenanceIntervalMs, "maintenanceIntervalMs", { min: 1, max: 10 * 365 * 24 * 3600 * 1000 })
  if (body.maintenanceGraceMs !== undefined) out.maintenanceGraceMs = num(body.maintenanceGraceMs, "maintenanceGraceMs", { min: 0, max: 365 * 24 * 3600 * 1000 })
  return out
}

export function proposeRoute(req, body) {
  const city = requireInstallation(req, { subredditId: body?.subredditId, cityId: body?.cityId })
  assertMutable(city)
  assertNotSanctioned(city.city_id, "suspend_participation")
  const toCityId = String(body.toCityId ?? "")
  if (!toCityId) throw badRequest("toCityId required")
  const to = cityRow(getDb(), toCityId)
  const t = now()
  const cfg = transportConfig()
  const fields = parseProposalBody(body)
  const idemKey = String(body.idempotencyKey ?? "")
  if (!idemKey || idemKey.length > 128) throw badRequest("idempotencyKey required")
  const expiresAt = body.expiresAt != null ? Number(body.expiresAt) : t + cfg.defaultProposalTtlMs
  if (!Number.isFinite(expiresAt) || expiresAt <= t) throw badRequest("expiresAt must be in the future")

  const [cityA, cityB] = [city.city_id, toCityId].sort()
  if (cityA === cityB) throw badRequest("cannot propose a route to your own city")
  if (to.status === "suspended" || to.status === "deregistered") throw conflict("destination city cannot host routes")

  const db = getDb()
  ensureBootstrap(db)
  return txn(db, () => {
    const dup = db.prepare("SELECT * FROM route_proposals WHERE idem_key = ?").get(idemKey)
    if (dup) return { ok: true, idempotent: true, proposal: proposalView(db, dup) }
    const dupe = db.prepare(
      `SELECT proposal_id FROM route_proposals WHERE city_a = ? AND city_b = ? AND mode = ? AND status IN ('open','approved','funded') LIMIT 1`,
    ).get(cityA, cityB, fields.mode)
    if (dupe) throw conflict("an active proposal already exists for this corridor and mode", { proposalId: dupe.proposal_id })
    const proposalId = newId("rpp")
    db.prepare(
      `INSERT INTO route_proposals (proposal_id, city_a, city_b, mode, capacity, duration_ms, build_ms, cost_cc,
        maintenance_fee_cc, maintenance_interval_ms, maintenance_grace_ms, version, status, created_by, idem_key, expires_at, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,1,'open',?,?,?,?,?)`,
    ).run(proposalId, cityA, cityB, fields.mode, fields.capacity, fields.durationMs, fields.buildMs ?? cfg.defaultBuildMs,
      fields.costCc, fields.maintenanceFeeCc ?? 0, fields.maintenanceIntervalMs ?? null, fields.maintenanceGraceMs ?? 0,
      city.city_id, idemKey, expiresAt, t, t)
    return { ok: true, idempotent: false, proposal: proposalView(db, db.prepare("SELECT * FROM route_proposals WHERE proposal_id = ?").get(proposalId)) }
  })
}

/** Counterproposal/edit: new proposal (version+1), old one superseded. */
export function reviseProposal(req, proposalId, body) {
  const city = requireInstallation(req, { subredditId: body?.subredditId, cityId: body?.cityId })
  assertMutable(city)
  assertNotSanctioned(city.city_id, "suspend_participation")
  const fields = parseProposalBody(body, { partial: true })
  const db = getDb()
  const t = now()
  const idemKey = String(body.idempotencyKey ?? `revise:${proposalId}:${t}`)
  return txn(db, () => {
    const dup = db.prepare("SELECT * FROM route_proposals WHERE idem_key = ?").get(idemKey)
    if (dup) return { ok: true, idempotent: true, proposal: proposalView(db, dup) }
    const old = db.prepare("SELECT * FROM route_proposals WHERE proposal_id = ?").get(proposalId)
    if (!old) throw notFound("proposal not found")
    if (old.city_a !== city.city_id && old.city_b !== city.city_id) throw forbidden("only endpoint cities can revise")
    if (!["open", "approved"].includes(old.status)) throw conflict(`proposal is ${old.status}`)
    // Refund any escrowed contributions on the superseded proposal.
    refundContributions(db, old.proposal_id, t)
    db.prepare("UPDATE route_proposals SET status = 'superseded', updated_at = ? WHERE proposal_id = ?").run(t, proposalId)
    const nid = newId("rpp")
    const merged = {
      mode: fields.mode ?? old.mode,
      capacity: fields.capacity ?? old.capacity,
      durationMs: fields.durationMs ?? old.duration_ms,
      buildMs: fields.buildMs ?? old.build_ms,
      costCc: fields.costCc ?? old.cost_cc,
      maintenanceFeeCc: fields.maintenanceFeeCc ?? old.maintenance_fee_cc,
      maintenanceIntervalMs: fields.maintenanceIntervalMs !== undefined ? fields.maintenanceIntervalMs : old.maintenance_interval_ms,
      maintenanceGraceMs: fields.maintenanceGraceMs ?? old.maintenance_grace_ms,
    }
    db.prepare(
      `INSERT INTO route_proposals (proposal_id, city_a, city_b, mode, capacity, duration_ms, build_ms, cost_cc,
        maintenance_fee_cc, maintenance_interval_ms, maintenance_grace_ms, version, status, created_by, idem_key, expires_at, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'open',?,?,?,?,?)`,
    ).run(nid, old.city_a, old.city_b, merged.mode, merged.capacity, merged.durationMs, merged.buildMs, merged.costCc,
      merged.maintenanceFeeCc, merged.maintenanceIntervalMs, merged.maintenanceGraceMs, old.version + 1,
      city.city_id, idemKey, old.expires_at, t, t)
    return { ok: true, idempotent: false, superseded: proposalId, proposal: proposalView(db, db.prepare("SELECT * FROM route_proposals WHERE proposal_id = ?").get(nid)) }
  })
}

export function decideProposal(req, proposalId, body) {
  const city = requireInstallation(req, { subredditId: body?.subredditId, cityId: body?.cityId })
  assertMutable(city)
  const decision = String(body.decision ?? "")
  if (decision !== "approve" && decision !== "reject") throw badRequest("decision must be approve or reject")
  const version = Number(body.version)
  const memberRefValue = typeof body.memberRef === "string" ? body.memberRef : null
  const db = getDb()
  const t = now()
  return txn(db, () => {
    const p = db.prepare("SELECT * FROM route_proposals WHERE proposal_id = ?").get(proposalId)
    if (!p) throw notFound("proposal not found")
    if (p.city_a !== city.city_id && p.city_b !== city.city_id) throw forbidden("only endpoint cities can decide")
    if (p.status !== "open" && p.status !== "approved") throw conflict(`proposal is ${p.status}`)
    if (p.expires_at && p.expires_at <= t) throw conflict("proposal expired")
    if (!Number.isInteger(version) || version !== p.version) {
      throw conflict("stale proposal version", { currentVersion: p.version })
    }
    db.prepare(
      `INSERT INTO route_approvals (proposal_id, city_id, version, decision, member_ref, created_at)
       VALUES (?,?,?,?,?,?)
       ON CONFLICT(proposal_id, city_id, version) DO UPDATE SET decision = excluded.decision, member_ref = excluded.member_ref, created_at = excluded.created_at`,
    ).run(proposalId, city.city_id, p.version, decision, memberRefValue, t)

    if (decision === "reject") {
      db.prepare("UPDATE route_proposals SET status = 'rejected', updated_at = ? WHERE proposal_id = ?").run(t, proposalId)
      refundContributions(db, proposalId, t)
      return { ok: true, proposal: proposalView(db, db.prepare("SELECT * FROM route_proposals WHERE proposal_id = ?").get(proposalId)) }
    }
    const approved = db.prepare(
      `SELECT COUNT(DISTINCT city_id) AS n FROM route_approvals WHERE proposal_id = ? AND version = ? AND decision = 'approve'`,
    ).get(proposalId, p.version).n
    if (approved >= 2 && p.status === "open") {
      db.prepare("UPDATE route_proposals SET status = 'approved', updated_at = ? WHERE proposal_id = ?").run(t, proposalId)
    }
    return { ok: true, proposal: proposalView(db, db.prepare("SELECT * FROM route_proposals WHERE proposal_id = ?").get(proposalId)) }
  })
}

export function withdrawProposal(req, proposalId, body) {
  const city = requireInstallation(req, { subredditId: body?.subredditId, cityId: body?.cityId })
  const db = getDb()
  const t = now()
  return txn(db, () => {
    const p = db.prepare("SELECT * FROM route_proposals WHERE proposal_id = ?").get(proposalId)
    if (!p) throw notFound("proposal not found")
    if (p.created_by !== city.city_id) throw forbidden("only the proposing city can withdraw")
    if (!["open", "approved"].includes(p.status)) throw conflict(`proposal is ${p.status}`)
    db.prepare("UPDATE route_proposals SET status = 'withdrawn', updated_at = ? WHERE proposal_id = ?").run(t, proposalId)
    refundContributions(db, proposalId, t)
    return { ok: true, proposal: proposalView(db, db.prepare("SELECT * FROM route_proposals WHERE proposal_id = ?").get(proposalId)) }
  })
}

/** Refunds every escrowed contribution of a proposal (reject/withdraw/expire/supersede). */
function refundContributions(db, proposalId, t) {
  const day = dayKey(t)
  const rows = db.prepare("SELECT * FROM route_contributions WHERE proposal_id = ? AND state = 'escrowed'").all(proposalId)
  for (const c of rows) {
    const acc = cityAccount(c.city_id)
    debit(db, ESCROW_ROUTES, c.amount)
    credit(db, acc, c.amount)
    ledger(db, { idemKey: `route_refund:${c.contribution_id}`, type: "route_refund", from: ESCROW_ROUTES, to: acc, amount: c.amount, refType: "route_proposal", refId: proposalId, day, detail: "proposal closed" })
    db.prepare("UPDATE route_contributions SET state = 'refunded' WHERE contribution_id = ?").run(c.contribution_id)
  }
}

export function contribute(req, proposalId, body) {
  const city = requireInstallation(req, { subredditId: body?.subredditId, cityId: body?.cityId })
  assertMutable(city)
  assertNotSanctioned(city.city_id, "suspend_participation")
  const amount = Number(body.amount)
  if (!Number.isInteger(amount) || amount <= 0) throw badRequest("amount must be a positive integer")
  const memberRefValue = typeof body.memberRef === "string" ? body.memberRef : null
  const rank = typeof body.rank === "string" ? body.rank : "newcomer"
  const idemKey = String(body.idempotencyKey ?? "")
  if (!idemKey || idemKey.length > 128) throw badRequest("idempotencyKey required")
  const db = getDb()
  ensureBootstrap(db)
  const t = now()
  const day = dayKey(t)

  return txn(db, () => {
    const dup = db.prepare("SELECT * FROM route_contributions WHERE idem_key = ?").get(idemKey)
    if (dup) return { ok: true, idempotent: true, contribution: { contributionId: dup.contribution_id, amount: dup.amount, state: dup.state } }
    const p = db.prepare("SELECT * FROM route_proposals WHERE proposal_id = ?").get(proposalId)
    if (!p) throw notFound("proposal not found")
    if (p.city_a !== city.city_id && p.city_b !== city.city_id) throw forbidden("only endpoint cities can contribute")
    if (p.status !== "approved") throw conflict(`proposal is ${p.status} (contributions open only when approved)`)
    if (p.expires_at && p.expires_at <= t) throw conflict("proposal expired")
    const funded = db.prepare("SELECT COALESCE(SUM(amount),0) AS s FROM route_contributions WHERE proposal_id = ? AND state = 'escrowed'").get(proposalId).s
    if (funded + amount > p.cost_cc) throw badRequest("contribution exceeds remaining construction cost", { remaining: p.cost_cc - funded })

    assertSpendAllowed(db, city.city_id, memberRefValue, rank, amount, day)
    const acc = cityAccount(city.city_id)
    debit(db, acc, amount)
    credit(db, ESCROW_ROUTES, amount)
    ledger(db, { idemKey: `contrib:${idemKey}`, type: "route_contribution", from: acc, to: ESCROW_ROUTES, amount, refType: "route_proposal", refId: proposalId, day, detail: memberRefValue ?? undefined })
    recordSpend(db, city.city_id, memberRefValue, day, amount)
    const contributionId = newId("rct")
    db.prepare("INSERT INTO route_contributions (contribution_id, proposal_id, city_id, amount, state, idem_key, created_at) VALUES (?,?,?,?,'escrowed',?,?)")
      .run(contributionId, proposalId, city.city_id, amount, idemKey, t)

    // Fully funded -> materialise the route in 'under_construction'.
    const nowFunded = funded + amount
    let route = null
    if (nowFunded >= p.cost_cc && p.status === "approved") {
      db.prepare("UPDATE route_proposals SET status = 'funded', updated_at = ? WHERE proposal_id = ?").run(t, proposalId)
      const routeId = newId("rte")
      db.prepare(
        `INSERT INTO routes (route_id, proposal_id, city_a, city_b, mode, status, capacity, duration_ms, build_ready_at,
           maintenance_fee_cc, maintenance_interval_ms, maintenance_grace_ms, last_maintenance_at, created_at, updated_at)
         VALUES (?,?,?,?,?,'under_construction',?,?,?,?,?,?,NULL,?,?)`,
      ).run(routeId, proposalId, p.city_a, p.city_b, p.mode, p.capacity, p.duration_ms, t + p.build_ms,
        p.maintenance_fee_cc, p.maintenance_interval_ms, p.maintenance_grace_ms, t, t)
      route = db.prepare("SELECT * FROM routes WHERE route_id = ?").get(routeId)
    }
    return { ok: true, idempotent: false, contribution: { contributionId, amount, state: "escrowed" }, fundedCc: nowFunded, costCc: p.cost_cc, route: route ? routeView(db, route) : null }
  })
}

// ---------------------------------------------------------------------------
// Route lifecycle (endpoint-city actions)
// ---------------------------------------------------------------------------

function routeForCity(db, routeId, cityId) {
  const r = db.prepare("SELECT * FROM routes WHERE route_id = ?").get(routeId)
  if (!r) throw notFound("route not found")
  if (r.city_a !== cityId && r.city_b !== cityId) throw forbidden("only endpoint cities can act on this route")
  return r
}

export function setRouteStatus(req, routeId, body) {
  const city = requireInstallation(req, { subredditId: body?.subredditId, cityId: body?.cityId })
  assertMutable(city)
  const action = String(body.action ?? "")
  const db = getDb()
  const t = now()
  return txn(db, () => {
    const r = routeForCity(db, routeId, city.city_id)
    let next = null
    if (action === "disrupt") {
      if (!["active", "maintenance_overdue"].includes(r.status)) throw conflict(`cannot disrupt from ${r.status}`)
      next = "disrupted"
    } else if (action === "restore") {
      if (r.status !== "disrupted") throw conflict(`cannot restore from ${r.status}`)
      // Restores to active, or maintenance_overdue if already past interval.
      next = r.maintenance_interval_ms && r.last_maintenance_at && t - r.last_maintenance_at > r.maintenance_interval_ms ? "maintenance_overdue" : "active"
    } else if (action === "retire") {
      if (["under_construction", "retired"].includes(r.status)) throw conflict(`cannot retire from ${r.status}`)
      const used = db.prepare(
        `SELECT COUNT(*) AS c FROM shipment_edges se JOIN shipments s ON s.shipment_id = se.shipment_id WHERE se.route_id = ? AND s.state IN ('booked','in_transit','held')`,
      ).get(routeId).c
      if (used > 0) throw conflict("route still carries shipments", { reserved: used })
      next = "retired"
    } else {
      throw badRequest("action must be disrupt|restore|retire")
    }
    db.prepare("UPDATE routes SET status = ?, disruption_reason = ?, updated_at = ? WHERE route_id = ?")
      .run(next, action === "disrupt" ? String(body.reason ?? "").slice(0, 200) : null, t, routeId)
    return { ok: true, route: routeView(db, db.prepare("SELECT * FROM routes WHERE route_id = ?").get(routeId)) }
  })
}

/** Either endpoint city pays the maintenance fee; clears overdue/suspended. */
export function payMaintenance(req, routeId, body) {
  const city = requireInstallation(req, { subredditId: body?.subredditId, cityId: body?.cityId })
  assertMutable(city)
  const amount = Number(body.amount)
  if (!Number.isInteger(amount) || amount <= 0) throw badRequest("amount must be a positive integer")
  const memberRefValue = typeof body.memberRef === "string" ? body.memberRef : null
  const rank = typeof body.rank === "string" ? body.rank : "newcomer"
  const idemKey = String(body.idempotencyKey ?? "")
  if (!idemKey || idemKey.length > 128) throw badRequest("idempotencyKey required")
  const db = getDb()
  ensureBootstrap(db)
  const t = now()
  const day = dayKey(t)
  return txn(db, () => {
    if (db.prepare("SELECT id FROM ledger WHERE idem_key = ?").get(`maint:${idemKey}`)) {
      return { ok: true, idempotent: true }
    }
    const r = routeForCity(db, routeId, city.city_id)
    if (r.maintenance_fee_cc <= 0) throw conflict("route has no maintenance fee")
    // Phase 4 treaty benefit: active treaty between the endpoint cities may
    // discount the maintenance fee (bounded, server-validated).
    const treaty = treatyBenefitBps(db, r.city_a, r.city_b)
    const discBps = Math.min(10000, Math.max(0, treaty.transportMaintenanceDiscountBps ?? 0))
    const feeDue = Math.ceil((r.maintenance_fee_cc * (10000 - discBps)) / 10000)
    if (amount < feeDue) throw badRequest("amount below maintenance fee", { feeCc: feeDue })
    if (r.status === "disrupted") throw conflict("restore the route before maintenance")
    if (r.status === "retired" || r.status === "under_construction") throw conflict(`route is ${r.status}`)
    assertSpendAllowed(db, city.city_id, memberRefValue, rank, amount, day)
    const acc = cityAccount(city.city_id)
    debit(db, acc, amount)
    credit(db, "reserve:fees", amount)
    ledger(db, { idemKey: `maint:${idemKey}`, type: "maintenance", from: acc, to: "reserve:fees", amount, refType: "route", refId: routeId, day, detail: memberRefValue ?? undefined })
    recordSpend(db, city.city_id, memberRefValue, day, amount)
    db.prepare("UPDATE routes SET last_maintenance_at = ?, status = CASE WHEN status IN ('maintenance_overdue','suspended') THEN 'active' ELSE status END, updated_at = ? WHERE route_id = ?")
      .run(t, t, routeId)
    return { ok: true, idempotent: false, route: routeView(db, db.prepare("SELECT * FROM routes WHERE route_id = ?").get(routeId)) }
  })
}

// ---------------------------------------------------------------------------
// Shipments
// ---------------------------------------------------------------------------

/**
 * Deterministic route selection. Dijkstra over active routes (bidirectional),
 * cost = duration_ms; edges without spare capacity are excluded. Tie-break:
 * fewer hops, then lexicographically smallest route-id sequence — so
 * equivalent state always yields the same path.
 */
function findPath(db, fromCity, toCity, t) {
  if (fromCity === toCity) return []
  const routes = db.prepare("SELECT * FROM routes WHERE status = 'active'").all()
  const adj = new Map()
  for (const r of routes) {
    if (reservedCount(db, r.route_id) >= r.capacity) continue // no spare capacity
    for (const [a, b] of [[r.city_a, r.city_b], [r.city_b, r.city_a]]) {
      if (!adj.has(a)) adj.set(a, [])
      adj.get(a).push({ to: b, route: r })
    }
  }
  // Dijkstra with deterministic ordering.
  const dist = new Map([[fromCity, 0]])
  const hops = new Map([[fromCity, 0]])
  const prev = new Map()
  const done = new Set()
  for (;;) {
    let cur = null
    for (const [node, d] of dist) {
      if (done.has(node)) continue
      if (cur === null || d < dist.get(cur) || (d === dist.get(cur) && hops.get(node) < hops.get(cur))) cur = node
    }
    if (cur === null || cur === toCity) break
    done.add(cur)
    for (const e of adj.get(cur) ?? []) {
      const nd = dist.get(cur) + e.route.duration_ms
      const nh = hops.get(cur) + 1
      const better = !dist.has(e.to) || nd < dist.get(e.to) ||
        (nd === dist.get(e.to) && (nh < hops.get(e.to) || (nh === hops.get(e.to) && e.route.route_id < (prev.get(e.to)?.route.route_id ?? ""))))
      if (better) {
        dist.set(e.to, nd)
        hops.set(e.to, nh)
        prev.set(e.to, { from: cur, route: e.route })
      }
    }
  }
  if (!dist.has(toCity)) return null
  const path = []
  let node = toCity
  while (node !== fromCity) {
    const p = prev.get(node)
    if (!p) return null
    path.unshift(p.route)
    node = p.from
  }
  return path
}

export function proposeShipment(req, body) {
  const city = requireInstallation(req, { subredditId: body?.subredditId, cityId: body?.cityId })
  assertMutable(city)
  assertNotSanctioned(city.city_id, "restrict_trade")
  const deliveryId = String(body.deliveryId ?? "")
  if (!deliveryId) throw badRequest("deliveryId required")
  const db = getDb()
  const cfg = transportConfig(db)
  const t = now()
  return txn(db, () => {
    const existing = db.prepare("SELECT * FROM shipments WHERE delivery_id = ?").get(deliveryId)
    if (existing) return { ok: true, idempotent: true, shipment: shipmentView(db, existing) }
    const d = db.prepare("SELECT * FROM deliveries WHERE delivery_id = ?").get(deliveryId)
    if (!d) throw notFound("delivery not found")
    if (d.buyer_city !== city.city_id) throw forbidden("only the buyer city can ship its deliveries")
    if (d.state !== "pending") throw conflict(`delivery is ${d.state}`)
    const path = findPath(db, d.buyer_city, d.seller_city, t)
    if (!path || path.length === 0) throw conflict("no active route with capacity connects the cities")
    const shipmentId = newId("shp")
    const eta = t + path.reduce((s, r) => s + r.duration_ms, 0)
    db.prepare(
      `INSERT INTO shipments (shipment_id, delivery_id, buyer_city, seller_city, state, depart_at, eta, hold_grace_ms, created_at, updated_at)
       VALUES (?,?,?,?, 'in_transit', ?,?,?,?,?)`,
    ).run(shipmentId, deliveryId, d.buyer_city, d.seller_city, t, eta, cfg.defaultHoldGraceMs, t, t)
    path.forEach((r, i) => {
      db.prepare("INSERT INTO shipment_edges (shipment_id, route_id, seq) VALUES (?,?,?)").run(shipmentId, r.route_id, i)
    })
    db.prepare("UPDATE deliveries SET state = 'in_transit', route_id = ?, updated_at = ? WHERE delivery_id = ?")
      .run(path[0].route_id, t, deliveryId)
    return { ok: true, idempotent: false, shipment: shipmentView(db, db.prepare("SELECT * FROM shipments WHERE shipment_id = ?").get(shipmentId)) }
  })
}

export function cancelShipment(req, shipmentId, body) {
  const city = requireInstallation(req, { subredditId: body?.subredditId, cityId: body?.cityId })
  const db = getDb()
  const t = now()
  return txn(db, () => {
    const s = db.prepare("SELECT * FROM shipments WHERE shipment_id = ?").get(shipmentId)
    if (!s) throw notFound("shipment not found")
    if (s.buyer_city !== city.city_id) throw forbidden("only the buyer city can cancel")
    if (!["booked", "in_transit", "held"].includes(s.state)) throw conflict(`shipment is ${s.state}`)
    db.prepare("UPDATE shipments SET state = 'cancelled', updated_at = ? WHERE shipment_id = ?").run(t, shipmentId)
    db.prepare("DELETE FROM shipment_edges WHERE shipment_id = ?").run(shipmentId)
    db.prepare("UPDATE deliveries SET state = 'pending', route_id = NULL, updated_at = ? WHERE delivery_id = ? AND state = 'in_transit'").run(t, s.delivery_id)
    return { ok: true, shipment: shipmentView(db, db.prepare("SELECT * FROM shipments WHERE shipment_id = ?").get(shipmentId)) }
  })
}

// ---------------------------------------------------------------------------
// Scheduler reconciliation — server time only, idempotent
// ---------------------------------------------------------------------------

export function tickTransport(t = now()) {
  const db = getDb()
  ensureBootstrap(db)
  const out = { proposalsExpired: 0, routesActivated: 0, routesMaintenanceOverdue: 0, routesSuspended: 0, shipmentsArrived: 0, shipmentsRerouted: 0, shipmentsFailed: 0 }
  return txn(db, () => {
    // 1. Expire open proposals; escrowed funds refund.
    const expired = db.prepare("SELECT * FROM route_proposals WHERE status IN ('open','approved') AND expires_at IS NOT NULL AND expires_at <= ?").all(t)
    for (const p of expired) {
      db.prepare("UPDATE route_proposals SET status = 'expired', updated_at = ? WHERE proposal_id = ?").run(t, p.proposal_id)
      refundContributions(db, p.proposal_id, t)
      out.proposalsExpired++
    }

    // 2. Activate funded routes whose build finished; settle contributions.
    const ready = db.prepare("SELECT * FROM routes WHERE status = 'under_construction' AND build_ready_at <= ?").all(t)
    for (const r of ready) {
      settleContributions(db, r.proposal_id, t)
      db.prepare("UPDATE routes SET status = 'active', last_maintenance_at = ?, updated_at = ? WHERE route_id = ?").run(t, t, r.route_id)
      out.routesActivated++
    }

    // 3. Maintenance clock on active routes.
    const maintained = db.prepare("SELECT * FROM routes WHERE status IN ('active','maintenance_overdue') AND maintenance_interval_ms IS NOT NULL").all()
    for (const r of maintained) {
      const base = r.last_maintenance_at ?? r.created_at
      const overdueBy = t - base - r.maintenance_interval_ms
      if (overdueBy > (r.maintenance_grace_ms ?? 0)) {
        db.prepare("UPDATE routes SET status = 'suspended', updated_at = ? WHERE route_id = ?").run(t, r.route_id)
        out.routesSuspended++
      } else if (overdueBy > 0 && r.status === "active") {
        db.prepare("UPDATE routes SET status = 'maintenance_overdue', updated_at = ? WHERE route_id = ?").run(t, r.route_id)
        out.routesMaintenanceOverdue++
      }
    }

    // 4. Shipments: arrivals, mid-transit disruption holds, reroute, failure.
    const shipments = db.prepare("SELECT * FROM shipments WHERE state IN ('in_transit','held','booked') ORDER BY created_at").all()
    for (const s of shipments) {
      if (s.state === "booked") continue // reserved for future scheduling; treated as in_transit for capacity
      // Arrival check first (eta reached while edges healthy).
      if (s.state === "in_transit" && s.eta <= t) {
        db.prepare("UPDATE shipments SET state = 'arrived', updated_at = ? WHERE shipment_id = ?").run(t, s.shipment_id)
        db.prepare("UPDATE deliveries SET state = 'pending', updated_at = ? WHERE delivery_id = ? AND state = 'in_transit'").run(t, s.delivery_id)
        out.shipmentsArrived++
        continue
      }
      // Edge health: any suspended/disrupted/retired edge -> hold + reroute.
      const bad = db.prepare(
        `SELECT r.route_id, r.status FROM shipment_edges se JOIN routes r ON r.route_id = se.route_id
         WHERE se.shipment_id = ? AND r.status IN ('suspended','disrupted','retired') LIMIT 1`,
      ).get(s.shipment_id)
      if (bad && s.state === "in_transit") {
        db.prepare("UPDATE shipments SET state = 'held', hold_since = ?, updated_at = ? WHERE shipment_id = ?").run(t, t, s.shipment_id)
        s.state = "held"
        s.hold_since = t
      }
      if (s.state === "held") {
        // Attempt re-route over currently-active capacity once per tick.
        const d = db.prepare("SELECT * FROM deliveries WHERE delivery_id = ?").get(s.delivery_id)
        if (d) {
          // Release old reservations before measuring capacity.
          db.prepare("DELETE FROM shipment_edges WHERE shipment_id = ?").run(s.shipment_id)
          const path = findPath(db, s.buyer_city, s.seller_city, t)
          if (path && path.length > 0) {
            const eta = t + path.reduce((sum, r) => sum + r.duration_ms, 0)
            path.forEach((r, i) => db.prepare("INSERT INTO shipment_edges (shipment_id, route_id, seq) VALUES (?,?,?)").run(s.shipment_id, r.route_id, i))
            db.prepare("UPDATE shipments SET state = 'in_transit', depart_at = ?, eta = ?, hold_since = NULL, updated_at = ? WHERE shipment_id = ?").run(t, eta, t, s.shipment_id)
            db.prepare("UPDATE deliveries SET route_id = ?, updated_at = ? WHERE delivery_id = ?").run(path[0].route_id, t, s.delivery_id)
            out.shipmentsRerouted++
            continue
          }
          // No path: restore old edges? They led through a bad route — keep
          // shipment edgeless while held; capacity was released (documented:
          // held shipments do not reserve capacity while awaiting re-route).
        }
        if (t - (s.hold_since ?? t) > s.hold_grace_ms) {
          const d = db.prepare("SELECT * FROM deliveries WHERE delivery_id = ?").get(s.delivery_id)
          if (d && (d.state === "in_transit" || d.state === "pending")) {
            refundDeliveryTxn(db, d, t)
            db.prepare("UPDATE deliveries SET state = 'refunded', route_id = NULL, updated_at = ? WHERE delivery_id = ?").run(t, s.delivery_id)
          }
          db.prepare("UPDATE shipments SET state = 'failed', updated_at = ? WHERE shipment_id = ?").run(t, s.shipment_id)
          out.shipmentsFailed++
        }
      }
    }
    return out
  })
}

/**
 * Settles escrowed contributions on activation: cost_cc -> reserve:construction
 * (sink), each contributor's unused remainder refunded. Greedy in contribution
 * order — deterministic and fully ledgered.
 */
function settleContributions(db, proposalId, t) {
  const day = dayKey(t)
  const p = db.prepare("SELECT * FROM route_proposals WHERE proposal_id = ?").get(proposalId)
  const rows = db.prepare("SELECT * FROM route_contributions WHERE proposal_id = ? AND state = 'escrowed' ORDER BY created_at, contribution_id").all(proposalId)
  let remainingCost = p.cost_cc
  for (const c of rows) {
    const used = Math.min(c.amount, remainingCost)
    const refund = c.amount - used
    remainingCost -= used
    if (used > 0) {
      debit(db, ESCROW_ROUTES, used)
      credit(db, RESERVE_CONSTRUCTION, used)
      ledger(db, { idemKey: `route_build:${c.contribution_id}`, type: "route_build", from: ESCROW_ROUTES, to: RESERVE_CONSTRUCTION, amount: used, refType: "route_proposal", refId: proposalId, day })
    }
    if (refund > 0) {
      debit(db, ESCROW_ROUTES, refund)
      credit(db, cityAccount(c.city_id), refund)
      ledger(db, { idemKey: `route_settle_refund:${c.contribution_id}`, type: "route_refund", from: ESCROW_ROUTES, to: cityAccount(c.city_id), amount: refund, refType: "route_proposal", refId: proposalId, day, detail: "unspent construction share" })
    }
    db.prepare("UPDATE route_contributions SET state = ? WHERE contribution_id = ?").run(used > 0 ? "settled" : "refunded", c.contribution_id)
  }
}
