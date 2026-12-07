import { test, before, after } from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"

process.env.MW_DATABASE_PATH = path.join(mkdtempSync(path.join(tmpdir(), "mwd-")), "test.db")
process.env.MW_GLOBAL_SECRET = "gs"
process.env.MW_ADMIN_TOKEN = "admin"

const { createApp } = await import("../src/server.js")
const { closeDb, getDb } = await import("../src/db.js")

let server, base
const tmp = process.env.MW_DATABASE_PATH
let A, B, C
before(async () => {
  server = createApp()
  await new Promise((r) => server.listen(0, r))
  base = `http://127.0.0.1:${server.address().port}`
  A = await register("t5_dip001aaaa", "dipla")
  B = await register("t5_dip002bbbb", "diplb")
  C = await register("t5_dip003cccc", "diplc")
  A.sub = "t5_dip001aaaa"; B.sub = "t5_dip002bbbb"; C.sub = "t5_dip003cccc"
  for (const [city, key] of [[A, "a"], [B, "b"], [C, "c"]]) {
    const r = await call("POST", "/v1/admin/cc", { admin: "admin", body: { action: "allocate", cityId: city.city.cityId, amount: 2_000_000, idempotencyKey: `dip-alloc-${key}` } })
    assert.equal(r.status, 200, JSON.stringify(r.json))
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
  return j
}

const propose = (from, to, extra = {}, key = "t1") =>
  call("POST", "/v1/diplomacy/treaties", {
    token: from.installKey,
    body: { subredditId: from.sub, toCityId: to.city.cityId, kind: "trade", idempotencyKey: key, ...extra },
  })
const decide = (city, treatyId, decision, version, key) =>
  call("POST", `/v1/diplomacy/treaties/${treatyId}/decide`, {
    token: city.installKey,
    body: { subredditId: city.sub, decision, version, memberRef: `${city.city.cityId}:${key ?? "m1"}` },
  })

test("treaty lifecycle: propose -> dual approve -> active; version enforcement", async () => {
  const r = await propose(A, B, { benefits: { tradeFeeDiscountBps: 5000 } }, "tr-1")
  assert.equal(r.status, 200, JSON.stringify(r.json))
  const tid = r.json.treaty.treatyId
  assert.equal(r.json.treaty.status, "sent")
  assert.equal(r.json.treaty.version, 1)

  // Non-endpoint cannot approve.
  const bad = await decide(C, tid, "approve", 1, "cm")
  assert.equal(bad.status, 403)
  // Stale version rejected.
  const stale = await decide(A, tid, "approve", 99, "am")
  assert.equal(stale.status, 409)

  assert.equal((await decide(A, tid, "approve", 1, "am")).status, 200)
  const mid = await call("GET", `/v1/diplomacy/treaties/${tid}`)
  assert.equal(mid.json.treaty.status, "sent") // needs both
  assert.equal((await decide(B, tid, "approve", 1, "bm")).status, 200)
  const done = await call("GET", `/v1/diplomacy/treaties/${tid}`)
  assert.equal(done.json.treaty.status, "active")
  assert.ok(done.json.treaty.activatedAt)

  // Relationship level derived from the active trade treaty.
  const rel = await call("GET", `/v1/diplomacy/relations/${A.city.cityId}/${B.city.cityId}`)
  assert.equal(rel.json.level, "trade_partners")
  const mine = await call("GET", `/v1/diplomacy/relations?subredditId=${A.sub}`, { token: A.installKey })
  assert.equal(mine.json.relationships[0].cityId, B.city.cityId)

  // Reputation: treaty_activated for both.
  const rep = await call("GET", `/v1/diplomacy/reputation/${A.city.cityId}`)
  assert.ok(rep.json.score >= 1)
})

test("counterproposal bumps version and invalidates approvals", async () => {
  const r = await propose(A, C, { kind: "friendship" }, "tr-2")
  const tid = r.json.treaty.treatyId
  assert.equal((await decide(A, tid, "approve", 1, "am")).status, 200)
  // C counterproposes -> v2, A's v1 approval no longer counts.
  const rev = await call("POST", `/v1/diplomacy/treaties/${tid}/revise`, {
    token: C.installKey,
    body: { subredditId: C.sub, kind: "trade", benefits: { tariffDiscountBps: 2500 } },
  })
  assert.equal(rev.status, 200, JSON.stringify(rev.json))
  assert.equal(rev.json.treaty.version, 2)
  assert.equal(rev.json.treaty.kind, "trade")
  // Approving stale v1 now fails.
  assert.equal((await decide(C, tid, "approve", 1, "cm")).status, 409)
  // Both must approve v2.
  assert.equal((await decide(A, tid, "approve", 2, "am")).status, 200)
  assert.equal((await decide(C, tid, "approve", 2, "cm")).status, 200)
  const done = await call("GET", `/v1/diplomacy/treaties/${tid}`)
  assert.equal(done.json.treaty.status, "active")
  assert.equal(done.json.treaty.version, 2)
})

test("community vote gate: awaits attestations from both cities", async () => {
  const r = await propose(B, C, { kind: "research", requiresCommunityVote: true }, "tr-3")
  const tid = r.json.treaty.treatyId
  assert.equal((await decide(B, tid, "approve", 1, "bm")).status, 200)
  assert.equal((await decide(C, tid, "approve", 1, "cm")).status, 200)
  let t = (await call("GET", `/v1/diplomacy/treaties/${tid}`)).json.treaty
  assert.equal(t.status, "awaiting_community_approval")
  assert.equal((await call("POST", `/v1/diplomacy/treaties/${tid}/community-approve`, { token: B.installKey, body: { subredditId: B.sub, version: 1 } })).status, 200)
  t = (await call("GET", `/v1/diplomacy/treaties/${tid}`)).json.treaty
  assert.equal(t.status, "awaiting_community_approval")
  await call("POST", `/v1/diplomacy/treaties/${tid}/community-approve`, { token: C.installKey, body: { subredditId: C.sub, version: 1 } })
  t = (await call("GET", `/v1/diplomacy/treaties/${tid}`)).json.treaty
  assert.equal(t.status, "active")
  // research -> friendly level
  const rel = await call("GET", `/v1/diplomacy/relations/${B.city.cityId}/${C.city.cityId}`)
  assert.equal(rel.json.level, "friendly")
})

test("treaty benefit reduces marketplace fee between treaty cities", async () => {
  const db = getDb()
  // A<->B trade treaty already active with tradeFeeDiscountBps=5000 (fee -> 0).
  await call("POST", "/v1/market/orders", { token: A.installKey, body: { subredditId: A.sub, side: "sell", itemId: "dipgood", quantity: 10, unitPrice: 1000, idempotencyKey: "dip-sell" } })
  const buy = await call("POST", "/v1/market/orders", { token: B.installKey, body: { subredditId: B.sub, side: "buy", itemId: "dipgood", quantity: 10, maxUnitPrice: 1000, idempotencyKey: "dip-buy", memberRef: `${B.city.cityId}:m1` } })
  assert.equal(buy.status, 200, JSON.stringify(buy.json))
  const trade = db.prepare("SELECT * FROM trades WHERE item_id = 'dipgood'").get()
  assert.ok(trade)
  assert.equal(trade.fee, 0) // 100bps fully discounted by treaty
  // Sanity: a pair WITHOUT a treaty still pays the base fee.
  await call("POST", "/v1/market/orders", { token: C.installKey, body: { subredditId: C.sub, side: "sell", itemId: "dipgood2", quantity: 10, unitPrice: 1000, idempotencyKey: "dip-sell2" } })
  await call("POST", "/v1/market/orders", { token: B.installKey, body: { subredditId: B.sub, side: "buy", itemId: "dipgood2", quantity: 10, maxUnitPrice: 1000, idempotencyKey: "dip-buy2", memberRef: `${B.city.cityId}:m1` } })
  const trade2 = db.prepare("SELECT * FROM trades WHERE item_id = 'dipgood2'").get()
  // B<->C has only a 'research' treaty (no trade benefit) -> base fee applies.
  assert.equal(trade2.fee, Math.ceil((10 * 1000 * 100) / 10000))
})

test("expiry + auto-renewal driven by server time", async () => {
  const r = await propose(A, B, { kind: "transport", durationMs: 50, renewal: "auto" }, "tr-4")
  const tid = r.json.treaty.treatyId
  await decide(A, tid, "approve", 1, "am")
  await decide(B, tid, "approve", 1, "bm")
  let t = (await call("GET", `/v1/diplomacy/treaties/${tid}`)).json.treaty
  assert.equal(t.status, "active")
  const exp = t.expiresAt
  // Tick past expiry -> auto-renew bumps version, extends expiry.
  const tk = await call("POST", "/v1/diplomacy/tick", { globalKey: "gs", body: { at: exp + 1 } })
  assert.equal(tk.status, 200, JSON.stringify(tk.json))
  assert.ok(tk.json.treatiesRenewed >= 1)
  t = (await call("GET", `/v1/diplomacy/treaties/${tid}`)).json.treaty
  assert.equal(t.status, "active")
  assert.equal(t.version, 2)
  assert.ok(t.expiresAt > exp)
})

test("cancellation with notice period + bond penalty", async () => {
  const r = await propose(A, C, { kind: "defence", durationMs: 1000 * 3600, noticeMs: 100, terms: { bondCc: 10_000 }, cancelPenaltyBps: 1000 }, "tr-5")
  const tid = r.json.treaty.treatyId
  await decide(A, tid, "approve", 1, "am")
  await decide(C, tid, "approve", 1, "cm")
  // A requests cancel; treaty stays active during notice.
  const c = await call("POST", `/v1/diplomacy/treaties/${tid}/cancel`, { token: A.installKey, body: { subredditId: A.sub } })
  assert.equal(c.status, 200)
  let t = c.json.treaty
  assert.equal(t.status, "active")
  assert.ok(t.cancelRequestedAt)
  // Tick before notice elapses -> still active.
  await call("POST", "/v1/diplomacy/tick", { globalKey: "gs", body: { at: t.cancelRequestedAt + 50 } })
  t = (await call("GET", `/v1/diplomacy/treaties/${tid}`)).json.treaty
  assert.equal(t.status, "active")
  // Tick past notice -> cancelled; penalty = 10% of 10k = 1000 CC each city.
  const db = getDb()
  const balA = db.prepare("SELECT balance FROM accounts WHERE account = ?").get(`city:${A.city.cityId}`).balance
  await call("POST", "/v1/diplomacy/tick", { globalKey: "gs", body: { at: t.cancelRequestedAt + 101 } })
  t = (await call("GET", `/v1/diplomacy/treaties/${tid}`)).json.treaty
  assert.equal(t.status, "cancelled")
  const balA2 = db.prepare("SELECT balance FROM accounts WHERE account = ?").get(`city:${A.city.cityId}`).balance
  assert.equal(balA - balA2, 1000)
})

test("violations: evidence validation, admin resolve, reputation, appeal", async () => {
  const db = getDb()
  // Fabricated evidence rejected.
  const bad = await call("POST", "/v1/diplomacy/violations", {
    token: A.installKey,
    body: { subredditId: A.sub, reportedCityId: C.city.cityId, category: "treaty_breach", description: "fake", evidence: [{ type: "trade", id: "trd_nonexistent" }], idempotencyKey: "vio-bad" },
  })
  assert.equal(bad.status, 400)
  // Self-report rejected.
  const self = await call("POST", "/v1/diplomacy/violations", {
    token: A.installKey,
    body: { subredditId: A.sub, reportedCityId: A.city.cityId, category: "other", description: "self", idempotencyKey: "vio-self" },
  })
  assert.equal(self.status, 400)
  // Valid report against B (linked to nothing).
  const v = await call("POST", "/v1/diplomacy/violations", {
    token: A.installKey,
    body: { subredditId: A.sub, reportedCityId: B.city.cityId, category: "trade_default", description: "failed to deliver", idempotencyKey: "vio-1" },
  })
  assert.equal(v.status, 200, JSON.stringify(v.json))
  const vid = v.json.violation.violationId
  // B lists it.
  const list = await call("GET", `/v1/diplomacy/violations?subredditId=${B.sub}&role=reported`, { token: B.installKey })
  assert.ok(list.json.violations.some((x) => x.violationId === vid))
  // C cannot appeal (not involved).
  assert.equal((await call("POST", `/v1/diplomacy/violations/${vid}/appeal`, { token: C.installKey, body: { subredditId: C.sub } })).status, 403)
  // Admin substantiates -> B -5 reputation.
  const scoreBefore = db.prepare("SELECT COALESCE(SUM(delta),0) AS s FROM reputation_events WHERE city_id = ?").get(B.city.cityId).s
  const res = await call("POST", `/v1/admin/violations/${vid}/resolve`, { admin: "admin", body: { outcome: "substantiated", note: "evidence confirmed" } })
  assert.equal(res.status, 200, JSON.stringify(res.json))
  const scoreAfter = db.prepare("SELECT COALESCE(SUM(delta),0) AS s FROM reputation_events WHERE city_id = ?").get(B.city.cityId).s
  assert.equal(scoreAfter - scoreBefore, -5)
  // B appeals; admin dismisses -> B +4 appeal_overturned, A -1 unsubstantiated_report.
  assert.equal((await call("POST", `/v1/diplomacy/violations/${vid}/appeal`, { token: B.installKey, body: { subredditId: B.sub } })).status, 200)
  await call("POST", `/v1/admin/violations/${vid}/resolve`, { admin: "admin", body: { outcome: "dismissed" } })
  const repA = await call("GET", `/v1/diplomacy/reputation/${A.city.cityId}`)
  const repB = await call("GET", `/v1/diplomacy/reputation/${B.city.cityId}`)
  const deltaA = repA.json.events.filter((e) => e.reason === "unsubstantiated_report").reduce((s, e) => s + e.delta, 0)
  const deltaB = repB.json.events.filter((e) => e.reason === "appeal_overturned").reduce((s, e) => s + e.delta, 0)
  assert.equal(deltaA, -1)
  assert.equal(deltaB, 4)
})

test("invitations and missions lifecycle", async () => {
  const inv = await call("POST", "/v1/diplomacy/invitations", {
    token: A.installKey,
    body: { subredditId: A.sub, toCityId: B.city.cityId, kind: "mission", message: "trade envoys", idempotencyKey: "inv-1" },
  })
  assert.equal(inv.status, 200, JSON.stringify(inv.json))
  const iid = inv.json.invitation.invitationId
  const mid = inv.json.mission.missionId
  // Non-recipient cannot respond.
  assert.equal((await call("POST", `/v1/diplomacy/invitations/${iid}/respond`, { token: C.installKey, body: { subredditId: C.sub, accept: true } })).status, 403)
  // Duplicate pending invite rejected.
  const dup = await call("POST", "/v1/diplomacy/invitations", {
    token: A.installKey,
    body: { subredditId: A.sub, toCityId: B.city.cityId, kind: "mission", idempotencyKey: "inv-2" },
  })
  assert.equal(dup.status, 409)
  // Accept -> mission accepted.
  assert.equal((await call("POST", `/v1/diplomacy/invitations/${iid}/respond`, { token: B.installKey, body: { subredditId: B.sub, accept: true } })).status, 200)
  const m = await call("POST", `/v1/diplomacy/missions/${mid}/status`, { token: B.installKey, body: { subredditId: B.sub, action: "complete" } })
  assert.equal(m.json.mission.status, "completed")
})

test("treaty suspension when endpoint city is suspended, resume on restore", async () => {
  // B<->C research treaty is active from earlier test.
  const rel = await call("GET", `/v1/diplomacy/relations/${B.city.cityId}/${C.city.cityId}`)
  const active = rel.json.treaties.find((t) => t.status === "active")
  assert.ok(active, "expected an active B-C treaty")
  // Suspend city C.
  await call("POST", `/v1/admin/cities/${C.city.cityId}/status`, { admin: "admin", body: { status: "suspended" } })
  await call("POST", "/v1/diplomacy/tick", { globalKey: "gs", body: {} })
  const t1 = (await call("GET", `/v1/diplomacy/treaties/${active.treatyId}`)).json.treaty
  assert.equal(t1.status, "suspended")
  assert.equal(t1.suspendedReason, "city_inactive")
  // Restore C -> treaty resumes.
  await call("POST", `/v1/admin/cities/${C.city.cityId}/status`, { admin: "admin", body: { status: "active" } })
  await call("POST", "/v1/diplomacy/tick", { globalKey: "gs", body: {} })
  const t2 = (await call("GET", `/v1/diplomacy/treaties/${active.treatyId}`)).json.treaty
  assert.equal(t2.status, "active")
})
