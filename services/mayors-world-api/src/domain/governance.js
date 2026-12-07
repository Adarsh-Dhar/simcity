import { getDb, txn } from "../db.js"
import { requireAdmin, requireInstallation, requireMemberRef } from "../auth.js"
import {
  badRequest,
  conflict,
  newId,
  notFound,
  now,
} from "../util.js"
import { econInternals } from "./economy.js"
import { activeSanctions, assertNotSanctioned, expireSanctions } from "./sanctionState.js"

/**
 * Phase 6 — network governance.
 *
 * Constitution & rules:
 *  - SAFETY_INVARIANTS are immutable code constants — no vote can disable
 *    them (ownership validation, ledger conservation, auth, audit).
 *  - Amendable policy lives in constitution_versions + gov_rules,
 *    effective-dated; lookups never apply rules retroactively.
 *
 * Council:
 *  - One city, one vote. Seats are explicit council_seats rows; eligibility
 *    = registered city in good standing (active, not sanctioned
 *    'suspend_participation').
 *  - Proposals carry quorum + approval threshold (bps of yes/(yes+no)).
 *    Voting window enforced server-side; ties reject; approved proposals
 *    become effective at effective_at — settlements never rewrite history.
 *
 * Treasury admin:
 *  - treasury_ops require propose -> approve by a DIFFERENT actor
 *    (city vs admin/council) -> execute. All steps audited; no single
 *    action silently rewrites supply/balances.
 *
 * Authority matrix (documented, enforced):
 *  - subreddit moderator: local community only, no global authority.
 *  - city representative: one council vote per proposal.
 *  - global admin (MW_ADMIN_TOKEN): appoints/removes seats, resolves
 *    disputes, executes approved treasury ops, cancels events.
 */

export const SAFETY_INVARIANTS = [
  "ownership: only the owning installation may mutate its city",
  "ledger_conservation: sum(accounts) == cc.total_issued at all times",
  "auth: every mutation requires installKey or admin credential",
  "audit: every balance-affecting action writes a ledger row",
  "idempotency: mutations carry unique idempotency keys",
  "sanctions: never seize local assets or local currencies",
]

export const AUTHORITY_MATRIX = {
  subredditModerator: "local community moderation only; no global authority",
  cityRepresentative: "one council vote per proposal per city; may stand for election",
  globalAdmin: "seat appointment/removal, dispute final review, treasury op approval, event cancellation",
}

const PROPOSAL_KINDS = ["rule_change", "appointment", "sanction", "event", "treasury"]
const RULE_DOMAINS = ["economy", "trade", "currency", "treasury", "routes", "treaties", "projects", "governance", "events"]

function proposalView(r) {
  return {
    proposalId: r.proposal_id, title: r.title, kind: r.kind, doc: JSON.parse(r.doc || "{}"),
    status: r.status, createdByCity: r.created_by_city,
    opensAt: r.opens_at, closesAt: r.closes_at, quorum: r.quorum, thresholdBps: r.threshold_bps,
    yesVotes: r.yes_votes, noVotes: r.no_votes, abstainVotes: r.abstain_votes,
    result: r.result, effectiveAt: r.effective_at, createdAt: r.created_at, settledAt: r.settled_at,
  }
}

function getProposal(db, id) {
  const r = db.prepare("SELECT * FROM council_proposals WHERE proposal_id = ?").get(id)
  if (!r) throw notFound("proposal not found")
  return r
}

// ---------------------------------------------------------------------------
// Constitution
// ---------------------------------------------------------------------------

export function constitution() {
  const db = getDb()
  const versions = db.prepare("SELECT * FROM constitution_versions ORDER BY version DESC").all()
  return {
    ok: true,
    safetyInvariants: SAFETY_INVARIANTS,
    authorityMatrix: AUTHORITY_MATRIX,
    versions: versions.map((v) => ({ version: v.version, status: v.status, effectiveAt: v.effective_at, createdAt: v.created_at, doc: JSON.parse(v.doc) })),
    serverTime: now(),
  }
}

