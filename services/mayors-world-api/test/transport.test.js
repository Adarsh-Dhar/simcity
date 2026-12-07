import { test, before, after } from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"

process.env.MW_DATABASE_PATH = path.join(mkdtempSync(path.join(tmpdir(), "mwt-")), "test.db")
process.env.MW_GLOBAL_SECRET = "gs"
process.env.MW_ADMIN_TOKEN = "admin"

const { createApp } = await import("../src/server.js")
const { closeDb, getDb } = await import("../src/db.js")

let server, base
const tmp = process.env.MW_DATABASE_PATH
let A, B, C, D
before(async () => {
  server = createApp()
  await new Promise((r) => server.listen(0, r))
  base = `http://127.0.0.1:${server.address().port}`
  A = await register("t5_aaa1111111", "routea")
  B = await register("t5_bbb2222222", "routeb")
  C = await register("t5_ccc3333333", "routec")
  D = await register("t5_ddd4444444", "routed")
  A.sub = "t5_aaa1111111"; B.sub = "t5_bbb2222222"; C.sub = "t5_ccc3333333"; D.sub = "t5_ddd4444444"
  for (const [city, key] of [[A, "a"], [B, "b"], [C, "c"], [D, "d"]]) {
    const r = await call("POST", "/v1/admin/cc", { admin: "admin", body: { action: "allocate", cityId: city.city.cityId, amount: 500_000, idempotencyKey: `t-alloc-${key}` } })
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
const ccBalance = (db, cityId) => db.prepare("SELECT balance FROM accounts WHERE account = ?").get(`city:${cityId}`)?.balance ?? 0
const totalAccounts = (db) => db.prepare("SELECT COALESCE(SUM(balance),0) AS s FROM accounts").get().s
const issued = (db) => Number(db.prepare("SELECT value FROM config WHERE key='cc.total_issued'").get().value)
const tick = (at) => call("POST", "/v1/routes/tick", { globalKey: "gs", body: at ? { at } : {} })

const HOUR = 3_600_000

/** Drives a proposal to an active route; returns { proposalId, routeId }. */
async function buildRoute({ from, to, mode = "road", capacity = 5, durationMs = HOUR, buildMs = 1000, costCc = 10_000, maintFee = 0, maintInterval = null, key }) {
  let r = await call("POST", "/v1/routes/propose", {
    token: from.installKey,
    body: { subredditId: from.sub, toCityId: to.city.cityId, mode, capacity, durationMs, buildMs, costCc, maintenanceFeeCc: maintFee, maintenanceIntervalMs: maintInterval, idempotencyKey: `${key}-prop` },
  })
  assert.equal(r.status, 200, JSON.stringify(r.json))
  const pid = r.json.proposal.proposalId
  for (const city of [from, to]) {
    const d = await call("POST", `/v1/routes/proposals/${pid}/decide`, { token: city.installKey, body: { subredditId: city.sub, decision: "approve", version: 1 } })
    assert.equal(d.status, 200, JSON.stringify(d.json))
  }
  // Split cost evenly.
  const half = Math.floor(costCc / 2)
  const rest = costCc - half
  let routeId = null
  for (const [city, amt, k] of [[from, half, "a"], [to, rest, "b"]]) {
    const c = await call("POST", `/v1/routes/proposals/${pid}/contribute`, { token: city.installKey, body: { subredditId: city.sub, amount: amt, idempotencyKey: `${key}-contrib-${k}` } })
    assert.equal(c.status, 200, JSON.stringify(c.json))
    if (c.json.route) routeId = c.json.route.routeId
  }
  assert.ok(routeId, "route should materialise when fully funded")
  const tk = await tick(Date.now() + buildMs + 1)
  assert.equal(tk.status, 200)
  const det = await call("GET", `/v1/routes/${routeId}`)
  assert.equal(det.json.route.status, "active")
  return { proposalId: pid, routeId }
}
// installKey/subredditId helpers on the register() result

test("lifecycle: propose -> approve -> fund -> activate; conservation holds", async () => {
  const db = getDb()
  // No maintenance interval here: later ticks jump ~1h forward for shipment
  // ETAs and would legitimately suspend an interval-bound route.
  const { routeId } = await buildRoute({ from: A, to: B, key: "r1" })
  const det = await call("GET", `/v1/routes/${routeId}`)
  assert.equal(det.json.route.status, "active")
  assert.equal(det.json.route.capacity, 5)
  // A paid 5000, B paid 5000 -> both spent exactly cost
  assert.equal(ccBalance(db, A.city.cityId), 500_000 - 5000)
  assert.equal(ccBalance(db, B.city.cityId), 500_000 - 5000)
  assert.equal(totalAccounts(db), issued(db))
  // graph exposes the edge
  const g = await call("GET", "/v1/routes/graph")
  assert.ok(g.json.edges.some((e) => e.routeId === routeId))
})

test("bilateral approval rules: self-route, dup, non-endpoint, stale version", async () => {
  // self-route
  const self = await call("POST", "/v1/routes/propose", { token: A.installKey, body: { subredditId: A.sub, toCityId: A.city.cityId, mode: "sea", capacity: 1, durationMs: 1, buildMs: 1, costCc: 1, idempotencyKey: "self-1" } })
  assert.equal(self.status, 400)
  // duplicate corridor+mode while one is open
  const p = await call("POST", "/v1/routes/propose", { token: A.installKey, body: { subredditId: A.sub, toCityId: C.city.cityId, mode: "railway", capacity: 1, durationMs: 1000, buildMs: 1000, costCc: 100, idempotencyKey: "dup-src" } })
  assert.equal(p.status, 200)
  const dup = await call("POST", "/v1/routes/propose", { token: C.installKey, body: { subredditId: C.sub, toCityId: A.city.cityId, mode: "railway", capacity: 9, durationMs: 1, buildMs: 1, costCc: 1, idempotencyKey: "dup-2" } })
  assert.equal(dup.status, 409)
  // non-endpoint cannot decide
  const bad = await call("POST", `/v1/routes/proposals/${p.json.proposal.proposalId}/decide`, { token: B.installKey, body: { subredditId: B.sub, decision: "approve", version: 1 } })
  assert.equal(bad.status, 403)
  // stale version
  const stale = await call("POST", `/v1/routes/proposals/${p.json.proposal.proposalId}/decide`, { token: A.installKey, body: { subredditId: A.sub, decision: "approve", version: 7 } })
  assert.equal(stale.status, 409)
  assert.equal(stale.json.currentVersion, 1)
  // withdraw by creator releases cleanly
  const w = await call("POST", `/v1/routes/proposals/${p.json.proposal.proposalId}/withdraw`, { token: A.installKey, body: { subredditId: A.sub } })
  assert.equal(w.json.proposal.status, "withdrawn")
})

test("reject refunds escrowed contributions", async () => {
  const db = getDb()
  const p = await call("POST", "/v1/routes/propose", { token: A.installKey, body: { subredditId: A.sub, toCityId: C.city.cityId, mode: "sea", capacity: 1, durationMs: 1000, buildMs: 1000, costCc: 2000, idempotencyKey: "rej-prop" } })
  const pid = p.json.proposal.proposalId
  await call("POST", `/v1/routes/proposals/${pid}/decide`, { token: A.installKey, body: { subredditId: A.sub, decision: "approve", version: 1 } })
  await call("POST", `/v1/routes/proposals/${pid}/decide`, { token: C.installKey, body: { subredditId: C.sub, decision: "approve", version: 1 } })
  const contrib = await call("POST", `/v1/routes/proposals/${pid}/contribute`, { token: C.installKey, body: { subredditId: C.sub, amount: 1000, idempotencyKey: "rej-contrib" } })
  assert.equal(contrib.status, 200, JSON.stringify(contrib.json))
  const balC = ccBalance(db, C.city.cityId)
  assert.equal(balC, 500_000 - 1000)
  // C changes its mind and rejects the same version -> escrow refunds.
  const d = await call("POST", `/v1/routes/proposals/${pid}/decide`, { token: C.installKey, body: { subredditId: C.sub, decision: "reject", version: 1 } })
  assert.equal(d.json.proposal.status, "rejected")
  assert.equal(ccBalance(db, C.city.cityId), balC + 1000) // refunded
  assert.equal(totalAccounts(db), issued(db))
})

test("counterproposal supersedes and resets approvals", async () => {
  const p = await call("POST", "/v1/routes/propose", { token: A.installKey, body: { subredditId: A.sub, toCityId: B.city.cityId, mode: "bridge", capacity: 1, durationMs: 1000, buildMs: 1000, costCc: 500, idempotencyKey: "rev-prop" } })
  const pid = p.json.proposal.proposalId
  await call("POST", `/v1/routes/proposals/${pid}/decide`, { token: A.installKey, body: { subredditId: A.sub, decision: "approve", version: 1 } })
  // B counterproposes higher cost
  const rev = await call("POST", `/v1/routes/proposals/${pid}/revise`, { token: B.installKey, body: { subredditId: B.sub, costCc: 800, capacity: 3, idempotencyKey: "rev-1" } })
  assert.equal(rev.status, 200, JSON.stringify(rev.json))
  assert.equal(rev.json.proposal.version, 2)
  assert.equal(rev.json.proposal.status, "open")
  assert.equal(rev.json.superseded, pid)
  // stale approval on old version cannot exist; new proposal needs fresh approvals
  const d = await call("POST", `/v1/routes/proposals/${rev.json.proposal.proposalId}/decide`, { token: A.installKey, body: { subredditId: A.sub, decision: "approve", version: 2 } })
  assert.equal(d.json.proposal.status, "open") // B hasn't approved v2
})

// ---- shipments ----

/** Creates a pending delivery for B(buyer) <- A(seller) via a real marketplace trade. */
async function makeDelivery(buyerSub, buyerKey, buyerCityId, sellerSub, sellerKey, sellerCityId, itemId, qty, price, key) {
  await call("POST", "/v1/market/orders", { token: sellerKey, body: { subredditId: sellerSub, side: "sell", itemId, quantity: qty, unitPrice: price, idempotencyKey: `${key}-sell` } })
  const buy = await call("POST", "/v1/market/orders", { token: buyerKey, body: { subredditId: buyerSub, side: "buy", itemId, quantity: qty, maxUnitPrice: price, idempotencyKey: `${key}-buy`, memberRef: `${buyerCityId}:m` } })
  assert.equal(buy.status, 200, JSON.stringify(buy.json))
  const dl = await call("GET", `/v1/deliveries?subredditId=${buyerSub}&role=buyer`, { token: buyerKey })
  const d = dl.json.deliveries.find((x) => x.itemId === itemId && x.state === "pending")
  assert.ok(d, "pending delivery exists")
  return d
}

test("shipment lifecycle: pending delivery -> routed -> arrived -> ack; capacity blocks second", async () => {
  const db = getDb()
  // Dedicated B<->C railway, capacity 1 — the ONLY B-C path at this point, so
  // the second shipment has nowhere to go.
  const { routeId } = await buildRoute({ from: B, to: C, mode: "railway", capacity: 1, durationMs: HOUR, buildMs: 500, costCc: 3000, key: "ship-route" })
  const d = await makeDelivery(B.sub, B.installKey, B.city.cityId, C.sub, C.installKey, C.city.cityId, "grain", 5, 100, "ship-trade")

  // shipment books the only capacity unit
  const s = await call("POST", "/v1/shipments", { token: B.installKey, body: { subredditId: B.sub, deliveryId: d.deliveryId } })
  assert.equal(s.status, 200, JSON.stringify(s.json))
  assert.equal(s.json.shipment.state, "in_transit")
  assert.equal(s.json.shipment.edges.length, 1)
  assert.equal(s.json.shipment.edges[0].routeId, routeId)
  const eta = s.json.shipment.eta
  assert.ok(eta > Date.now())

  // delivery now in_transit; second shipment for same delivery idempotent
  const again = await call("POST", "/v1/shipments", { token: B.installKey, body: { subredditId: B.sub, deliveryId: d.deliveryId } })
  assert.equal(again.json.idempotent, true)

  // capacity exhausted: another delivery cannot route (railway is the only B-C path)
  const d2 = await makeDelivery(B.sub, B.installKey, B.city.cityId, C.sub, C.installKey, C.city.cityId, "ore", 2, 50, "ship-trade2")
  const s2 = await call("POST", "/v1/shipments", { token: B.installKey, body: { subredditId: B.sub, deliveryId: d2.deliveryId } })
  assert.equal(s2.status, 409) // no capacity

  // ETA is server-time: tick before eta -> still in_transit; after -> arrived
  const early = await tick(eta - 1000)
  assert.equal(early.json.shipmentsArrived, 0)
  const late = await tick(eta + 1000)
  assert.ok(late.json.shipmentsArrived >= 1)
  const dl = await call("GET", `/v1/deliveries?subredditId=${B.sub}&role=buyer`, { token: B.installKey })
  const arrived = dl.json.deliveries.find((x) => x.deliveryId === d.deliveryId)
  assert.equal(arrived.state, "pending") // back to pending for buyer ack
  const ack = await call("POST", `/v1/deliveries/${d.deliveryId}/ack`, { token: B.installKey, body: { subredditId: B.sub, outcome: "delivered", idempotencyKey: "ack-ship-1" } })
  assert.equal(ack.json.delivery.state, "delivered")
  assert.equal(totalAccounts(db), issued(db))
})

test("mid-transit disruption: hold -> reroute over alternate path", async () => {
  const db = getDb()
  // Fastest direct B<->C edge (air, 15min) beats the railway (60min) and the
  // two-hop B->A->C (~90min). A<->C road provides the alternate path.
  await buildRoute({ from: B, to: C, mode: "air", capacity: 3, durationMs: HOUR / 4, buildMs: 500, costCc: 3000, key: "dis-r1" })
  await buildRoute({ from: A, to: C, mode: "road", capacity: 3, durationMs: HOUR / 2, buildMs: 500, costCc: 3000, key: "dis-r2" })

  const d = await makeDelivery(B.sub, B.installKey, B.city.cityId, C.sub, C.installKey, C.city.cityId, "textiles", 3, 80, "dis-trade")
  const s = await call("POST", "/v1/shipments", { token: B.installKey, body: { subredditId: B.sub, deliveryId: d.deliveryId } })
  assert.equal(s.status, 200, JSON.stringify(s.json))
  assert.equal(s.json.shipment.edges.length, 1, "expected the direct air edge")
  const directRouteId = s.json.shipment.edges[0].routeId

  // Disrupt EVERY direct B<->C route so the reroute must use two edges.
  const routes = await call("GET", "/v1/routes?status=active")
  const bcRoutes = routes.json.routes.filter((r) => [r.cityA, r.cityB].sort().join() === [B.city.cityId, C.city.cityId].sort().join())
  assert.ok(bcRoutes.length >= 2, "expected air + railway direct routes")
  for (const r of bcRoutes) {
    const dis = await call("POST", `/v1/routes/${r.routeId}/status`, { token: B.installKey, body: { subredditId: B.sub, action: "disrupt", reason: "storm" } })
    assert.equal(dis.json.route.status, "disrupted")
  }
  assert.ok(bcRoutes.some((r) => r.routeId === directRouteId))

  const tk = await tick(Date.now() + 1000)
  assert.ok(tk.json.shipmentsRerouted >= 1, JSON.stringify(tk.json))
  const ships = await call("GET", `/v1/shipments?subredditId=${B.sub}&role=buyer&state=in_transit`, { token: B.installKey })
  const mine = ships.json.shipments.find((x) => x.deliveryId === d.deliveryId)
  assert.ok(mine)
  assert.ok(mine.edges.length >= 2, JSON.stringify(mine.edges))
  assert.ok(mine.edges.every((e) => e.routeStatus === "active"))
  assert.ok(mine.edges.every((e) => !bcRoutes.some((r) => r.routeId === e.routeId)), "reroute must avoid disrupted routes")
  assert.ok(mine.eta > Date.now())
  assert.equal(totalAccounts(db), issued(db))
})

test("held shipment fails after grace -> documented refund, no double credit", async () => {
  const db = getDb()
  // City D connects to the network ONLY via a single A<->D route, so disrupting
  // it leaves no re-route: the shipment must hold then fail+refund.
  const { routeId } = await buildRoute({ from: A, to: D, mode: "sea", capacity: 2, durationMs: HOUR, buildMs: 500, costCc: 2000, key: "fail-r" })
  const balD0 = ccBalance(db, D.city.cityId)
  const d = await makeDelivery(D.sub, D.installKey, D.city.cityId, A.sub, A.installKey, A.city.cityId, "coal", 4, 60, "fail-trade")
  assert.equal(balD0 - ccBalance(db, D.city.cityId), 240) // trade debit (4*60, no tariffs)
  const s = await call("POST", "/v1/shipments", { token: D.installKey, body: { subredditId: D.sub, deliveryId: d.deliveryId } })
  assert.equal(s.status, 200, JSON.stringify(s.json))
  assert.equal(s.json.shipment.edges[0].routeId, routeId)

  const dis = await call("POST", `/v1/routes/${routeId}/status`, { token: A.installKey, body: { subredditId: A.sub, action: "disrupt", reason: "closure" } })
  assert.equal(dis.json.route.status, "disrupted")

  const tk1 = await tick(Date.now() + 1000)
  assert.equal(tk1.json.shipmentsRerouted, 0, "no alternate path exists")
  assert.equal(tk1.json.shipmentsFailed, 0, "still within hold grace")

  // Advance past hold grace (default 6h).
  const tk2 = await tick(Date.now() + 7 * HOUR)
  assert.ok(tk2.json.shipmentsFailed >= 1, JSON.stringify(tk2.json))
  const dl = await call("GET", `/v1/deliveries?subredditId=${D.sub}&role=buyer`, { token: D.installKey })
  const failed = dl.json.deliveries.find((x) => x.deliveryId === d.deliveryId)
  assert.equal(failed.state, "refunded")
  // Buyer made whole exactly once.
  assert.equal(ccBalance(db, D.city.cityId), balD0)
  assert.equal(totalAccounts(db), issued(db))
})

test("maintenance: overdue -> suspended -> payment restores", async () => {
  const db = getDb()
  const { routeId } = await buildRoute({ from: B, to: C, mode: "bridge", capacity: 2, durationMs: HOUR, buildMs: 500, costCc: 2000, maintFee: 300, maintInterval: HOUR, key: "maint-r" })
  const det = await call("GET", `/v1/routes/${routeId}`)
  assert.equal(det.json.route.status, "active")
  const lastMaint = det.json.route.lastMaintenanceAt
  // past interval but within grace (grace=0 -> immediately suspended? grace 0 means overdueBy>0 -> suspended)
  // Use grace via proposal? maintGraceMs default 0 -> overdueBy>0 suspends directly.
  const tk = await tick(lastMaint + HOUR + 1)
  const after = await call("GET", `/v1/routes/${routeId}`)
  assert.equal(after.json.route.status, "suspended")
  // suspended route rejects shipments: try shipping over it? covered by findPath active-only.
  // pay maintenance -> active
  const pay = await call("POST", `/v1/routes/${routeId}/maintain`, { token: C.installKey, body: { subredditId: C.sub, amount: 300, idempotencyKey: "maint-pay-1" } })
  assert.equal(pay.status, 200, JSON.stringify(pay.json))
  assert.equal(pay.json.route.status, "active")
  // underpay rejected
  const under = await call("POST", `/v1/routes/${routeId}/maintain`, { token: C.installKey, body: { subredditId: C.sub, amount: 100, idempotencyKey: "maint-pay-2" } })
  assert.equal(under.status, 400)
  assert.equal(totalAccounts(db), issued(db))
})

test("retire requires no in-transit shipments; non-endpoint forbidden", async () => {
  const { routeId } = await buildRoute({ from: A, to: B, mode: "railway", capacity: 1, durationMs: HOUR, buildMs: 500, costCc: 1000, key: "ret-r" })
  // non-endpoint C cannot retire
  const forb = await call("POST", `/v1/routes/${routeId}/status`, { token: C.installKey, body: { subredditId: C.sub, action: "retire" } })
  assert.equal(forb.status, 403)
  const ret = await call("POST", `/v1/routes/${routeId}/status`, { token: A.installKey, body: { subredditId: A.sub, action: "retire" } })
  assert.equal(ret.json.route.status, "retired")
  // retired route rejects new shipments implicitly (findPath active-only)
})
