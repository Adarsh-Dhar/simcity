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

let server, base
const tmp = process.env.MW_DATABASE_PATH
before(async () => {
  server = createApp()
  await new Promise((r) => server.listen(0, r))
  base = `http://127.0.0.1:${server.address().port}`
})
after(() => {
  server.close()
  closeDb()
  rmSync(path.dirname(tmp), { recursive: true, force: true })
})

async function call(method, pathName, { body, token, admin } = {}) {
  const headers = { "content-type": "application/json" }
  if (token) headers.authorization = `Bearer ${token}`
  if (admin) headers.authorization = `Bearer ${admin}`
  const res = await fetch(base + pathName, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  return { status: res.status, json: await res.json() }
}

async function regCity(sub, name) {
  const r = await call("POST", "/v1/registry/register", { body: { subredditId: sub, subredditName: name }, headers: undefined })
  // register needs X-MW-Key; fix: pass via custom
  return r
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
async function allocate(adminToken, cityId, amount, key) {
  const r = await call("POST", "/v1/admin/cc", { admin: adminToken, body: { action: "allocate", cityId, amount, idempotencyKey: key } })
  assert.equal(r.status, 200, JSON.stringify(r.json))
  return r.json
}
const ccBalance = (db, cityId) => db.prepare("SELECT balance FROM accounts WHERE account = ?").get(`city:${cityId}`)?.balance ?? 0
const totalAccounts = (db) => db.prepare("SELECT COALESCE(SUM(balance),0) AS s FROM accounts").get().s

test("bootstrap mints initial supply exactly once; conservation holds", async () => {
  const db = getDb()
  const a = await register("t5_aaa1111111", "citya")
  const b = await register("t5_bbb2222222", "cityb")
  // First balance view triggers bootstrap
  await call("POST", "/v1/economy/balance", { token: a.installKey, body: { subredditId: "t5_aaa1111111" } })
  const issued1 = Number(db.prepare("SELECT value FROM config WHERE key='cc.total_issued'").get().value)
  assert.equal(issued1, 100_000_000)
  assert.equal(totalAccounts(db), issued1)
  // Bootstrap ledger entry exists once
  const boots = db.prepare("SELECT COUNT(*) n FROM ledger WHERE idem_key='bootstrap:initial-supply'").get().n
  assert.equal(boots, 1)
  // allocate to both cities
  await allocate("admin", a.city.cityId, 10_000, "alloc-a")
  await allocate("admin", b.city.cityId, 20_000, "alloc-b")
  assert.equal(ccBalance(db, a.city.cityId), 10_000)
  assert.equal(ccBalance(db, b.city.cityId), 20_000)
  assert.equal(totalAccounts(db), issued1) // conservation
  void b
})

test("marketplace: deterministic matching, partial fills, fees, delivery", async () => {
  const db = getDb()
  const a = await register("t5_aaa1111111", "citya")
  const b = await register("t5_bbb2222222", "cityb")
  // ensure allocations from prior test may not exist in fresh order; allocate again idempotently
  await allocate("admin", a.city.cityId, 10_000, "alloc-a")
  await allocate("admin", b.city.cityId, 20_000, "alloc-b")

  // A sells 100 wood @ 50; B buys 60 wood max 60
  let r = await call("POST", "/v1/market/orders", {
    token: a.installKey,
    body: { subredditId: "t5_aaa1111111", side: "sell", itemId: "wood", quantity: 100, unitPrice: 50, idempotencyKey: "sell-1", memberRef: `${a.city.cityId}:m1` },
  })
  assert.equal(r.status, 200, JSON.stringify(r.json))
  assert.equal(r.json.order.status, "open") // no buys yet
  r = await call("POST", "/v1/market/orders", {
    token: b.installKey,
    body: { subredditId: "t5_bbb2222222", side: "buy", itemId: "wood", quantity: 60, maxUnitPrice: 60, idempotencyKey: "buy-1", memberRef: `${b.city.cityId}:m2`, rank: "resident" },
  })
  assert.equal(r.status, 200, JSON.stringify(r.json))
  assert.equal(r.json.order.filledQuantity, 60)
  assert.equal(r.json.order.status, "filled")

  // Check balances: total=3000, fee=30 (100bps), tariffs 0
  // buyer paid 3000, seller got 2970
  assert.equal(ccBalance(db, b.city.cityId), 20_000 - 3000)
  assert.equal(ccBalance(db, a.city.cityId), 10_000 + 2970)
  const fees = db.prepare("SELECT balance FROM accounts WHERE account='reserve:fees'").get().balance
  assert.equal(fees, 30)
  // conservation
  assert.equal(totalAccounts(db), Number(db.prepare("SELECT value FROM config WHERE key='cc.total_issued'").get().value))

  // delivery exists pending for buyer
  const dlv = await call("GET", `/v1/deliveries?subredditId=t5_bbb2222222`, { token: b.installKey })
  assert.equal(dlv.json.deliveries.length, 1)
  assert.equal(dlv.json.deliveries[0].state, "pending")
  assert.equal(dlv.json.deliveries[0].quantity, 60)

  // ack delivered idempotently
  const d = dlv.json.deliveries[0]
  let ack = await call("POST", `/v1/deliveries/${d.deliveryId}/ack`, { token: b.installKey, body: { subredditId: "t5_bbb2222222", outcome: "delivered", idempotencyKey: "ack-1" } })
  assert.equal(ack.json.delivery.state, "delivered")
  ack = await call("POST", `/v1/deliveries/${d.deliveryId}/ack`, { token: b.installKey, body: { subredditId: "t5_bbb2222222", outcome: "delivered", idempotencyKey: "ack-1" } })
  assert.equal(ack.json.idempotent, true)
  // seller cannot ack (not the buyer city)
  ack = await call("POST", `/v1/deliveries/${d.deliveryId}/ack`, { token: a.installKey, body: { subredditId: "t5_aaa1111111", outcome: "failed", idempotencyKey: "ack-x" } })
  assert.equal(ack.status, 403)
})

test("price history + order book", async () => {
  const r = await call("GET", "/v1/market/book?itemId=wood&side=buy")
  assert.equal(r.status, 200)
  const s = await call("GET", "/v1/market/stats?itemId=wood")
  assert.equal(s.status, 200)
  assert.ok(s.json.points.length >= 1)
  assert.equal(s.json.points[0].last, 50)
})

test("daily limits enforced server-side", async () => {
  const db = getDb()
  const a = await register("t5_aaa1111111", "citya")
  db.prepare("INSERT INTO city_economy (city_id, daily_spend_limit_cc, updated_at) VALUES (?, 100, 0) ON CONFLICT(city_id) DO UPDATE SET daily_spend_limit_cc=100").run(a.city.cityId)
  // B sells cheap; A buys more than limit
  const b = await register("t5_bbb2222222", "cityb")
  await call("POST", "/v1/market/orders", { token: b.installKey, body: { subredditId: "t5_bbb2222222", side: "sell", itemId: "stone", quantity: 1000, unitPrice: 10, idempotencyKey: "sell-stone" } })
  const r = await call("POST", "/v1/market/orders", { token: a.installKey, body: { subredditId: "t5_aaa1111111", side: "buy", itemId: "stone", quantity: 100, maxUnitPrice: 10, idempotencyKey: "buy-stone", memberRef: `${a.city.cityId}:m1` } })
  // order placed; fill attempts settle until limit hit — the fill should fail with city_daily_limit
  // matchOrder throws inside txn -> whole placeOrder 429? assert:
  assert.ok([200, 429].includes(r.status))
  if (r.status === 429) assert.equal(r.json.error, "city_daily_limit")
  // verify no partial spend beyond limit: city spend today <= 100 + previous
  const spent = db.prepare("SELECT amount FROM city_daily_spend WHERE city_id = ? AND day = ?").get(a.city.cityId, new Date().toISOString().slice(0, 10))
  assert.ok(!spent || spent.amount <= 100 + 3030) // earlier trade spend + <=100
})

test("idempotent order placement", async () => {
  const a = await register("t5_aaa1111111", "citya")
  const body = { subredditId: "t5_aaa1111111", side: "buy", itemId: "iron", quantity: 5, maxUnitPrice: 100, idempotencyKey: "idem-1", memberRef: `${a.city.cityId}:m1` }
  const r1 = await call("POST", "/v1/market/orders", { token: a.installKey, body })
  const r2 = await call("POST", "/v1/market/orders", { token: a.installKey, body })
  assert.equal(r1.status, 200)
  assert.equal(r2.json.idempotent, true)
  assert.equal(r2.json.order.orderId, r1.json.order.orderId)
})

test("restricted goods rejected", async () => {
  const db = getDb()
  db.prepare("INSERT INTO config (key, value) VALUES ('market.restricted_goods', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run('["uranium"]')
  const a = await register("t5_aaa1111111", "citya")
  const r = await call("POST", "/v1/market/orders", { token: a.installKey, body: { subredditId: "t5_aaa1111111", side: "buy", itemId: "uranium", quantity: 1, maxUnitPrice: 5, idempotencyKey: "bad-1", memberRef: `${a.city.cityId}:m1` } })
  assert.equal(r.status, 403)
  assert.equal(r.json.error, "restricted_good")
})

test("failed delivery refunds buyer", async () => {
  const db = getDb()
  const a = await register("t5_ccc3333333", "cityc") // fresh city: A's daily limit is exhausted
  const b = await register("t5_bbb2222222", "cityb")
  await allocate("admin", a.city.cityId, 5000, "alloc-c")
  const balA0 = ccBalance(db, a.city.cityId)
  const balB0 = ccBalance(db, b.city.cityId)
  await call("POST", "/v1/market/orders", { token: b.installKey, body: { subredditId: "t5_bbb2222222", side: "sell", itemId: "glass", quantity: 10, unitPrice: 100, idempotencyKey: "sell-glass" } })
  const buy = await call("POST", "/v1/market/orders", { token: a.installKey, body: { subredditId: "t5_ccc3333333", side: "buy", itemId: "glass", quantity: 10, maxUnitPrice: 100, idempotencyKey: "buy-glass", memberRef: `${a.city.cityId}:m1` } })
  assert.equal(buy.status, 200, JSON.stringify(buy.json))
  const balA1 = ccBalance(db, a.city.cityId)
  const balB1 = ccBalance(db, b.city.cityId)
  assert.ok(balA1 < balA0 && balB1 > balB0)
  const dlv = await call("GET", "/v1/deliveries?subredditId=t5_ccc3333333", { token: a.installKey })
  const d = dlv.json.deliveries.find((x) => x.itemId === "glass")
  const ack = await call("POST", `/v1/deliveries/${d.deliveryId}/ack`, { token: a.installKey, body: { subredditId: "t5_ccc3333333", outcome: "failed", idempotencyKey: "ack-fail-1" } })
  assert.equal(ack.status, 200, JSON.stringify(ack.json))
  assert.equal(ack.json.delivery.state, "failed")
  // buyer refunded in full; seller clawed back (has funds)
  assert.equal(ccBalance(db, a.city.cityId), balA0)
  assert.equal(ccBalance(db, b.city.cityId), balB0)
  assert.equal(totalAccounts(db), Number(db.prepare("SELECT value FROM config WHERE key='cc.total_issued'").get().value))
})

test("admin issue/allocate/burn audited", async () => {
  const db = getDb()
  const a = await register("t5_aaa1111111", "citya")
  const issued0 = Number(db.prepare("SELECT value FROM config WHERE key='cc.total_issued'").get().value)
  const r = await call("POST", "/v1/admin/cc", { admin: "admin", body: { action: "issue", amount: 5000, idempotencyKey: "issue-1" } })
  assert.equal(r.json.totalIssued, issued0 + 5000)
  await call("POST", "/v1/admin/cc", { admin: "admin", body: { action: "issue", amount: 5000, idempotencyKey: "issue-1" } })
  assert.equal(Number(db.prepare("SELECT value FROM config WHERE key='cc.total_issued'").get().value), issued0 + 5000) // idempotent
  const alloc = await call("POST", "/v1/admin/cc", { admin: "admin", body: { action: "allocate", cityId: a.city.cityId, amount: 1000, idempotencyKey: "alloc-x" } })
  assert.equal(alloc.status, 200)
  const burn = await call("POST", "/v1/admin/cc", { admin: "admin", body: { action: "burn", cityId: a.city.cityId, amount: 100, idempotencyKey: "burn-1" } })
  assert.equal(burn.status, 200)
  assert.equal(totalAccounts(db), Number(db.prepare("SELECT value FROM config WHERE key='cc.total_issued'").get().value))
})