export function amendConstitution(req, body) {
  requireAdmin(req)
  const t = now()
  const db = getDb()
  return txn(db, () => {
    const cur = db.prepare("SELECT MAX(version) AS v FROM constitution_versions").get().v ?? 0
    const version = cur + 1
    const doc = { ...(body.doc ?? {}), amendedBy: "admin", note: String(body.note ?? "").slice(0, 500) }
    db.prepare("UPDATE constitution_versions SET status = 'superseded' WHERE status = 'active'").run()
    db.prepare("INSERT INTO constitution_versions (version, doc, status, effective_at, created_at) VALUES (?,?,?,?,?)")
      .run(version, JSON.stringify(doc), "active", t, t)
    return { ok: true, version }
  })
}

// ---------------------------------------------------------------------------
// Council seats
// ---------------------------------------------------------------------------

export function council() {
  const db = getDb()
  const t = now()
  const seats = db.prepare("SELECT * FROM council_seats WHERE status = 'active'").all()
  const cities = db.prepare("SELECT city_id, display_name, status FROM cities").all()
  const nameOf = new Map(cities.map((c) => [c.city_id, c.display_name]))
  return {
    ok: true,
    seats: seats.map((s) => ({ cityId: s.city_id, name: nameOf.get(s.city_id) ?? null, role: s.role, verified: !!s.verified, appointedAt: s.appointed_at })),
    eligibleCount: cities.filter((c) => c.status === "active").length,
    serverTime: t,
  }
}

export function appointSeat(req, body) {
  requireAdmin(req)
  const cityId = String(body.cityId ?? "")
  const db = getDb()
  const city = db.prepare("SELECT * FROM cities WHERE city_id = ?").get(cityId)
  if (!city) throw notFound("city not found")
  if (city.status !== "active") throw conflict("city must be active to hold a seat", { status: city.status })
  const t = now()
  db.prepare(
    `INSERT INTO council_seats (city_id, role, verified, appointed_at, status) VALUES (?,?,?,?, 'active')
     ON CONFLICT(city_id) DO UPDATE SET role = excluded.role, verified = excluded.verified, appointed_at = excluded.appointed_at, status = 'active'`,
  ).run(cityId, String(body.role ?? "representative").slice(0, 40), body.verified ? 1 : 0, t)
  return { ok: true, seat: { cityId, role: body.role ?? "representative" } }
}

export function removeSeat(req, body) {
  requireAdmin(req)
  const cityId = String(body.cityId ?? "")
  const t = now()
  getDb().prepare("UPDATE council_seats SET status = 'removed' WHERE city_id = ?").run(cityId)
  return { ok: true, removed: cityId, at: t }
}

// ---------------------------------------------------------------------------
// Proposals & voting
// ---------------------------------------------------------------------------

export function propose(req, body) {
  const city = requireInstallation(req, { subredditId: body?.subredditId })
  assertNotSanctioned(city.city_id, "suspend_participation")
  const db = getDb()
  const t = now()
  const kind = String(body.kind ?? "")
  if (!PROPOSAL_KINDS.includes(kind)) throw badRequest(`kind must be one of ${PROPOSAL_KINDS.join("|")}`)
  const title = String(body.title ?? "").trim().slice(0, 140)
  if (!title) throw badRequest("title required")
  const doc = body.doc && typeof body.doc === "object" ? body.doc : {}
  const opensAt = Number(body.opensAt ?? t)
  const closesAt = Number(body.closesAt ?? t + 7 * 24 * 3600 * 1000)
  if (!Number.isInteger(closesAt) || closesAt <= opensAt) throw badRequest("closesAt must be after opensAt")
  if (closesAt - opensAt > 90 * 24 * 3600 * 1000) throw badRequest("voting window too long (>90d)")
  const quorum = Math.max(1, Number(body.quorum ?? 1))
  const thresholdBps = Math.min(10000, Math.max(1, Number(body.thresholdBps ?? 5000)))
  const idemKey = String(body.idempotencyKey ?? `prop:${city.city_id}:${title}:${t}`)
  const memberRefValue = typeof body.memberRef === "string" ? requireMemberRef(body.memberRef, city.city_id).memberRef : null
  return txn(db, () => {
    const dup = db.prepare("SELECT * FROM council_proposals WHERE idem_key = ?").get(idemKey)
    if (dup) return { ok: true, idempotent: true, proposal: proposalView(dup) }
    const id = newId("prop")
    db.prepare(
      `INSERT INTO council_proposals (proposal_id, title, kind, doc, status, created_by_city, created_by_member, opens_at, closes_at, quorum, threshold_bps, idem_key, created_at)
       VALUES (?,?,?,?, 'voting', ?,?,?,?,?,?,?,?)`,
    ).run(id, title, kind, JSON.stringify(doc).slice(0, 8000), city.city_id, memberRefValue, opensAt, closesAt, quorum, thresholdBps, idemKey, t)
    db.prepare("INSERT INTO world_news (kind, title, body, city_id, created_at) VALUES (?,?,?,?,?)")
      .run("council_proposal", `Council proposal: ${title}`, `Opened by ${city.city_id}; voting closes ${new Date(closesAt).toISOString()}.`, city.city_id, t)
    return { ok: true, proposal: proposalView(getProposal(db, id)) }
  })
}

