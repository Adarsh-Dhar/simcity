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

test("marketplace rank gate: proven/steward trade, lower ranks browse-only, cancel stays open", async () => {
  const A = await register("t5_rankgatea", "rankgatea")
  const B = await register("t5_rankgateb", "rankgateb")
  await allocate(B.city.cityId, 10_000, "rank-alloc-b")
  const member = (city, tag, rank, extra = {}) => ({ memberRef: `${city.city.cityId}:${tag}`, rank, ...extra })
  const createBody = (rank, tag, key, extra = {}) => ({
    subredditId: "t5_rankgatea",
    materialId: "metal",
    materialName: "Metal",
    quantity: 10,
    unitPriceCc: 2,
    idempotencyKey: key,
    ...member(A, tag, rank, extra),
  })

  // Below-threshold ranks cannot create listings.
  for (const rank of ["newcomer", "resident", "contributor"]) {
    const r = await call("POST", "/v1/marketplace/listings", { token: A.installKey, body: createBody(rank, `sell-${rank}`, `gate-create-${rank}`) })
    assert.equal(r.status, 403, `${rank}: ${JSON.stringify(r.json)}`)
    assert.equal(r.json.error, "marketplace_rank_required")
    assert.equal(r.json.requiredRank, "proven")
    assert.equal(r.json.requiredRankLabel, "Proven Member")
    assert.equal(r.json.currentRank, rank)
  }

  // moderator:true does not bypass the rank requirement.
  const modBypass = await call("POST", "/v1/marketplace/listings", {
    token: A.installKey,
    body: createBody("newcomer", "mod-seller", "gate-create-mod", { moderator: true }),
  })
  assert.equal(modBypass.status, 403)
  assert.equal(modBypass.json.error, "marketplace_rank_required")

  // proven and steward can create listings.
  const proven = await call("POST", "/v1/marketplace/listings", { token: A.installKey, body: createBody("proven", "sell-proven", "gate-create-proven") })
  assert.equal(proven.status, 200, JSON.stringify(proven.json))
  const steward = await call("POST", "/v1/marketplace/listings", { token: A.installKey, body: createBody("steward", "sell-steward", "gate-create-steward") })
  assert.equal(steward.status, 200, JSON.stringify(steward.json))
  const listingId = proven.json.listing.listingId

  // Everyone can still browse the board.
  const browse = await call("GET", "/v1/marketplace/listings")
  assert.equal(browse.status, 200)
  assert.ok(browse.json.listings.some((l) => l.listingId === listingId))

  // Below-threshold ranks cannot purchase.
  const buyBody = (rank, tag, key, qty = 1) => ({
    subredditId: "t5_rankgateb",
    quantity: qty,
    idempotencyKey: key,
    ...member(B, tag, rank),
  })
  for (const rank of ["newcomer", "resident", "contributor"]) {
    const r = await call("POST", `/v1/marketplace/listings/${listingId}/purchase`, { token: B.installKey, body: buyBody(rank, `buy-${rank}`, `gate-buy-${rank}`) })
    assert.equal(r.status, 403, `${rank}: ${JSON.stringify(r.json)}`)
    assert.equal(r.json.error, "marketplace_rank_required")
  }
  const modBuy = await call("POST", `/v1/marketplace/listings/${listingId}/purchase`, {
    token: B.installKey,
    body: { ...buyBody("resident", "buy-mod", "gate-buy-mod", 1), moderator: true },
  })
  assert.equal(modBuy.status, 403)
  assert.equal(modBuy.json.error, "marketplace_rank_required")

  // proven and steward can purchase; settlement still works.
  const b0 = bal(B.city.cityId)
  const a0 = bal(A.city.cityId)
  const provenBuy = await call("POST", `/v1/marketplace/listings/${listingId}/purchase`, { token: B.installKey, body: buyBody("proven", "buy-proven", "gate-buy-proven", 3) })
  assert.equal(provenBuy.status, 200, JSON.stringify(provenBuy.json))
  assert.equal(provenBuy.json.purchase.totalCc, 6)
  assert.equal(bal(B.city.cityId), b0 - 6)
  assert.equal(bal(A.city.cityId), a0 + 6)
  const stewardBuy = await call("POST", `/v1/marketplace/listings/${steward.json.listing.listingId}/purchase`, { token: B.installKey, body: buyBody("steward", "buy-steward", "gate-buy-steward", 2) })
  assert.equal(stewardBuy.status, 200, JSON.stringify(stewardBuy.json))

  // A below-threshold member can still cancel their city's listing and queue the return.
  const cancel = await call("POST", `/v1/marketplace/listings/${listingId}/cancel`, {
    token: A.installKey,
    body: { subredditId: "t5_rankgatea", idempotencyKey: "gate-cancel", ...member(A, "sell-proven", "newcomer") },
  })
  assert.equal(cancel.status, 200, JSON.stringify(cancel.json))
  assert.equal(cancel.json.listing.status, "cancelled")
  assert.ok(cancel.json.return.quantity > 0)
})
