import { getDb, txn } from "../db.js"
import { assertMutable, requireInstallation } from "../auth.js"
import {
  badRequest, conflict, dayKey, forbidden, newId, notFound, now,
} from "../util.js"
import { econInternals } from "./economy.js"
import { adjust as repAdjust } from "./reputation.js"
import { assertNotSanctioned } from "./sanctionState.js"

/**
 * Phase 4 — international projects: multi-city CC/material funding with
 * milestones, deadlines, completion evaluation and one-time rewards.
 *
 * Documented policies
 * -------------------
 *  - Lifecycle: proposed -> (every participant city approves) approved ->
 *    (first CC contribution) funding -> (funded_cc >= target_cc) active ->
 *    (build_ready_at reached AND required materials received) completed.
 *    funding_deadline passes unfunded -> failed. Proposer may cancel until
 *    'active'; contributors may withdraw only before 'active'.
 *  - CC contributions escrow into 'escrow:projects' and count spend limits
 *    exactly like route contributions. On completion the pooled escrow
 *    settles to 'reserve:construction' (CC is spent building the project).
 *    On fail/cancel every escrowed contribution is refunded in full.
 *    Withdrawal before activation refunds that city's escrowed remainder.
 *    After activation withdrawal is a documented FORFEIT (no refund).
 *  - Idempotency: every contribution carries a unique idem_key; retries
 *    return the stored row and never double-count. funded_cc is maintained
 *    inside the same transaction as the ledger moves.
 *  - Materials are promises until physically acked: contributeMaterial opens
 *    an ip_material_deliveries row (pending -> in_transit -> delivered|failed).
 *    Only 'delivered' (acked by the proposer-city coordinator) marks the
 *    contribution 'received' and counts toward required materials.
 *  - Rewards: reward_cc is minted ONCE at completion (ledger type
 *    'project_reward', from NULL — audited issuance) and distributed
 *    pro-rata to cities by their settled CC contributions. Idempotency keys
 *    make a replayed completion a no-op; rewards are never re-granted.
 *  - Templates are CONFIGURABLE defaults only — every project is a real
 *    proposal with its own target/deadline/milestones; nothing pre-completes.
 */

const { balance, credit, debit, ledger, assertSpendAllowed, recordSpend, getConfig, cityAccount, cityRow, ensureBootstrap } = econInternals
const ESCROW_PROJECTS = "escrow:projects"
const RESERVE_CONSTRUCTION = "reserve:construction"
const RESERVE_UNALLOCATED = "reserve:unallocated"

const HOUR = 3600 * 1000
const DAY = 24 * HOUR

export const PROJECT_TEMPLATES = {
  global_railway:          { label: "Global Railway",          targetCc: 5_000_000, rewardCc: 500_000, durationMs: 30 * DAY, requiredMaterials: [{ itemId: "steel", quantity: 100 }] },
  world_trade_port:        { label: "World Trade Port",        targetCc: 4_000_000, rewardCc: 400_000, durationMs: 25 * DAY, requiredMaterials: [{ itemId: "timber", quantity: 80 }] },
  international_airport:   { label: "International Airport",   targetCc: 8_000_000, rewardCc: 800_000, durationMs: 40 * DAY, requiredMaterials: [{ itemId: "steel", quantity: 150 }] },
  global_research_centre:  { label: "Global Research Centre",  targetCc: 3_000_000, rewardCc: 600_000, durationMs: 20 * DAY, requiredMaterials: [{ itemId: "electronics", quantity: 60 }] },
  renewable_energy_grid:   { label: "Renewable Energy Grid",   targetCc: 6_000_000, rewardCc: 700_000, durationMs: 35 * DAY, requiredMaterials: [{ itemId: "copper", quantity: 200 }] },
  international_stadium:   { label: "International Stadium",   targetCc: 7_000_000, rewardCc: 500_000, durationMs: 30 * DAY, requiredMaterials: [{ itemId: "timber", quantity: 120 }] },
  world_trade_centre:      { label: "World Trade Centre",      targetCc: 9_000_000, rewardCc: 900_000, durationMs: 45 * DAY, requiredMaterials: [{ itemId: "steel", quantity: 180 }, { itemId: "glass", quantity: 90 }] },
  megabridge:              { label: "Megabridge",              targetCc: 10_000_000, rewardCc: 1_000_000, durationMs: 60 * DAY, requiredMaterials: [{ itemId: "steel", quantity: 250 }, { itemId: "concrete", quantity: 300 }] },
}

const ITEM_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_\-]{0,63}$/
const OPEN_FOR_CONTRIBUTIONS = ["approved", "funding"]

function projectConfig(db = getDb()) {
  const get = (k, f) => {
    const r = db.prepare("SELECT value FROM config WHERE key = ?").get(k)
    return r ? r.value : f
  }
  return {
    defaultFundingWindowMs: Number(get("projects.funding_window_ms", 30 * DAY)),
    maxTargetCc: Number(get("projects.max_target_cc", 1_000_000_000)),
    maxParticipants: Number(get("projects.max_participants", 32)),
  }
}

// ---------------------------------------------------------------------------
// Views
// ---------------------------------------------------------------------------

function milestoneView(m) {
  return { milestoneId: m.milestone_id, seq: m.seq, title: m.title, targetCc: m.target_cc, status: m.status, completedAt: m.completed_at }
}

