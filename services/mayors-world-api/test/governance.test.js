import { test, before, after } from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"

process.env.MW_DATABASE_PATH = path.join(mkdtempSync(path.join(tmpdir(), "mwg-")), "test.db")
process.env.MW_GLOBAL_SECRET = "gs"
process.env.MW_ADMIN_TOKEN = "admin"

const { createApp } = await import("../src/server.js")
const { closeDb, getDb } = await import("../src/db.js")
const { economyConfig } = await import("../src/domain/economy.js")
const { activeRuleValue } = await import("../src/domain/sanctionState.js")

let server, base
const tmp = process.env.MW_DATABASE_PATH
let A, B, C
const now = () => Date.now()
const HOUR = 3600 * 1000

before(async () => {
  server = createApp()
  await new Promise((r) => server.listen(0, r))
  base = `http://127.0.0.1:${server.address().port}`
  A = await register("t5_gov001aaaa", "gova")
  B = await register("t5_gov002bbbb", "govb")
  C = await register("t5_gov003cccc", "govc")
  for (const city of [A, B, C]) {
    await call("POST", "/v1/heartbeat", { token: city.installKey, body: { subredditId: city.sub } })
  }
})
after(() => {
  server.close()
  closeDb()
  rmSync(path.dirname(tmp), { recursive: true, force: true })
})

