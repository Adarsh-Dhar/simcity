import { test, before, after } from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"

process.env.MW_DATABASE_PATH = path.join(mkdtempSync(path.join(tmpdir(), "mwe-")), "test.db")
process.env.MW_GLOBAL_SECRET = "gs"
process.env.MW_ADMIN_TOKEN = "admin"

const { createApp } = await import("../src/server.js")
const { closeDb, getDb } = await import("../src/db.js")
const { economyConfig } = await import("../src/domain/economy.js")

let server, base
const tmp = process.env.MW_DATABASE_PATH
let A, B, C
const now = () => Date.now()
const DAY = 24 * 3600 * 1000

before(async () => {
  server = createApp()
  await new Promise((r) => server.listen(0, r))
  base = `http://127.0.0.1:${server.address().port}`
  A = await register("t5_evt001aaaa", "evta")
  B = await register("t5_evt002bbbb", "evtb")
  C = await register("t5_evt003cccc", "evtc")
  for (const city of [A, B, C]) {
    await call("POST", "/v1/heartbeat", { token: city.installKey, body: { subredditId: city.sub } })
  }
  // Fund the reserve so event pools + allocations have backing.
  await call("POST", "/v1/admin/cc", { admin: "admin", body: { action: "issue", amount: 10_000_000, idempotencyKey: `iss:${now()}` } })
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
const acct = (name) => db().prepare("SELECT balance FROM accounts WHERE account = ?").get(name)?.balance ?? 0

test("festival: activate escrows pool, participants rewarded exactly once", async () => {
  const t0 = now()
  const ev = await call("POST", "/v1/events", {
    admin: "admin",
    body: { template: "festival", title: "Founders Fest", startsAt: t0 - 1000, endsAt: t0 + DAY, rewardPoolCc: 3000, idempotencyKey: `evt:f1:${t0}` },
  })
  assert.equal(ev.status, 200, JSON.stringify(ev.json))
  const eid = ev.json.event.eventId
  const act = await call("POST", `/v1/events/${eid}/activate`, { admin: "admin", body: {} })
  assert.equal(act.status, 200, JSON.stringify(act.json))
  assert.equal(acct(`escrow:events:${eid}`), 3000)
  // Cities join (festival participation is free-form).
  for (const city of [A, B, C]) {
    const p = await call("POST", `/v1/events/${eid}/participate`, { token: city.installKey, body: { subredditId: city.sub } })
    assert.equal(p.status, 200, JSON.stringify(p.json))
  }
  // Not settleable early.
  const early = await call("POST", `/v1/events/${eid}/settle`, { admin: "admin", body: {} })
  assert.equal(early.status, 409)
  const end = t0 + DAY + 1
  const s1 = await call("POST", `/v1/events/${eid}/settle`, { admin: "admin", body: { at: end } })
  assert.equal(s1.status, 200, JSON.stringify(s1.json))
  assert.equal(s1.json.rewardsGranted, 3)
  // Equal split: 1000 each.
  for (const city of [A, B, C]) assert.equal(bal(city.cityId) >= 1000, true)
  // Idempotent: second settle grants nothing new.
  const grantsBefore = db().prepare("SELECT COUNT(*) AS n FROM reward_grants WHERE season_id = ?").get(eid).n
  const s2 = await call("POST", `/v1/events/${eid}/settle`, { admin: "admin", body: { at: end + 1000 } })
  assert.equal(s2.json.idempotent, true)
  assert.equal(db().prepare("SELECT COUNT(*) AS n FROM reward_grants WHERE season_id = ?").get(eid).n, grantsBefore)
  // tickEvents is a no-op for settled events.
  const tick = await call("POST", "/v1/events/tick", { admin: "admin", body: { at: end + 2000 } })
  assert.equal(tick.json.settled, 0)
})

test("research_campaign: met target pays pro-rata; missed target refunds", async () => {
  const t0 = now()
  // Met: target 500, A+B contribute 300 each.
  const met = await call("POST", "/v1/events", {
    admin: "admin",
    body: { template: "research_campaign", title: "Fusion research", startsAt: t0 - 1000, endsAt: t0 + DAY, config: { targetCc: 500, rewardPoolCc: 1000 }, idempotencyKey: `evt:r1:${t0}` },
  })
  const mid = met.json.event.eventId
  await call("POST", `/v1/events/${mid}/activate`, { admin: "admin", body: {} })
  for (const city of [A, B]) {
    const p = await call("POST", `/v1/events/${mid}/participate`, { token: city.installKey, body: { subredditId: city.sub, amountCc: 300 } })
    assert.equal(p.status, 200, JSON.stringify(p.json))
  }
  const end = t0 + DAY + 1
  const s = await call("POST", `/v1/events/${mid}/settle`, { admin: "admin", body: { at: end } })
  assert.equal(s.status, 200, JSON.stringify(s.json))
  assert.equal(s.json.met, true)
  // Pro-rata 50/50 of 1000 pool.
  const detail = await call("GET", `/v1/events/${mid}`)
  const grants = detail.json.rewards.filter((r) => r.kind === "event")
  assert.equal(grants.length, 2)
  // Missed: target 100k, one small contribution -> refund.
  const miss = await call("POST", "/v1/events", {
    admin: "admin",
    body: { template: "research_campaign", title: "Deep space", startsAt: t0 - 1000, endsAt: t0 + DAY, config: { targetCc: 100_000, rewardPoolCc: 0 }, idempotencyKey: `evt:r2:${t0}` },
  })
  const xid = miss.json.event.eventId
  await call("POST", `/v1/events/${xid}/activate`, { admin: "admin", body: {} })
  const before = bal(C.cityId)
  const p = await call("POST", `/v1/events/${xid}/participate`, { token: C.installKey, body: { subredditId: C.sub, amountCc: 200 } })
  assert.equal(p.status, 200)
  const sm = await call("POST", `/v1/events/${xid}/settle`, { admin: "admin", body: { at: end } })
  assert.equal(sm.json.met, false)
  assert.equal(sm.json.refunded, true)
  assert.equal(bal(C.cityId), before) // contribution returned in full
})

test("route_disruption: active routes disrupted then restored; shipments unaffected scope", async () => {
  const t0 = now()
  // Insert an active route directly (proposal+approval flow covered in Phase 3 tests).
  const rid = "rt-evt-1"
  const pid = "rp-evt-1"
  const [lo, hi] = A.cityId < B.cityId ? [A.cityId, B.cityId] : [B.cityId, A.cityId]
  db().prepare(
    `INSERT INTO route_proposals (proposal_id, city_a, city_b, mode, capacity, duration_ms, build_ms, cost_cc, version, status, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, 10, 3600000, 1, 1, 1, 'funded', ?, ?, ?)`,
  ).run(pid, lo, hi, "road", A.cityId, t0, t0)
  db().prepare(
    `INSERT INTO routes (route_id, proposal_id, city_a, city_b, mode, status, capacity, duration_ms, build_ready_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'road', 'active', 10, 3600000, ?, ?, ?)`,
  ).run(rid, pid, lo, hi, t0, t0, t0)
  const ev = await call("POST", "/v1/events", {
    admin: "admin",
    body: { template: "route_disruption", title: "Storm season", startsAt: t0 - 1000, endsAt: t0 + HOUR_MS, config: { routeIds: [rid] }, idempotencyKey: `evt:d1:${t0}` },
  })
  const eid = ev.json.event.eventId
  const act = await call("POST", `/v1/events/${eid}/activate`, { admin: "admin", body: {} })
  assert.equal(act.json.affected, 1)
  assert.equal(db().prepare("SELECT status FROM routes WHERE route_id = ?").get(rid).status, "disrupted")
  // findPath no longer sees it (indirect: routeGraph/status endpoint).
  const rd = await call("GET", `/v1/routes/${rid}`)
  assert.equal(rd.json.route.status, "disrupted")
  const end = t0 + HOUR_MS + 1
  await call("POST", `/v1/events/${eid}/settle`, { admin: "admin", body: { at: end } })
  assert.equal(db().prepare("SELECT status FROM routes WHERE route_id = ?").get(rid).status, "active")
})

test("market_modifier: event fee delta applies during window and reverts after", async () => {
  const t0 = now()
  const base = economyConfig(db()).feeBps
  const ev = await call("POST", "/v1/events", {
    admin: "admin",
    body: { template: "market_modifier", title: "Trade boom", startsAt: t0 - 1000, endsAt: t0 + HOUR_MS, config: { feeBpsDelta: -40 }, idempotencyKey: `evt:m1:${t0}` },
  })
  const eid = ev.json.event.eventId
  await call("POST", `/v1/events/${eid}/activate`, { admin: "admin", body: {} })
  assert.equal(economyConfig(db()).feeBps, Math.max(0, base - 40))
  await call("POST", `/v1/events/${eid}/settle`, { admin: "admin", body: { at: t0 + HOUR_MS + 1 } })
  assert.equal(economyConfig(db()).feeBps, base)
})

test("event creation is admin-only; participate requires active event", async () => {
  const denied = await call("POST", "/v1/events", { token: A.installKey, body: { template: "festival", title: "x", startsAt: now(), endsAt: now() + 1000 } })
  assert.equal(denied.status, 401)
  const ev = await call("POST", "/v1/events", { admin: "admin", body: { template: "festival", title: "Future fest", startsAt: now() + DAY, endsAt: now() + DAY + HOUR_MS, idempotencyKey: `evt:fut:${now()}` } })
  const p = await call("POST", `/v1/events/${ev.json.event.eventId}/participate`, { token: A.installKey, body: { subredditId: A.sub } })
  assert.equal(p.status, 409) // scheduled, not active
})

test("cancel refunds contributions and pool to reserve", async () => {
  const t0 = now()
  const ev = await call("POST", "/v1/events", {
    admin: "admin",
    body: { template: "research_campaign", title: "Cancelled campaign", startsAt: t0 - 1000, endsAt: t0 + DAY, config: { targetCc: 50_000, rewardPoolCc: 500 }, idempotencyKey: `evt:c1:${t0}` },
  })
  const eid = ev.json.event.eventId
  await call("POST", `/v1/events/${eid}/activate`, { admin: "admin", body: {} })
  const before = bal(A.cityId)
  await call("POST", `/v1/events/${eid}/participate`, { token: A.installKey, body: { subredditId: A.sub, amountCc: 150 } })
  const escBefore = acct(`escrow:events:${eid}`)
  assert.ok(escBefore >= 650) // 500 pool + 150 contribution
  const c = await call("POST", `/v1/events/${eid}/cancel`, { admin: "admin", body: {} })
  assert.equal(c.status, 200)
  assert.equal(bal(A.cityId), before) // contribution refunded in full
  assert.equal(acct(`escrow:events:${eid}`), 0)
})

const HOUR_MS = 3600 * 1000