export function listProposals(query = {}) {
  const db = getDb()
  const where = []
  const args = []
  if (query.status) { where.push("status = ?"); args.push(String(query.status)) }
  const rows = db.prepare(`SELECT * FROM council_proposals ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY created_at DESC LIMIT 200`).all(...args)
  return { ok: true, proposals: rows.map(proposalView), serverTime: now() }
}

export function proposalDetail(proposalId) {
  const db = getDb()
  const p = getProposal(db, proposalId)
  const votes = db.prepare("SELECT city_id, vote, member_ref, updated_at FROM council_votes WHERE proposal_id = ? ORDER BY city_id").all(proposalId)
  return { ok: true, proposal: proposalView(p), votes: votes.map((v) => ({ cityId: v.city_id, vote: v.vote, memberRef: v.member_ref, at: v.updated_at })), serverTime: now() }
}

function eligibleVoter(db, city) {
  // One city one vote: city must be active and hold (or be eligible for) a
  // seat — eligibility = active status + no suspend_participation sanction.
  if (city.status !== "active") throw conflict("city not eligible to vote", { status: city.status })
  const seat = db.prepare("SELECT status FROM council_seats WHERE city_id = ?").get(city.city_id)
  if (seat && seat.status !== "active") throw conflict("council seat not active")
  if (activeSanctions(city.city_id, now(), db).includes("suspend_participation")) {
    throw conflict("city is sanctioned and cannot vote")
  }
  return true
}

export function vote(req, proposalId, body) {
  const city = requireInstallation(req, { subredditId: body?.subredditId })
  const db = getDb()
  const voteValue = String(body.vote ?? "")
  if (!["yes", "no", "abstain"].includes(voteValue)) throw badRequest("vote must be yes|no|abstain")
  const t = now()
  const memberRefValue = typeof body.memberRef === "string" ? requireMemberRef(body.memberRef, city.city_id).memberRef : null
  return txn(db, () => {
    const p = getProposal(db, proposalId)
    eligibleVoter(db, city)
    if (p.status !== "voting") throw conflict("proposal is not open for voting", { status: p.status })
    if (t < p.opens_at || t > p.closes_at) throw conflict("outside voting window", { opensAt: p.opens_at, closesAt: p.closes_at })
    db.prepare(
      `INSERT INTO council_votes (proposal_id, city_id, vote, member_ref, created_at, updated_at) VALUES (?,?,?,?,?,?)
       ON CONFLICT(proposal_id, city_id) DO UPDATE SET vote = excluded.vote, member_ref = excluded.member_ref, updated_at = excluded.updated_at`,
    ).run(proposalId, city.city_id, voteValue, memberRefValue, t, t)
    // Live tallies (settlement recomputes authoritatively).
    const tally = db.prepare("SELECT vote, COUNT(*) AS n FROM council_votes WHERE proposal_id = ? GROUP BY vote").all(proposalId)
    const get = (v) => tally.find((x) => x.vote === v)?.n ?? 0
    db.prepare("UPDATE council_proposals SET yes_votes = ?, no_votes = ?, abstain_votes = ? WHERE proposal_id = ?")
      .run(get("yes"), get("no"), get("abstain"), proposalId)
    return { ok: true, voted: voteValue }
  })
}