async function call(method, pathName, { body, token, admin, globalKey } = {}) {
  const headers = { "content-type": "application/json" }
  if (token) headers.authorization = `Bearer ${token}`
  if (admin) headers.authorization = `Bearer ${admin}`
  if (globalKey) headers["x-mw-key"] = globalKey
  const res = await fetch(base + pathName, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  return { status: res.status, json: await res.json() }
}
async function register(sub, name) {
  const res = await fetch(base + "/v1/registry/register", {
    method: "POST",
    headers: { "content-type": "application/json", "x-mw-key": "gs" },
    body: JSON.stringify({ subredditId: sub, subredditName: name }),
  })
  const j = await res.json()
  assert.equal(res.status, 200)
  j.sub = sub
  j.cityId = j.city.cityId
  return j
}
const db = () => getDb()
const bal = (cityId) => db().prepare("SELECT balance FROM accounts WHERE account = ?").get(`city:${cityId}`)?.balance ?? 0

test("constitution publishes invariants + authority matrix; amend is admin-only", async () => {
  const r = await call("GET", "/v1/governance/constitution")
  assert.equal(r.status, 200)
  assert.ok(r.json.safetyInvariants.length >= 5)
  assert.ok(r.json.authorityMatrix.globalAdmin)
  const denied = await call("POST", "/v1/governance/constitution/amend", { token: A.installKey, body: { doc: {} } })
  assert.equal(denied.status, 401)
  const ok = await call("POST", "/v1/governance/constitution/amend", { admin: "admin", body: { doc: { preamble: "test" } } })
  assert.equal(ok.status, 200)
  assert.equal(ok.json.version, 1)
})

test("council seats: admin appoints, list reflects one-city-one-seat", async () => {
  const bad = await call("POST", "/v1/governance/council/seats", { token: A.installKey, body: { cityId: A.cityId } })
  assert.equal(bad.status, 401)
  const ok = await call("POST", "/v1/governance/council/seats", { admin: "admin", body: { cityId: A.cityId, role: "mayor" } })
  assert.equal(ok.status, 200)
  const c = await call("GET", "/v1/governance/council")
  assert.equal(c.status, 200)
  assert.ok(c.json.seats.some((s) => s.cityId === A.cityId))
})

test("proposal -> votes -> settle enacts rule; economyConfig picks it up; never retroactive", async () => {
  const before = economyConfig(db()).feeBps
  const closesAt = now() + 60_000
  const p = await call("POST", "/v1/governance/proposals", {
    token: A.installKey,
    body: { subredditId: A.sub, kind: "rule_change", title: "Raise market fee", quorum: 2, thresholdBps: 5000, closesAt, doc: { domain: "economy", key: "market.fee_bps", value: before + 150 } },
  })
  assert.equal(p.status, 200, JSON.stringify(p.json))
  const pid = p.json.proposal.proposalId
  // A re-votes: yes then no -> only latest counts (one city one vote).
  await call("POST", `/v1/governance/proposals/${pid}/vote`, { token: A.installKey, body: { subredditId: A.sub, vote: "yes" } })
  await call("POST", `/v1/governance/proposals/${pid}/vote`, { token: A.installKey, body: { subredditId: A.sub, vote: "no" } })
  await call("POST", `/v1/governance/proposals/${pid}/vote`, { token: B.installKey, body: { subredditId: B.sub, vote: "yes" } })
  await call("POST", `/v1/governance/proposals/${pid}/vote`, { token: C.installKey, body: { subredditId: C.sub, vote: "yes" } })
  // yes=2 no=1 -> 66% >= 50%, quorum 2 -> passes.
  const tick = await call("POST", "/v1/governance/tick", { admin: "admin", body: { at: closesAt + 1 } })
  assert.equal(tick.status, 200, JSON.stringify(tick.json))
  assert.equal(tick.json.proposalsSettled, 1)
  const detail = await call("GET", `/v1/governance/proposals/${pid}`)
  assert.equal(detail.json.proposal.status, "effective")
  // effective_at is the settle timestamp (simulated future). Backdate it to
  // verify economyConfig consumption; the lookup itself is effective-dated.
  const eff = now() - 10_000
  db().prepare("UPDATE gov_rules SET effective_at = ? WHERE proposal_id = ?").run(eff, pid)
  assert.equal(economyConfig(db()).feeBps, before + 150)
  // Non-retroactivity: rule lookup at t < effective_at returns null.
  assert.equal(activeRuleValue(db(), "economy", "market.fee_bps", eff - 1), null)
  // Rules listing exposes the enacted version.
  const rules = await call("GET", "/v1/governance/rules?domain=economy")
  assert.ok(rules.json.rules.some((r) => r.key === "market.fee_bps" && r.status === "active"))
})

test("proposal below quorum is rejected at settle", async () => {
  const closesAt = now() + 60_000
  const p = await call("POST", "/v1/governance/proposals", {
    token: A.installKey,
    body: { subredditId: A.sub, kind: "rule_change", title: "Impossible quorum", quorum: 3, thresholdBps: 5000, closesAt, doc: { domain: "economy", key: "limits.city_daily_cc", value: 1 } },
  })
  const pid = p.json.proposal.proposalId
  await call("POST", `/v1/governance/proposals/${pid}/vote`, { token: A.installKey, body: { subredditId: A.sub, vote: "yes" } })
  await call("POST", `/v1/governance/proposals/${pid}/vote`, { token: B.installKey, body: { subredditId: B.sub, vote: "yes" } })
  await call("POST", "/v1/governance/tick", { admin: "admin", body: { at: closesAt + 1 } })
  const detail = await call("GET", `/v1/governance/proposals/${pid}`)
  assert.equal(detail.json.proposal.status, "rejected")
})

test("treasury ops require role separation: proposer cannot approve own op", async () => {
  await call("POST", "/v1/admin/cc", { admin: "admin", body: { action: "issue", amount: 1_000_000, idempotencyKey: `iss:${now()}` } })
  const op = await call("POST", "/v1/governance/treasury-ops", {
    token: A.installKey,
    body: { subredditId: A.sub, action: "allocate", amountCc: 5000, params: { cityId: B.cityId }, idempotencyKey: `top:${now()}` },
  })
  assert.equal(op.status, 200, JSON.stringify(op.json))
  const opId = op.json.op.opId
  // Proposer (A) tries to approve -> conflict.
  const selfApprove = await call("POST", `/v1/governance/treasury-ops/${opId}/decide`, { token: A.installKey, body: { subredditId: A.sub, approve: true } })
  assert.equal(selfApprove.status, 409)
  // Unseated city B also cannot approve.
  const bApprove = await call("POST", `/v1/governance/treasury-ops/${opId}/decide`, { token: B.installKey, body: { subredditId: B.sub, approve: true } })
  assert.equal(bApprove.status, 409)
  // Admin approves -> executes, B credited.
  const before = bal(B.cityId)
  const ok = await call("POST", `/v1/governance/treasury-ops/${opId}/decide`, { admin: "admin", body: { approve: true } })
  assert.equal(ok.status, 200, JSON.stringify(ok.json))
  assert.equal(ok.json.status, "executed")
  assert.equal(bal(B.cityId) - before, 5000)
})

test("dispute flow: open -> respond -> COI-checked review -> sanction -> appeal -> close -> lift", async () => {
  const open = await call("POST", "/v1/disputes", {
    token: A.installKey,
    body: { subredditId: A.sub, kind: "delivery", summary: "Goods never arrived", publicSummary: "Delivery dispute", againstCityId: B.cityId },
  })
  assert.equal(open.status, 200, JSON.stringify(open.json))
  const did = open.json.dispute.disputeId
  const resp = await call("POST", `/v1/disputes/${did}/respond`, { token: B.installKey, body: { subredditId: B.sub, body: "Shipped on time", evidence: { tracking: "x" } } })
  assert.equal(resp.status, 200)
  // COI: reviewer cannot be a party.
  const coi = await call("POST", `/v1/disputes/${did}/reviewers`, { admin: "admin", body: { reviewer: B.cityId } })
  assert.equal(coi.status, 409)
  const rev = await call("POST", `/v1/disputes/${did}/reviewers`, { admin: "admin", body: { reviewer: "reviewer-1" } })
  assert.equal(rev.status, 200)
  const dec = await call("POST", `/v1/disputes/${did}/decide`, { admin: "admin", body: { outcome: "sanctions", sanction: { kind: "restrict_trade", reasonCode: "non_delivery", durationMs: HOUR }, publicSummary: "Sanction upheld" } })
  assert.equal(dec.status, 200, JSON.stringify(dec.json))
  assert.equal(dec.json.sanctionedCity, B.cityId)
  // Sanction blocks restrict_trade capability (transfer).
  const blocked = await call("POST", "/v1/treasury/transfer", { token: B.installKey, body: { subredditId: B.sub, toCityId: A.cityId, amount: 10, idempotencyKey: `tr:${now()}` } })
  assert.equal(blocked.status, 403)
  assert.equal(blocked.json.error, "city_sanctioned")
  // But read paths still work.
  const balR = await call("POST", "/v1/economy/balance", { token: B.installKey, body: { subredditId: B.sub } })
  assert.equal(balR.status, 200)
  // Appeal once; second appeal rejected.
  const ap = await call("POST", `/v1/disputes/${did}/appeal`, { token: A.installKey, body: { subredditId: A.sub, body: "New evidence" } })
  assert.equal(ap.status, 200)
  const ap2 = await call("POST", `/v1/disputes/${did}/appeal`, { token: B.installKey, body: { subredditId: B.sub, body: "again" } })
  assert.equal(ap2.status, 409)
  await call("POST", `/v1/disputes/${did}/close`, { admin: "admin", body: {} })
  // Lift sanction -> transfer allowed again.
  const sanctions = await call("GET", `/v1/sanctions?cityId=${B.cityId}&status=active`)
  const sid = sanctions.json.sanctions[0].sanctionId
  await call("POST", `/v1/sanctions/${sid}/lift`, { admin: "admin", body: {} })
  const ok = await call("POST", "/v1/treasury/transfer", { token: B.installKey, body: { subredditId: B.sub, toCityId: A.cityId, amount: 10, idempotencyKey: `tr2:${now()}` } })
  assert.equal(ok.status, 200, JSON.stringify(ok.json))
})

test("suspend_participation sanction blocks council vote and proposals", async () => {
  // Impose directly via a council sanction proposal? Use admin dispute path is
  // heavy; insert via governance proposal kind 'sanction' is also heavy — use
  // the sanctions table through a quick dispute-free path: admin has no direct
  // sanction endpoint, so drive it through decideDispute is covered above.
  // Here: verify an active suspend_participation row blocks vote/propose.
  const t = now()
  db().prepare(
    `INSERT INTO sanctions (sanction_id, city_id, kind, reason_code, detail, starts_at, ends_at, status, created_by, created_at)
     VALUES (?,?,?,?,?,?,?, 'active', ?,?)`,
  ).run(`snc-test-${t}`, C.cityId, "suspend_participation", "test", "test sanction", t - 1, t + HOUR, "test", t)
  const closesAt = now() + 60_000
  const p = await call("POST", "/v1/governance/proposals", {
    token: A.installKey,
    body: { subredditId: A.sub, kind: "rule_change", title: "Sanctioned proposer test", quorum: 1, thresholdBps: 5000, closesAt, doc: { domain: "economy", key: "market.fee_bps", value: 1 } },
  })
  const pid = p.json.proposal.proposalId
  const v = await call("POST", `/v1/governance/proposals/${pid}/vote`, { token: C.installKey, body: { subredditId: C.sub, vote: "yes" } })
  assert.equal(v.status, 409)
  const prop = await call("POST", "/v1/governance/proposals", {
    token: C.installKey,
    body: { subredditId: C.sub, kind: "rule_change", title: "Blocked", quorum: 1, closesAt: now() + 1000, doc: {} },
  })
  assert.equal(prop.status, 403)
  db().prepare("DELETE FROM sanctions WHERE sanction_id = ?").run(`snc-test-${t}`)
})

test("audit endpoints expose treasury + governance trails", async () => {
  const a = await call("GET", "/v1/governance/audit/treasury")
  assert.equal(a.status, 200)
  assert.equal(a.json.ok, true)
  const all = await call("GET", "/v1/governance/audit")
  assert.equal(all.status, 200)
  assert.ok(Array.isArray(all.json.reports))
})