function projectView(db, p, { detail = false } = {}) {
  const cities = db.prepare("SELECT city_id, role, response, joined_at, responded_at FROM ip_project_cities WHERE project_id = ? ORDER BY joined_at").all(p.project_id)
  const milestones = db.prepare("SELECT * FROM ip_milestones WHERE project_id = ? ORDER BY seq").all(p.project_id)
  const totals = db.prepare(
    `SELECT kind, state, COALESCE(SUM(amount),0) AS cc, COUNT(*) AS n FROM ip_contributions WHERE project_id = ? GROUP BY kind, state`,
  ).all(p.project_id)
  const mat = db.prepare(
    `SELECT COUNT(*) AS received FROM ip_contributions WHERE project_id = ? AND kind = 'material' AND state = 'received'`,
  ).get(p.project_id).received
  const out = {
    projectId: p.project_id,
    templateId: p.template_id,
    title: p.title,
    purpose: p.purpose,
    proposerCity: p.proposer_city,
    status: p.status,
    targetCc: p.target_cc,
    fundedCc: p.funded_cc,
    rewardCc: p.reward_cc,
    progressPct: p.target_cc > 0 ? Math.min(100, Math.floor((p.funded_cc / p.target_cc) * 1000) / 10) : 0,
    durationMs: p.duration_ms,
    fundingDeadline: p.funding_deadline,
    buildReadyAt: p.build_ready_at,
    activatedAt: p.activated_at,
    completedAt: p.completed_at,
    materialsReceived: mat,
    createdAt: p.created_at,
    updatedAt: p.updated_at,
    participants: cities.map((c) => ({ cityId: c.city_id, role: c.role, response: c.response, joinedAt: c.joined_at, respondedAt: c.responded_at })),
    milestones: milestones.map(milestoneView),
    contributions: totals.map((t2) => ({ kind: t2.kind, state: t2.state, cc: t2.cc, count: t2.n })),
  }
  if (detail) {
    out.events = db.prepare("SELECT city_id, member_ref, action, detail, created_at FROM ip_events WHERE project_id = ? ORDER BY created_at DESC LIMIT 100").all(p.project_id)
      .map((e) => ({ cityId: e.city_id, memberRef: e.member_ref, action: e.action, detail: e.detail ? JSON.parse(e.detail) : null, at: e.created_at }))
  }
  return out
}

function projectEvent(db, projectId, cityId, memberRefValue, action, detail, t) {
  db.prepare("INSERT INTO ip_events (project_id, city_id, member_ref, action, detail, created_at) VALUES (?,?,?,?,?,?)")
    .run(projectId, cityId ?? null, memberRefValue ?? null, action, detail ? JSON.stringify(detail).slice(0, 2000) : null, t)
}