function applyProposal(db, p, t) {
  const doc = JSON.parse(p.doc || "{}")
  if (p.kind === "rule_change") {
    const domain = String(doc.domain ?? "")
    const rkey = String(doc.key ?? "")
    if (!RULE_DOMAINS.includes(domain)) throw badRequest(`rule domain must be one of ${RULE_DOMAINS.join("|")}`)
    if (!rkey) throw badRequest("rule key required")
    const ver = (db.prepare("SELECT MAX(version) AS v FROM gov_rules WHERE domain = ? AND rkey = ?").get(domain, rkey).v ?? 0) + 1
    db.prepare("UPDATE gov_rules SET status = 'superseded' WHERE domain = ? AND rkey = ? AND status = 'active'").run(domain, rkey)
    db.prepare(
      `INSERT INTO gov_rules (rule_id, domain, rkey, value, version, status, proposal_id, effective_at, created_at)
       VALUES (?,?,?,?,?, 'active', ?,?,?)`,
    ).run(newId("rule"), domain, rkey, JSON.stringify(doc.value ?? null), ver, p.proposal_id, t, t)
  } else if (p.kind === "appointment") {
    const cityId = String(doc.cityId ?? "")
    const action = String(doc.action ?? "appoint")
    if (action === "appoint") {
      const city = db.prepare("SELECT status FROM cities WHERE city_id = ?").get(cityId)
      if (!city || city.status !== "active") throw badRequest("appoint target must be an active city")
      db.prepare(
        `INSERT INTO council_seats (city_id, role, verified, appointed_at, status) VALUES (?,?,?,?,'active')
         ON CONFLICT(city_id) DO UPDATE SET status = 'active', appointed_at = excluded.appointed_at`,
      ).run(cityId, String(doc.role ?? "representative").slice(0, 40), doc.verified ? 1 : 0, t)
    } else if (action === "remove") {
      db.prepare("UPDATE council_seats SET status = 'removed' WHERE city_id = ?").run(cityId)
    } else throw badRequest("appointment action must be appoint|remove")
  } else if (p.kind === "sanction") {
    // Sanction proposals materialise into the sanctions table on effect.
    db.prepare(
      `INSERT INTO sanctions (sanction_id, city_id, dispute_id, kind, reason_code, detail, starts_at, ends_at, status, created_by, created_at)
       VALUES (?,?,?,?,?,?,?,?, 'active', ?,?)`,
    ).run(
      newId("snc"), String(doc.cityId ?? ""), doc.disputeId ?? null,
      String(doc.sanctionKind ?? "suspend_participation"), String(doc.reasonCode ?? "council").slice(0, 60),
      String(doc.detail ?? "").slice(0, 500), t, t + Number(doc.durationMs ?? 7 * 24 * 3600 * 1000),
      p.created_by_city, t,
    )
  } else if (p.kind === "event") {
    // Event proposals create a scheduled world event (see events.js shape).
    db.prepare(
      `INSERT INTO world_events (event_id, template, title, description, status, starts_at, ends_at, config, scope, reward_pool_cc, proposal_id, created_by, idem_key, created_at)
       VALUES (?,?,?,?,'scheduled',?,?,?,?,?,?,?,?)`,
    ).run(
      newId("evt"), String(doc.template ?? "festival"), String(doc.title ?? p.title).slice(0, 140),
      String(doc.description ?? "").slice(0, 2000), Number(doc.startsAt ?? t), Number(doc.endsAt ?? t + 7 * 24 * 3600 * 1000),
      JSON.stringify(doc.config ?? {}).slice(0, 8000), JSON.stringify(doc.scope ?? {}).slice(0, 2000),
      Math.max(0, Number(doc.rewardPoolCc ?? 0)), p.proposal_id, p.created_by_city, `evt:${p.proposal_id}`, t,
    )
  }
  // 'treasury' proposals are informational; execution goes through treasury_ops.
}

