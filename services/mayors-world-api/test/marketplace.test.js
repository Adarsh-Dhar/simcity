import { test, before, after } from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"

process.env.MW_DATABASE_PATH = path.join(mkdtempSync(path.join(tmpdir(), "mwm-")), "test.db")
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

async function call(method, pathName, { body, token, admin, globalKey } = {}) {
  const headers = { "content-type": "application/json" }
  if (token) headers.authorization = `Bearer ${token}`
  if (admin) headers.authorization = `Bearer ${admin}`
  if (globalKey) headers["x-mw-key"] = globalKey
  const res = await fetch(base + pathName, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  return { status: res.status, json: await res.json() }
}

async function register(sub, name) {
  const r = await call("POST", "/v1/registry/register", { globalKey: "gs", body: { subredditId: sub, subredditName: name } })
  assert.equal(r.status, 200, JSON.stringify(r.json))
  return r.json
}

async function allocate(cityId, amount, key) {
  const r = await call("POST", "/v1/admin/cc", { admin: "admin", body: { action: "allocate", cityId, amount, idempotencyKey: key } })
  assert.equal(r.status, 200, JSON.stringify(r.json))
}

const db = () => getDb()
const bal = (cityId) => db().prepare("SELECT balance FROM accounts WHERE account = ?").get(`city:${cityId}`)?.balance ?? 0
const totalAccounts = () => db().prepare("SELECT COALESCE(SUM(balance),0) AS s FROM accounts").get().s
const issued = () => Number(db().prepare("SELECT value FROM config WHERE key='cc.total_issued'").get()?.value ?? 0)
const actor = (city, tag = "m1") => ({ memberRef: `${city.city.cityId}:${tag}`, rank: "steward" })

test("material marketplace: escrow listing, partial purchase, CC settlement, idempotent retry", async () => {
  const A = await register("t5_simcity111", "simcity")
  const B = await register("t5_citybuilders", "citybuilders")
  await allocate(A.city.cityId, 10_000, "mkt-alloc-a")
  await allocate(B.city.cityId, 10_000, "mkt-alloc-b")

  const create = await call("POST", "/v1/marketplace/listings", {
    token: A.installKey,
    body: { subredditId: "t5_simcity111", materialId: "metal", materialName: "Metal", quantity: 500, unitPriceCc: 2, idempotencyKey: "list-metal-500", ...actor(A) },
  })
  assert.equal(create.status, 200, JSON.stringify(create.json))
  assert.equal(create.json.listing.remaining, 500)
  const listingId = create.json.listing.listingId

  const a0 = bal(A.city.cityId)
  const b0 = bal(B.city.cityId)
  const buy = await call("POST", `/v1/marketplace/listings/${listingId}/purchase`, {
    token: B.installKey,
    body: { subredditId: "t5_citybuilders", quantity: 200, idempotencyKey: "buy-metal-200", ...actor(B) },
  })
  assert.equal(buy.status, 200, JSON.stringify(buy.json))
  assert.equal(buy.json.purchase.quantity, 200)
  assert.equal(buy.json.purchase.totalCc, 400)
  assert.equal(buy.json.listing.remaining, 300)
  assert.equal(bal(B.city.cityId), b0 - 400)
  assert.equal(bal(A.city.cityId), a0 + 400)

  const retry = await call("POST", `/v1/marketplace/listings/${listingId}/purchase`, {
    token: B.installKey,
    body: { subredditId: "t5_citybuilders", quantity: 200, idempotencyKey: "buy-metal-200", ...actor(B) },
  })
  assert.equal(retry.status, 200)
  assert.equal(retry.json.idempotent, true)
  assert.equal(retry.json.purchase.purchaseId, buy.json.purchase.purchaseId)
  assert.equal(bal(B.city.cityId), b0 - 400)
  assert.equal(bal(A.city.cityId), a0 + 400)

  const deliveries = await call("GET", "/v1/marketplace/deliveries?subredditId=t5_citybuilders&role=buyer&state=pending", { token: B.installKey })
  assert.equal(deliveries.json.deliveries.length, 1)
  assert.equal(deliveries.json.deliveries[0].quantity, 200)
  const d = deliveries.json.deliveries[0]
  const confirm = await call("POST", `/v1/marketplace/deliveries/${d.deliveryId}/confirm`, {
    token: B.installKey,
    body: { subredditId: "t5_citybuilders", idempotencyKey: "ack-metal-200" },
  })
  assert.equal(confirm.status, 200, JSON.stringify(confirm.json))
  assert.equal(confirm.json.delivery.state, "delivered")

  const prices = await call("GET", "/v1/marketplace/history/prices?materialId=metal")
  assert.equal(prices.status, 200)
  assert.ok(prices.json.points.some((p) => p.materialId === "metal" && p.volume >= 200))
  assert.equal(totalAccounts(), issued())
})

test("marketplace rejects overselling, insufficient CC and non-trader actors", async () => {
  const A = await register("t5_simcity111", "simcity")
  const B = await register("t5_citybuilders", "citybuilders")
  const listingId = (await call("GET", "/v1/marketplace/listings?materialId=metal")).json.listings[0].listingId

  const tooMany = await call("POST", `/v1/marketplace/listings/${listingId}/purchase`, {
    token: B.installKey,
    body: { subredditId: "t5_citybuilders", quantity: 400, idempotencyKey: "buy-too-many", ...actor(B) },
  })
  assert.equal(tooMany.status, 409)
  assert.equal(tooMany.json.error, "insufficient_stock")

  const createExpensive = await call("POST", "/v1/marketplace/listings", {
    token: A.installKey,
    body: { subredditId: "t5_simcity111", materialId: "wood", quantity: 1, unitPriceCc: 1_000_000, idempotencyKey: "list-expensive", ...actor(A) },
  })
  assert.equal(createExpensive.status, 200)
  const poor = await call("POST", `/v1/marketplace/listings/${createExpensive.json.listing.listingId}/purchase`, {
    token: B.installKey,
    body: { subredditId: "t5_citybuilders", quantity: 1, idempotencyKey: "buy-expensive", ...actor(B) },
  })
  assert.equal(poor.status, 409)
  assert.equal(poor.json.error, "insufficient_cc")

  const newcomer = await call("POST", "/v1/marketplace/listings", {
    token: A.installKey,
    body: { subredditId: "t5_simcity111", materialId: "stone", quantity: 1, unitPriceCc: 1, idempotencyKey: "list-newcomer", memberRef: `${A.city.cityId}:newbie`, rank: "newcomer" },
  })
  assert.equal(newcomer.status, 403)
})

test("simultaneous purchases cannot oversell; cancellation returns unsold units once", async () => {
  const A = await register("t5_simcity111", "simcity")
  const B = await register("t5_citybuilders", "citybuilders")
  const C = await register("t5_thirdcity99", "thirdcity")
  await allocate(C.city.cityId, 10_000, "mkt-alloc-c")

  const create = await call("POST", "/v1/marketplace/listings", {
    token: A.installKey,
    body: { subredditId: "t5_simcity111", materialId: "plastic", quantity: 300, unitPriceCc: 3, idempotencyKey: "list-plastic-300", ...actor(A, "seller2") },
  })
  assert.equal(create.status, 200, JSON.stringify(create.json))
  const listingId = create.json.listing.listingId
  const results = await Promise.all([
    call("POST", `/v1/marketplace/listings/${listingId}/purchase`, { token: B.installKey, body: { subredditId: "t5_citybuilders", quantity: 200, idempotencyKey: "race-b", ...actor(B, "rb") } }),
    call("POST", `/v1/marketplace/listings/${listingId}/purchase`, { token: C.installKey, body: { subredditId: "t5_thirdcity99", quantity: 200, idempotencyKey: "race-c", ...actor(C, "rc") } }),
  ])
  const statuses = results.map((r) => r.status).sort()
  assert.deepEqual(statuses, [200, 409])
  const loser = results.find((r) => r.status === 409)
  assert.equal(loser.json.error, "insufficient_stock")
  const listing = (await call("GET", `/v1/marketplace/listings/${listingId}`)).json.listing
  assert.equal(listing.remaining, 100)

  const cancel = await call("POST", `/v1/marketplace/listings/${listingId}/cancel`, {
    token: A.installKey,
    body: { subredditId: "t5_simcity111", idempotencyKey: "cancel-plastic", ...actor(A, "seller2") },
  })
  assert.equal(cancel.status, 200, JSON.stringify(cancel.json))
  assert.equal(cancel.json.listing.status, "cancelled")
  assert.equal(cancel.json.return.quantity, 100)
  const returns = await call("GET", "/v1/marketplace/returns?subredditId=t5_simcity111&state=pending", { token: A.installKey })
  assert.equal(returns.json.returns.length, 1)
  const ret = returns.json.returns[0]
  const confirm = await call("POST", `/v1/marketplace/returns/${ret.returnId}/confirm`, {
    token: A.installKey,
    body: { subredditId: "t5_simcity111", idempotencyKey: "return-plastic" },
  })
  assert.equal(confirm.status, 200)
  assert.equal(confirm.json.return.state, "returned")
  const again = await call("POST", `/v1/marketplace/returns/${ret.returnId}/confirm`, {
    token: A.installKey,
    body: { subredditId: "t5_simcity111", idempotencyKey: "return-plastic-2" },
  })
  assert.equal(again.json.idempotent, true)
})