function projectForCity(db, projectId, cityId) {
  const p = db.prepare("SELECT * FROM ip_projects WHERE project_id = ?").get(projectId)
  if (!p) throw notFound("project not found")
  const member = db.prepare("SELECT role FROM ip_project_cities WHERE project_id = ? AND city_id = ?").get(projectId, cityId)
  if (!member) throw forbidden("only participating cities can act on this project")
  return { project: p, role: member.role }
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

export function listTemplates() {
  return {
    ok: true,
    templates: Object.entries(PROJECT_TEMPLATES).map(([id, t]) => ({ templateId: id, ...t })),
    serverTime: now(),
  }
}

export function listProjects(query = {}) {
  const db = getDb()
  const clauses = []
  const args = []
  if (typeof query.status === "string" && query.status) { clauses.push("status = ?"); args.push(query.status) }
  if (typeof query.templateId === "string" && query.templateId) { clauses.push("template_id = ?"); args.push(query.templateId) }
  if (typeof query.cityId === "string" && query.cityId) {
    clauses.push("project_id IN (SELECT project_id FROM ip_project_cities WHERE city_id = ?)")
    args.push(query.cityId)
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : ""
  const rows = db.prepare(`SELECT * FROM ip_projects ${where} ORDER BY created_at DESC LIMIT 200`).all(...args)
  return { ok: true, projects: rows.map((p) => projectView(db, p)), serverTime: now() }
}

export function projectDetail(projectId) {
  const db = getDb()
  const p = db.prepare("SELECT * FROM ip_projects WHERE project_id = ?").get(projectId)
  if (!p) throw notFound("project not found")
  const contribs = db.prepare(
    `SELECT c.contribution_id, c.city_id, c.member_ref, c.kind, c.amount, c.item_id, c.quantity, c.state, c.created_at
     FROM ip_contributions c WHERE c.project_id = ? ORDER BY c.created_at DESC LIMIT 200`,
  ).all(projectId)
  const deliveries = db.prepare(
    "SELECT delivery_id, contribution_id, from_city, item_id, quantity, state, created_at FROM ip_material_deliveries WHERE project_id = ? ORDER BY created_at DESC LIMIT 200",
  ).all(projectId)
  return {
    ok: true,
    project: projectView(db, p, { detail: true }),
    contributions: contribs.map((c) => ({ contributionId: c.contribution_id, cityId: c.city_id, memberRef: c.member_ref, kind: c.kind, amount: c.amount, itemId: c.item_id, quantity: c.quantity, state: c.state, at: c.created_at })),
    materialDeliveries: deliveries.map((d) => ({ deliveryId: d.delivery_id, contributionId: d.contribution_id, fromCity: d.from_city, itemId: d.item_id, quantity: d.quantity, state: d.state, at: d.created_at })),
    serverTime: now(),
  }
}

export function projectContributors(projectId) {
  const db = getDb()
  const p = db.prepare("SELECT project_id FROM ip_projects WHERE project_id = ?").get(projectId)
  if (!p) throw notFound("project not found")
  const rows = db.prepare(
    `SELECT city_id,
       SUM(CASE WHEN kind = 'cc' AND state IN ('escrowed','settled') THEN amount ELSE 0 END) AS cc_pledged,
       SUM(CASE WHEN kind = 'cc' AND state = 'settled' THEN amount ELSE 0 END) AS cc_settled,
       SUM(CASE WHEN kind = 'cc' AND state = 'refunded' THEN amount ELSE 0 END) AS cc_refunded,
       SUM(CASE WHEN kind = 'material' AND state = 'received' THEN quantity ELSE 0 END) AS materials_received,
       COUNT(*) AS contributions
     FROM ip_contributions WHERE project_id = ? GROUP BY city_id ORDER BY cc_pledged DESC`,
  ).all(projectId)
  return { ok: true, projectId, contributors: rows, serverTime: now() }
}

export function contributorBoard(query = {}) {
  const db = getDb()
  const limit = Math.min(200, Math.max(1, Number(query.limit) || 50))
  const rows = db.prepare(
    `SELECT city_id,
       SUM(CASE WHEN kind = 'cc' AND state IN ('escrowed','settled') THEN amount ELSE 0 END) AS cc_total,
       COUNT(DISTINCT project_id) AS projects,
       SUM(CASE WHEN kind = 'material' AND state = 'received' THEN quantity ELSE 0 END) AS materials
     FROM ip_contributions GROUP BY city_id ORDER BY cc_total DESC, city_id LIMIT ?`,
  ).all(limit)
  return { ok: true, board: rows.map((r, i) => ({ rank: i + 1, cityId: r.city_id, ccTotal: r.cc_total, projects: r.projects, materials: r.materials })), serverTime: now() }
}

// ---------------------------------------------------------------------------
// Proposal
// ---------------------------------------------------------------------------

function parseMilestones(value, targetCc) {
  if (value === undefined || value === null) {
    // Default ladder: 25/50/75/100% of target.
    return [0.25, 0.5, 0.75, 1].map((f, i) => ({ title: `Phase ${i + 1}`, targetCc: Math.max(1, Math.floor(targetCc * f)) }))
  }
  if (!Array.isArray(value) || value.length === 0 || value.length > 20) throw badRequest("milestones must be an array of 1..20 entries")
  return value.map((m, i) => {
    if (!m || typeof m !== "object") throw badRequest("milestone must be an object")
    const target = Number(m.targetCc)
    if (!Number.isInteger(target) || target <= 0 || target > targetCc) throw badRequest(`milestone ${i} targetCc must be 1..${targetCc}`)
    return { title: String(m.title ?? `Milestone ${i + 1}`).slice(0, 120), targetCc: target }
  })
}

function parseMaterials(value) {
  if (value === undefined || value === null) return []
  if (!Array.isArray(value) || value.length > 20) throw badRequest("requiredMaterials must be an array of at most 20 entries")
  return value.map((m) => {
    const itemId = String(m?.itemId ?? "")
    const quantity = Number(m?.quantity)
    if (!ITEM_ID_RE.test(itemId)) throw badRequest("invalid requiredMaterials itemId")
    if (!Number.isInteger(quantity) || quantity <= 0 || quantity > 1_000_000) throw badRequest("invalid requiredMaterials quantity")
    return { itemId, quantity }
  })
}

export function proposeProject(req, body) {
  const city = requireInstallation(req, { subredditId: body?.subredditId, cityId: body?.cityId })
  assertMutable(city)
  assertNotSanctioned(city.city_id, "suspend_participation")
  const memberRefValue = typeof body.memberRef === "string" ? body.memberRef : null
  const idemKey = String(body.idempotencyKey ?? "")
  if (!idemKey || idemKey.length > 128) throw badRequest("idempotencyKey required")

  const templateId = body.templateId != null ? String(body.templateId) : null
  const template = templateId ? PROJECT_TEMPLATES[templateId] : null
  if (templateId && !template) throw badRequest(`unknown templateId: ${templateId}`, { templates: Object.keys(PROJECT_TEMPLATES) })

  const title = String(body.title ?? template?.label ?? "").trim()
  if (!title || title.length > 140) throw badRequest("title required (<=140 chars)")
  const purpose = typeof body.purpose === "string" ? body.purpose.slice(0, 2000) : null

  const cfg = projectConfig()
  const targetCc = body.targetCc != null ? Number(body.targetCc) : template?.targetCc
  if (!Number.isInteger(targetCc) || targetCc <= 0 || targetCc > cfg.maxTargetCc) throw badRequest(`targetCc must be 1..${cfg.maxTargetCc}`)
  const rewardCc = body.rewardCc != null ? Number(body.rewardCc) : template?.rewardCc ?? 0
  if (!Number.isInteger(rewardCc) || rewardCc < 0 || rewardCc > targetCc) throw badRequest("rewardCc must be 0..targetCc")
  const durationMs = body.durationMs != null ? Number(body.durationMs) : template?.durationMs ?? 30 * DAY
  if (!Number.isInteger(durationMs) || durationMs < HOUR || durationMs > 365 * DAY) throw badRequest("durationMs out of range")
  const fundingWindowMs = body.fundingWindowMs != null ? Number(body.fundingWindowMs) : cfg.defaultFundingWindowMs
  if (!Number.isInteger(fundingWindowMs) || fundingWindowMs < DAY || fundingWindowMs > 365 * DAY) throw badRequest("fundingWindowMs out of range")

  const participants = Array.isArray(body.participants) ? [...new Set(body.participants.map(String))] : []
  if (participants.length > cfg.maxParticipants) throw badRequest(`at most ${cfg.maxParticipants} participants`)
  for (const pid of participants) {
    if (pid === city.city_id) throw badRequest("proposer is implicitly a participant; do not list your own city")
    cityRow(getDb(), pid)
  }
  const milestones = parseMilestones(body.milestones, targetCc)
  const requiredMaterials = parseMaterials(body.requiredMaterials ?? template?.requiredMaterials)

  const db = getDb()
  const t = now()
  return txn(db, () => {
    const dup = db.prepare("SELECT * FROM ip_projects WHERE idem_key = ?").get(idemKey)
    if (dup) return { ok: true, idempotent: true, project: projectView(db, dup) }
    const projectId = newId("ipr")
    db.prepare(
      `INSERT INTO ip_projects (project_id, template_id, title, purpose, proposer_city, status, target_cc, funded_cc, reward_cc,
        duration_ms, funding_deadline, idem_key, created_by, created_at, updated_at)
       VALUES (?,?,?,?,?,'proposed',?,0,?,?,?,?,?,?,?)`,
    ).run(projectId, templateId, title, purpose, city.city_id, targetCc, rewardCc, durationMs, t + fundingWindowMs, idemKey, memberRefValue, t, t)
    db.prepare("INSERT INTO ip_project_cities (project_id, city_id, role, response, joined_at) VALUES (?,?, 'proposer', 'approved', ?)")
      .run(projectId, city.city_id, t)
    for (const pid of participants) {
      db.prepare("INSERT INTO ip_project_cities (project_id, city_id, role, response, joined_at) VALUES (?,?, 'participant', 'pending', ?)")
        .run(projectId, pid, t)
    }
    milestones.forEach((m, i) => {
      db.prepare("INSERT INTO ip_milestones (milestone_id, project_id, seq, title, target_cc, status) VALUES (?,?,?,?,?,'pending')")
        .run(newId("ms"), projectId, i + 1, m.title, m.targetCc)
    })
    db.prepare("INSERT INTO config (key, value) VALUES (?,?) ON CONFLICT(key) DO NOTHING")
      .run(`iproj:${projectId}:materials`, JSON.stringify(requiredMaterials))
    projectEvent(db, projectId, city.city_id, memberRefValue, "proposed", { title, targetCc, participants: participants.length }, t)
    return { ok: true, idempotent: false, project: projectView(db, db.prepare("SELECT * FROM ip_projects WHERE project_id = ?").get(projectId)) }
  })
}

// ---------------------------------------------------------------------------
// Participation
// ---------------------------------------------------------------------------

export function respondProject(req, projectId, body) {
  const city = requireInstallation(req, { subredditId: body?.subredditId, cityId: body?.cityId })
  const response = String(body.response ?? "")
  if (!["approve", "decline"].includes(response)) throw badRequest("response must be approve|decline")
  const memberRefValue = typeof body.memberRef === "string" ? body.memberRef : null
  const db = getDb()
  const t = now()
  return txn(db, () => {
    const { project: p } = projectForCity(db, projectId, city.city_id)
    if (p.status !== "proposed") throw conflict(`project is ${p.status}`)
    const mapped = response === "approve" ? "approved" : "declined"
    db.prepare("UPDATE ip_project_cities SET response = ?, responded_at = ? WHERE project_id = ? AND city_id = ?")
      .run(mapped, t, projectId, city.city_id)
    projectEvent(db, projectId, city.city_id, memberRefValue, mapped === "approved" ? "participant_approved" : "participant_declined", null, t)

    // All non-declined participants approved -> funding opens.
    const pending = db.prepare(
      "SELECT COUNT(*) AS n FROM ip_project_cities WHERE project_id = ? AND role = 'participant' AND response = 'pending'",
    ).get(projectId).n
    const declinedOnly = db.prepare(
      "SELECT COUNT(*) AS n FROM ip_project_cities WHERE project_id = ? AND role = 'participant' AND response != 'declined'",
    ).get(projectId).n
    if (pending === 0 && declinedOnly > 0) {
      db.prepare("UPDATE ip_projects SET status = 'approved', updated_at = ? WHERE project_id = ?").run(t, projectId)
      projectEvent(db, projectId, null, null, "approved", null, t)
    } else if (pending === 0 && declinedOnly === 0) {
      db.prepare("UPDATE ip_projects SET status = 'cancelled', updated_at = ? WHERE project_id = ?").run(t, projectId)
      projectEvent(db, projectId, null, null, "cancelled", { reason: "all_participants_declined" }, t)
    }
    return { ok: true, project: projectView(db, db.prepare("SELECT * FROM ip_projects WHERE project_id = ?").get(projectId)) }
  })
}

// ---------------------------------------------------------------------------
// Contributions
// ---------------------------------------------------------------------------

export function contributeProject(req, projectId, body) {
  const city = requireInstallation(req, { subredditId: body?.subredditId, cityId: body?.cityId })
  assertMutable(city)
  assertNotSanctioned(city.city_id, "restrict_trade")
  const memberRefValue = typeof body.memberRef === "string" ? body.memberRef : null
  const rank = typeof body.rank === "string" ? body.rank : "newcomer"
  const kind = String(body.kind ?? "cc")
  if (!["cc", "material"].includes(kind)) throw badRequest("kind must be cc|material")
  const idemKey = String(body.idempotencyKey ?? "")
  if (!idemKey || idemKey.length > 128) throw badRequest("idempotencyKey required")
  const db = getDb()
  ensureBootstrap(db)
  const t = now()
  const day = dayKey(t)

  return txn(db, () => {
    const dup = db.prepare("SELECT * FROM ip_contributions WHERE idem_key = ?").get(idemKey)
    if (dup) {
      return { ok: true, idempotent: true, contribution: contributionView(db, dup) }
    }
    const { project: p } = projectForCity(db, projectId, city.city_id)
    if (p.proposer_city !== city.city_id) {
      const part = db.prepare("SELECT response FROM ip_project_cities WHERE project_id = ? AND city_id = ?").get(projectId, city.city_id)
      if (!part || part.response !== "approved") throw forbidden("city has not approved participation")
    }
    if (!OPEN_FOR_CONTRIBUTIONS.includes(p.status)) throw conflict(`project is ${p.status} (not open for contributions)`)
    if (p.funded_cc >= p.target_cc) throw conflict("project target already met")

    if (kind === "cc") {
      const amount = Number(body.amount)
      if (!Number.isInteger(amount) || amount <= 0) throw badRequest("amount must be a positive integer")
      if (p.funded_cc + amount > p.target_cc) throw badRequest("contribution exceeds remaining target", { remaining: p.target_cc - p.funded_cc })
      assertSpendAllowed(db, city.city_id, memberRefValue, rank, amount, day)
      const acc = cityAccount(city.city_id)
      debit(db, acc, amount)
      credit(db, ESCROW_PROJECTS, amount)
      ledger(db, { idemKey: `ipcc:${idemKey}`, type: "project_contribution", from: acc, to: ESCROW_PROJECTS, amount, refType: "ip_project", refId: projectId, day, detail: memberRefValue ?? undefined })
      recordSpend(db, city.city_id, memberRefValue, day, amount)
      const contributionId = newId("ipc")
      db.prepare(
        "INSERT INTO ip_contributions (contribution_id, project_id, city_id, member_ref, kind, amount, state, idem_key, created_at) VALUES (?,?,?,?,'cc',?,'escrowed',?,?)",
      ).run(contributionId, projectId, city.city_id, memberRefValue, amount, idemKey, t)
      const funded = p.funded_cc + amount
      const newStatus = funded >= p.target_cc ? "active" : p.status === "approved" ? "funding" : p.status
      db.prepare("UPDATE ip_projects SET funded_cc = ?, status = ?, activated_at = COALESCE(activated_at, ?), build_ready_at = CASE WHEN ? = 'active' THEN ? ELSE build_ready_at END, updated_at = ? WHERE project_id = ?")
        .run(funded, newStatus, newStatus === "active" ? t : null, newStatus, newStatus === "active" ? t + p.duration_ms : null, t, projectId)
      if (newStatus === "active") projectEvent(db, projectId, null, null, "activated", { fundedCc: funded }, t)
      else projectEvent(db, projectId, city.city_id, memberRefValue, "cc_contributed", { amount }, t)
      checkMilestones(db, projectId, funded, t)
      return { ok: true, idempotent: false, contribution: contributionView(db, db.prepare("SELECT * FROM ip_contributions WHERE contribution_id = ?").get(contributionId)), fundedCc: funded, targetCc: p.target_cc, status: newStatus }
    }

    // kind === 'material': promise + delivery row; counts only after ack.
    const itemId = String(body.itemId ?? "")
    const quantity = Number(body.quantity)
    if (!ITEM_ID_RE.test(itemId)) throw badRequest("invalid itemId")
    if (!Number.isInteger(quantity) || quantity <= 0 || quantity > 1_000_000) throw badRequest("quantity must be 1..1000000")
    const contributionId = newId("ipc")
    const deliveryId = newId("ipd")
    db.prepare(
      "INSERT INTO ip_contributions (contribution_id, project_id, city_id, member_ref, kind, item_id, quantity, state, delivery_id, idem_key, created_at) VALUES (?,?,?,?,'material',?,?, 'escrowed', ?,?,?)",
    ).run(contributionId, projectId, city.city_id, memberRefValue, itemId, quantity, deliveryId, idemKey, t)
    db.prepare(
      "INSERT INTO ip_material_deliveries (delivery_id, contribution_id, project_id, from_city, item_id, quantity, state, created_at, updated_at) VALUES (?,?,?,?,?,?,'pending',?,?)",
    ).run(deliveryId, contributionId, projectId, city.city_id, itemId, quantity, t, t)
    projectEvent(db, projectId, city.city_id, memberRefValue, "material_promised", { itemId, quantity }, t)
    return { ok: true, idempotent: false, contribution: contributionView(db, db.prepare("SELECT * FROM ip_contributions WHERE contribution_id = ?").get(contributionId)) }
  })
}

function contributionView(db, c) {
  return {
    contributionId: c.contribution_id,
    projectId: c.project_id,
    cityId: c.city_id,
    memberRef: c.member_ref,
    kind: c.kind,
    amount: c.amount,
    itemId: c.item_id,
    quantity: c.quantity,
    state: c.state,
    deliveryId: c.delivery_id,
    createdAt: c.created_at,
  }
}

/** Contributor marks its material shipment as dispatched. */
export function dispatchMaterial(req, projectId, deliveryId, body) {
  const city = requireInstallation(req, { subredditId: body?.subredditId, cityId: body?.cityId })
  assertNotSanctioned(city.city_id, "restrict_trade")
  const db = getDb()
  const t = now()
  return txn(db, () => {
    const d = db.prepare("SELECT * FROM ip_material_deliveries WHERE delivery_id = ? AND project_id = ?").get(deliveryId, projectId)
    if (!d) throw notFound("material delivery not found")
    if (d.from_city !== city.city_id) throw forbidden("only the contributing city can dispatch")
    if (d.state !== "pending") throw conflict(`delivery is ${d.state}`)
    db.prepare("UPDATE ip_material_deliveries SET state = 'in_transit', updated_at = ? WHERE delivery_id = ?").run(t, deliveryId)
    return { ok: true, delivery: { deliveryId, state: "in_transit" } }
  })
}

/** Coordinator (proposer city) acknowledges receipt -> contribution 'received'. */
export function ackMaterial(req, projectId, deliveryId, body) {
  const city = requireInstallation(req, { subredditId: body?.subredditId, cityId: body?.cityId })
  const outcome = String(body.outcome ?? "delivered")
  if (!["delivered", "failed"].includes(outcome)) throw badRequest("outcome must be delivered|failed")
  const memberRefValue = typeof body.memberRef === "string" ? body.memberRef : null
  const db = getDb()
  const t = now()
  return txn(db, () => {
    const { project: p } = projectForCity(db, projectId, city.city_id)
    if (p.proposer_city !== city.city_id) throw forbidden("only the proposer city coordinates receipts")
    const d = db.prepare("SELECT * FROM ip_material_deliveries WHERE delivery_id = ? AND project_id = ?").get(deliveryId, projectId)
    if (!d) throw notFound("material delivery not found")
    if (d.state !== "pending" && d.state !== "in_transit") throw conflict(`delivery is ${d.state}`)
    const state = outcome === "delivered" ? "delivered" : "failed"
    db.prepare("UPDATE ip_material_deliveries SET state = ?, acked_at = ?, updated_at = ? WHERE delivery_id = ?").run(state, t, t, deliveryId)
    const c = db.prepare("SELECT * FROM ip_contributions WHERE contribution_id = ?").get(d.contribution_id)
    if (c) {
      const cState = outcome === "delivered" ? "received" : "refunded"
      db.prepare("UPDATE ip_contributions SET state = ? WHERE contribution_id = ?").run(cState, c.contribution_id)
      projectEvent(db, projectId, city.city_id, memberRefValue, outcome === "delivered" ? "material_received" : "material_failed", { itemId: d.item_id, quantity: d.quantity }, t)
      if (outcome === "delivered") {
        repAdjust(db, d.from_city, 1, "project_contribution", "ip_project", `${projectId}:${d.from_city}`, null, t)
      }
    }
    return { ok: true, delivery: { deliveryId, state } }
  })
}

// ---------------------------------------------------------------------------
// Withdrawal / cancellation / completion
// ---------------------------------------------------------------------------

export function withdrawContribution(req, projectId, body) {
  const city = requireInstallation(req, { subredditId: body?.subredditId, cityId: body?.cityId })
  const contributionId = String(body.contributionId ?? "")
  if (!contributionId) throw badRequest("contributionId required")
  const memberRefValue = typeof body.memberRef === "string" ? body.memberRef : null
  const db = getDb()
  const t = now()
  const day = dayKey(t)
  return txn(db, () => {
    const c = db.prepare("SELECT * FROM ip_contributions WHERE contribution_id = ? AND project_id = ?").get(contributionId, projectId)
    if (!c) throw notFound("contribution not found")
    if (c.city_id !== city.city_id) throw forbidden("only the contributing city can withdraw")
    if (c.kind === "cc" && c.state === "escrowed") {
      const { project: p } = projectForCity(db, projectId, city.city_id)
      if (!["approved", "funding"].includes(p.status)) {
        throw conflict(`project is ${p.status}: post-activation withdrawals are forfeited`)
      }
      const acc = cityAccount(city.city_id)
      debit(db, ESCROW_PROJECTS, c.amount)
      credit(db, acc, c.amount)
      ledger(db, { idemKey: `iprefund:${c.contribution_id}`, type: "project_refund", from: ESCROW_PROJECTS, to: acc, amount: c.amount, refType: "ip_project", refId: projectId, day, detail: "contributor withdrawal" })
      db.prepare("UPDATE ip_contributions SET state = 'refunded' WHERE contribution_id = ?").run(contributionId)
      const funded = Math.max(0, p.funded_cc - c.amount)
      db.prepare("UPDATE ip_projects SET funded_cc = ?, status = CASE WHEN status = 'funding' AND ? = 0 THEN 'approved' ELSE status END, updated_at = ? WHERE project_id = ?")
        .run(funded, funded, t, projectId)
      projectEvent(db, projectId, city.city_id, memberRefValue, "cc_withdrawn", { amount: c.amount }, t)
      return { ok: true, refunded: c.amount }
    }
    if (c.kind === "material" && ["escrowed", "received"].includes(c.state)) {
      const { project: p } = projectForCity(db, projectId, city.city_id)
      if (!["approved", "funding"].includes(p.status)) throw conflict(`project is ${p.status}`)
      if (c.delivery_id) {
        db.prepare("UPDATE ip_material_deliveries SET state = 'failed', updated_at = ? WHERE delivery_id = ? AND state IN ('pending','in_transit')").run(t, c.delivery_id)
      }
      db.prepare("UPDATE ip_contributions SET state = 'refunded' WHERE contribution_id = ?").run(contributionId)
      projectEvent(db, projectId, city.city_id, memberRefValue, "material_withdrawn", { itemId: c.item_id, quantity: c.quantity }, t)
      return { ok: true, withdrawn: true }
    }
    throw conflict(`contribution is ${c.state}`)
  })
}

export function cancelProject(req, projectId, body) {
  const city = requireInstallation(req, { subredditId: body?.subredditId, cityId: body?.cityId })
  const memberRefValue = typeof body.memberRef === "string" ? body.memberRef : null
  const db = getDb()
  const t = now()
  const day = dayKey(t)
  return txn(db, () => {
    const { project: p, role } = projectForCity(db, projectId, city.city_id)
    if (p.proposer_city !== city.city_id) throw forbidden("only the proposer city can cancel")
    if (["completed", "failed", "cancelled"].includes(p.status)) throw conflict(`project is ${p.status}`)
    if (p.status === "active") throw conflict("project is under construction; it can only fail via its funding deadline")
    settleProject(db, p, "cancelled", t, day, "proposer_cancelled")
    projectEvent(db, projectId, city.city_id, memberRefValue, "cancelled", null, t)
    return { ok: true, project: projectView(db, db.prepare("SELECT * FROM ip_projects WHERE project_id = ?").get(projectId)) }
  })
}

/**
 * Terminal settlement shared by fail/cancel: refunds every escrowed CC
 * contribution in full (documented policy — unspent escrow always returns),
 * cancels open material deliveries, marks the project terminal.
 */
function settleProject(db, p, status, t, day, reason) {
  const contribs = db.prepare("SELECT * FROM ip_contributions WHERE project_id = ? AND state = 'escrowed' AND kind = 'cc'").all(p.project_id)
  for (const c of contribs) {
    const acc = cityAccount(c.city_id)
    debit(db, ESCROW_PROJECTS, c.amount)
    credit(db, acc, c.amount)
    ledger(db, { idemKey: `ipref:${c.contribution_id}`, type: "project_refund", from: ESCROW_PROJECTS, to: acc, amount: c.amount, refType: "ip_project", refId: p.project_id, day, detail: reason })
    db.prepare("UPDATE ip_contributions SET state = 'refunded' WHERE contribution_id = ?").run(c.contribution_id)
  }
  db.prepare("UPDATE ip_material_deliveries SET state = 'failed', updated_at = ? WHERE project_id = ? AND state IN ('pending','in_transit')").run(t, p.project_id)
  db.prepare("UPDATE ip_contributions SET state = 'refunded' WHERE project_id = ? AND kind = 'material' AND state = 'escrowed'").run(p.project_id)
  db.prepare("UPDATE ip_projects SET status = ?, funded_cc = 0, updated_at = ? WHERE project_id = ?").run(status, t, p.project_id)
  projectEvent(db, p.project_id, null, null, status, { reason }, t)
}

function checkMilestones(db, projectId, fundedCc, t) {
  const rows = db.prepare("SELECT * FROM ip_milestones WHERE project_id = ? AND status = 'pending' ORDER BY seq").all(projectId)
  for (const m of rows) {
    if (fundedCc >= m.target_cc) {
      db.prepare("UPDATE ip_milestones SET status = 'completed', completed_at = ? WHERE milestone_id = ?").run(t, m.milestone_id)
      projectEvent(db, projectId, null, null, "milestone_completed", { milestoneId: m.milestone_id, title: m.title }, t)
    } else break
  }
}

function requiredMaterialsMet(db, projectId) {
  const raw = db.prepare("SELECT value FROM config WHERE key = ?").get(`iproj:${projectId}:materials`)?.value
  if (!raw) return true
  let reqs = []
  try { reqs = JSON.parse(raw) } catch { return true }
  for (const r of reqs) {
    const got = db.prepare(
      "SELECT COALESCE(SUM(quantity),0) AS q FROM ip_contributions WHERE project_id = ? AND kind = 'material' AND item_id = ? AND state = 'received'",
    ).get(projectId, r.itemId).q
    if (got < r.quantity) return false
  }
  return true
}

/** Completion: settle escrow to construction sink + mint rewards once. */
function completeProject(db, p, t) {
  const day = dayKey(t)
  // Settle pooled escrow -> reserve:construction (CC spent, conservation holds).
  const escrowed = db.prepare("SELECT COALESCE(SUM(amount),0) AS s FROM ip_contributions WHERE project_id = ? AND kind = 'cc' AND state = 'escrowed'").get(p.project_id).s
  if (escrowed > 0) {
    debit(db, ESCROW_PROJECTS, escrowed)
    credit(db, RESERVE_CONSTRUCTION, escrowed)
    ledger(db, { idemKey: `ipsettle:${p.project_id}`, type: "project_settle", from: ESCROW_PROJECTS, to: RESERVE_CONSTRUCTION, amount: escrowed, refType: "ip_project", refId: p.project_id, day })
    db.prepare("UPDATE ip_contributions SET state = 'settled' WHERE project_id = ? AND kind = 'cc' AND state = 'escrowed'").run(p.project_id)
  }
  db.prepare("UPDATE ip_projects SET status = 'completed', completed_at = ?, build_ready_at = NULL, updated_at = ? WHERE project_id = ?").run(t, t, p.project_id)
  projectEvent(db, p.project_id, null, null, "completed", { escrowedCc: escrowed }, t)

  // Rewards: mint once, pro-rata to settled CC contributions per city.
  if (p.reward_cc > 0) {
    const shares = db.prepare(
      `SELECT city_id, SUM(amount) AS cc FROM ip_contributions WHERE project_id = ? AND kind = 'cc' AND state = 'settled' GROUP BY city_id`,
    ).all(p.project_id)
    const total = shares.reduce((s, r) => s + r.cc, 0)
    if (total > 0) {
      let distributed = 0
      shares.forEach((r, i) => {
        const share = i === shares.length - 1 ? p.reward_cc - distributed : Math.floor((p.reward_cc * r.cc) / total)
        distributed += share
        if (share <= 0) return
        const acc = cityAccount(r.city_id)
        credit(db, acc, share)
        ledger(db, { idemKey: `iprew:${p.project_id}:${r.city_id}`, type: "project_reward", from: null, to: acc, amount: share, refType: "ip_project", refId: p.project_id, day, detail: "completion reward" })
      })
      // Mint side of the issuance: rewards are new CC from the unallocated
      // reserve's issuance authority — record total_issued increase.
      const issued = Number(getConfig(db, "cc.total_issued", 0)) + p.reward_cc
      db.prepare("INSERT INTO config (key, value) VALUES ('cc.total_issued', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(String(issued))
      projectEvent(db, p.project_id, null, null, "rewards_granted", { rewardCc: p.reward_cc }, t)
    }
  }
  // Reputation: participants +2, contributing cities +1 (idempotent keys).
  const parts = db.prepare("SELECT city_id FROM ip_project_cities WHERE project_id = ? AND response = 'approved'").all(p.project_id)
  for (const pt of parts) {
    repAdjust(db, pt.city_id, 2, "project_completed", "ip_project", p.project_id, null, t)
  }
  const contributors = db.prepare("SELECT DISTINCT city_id FROM ip_contributions WHERE project_id = ? AND kind = 'cc' AND state = 'settled'").all(p.project_id)
  for (const c of contributors) {
    repAdjust(db, c.city_id, 1, "project_contribution", "ip_project", `${p.project_id}:${c.city_id}`, null, t)
  }
}

// ---------------------------------------------------------------------------
// Scheduler reconciliation — server time only, idempotent
// ---------------------------------------------------------------------------

export function tickProjects(t = now()) {
  const db = getDb()
  const day = dayKey(t)
  const out = { fundingDeadlinesMissed: 0, milestonesCompleted: 0, projectsCompleted: 0 }
  return txn(db, () => {
    // 1. Funding deadline: approved/funding projects that never hit target.
    const stale = db.prepare(
      "SELECT * FROM ip_projects WHERE status IN ('approved','funding') AND funding_deadline IS NOT NULL AND funding_deadline <= ?",
    ).all(t)
    for (const p of stale) {
      if (p.funded_cc >= p.target_cc) continue
      settleProject(db, p, "failed", t, day, "funding_deadline_missed")
      out.fundingDeadlinesMissed++
    }
    // 2. Active projects past build_ready: complete when materials satisfied.
    const ready = db.prepare("SELECT * FROM ip_projects WHERE status = 'active' AND build_ready_at IS NOT NULL AND build_ready_at <= ?").all(t)
    for (const p of ready) {
      if (!requiredMaterialsMet(db, p.project_id)) continue // waits; documented
      completeProject(db, p, t)
      out.projectsCompleted++
    }
    // 3. Milestone sweep for projects funded between ticks.
    const open = db.prepare("SELECT * FROM ip_projects WHERE status IN ('approved','funding','active')").all()
    for (const p of open) {
      const before = db.prepare("SELECT COUNT(*) AS n FROM ip_events WHERE project_id = ? AND action = 'milestone_completed'").get(p.project_id).n
      checkMilestones(db, p.project_id, p.funded_cc, t)
      const after = db.prepare("SELECT COUNT(*) AS n FROM ip_events WHERE project_id = ? AND action = 'milestone_completed'").get(p.project_id).n
      out.milestonesCompleted += after - before
    }
    return out
  })
}