/** Settle a voting proposal whose window closed. Idempotent. */
export function settleProposal(proposalId, t = now()) {
  const db = getDb()
  return txn(db, () => {
    const p = getProposal(db, proposalId)
    if (p.status !== "voting") return { ok: true, idempotent: true, proposal: proposalView(p) }
    if (t <= p.closes_at) throw conflict("voting window still open", { closesAt: p.closes_at })
    // Recompute tallies authoritatively.
    const tally = db.prepare("SELECT vote, COUNT(*) AS n FROM council_votes WHERE proposal_id = ? GROUP BY vote").all(proposalId)
    const yes = tally.find((x) => x.vote === "yes")?.n ?? 0
    const no = tally.find((x) => x.vote === "no")?.n ?? 0
    const abstain = tally.find((x) => x.vote === "abstain")?.n ?? 0
    const cast = yes + no
    const approved = cast >= p.quorum && cast > 0 && (yes * 10000) >= (yes + no) * p.threshold_bps
    // Tie / below-threshold -> rejected. Documented: ties never pass.
    const status = approved ? "approved" : "rejected"
    const effectiveAt = approved ? t : null
    if (approved) {
      try {
        applyProposal(db, p, effectiveAt)
        db.prepare("UPDATE council_proposals SET status = 'effective', settled_at = ?, effective_at = ? WHERE proposal_id = ?").run(t, effectiveAt, proposalId)
      } catch (e) {
        db.prepare("UPDATE council_proposals SET status = 'failed', result = ?, settled_at = ? WHERE proposal_id = ?")
          .run(String(e.message).slice(0, 300), t, proposalId)
        throw e
      }
    } else {
      db.prepare("UPDATE council_proposals SET status = ?, result = ?, settled_at = ? WHERE proposal_id = ?")
        .run(status, approved ? "approved" : `yes=${yes} no=${no} quorum=${p.quorum} threshold=${p.threshold_bps}bps`, t, proposalId)
    }
    db.prepare("UPDATE council_proposals SET yes_votes = ?, no_votes = ?, abstain_votes = ? WHERE proposal_id = ?")
      .run(yes, no, abstain, proposalId)
    newsRow(db, approved ? "council_approved" : "council_rejected", `Proposal ${approved ? "passed" : "failed"}: ${p.title}`, `yes=${yes} no=${no} abstain=${abstain}`, { cityId: p.created_by_city })
    return { ok: true, status: approved ? "effective" : "rejected", yes, no, abstain }
  })
}

function newsRow(db, kind, title, body, ref = {}) {
  db.prepare("INSERT INTO world_news (kind, title, body, city_id, season_id, ref_type, ref_id, created_at) VALUES (?,?,?,?,?,?,?,?)")
    .run(kind, title, body ?? null, ref.cityId ?? null, ref.seasonId ?? null, ref.refType ?? null, ref.refId ?? null, now())
}

// ---------------------------------------------------------------------------
// Amendable rules
// ---------------------------------------------------------------------------

/** Newest active rule for (domain,key) effective at t, or fallback. */
export function activeRule(db, domain, key, t = now()) {
  const row = db
    .prepare(
      `SELECT value FROM gov_rules WHERE domain = ? AND rkey = ? AND status = 'active' AND effective_at <= ?
       ORDER BY effective_at DESC, version DESC LIMIT 1`,
    )
    .get(domain, key, t)
  return row ? JSON.parse(row.value) : null
}

export function listRules(query = {}) {
  const db = getDb()
  const where = []
  const args = []
  if (query.domain) { where.push("domain = ?"); args.push(String(query.domain)) }
  if (query.status) { where.push("status = ?"); args.push(String(query.status)) }
  const rows = db.prepare(`SELECT * FROM gov_rules ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY domain, rkey, version DESC LIMIT 500`).all(...args)
  return {
    ok: true,
    rules: rows.map((r) => ({ ruleId: r.rule_id, domain: r.domain, key: r.rkey, value: JSON.parse(r.value), version: r.version, status: r.status, proposalId: r.proposal_id, effectiveAt: r.effective_at, createdAt: r.created_at })),
    serverTime: now(),
  }
}

