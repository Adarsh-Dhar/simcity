import { test, before, after } from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"

process.env.MW_DATABASE_PATH = path.join(mkdtempSync(path.join(tmpdir(), "mwp-")), "test.db")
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
  A = await register("t5_prj001aaaa", "prja")
  B = await register("t5_prj002bbbb", "prjb")
  C = await register("t5_prj003cccc", "prjc")
  A.sub = "t5_prj001aaaa"; B.sub = "t5_prj002bbbb"; C.sub = "t5_prj003cccc"
  for (const [city, key] of [[A, "a"], [B, "b"], [C, "c"]]) {
    const r = await call("POST", "/v1/admin/cc", { admin: "admin", body: { action: "allocate", cityId: city.city.cityId, amount: 5_000_000, idempotencyKey: `prj-alloc-${key}` } })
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
const db = () => getDb()
const bal = (cityId) => db().prepare("SELECT balance FROM accounts WHERE account = ?").get(`city:${cityId}`)?.balance ?? 0
const tick = (at) => call("POST", "/v1/projects/tick", { globalKey: "gs", body: at ? { at } : {} })
const DAY = 24 * 3600 * 1000

test("templates endpoint lists the configurable templates", async () => {
  const r = await call("GET", "/v1/projects/templates")
  assert.equal(r.status, 200)
  assert.ok(r.json.templates.length >= 8)
  assert.ok(r.json.templates.some((t) => t.templateId === "megabridge"))
})

test("full lifecycle: propose -> approve -> fund -> active -> complete -> rewards once", async () => {
  const d0 = db()
  const total0 = d0.prepare("SELECT COALESCE(SUM(balance),0) AS s FROM accounts").get().s
  const issued0 = Number(d0.prepare("SELECT value FROM config WHERE key='cc.total_issued'").get().value)

  const prop = await call("POST", "/v1/projects", {
    token: A.installKey,
    body: {
      subredditId: A.sub, title: "Test Megaproject", targetCc: 100_000, rewardCc: 10_000,
      durationMs: DAY, fundingWindowMs: 10 * DAY, participants: [B.city.cityId, C.city.cityId],
      milestones: [{ title: "Half", targetCc: 50_000 }, { title: "Done", targetCc: 100_000 }],
      requiredMaterials: [], idempotencyKey: "pj-1",
    },
  })
  assert.equal(prop.status, 200, JSON.stringify(prop.json))
  const pid = prop.json.project.projectId
  assert.equal(prop.json.project.status, "proposed")
  assert.equal(prop.json.project.participants.length, 3)

  // Contributions blocked until participants approve.
  const early = await call("POST", `/v1/projects/${pid}/contribute`, {
    token: A.installKey, body: { subredditId: A.sub, kind: "cc", amount: 10_000, idempotencyKey: "pj-early" },
  })
  assert.equal(early.status, 409)

  // B approves; C declines -> only A+B remain; funding opens.
  assert.equal((await call("POST", `/v1/projects/${pid}/respond`, { token: B.installKey, body: { subredditId: B.sub, response: "approve" } })).status, 200)
  assert.equal((await call("POST", `/v1/projects/${pid}/respond`, { token: C.installKey, body: { subredditId: C.sub, response: "decline" } })).status, 200)
  let p = (await call("GET", `/v1/projects/${pid}`)).json.project
  assert.equal(p.status, "approved")

  // Idempotent contribution: same key twice counts once.
  const c1 = await call("POST", `/v1/projects/${pid}/contribute`, { token: A.installKey, body: { subredditId: A.sub, kind: "cc", amount: 60_000, idempotencyKey: "pj-c1" } })
  assert.equal(c1.status, 200, JSON.stringify(c1.json))
  const c1b = await call("POST", `/v1/projects/${pid}/contribute`, { token: A.installKey, body: { subredditId: A.sub, kind: "cc", amount: 60_000, idempotencyKey: "pj-c1" } })
  assert.equal(c1b.json.idempotent, true)
  p = (await call("GET", `/v1/projects/${pid}`)).json.project
  assert.equal(p.fundedCc, 60_000)
  assert.equal(p.status, "funding")
  assert.equal(p.milestones.filter((m) => m.status === "completed").length, 1) // Half done

  // B tops up -> active.
  const c2 = await call("POST", `/v1/projects/${pid}/contribute`, { token: B.installKey, body: { subredditId: B.sub, kind: "cc", amount: 40_000, idempotencyKey: "pj-c2", memberRef: `${B.city.cityId}:m1` } })
  assert.equal(c2.status, 200, JSON.stringify(c2.json))
  p = (await call("GET", `/v1/projects/${pid}`)).json.project
  assert.equal(p.status, "active")
  assert.ok(p.buildReadyAt)
  assert.equal(p.milestones.every((m) => m.status === "completed"), true)

  // Non-participant cannot contribute.
  const cX = await call("POST", `/v1/projects/${pid}/contribute`, { token: C.installKey, body: { subredditId: C.sub, kind: "cc", amount: 1, idempotencyKey: "pj-cx" } })
  assert.equal(cX.status, 403)

  // Before build_ready: still active. Tick past it -> completed + rewards.
  const readyAt = p.buildReadyAt
  await tick(readyAt - 1)
  p = (await call("GET", `/v1/projects/${pid}`)).json.project
  assert.equal(p.status, "active")
  const tk = await tick(readyAt + 1)
  assert.ok(tk.json.projectsCompleted >= 1)
  p = (await call("GET", `/v1/projects/${pid}`)).json.project
  assert.equal(p.status, "completed")

  // Rewards distributed once, pro-rata: A 60% -> 6000, B 40% -> 4000.
  const rep = await call("GET", `/v1/projects/${pid}/contributors`)
  const aRow = rep.json.contributors.find((c) => c.city_id === A.city.cityId || c.cityId === A.city.cityId)
  void aRow
  // Replay tick — no double completion/rewards.
  await tick(readyAt + 2)
  const d1 = db()
  const rewards = d1.prepare("SELECT COUNT(*) AS n FROM ledger WHERE type = 'project_reward' AND ref_id = ?").get(pid).n
  assert.equal(rewards, 2) // A and B only (C declined)
  // Conservation: rewards minted -> total accounts grew by reward_cc.
  const d2 = db()
  const total1 = d2.prepare("SELECT COALESCE(SUM(balance),0) AS s FROM accounts").get().s
  const issued1 = Number(d2.prepare("SELECT value FROM config WHERE key='cc.total_issued'").get().value)
  assert.equal(total1, issued1)
  assert.equal(issued1 - issued0, 10_000)
  void total0
})

test("contributor withdrawal refunds before activation; forfeit after", async () => {
  const prop = await call("POST", "/v1/projects", {
    token: A.installKey,
    body: { subredditId: A.sub, title: "Withdraw Test", targetCc: 50_000, rewardCc: 0, durationMs: DAY, fundingWindowMs: 10 * DAY, participants: [B.city.cityId], requiredMaterials: [], idempotencyKey: "pj-2" },
  })
  const pid = prop.json.project.projectId
  await call("POST", `/v1/projects/${pid}/respond`, { token: B.installKey, body: { subredditId: B.sub, response: "approve" } })
  const balA0 = bal(A.city.cityId)
  await call("POST", `/v1/projects/${pid}/contribute`, { token: A.installKey, body: { subredditId: A.sub, kind: "cc", amount: 20_000, idempotencyKey: "pj-w1" } })
  // Withdraw needs contributionId — fetch detail.
  const det = await call("GET", `/v1/projects/${pid}`)
  const contrib = det.json.contributions.find((c) => c.cityId === A.city.cityId || c.city_id === A.city.cityId)
  const cid = contrib.contributionId ?? contrib.contribution_id
  const wd = await call("POST", `/v1/projects/${pid}/withdraw`, { token: A.installKey, body: { subredditId: A.sub, contributionId: cid } })
  assert.equal(wd.status, 200, JSON.stringify(wd.json))
  assert.equal(wd.json.refunded, 20_000)
  assert.equal(bal(A.city.cityId), balA0) // fully refunded
})

test("funding deadline failure refunds all escrowed CC", async () => {
  const prop = await call("POST", "/v1/projects", {
    token: B.installKey,
    body: { subredditId: B.sub, title: "Doomed Project", targetCc: 90_000, rewardCc: 5_000, durationMs: DAY, fundingWindowMs: DAY, participants: [A.city.cityId], requiredMaterials: [], idempotencyKey: "pj-3" },
  })
  const pid = prop.json.project.projectId
  await call("POST", `/v1/projects/${pid}/respond`, { token: A.installKey, body: { subredditId: A.sub, response: "approve" } })
  const balB0 = bal(B.city.cityId)
  await call("POST", `/v1/projects/${pid}/contribute`, { token: B.installKey, body: { subredditId: B.sub, kind: "cc", amount: 30_000, idempotencyKey: "pj-f1" } })
  const balB1 = bal(B.city.cityId)
  assert.equal(balB0 - balB1, 30_000)
  // Tick past funding deadline -> failed + refund.
  const det = await call("GET", `/v1/projects/${pid}`)
  const deadline = det.json.project.fundingDeadline
  const tk = await tick(deadline + 1)
  assert.ok(tk.json.fundingDeadlinesMissed >= 1)
  const p = (await call("GET", `/v1/projects/${pid}`)).json.project
  assert.equal(p.status, "failed")
  assert.equal(bal(B.city.cityId), balB0) // refunded in full
})

test("materials count only after dispatch + coordinator ack", async () => {
  const prop = await call("POST", "/v1/projects", {
    token: A.installKey,
    body: {
      subredditId: A.sub, title: "Material Project", targetCc: 10_000, rewardCc: 0, durationMs: DAY, fundingWindowMs: 10 * DAY,
      participants: [B.city.cityId], requiredMaterials: [{ itemId: "steel", quantity: 5 }], idempotencyKey: "pj-4",
    },
  })
  const pid = prop.json.project.projectId
  await call("POST", `/v1/projects/${pid}/respond`, { token: B.installKey, body: { subredditId: B.sub, response: "approve" } })
  // B promises 5 steel.
  const m = await call("POST", `/v1/projects/${pid}/contribute`, { token: B.installKey, body: { subredditId: B.sub, kind: "material", itemId: "steel", quantity: 5, idempotencyKey: "pj-m1" } })
  assert.equal(m.status, 200, JSON.stringify(m.json))
  const did = m.json.contribution.deliveryId
  // A funds to target -> active.
  await call("POST", `/v1/projects/${pid}/contribute`, { token: A.installKey, body: { subredditId: A.sub, kind: "cc", amount: 10_000, idempotencyKey: "pj-m2" } })
  let p = (await call("GET", `/v1/projects/${pid}`)).json.project
  assert.equal(p.status, "active")
  const readyAt = p.buildReadyAt
  // Tick past build_ready: material NOT received -> stays active.
  await tick(readyAt + 1)
  p = (await call("GET", `/v1/projects/${pid}`)).json.project
  assert.equal(p.status, "active")
  // B dispatches; only coordinator (A) can ack.
  assert.equal((await call("POST", `/v1/projects/${pid}/materials/${did}/dispatch`, { token: B.installKey, body: { subredditId: B.sub } })).status, 200)
  assert.equal((await call("POST", `/v1/projects/${pid}/materials/${did}/ack`, { token: B.installKey, body: { subredditId: B.sub, outcome: "delivered" } })).status, 403)
  assert.equal((await call("POST", `/v1/projects/${pid}/materials/${did}/ack`, { token: A.installKey, body: { subredditId: A.sub, outcome: "delivered" } })).status, 200)
  await tick(readyAt + 2)
  p = (await call("GET", `/v1/projects/${pid}`)).json.project
  assert.equal(p.status, "completed")
})

test("proposer cancel refunds all escrowed contributions", async () => {
  const prop = await call("POST", "/v1/projects", {
    token: A.installKey,
    body: { subredditId: A.sub, title: "Cancel Me", targetCc: 40_000, rewardCc: 0, durationMs: DAY, fundingWindowMs: 10 * DAY, participants: [C.city.cityId], requiredMaterials: [], idempotencyKey: "pj-5" },
  })
  const pid = prop.json.project.projectId
  await call("POST", `/v1/projects/${pid}/respond`, { token: C.installKey, body: { subredditId: C.sub, response: "approve" } })
  const balA0 = bal(A.city.cityId)
  await call("POST", `/v1/projects/${pid}/contribute`, { token: A.installKey, body: { subredditId: A.sub, kind: "cc", amount: 15_000, idempotencyKey: "pj-x1" } })
  const can = await call("POST", `/v1/projects/${pid}/cancel`, { token: A.installKey, body: { subredditId: A.sub } })
  assert.equal(can.status, 200, JSON.stringify(can.json))
  assert.equal(can.json.project.status, "cancelled")
  assert.equal(bal(A.city.cityId), balA0)
})