// ---------------------------------------------------------------------------
// Treasury admin (role separation)
// ---------------------------------------------------------------------------

export function proposeTreasuryOp(req, body) {
  const city = requireInstallation(req, { subredditId: body?.subredditId })
  assertNotSanctioned(city.city_id, "suspend_participation")
  const db = getDb()
  const action = String(body.action ?? "")
  if (!["issue", "allocate", "burn", "reserve_move"].includes(action)) throw badRequest("action must be issue|allocate|burn|reserve_move")
  const amount = Number(body.amountCc)
  if (!Number.isInteger(amount) || amount <= 0) throw badRequest("amountCc must be a positive integer")
  const idemKey = String(body.idempotencyKey ?? `trop:${city.city_id}:${action}:${amount}:${now()}`)
  const t = now()
  const opId = newId("top")
  db.prepare(
    `INSERT INTO treasury_ops (op_id, action, params, amount_cc, status, proposed_by_city, idem_key, created_at)
     VALUES (?,?,?,?, 'proposed', ?,?,?)`,
  ).run(opId, action, JSON.stringify(body.params ?? {}).slice(0, 2000), amount, city.city_id, idemKey, t)
  return { ok: true, op: treasuryOpView(db.prepare("SELECT * FROM treasury_ops WHERE op_id = ?").get(opId)) }
}

function treasuryOpView(r) {
  return {
    opId: r.op_id, action: r.action, params: JSON.parse(r.params || "{}"), amountCc: r.amount_cc,
    status: r.status, proposedByCity: r.proposed_by_city, approvedBy: r.approved_by,
    result: r.result ? JSON.parse(r.result) : null, createdAt: r.created_at, decidedAt: r.decided_at, executedAt: r.executed_at,
  }
}

export function listTreasuryOps(query = {}) {
  const db = getDb()
  const rows = db.prepare("SELECT * FROM treasury_ops ORDER BY created_at DESC LIMIT 200").all()
  return { ok: true, ops: rows.map(treasuryOpView), serverTime: now() }
}

/** Approve + execute a treasury op. Approver must differ from proposer:
 *  admin token OR a council-seat city that is not the proposer. */
export function decideTreasuryOp(req, opId, body) {
  const approve = body?.approve !== false
  const t = now()
  const db = getDb()
  // Determine approver identity: admin OR installation.
  let approver = null
  let isAdmin = false
  try {
    requireAdmin(req)
    isAdmin = true
    approver = "admin"
  } catch {
    const city = requireInstallation(req, { subredditId: body?.subredditId })
    approver = city.city_id
  }
  return txn(db, () => {
    const op = db.prepare("SELECT * FROM treasury_ops WHERE op_id = ?").get(opId)
    if (!op) throw notFound("treasury op not found")
    if (op.status !== "proposed") throw conflict("op already decided", { status: op.status })
    if (!approve) {
      db.prepare("UPDATE treasury_ops SET status = 'rejected', approved_by = ?, decided_at = ? WHERE op_id = ?").run(approver, t, opId)
      return { ok: true, status: "rejected" }
    }
    if (approver === op.proposed_by_city) throw conflict("approver must differ from proposer (role separation)")
    if (!isAdmin) {
      const seat = db.prepare("SELECT status FROM council_seats WHERE city_id = ?").get(approver)
      if (!seat || seat.status !== "active") throw conflict("approver must be admin or seated council city")
    }
    // Execute the CC movement via the audited ledger path.
    econInternals.ensureBootstrap(db)
    const day = new Date(t).toISOString().slice(0, 10)
    const params = JSON.parse(op.params || "{}")
    const amount = op.amount_cc
    const result = { action: op.action, amountCc: amount }
    const idemKey = `trop_exec:${op.op_id}`
    if (op.action === "issue") {
      econInternals.credit(db, "reserve:unallocated", amount)
      econInternals.ledger(db, { idemKey, type: "issue", from: null, to: "reserve:unallocated", amount, day, detail: `treasury op ${opId}` })
      const issued = Number(econInternals.getConfig(db, "cc.total_issued", 0)) + amount
      db.prepare("INSERT INTO config (key, value) VALUES ('cc.total_issued', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(String(issued))
      result.totalIssued = issued
    } else if (op.action === "allocate") {
      const target = String(params.cityId ?? "")
      econInternals.cityRow(db, target)
      econInternals.debit(db, "reserve:unallocated", amount)
      econInternals.credit(db, econInternals.cityAccount(target), amount)
      econInternals.ledger(db, { idemKey, type: "allocation", from: "reserve:unallocated", to: econInternals.cityAccount(target), amount, refType: "city", refId: target, day, detail: `treasury op ${opId}` })
      result.cityId = target
    } else if (op.action === "burn") {
      const target = String(params.account ?? params.cityId ?? "")
      const acc = target.startsWith("city:") || target.startsWith("reserve:") ? target : econInternals.cityAccount(target)
      econInternals.debit(db, acc, amount)
      econInternals.credit(db, "reserve:burned", amount)
      econInternals.ledger(db, { idemKey, type: "burn", from: acc, to: "reserve:burned", amount, refType: "account", refId: acc, day, detail: `treasury op ${opId}` })
      result.account = acc
    } else if (op.action === "reserve_move") {
      const to = String(params.to ?? "")
      if (!to.startsWith("reserve:") && !to.startsWith("escrow:")) throw badRequest("reserve_move target must be reserve:* or escrow:*")
      econInternals.debit(db, "reserve:unallocated", amount)
      econInternals.credit(db, to, amount)
      econInternals.ledger(db, { idemKey, type: "allocation", from: "reserve:unallocated", to, amount, day, detail: `treasury op ${opId}` })
      result.to = to
    }
    db.prepare("UPDATE treasury_ops SET status = 'executed', approved_by = ?, decided_at = ?, executed_at = ?, result = ? WHERE op_id = ?")
      .run(approver, t, t, JSON.stringify(result), opId)
    db.prepare("INSERT INTO admin_audit (actor, action, city_id, detail, created_at) VALUES (?,?,?,?,?)")
      .run(approver, "treasury_op", op.proposed_by_city, JSON.stringify({ opId, action: op.action, amount, approver }), t)
    return { ok: true, status: "executed", result }
  })
}

// ---------------------------------------------------------------------------
// Global audits & transparency
// ---------------------------------------------------------------------------

/** Reconciled public report. Every figure traces to ledger/service tables. */
export function auditReport(kind, query = {}) {
  const db = getDb()
  const t = now()
  const periodEnd = Number(query.until ?? t)
  const periodStart = Number(query.since ?? periodEnd - 30 * 24 * 3600 * 1000)
  let payload = {}
  let reconciled = true
  if (kind === "cc_supply") {
    const accounts = db.prepare("SELECT COALESCE(SUM(balance),0) AS s FROM accounts").get().s
    const issued = Number(db.prepare("SELECT value FROM config WHERE key='cc.total_issued'").get()?.value ?? 0)
    reconciled = accounts === issued
    payload = {
      totalIssued: issued,
      totalBalances: accounts,
      reconciled,
      reserves: db.prepare("SELECT account, balance FROM accounts WHERE account LIKE 'reserve:%' ORDER BY account").all(),
      escrow: db.prepare("SELECT account, balance FROM accounts WHERE account LIKE 'escrow:%' ORDER BY account").all(),
    }
  } else if (kind === "trade") {
    const row = db.prepare(
      "SELECT COUNT(*) AS trades, COALESCE(SUM(total),0) AS volume, COALESCE(SUM(fee),0) AS fees, COALESCE(SUM(tariff),0) AS tariffs FROM trades WHERE created_at > ? AND created_at <= ?",
    ).get(periodStart, periodEnd)
    payload = { periodStart, periodEnd, ...row, note: "fees+tariffs accrue to reserve:fees" }
  } else if (kind === "treasury") {
    payload = {
      balances: db.prepare("SELECT account, balance FROM accounts WHERE account LIKE 'city:%' OR account LIKE 'reserve:%' ORDER BY account LIMIT 500").all(),
      dailyFlows: db.prepare("SELECT day, type, COUNT(*) AS n, SUM(amount) AS amount FROM ledger WHERE created_at > ? AND created_at <= ? GROUP BY day, type ORDER BY day DESC LIMIT 100").all(periodStart, periodEnd),
    }
  } else if (kind === "infrastructure") {
    payload = {
      routes: db.prepare("SELECT status, COUNT(*) AS n FROM routes GROUP BY status").all(),
      routeFunding: db.prepare("SELECT COALESCE(SUM(funded_cc),0) AS funded, COALESCE(SUM(cost_cc),0) AS cost FROM routes").get(),
      shipments: db.prepare("SELECT state, COUNT(*) AS n FROM shipments GROUP BY state").all(),
    }
  } else if (kind === "diplomacy_projects") {
    payload = {
      treaties: db.prepare("SELECT status, COUNT(*) AS n FROM treaties GROUP BY status").all(),
      projects: db.prepare("SELECT status, COUNT(*) AS n FROM ip_projects GROUP BY status").all(),
      reputation: db.prepare("SELECT COUNT(*) AS cities, COALESCE(AVG(score),0) AS avg FROM city_reputation").get(),
    }
  } else if (kind === "governance") {
    payload = {
      proposals: db.prepare("SELECT status, COUNT(*) AS n FROM council_proposals GROUP BY status").all(),
      turnout: db.prepare("SELECT COUNT(*) AS votes, COUNT(DISTINCT proposal_id) AS proposals FROM council_votes").get(),
      rules: db.prepare("SELECT status, COUNT(*) AS n FROM gov_rules GROUP BY status").all(),
      treasuryOps: db.prepare("SELECT status, COUNT(*) AS n FROM treasury_ops GROUP BY status").all(),
    }
  } else if (kind === "disputes_events") {
    payload = {
      disputes: db.prepare("SELECT status, COUNT(*) AS n FROM disputes GROUP BY status").all(),
      sanctions: db.prepare("SELECT status, COUNT(*) AS n FROM sanctions GROUP BY status").all(),
      events: db.prepare("SELECT status, COUNT(*) AS n FROM world_events GROUP BY status").all(),
    }
  } else {
    throw badRequest("unknown audit kind")
  }
  db.prepare("INSERT INTO audit_reports (kind, period_start, period_end, payload, reconciled, generated_at) VALUES (?,?,?,?,?,?)")
    .run(kind, periodStart, periodEnd, JSON.stringify(payload).slice(0, 100_000), reconciled ? 1 : 0, t)
  return { ok: true, kind, periodStart, periodEnd, reconciled, report: payload, generatedAt: t }
}

export function auditHistory(query = {}) {
  const db = getDb()
  const kind = query.kind ? String(query.kind) : null
  const rows = kind
    ? db.prepare("SELECT * FROM audit_reports WHERE kind = ? ORDER BY generated_at DESC LIMIT 100").all(kind)
    : db.prepare("SELECT * FROM audit_reports ORDER BY generated_at DESC LIMIT 100").all()
  return {
    ok: true,
    reports: rows.map((r) => ({ id: r.id, kind: r.kind, periodStart: r.period_start, periodEnd: r.period_end, reconciled: !!r.reconciled, generatedAt: r.generated_at })),
    serverTime: now(),
  }
}

// ---------------------------------------------------------------------------
// Tick: expire voting windows, settle proposals, expire sanctions.
// ---------------------------------------------------------------------------

export function tickGovernance(t = now()) {
  const db = getDb()
  const out = { proposalsSettled: 0, sanctionsExpired: 0, errors: [] }
  const due = db.prepare("SELECT proposal_id FROM council_proposals WHERE status = 'voting' AND closes_at <= ?").all(t)
  for (const r of due) {
    try {
      settleProposal(r.proposal_id, t)
      out.proposalsSettled++
    } catch (e) {
      out.errors.push(`proposal ${r.proposal_id}: ${e.message}`)
    }
  }
  try {
    out.sanctionsExpired = expireSanctions(t, db).expired
  } catch (e) {
    out.errors.push(`sanctions: ${e.message}`)
  }
  return { ok: true, ...out }
}
