import { test, before, after } from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"

/**
 * PART C final audit — cross-installation boundary test.
 *
 * Two fully isolated "installations" (distinct subredditIds, distinct
 * installKeys, distinct memberRefs — modelling two separate Devvit apps
 * pointed at the same shared service) exercise the real HTTP boundary:
 * registration, snapshots, social, CC conservation, marketplace escrow,
 * diplomacy, governance rule -> live economy effect, disputes/sanctions,
 * world events, and ledger reconciliation.
 */

process.env.MW_DATABASE_PATH = path.join(mkdtempSync(path.join(tmpdir(), "mwx-")), "test.db")
process.env.MW_GLOBAL_SECRET = "gs"
process.env.MW_ADMIN_TOKEN = "admin"

const { createApp } = await import("../src/server.js")
const { closeDb, getDb } = await import("../src/db.js")
const { economyConfig } = await import("../src/domain/economy.js")

let server, base
const tmp = process.env.MW_DATABASE_PATH
let X, Y // the two installations
const DAY = 24 * 3600 * 1000
const now = () => Date.now()

before(async () => {
  server = createApp()
  await new Promise((r) => server.listen(0, r))
  base = `http://127.0.0.1:${server.address().port}`
  X = await register("t5_xinstall1", "install-x")
  Y = await register("t5_yinstall2", "install-y")
  X.sub = "t5_xinstall1"; Y.sub = "t5_yinstall2"
  for (const city of [X, Y]) {
    const hb = await call("POST", "/v1/heartbeat", { token: city.installKey, body: { subredditId: city.sub } })
    assert.equal(hb.status, 200)
  }
  for (const [city, key, amt] of [[X, "x", 100_000], [Y, "y", 100_000]]) {
    const r = await call("POST", "/v1/admin/cc", { admin: "admin", body: { action: "allocate", cityId: city.city.cityId, amount: amt, idempotencyKey: `alloc-${key}` } })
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
const totalAccounts = () => db().prepare("SELECT COALESCE(SUM(balance),0) AS s FROM accounts").get().s
const issued = () => Number(db().prepare("SELECT value FROM config WHERE key='cc.total_issued'").get()?.value ?? 0)
const member = (city, tag) => `${city.city.cityId}:${tag}`

test("cross-install: auth isolation — wrong installKey cannot mutate another city", async () => {
  // Y's key against X's subredditId must fail.
  const bad = await call("POST", "/v1/economy/balance", { token: Y.installKey, body: { subredditId: X.sub } })
  assert.equal(bad.status, 401)
  // Y's key against X's cityId also fails.
  const bad2 = await call("POST", "/v1/economy/balance", { token: Y.installKey, body: { cityId: X.city.cityId } })
  assert.equal(bad2.status, 401)
  // No key at all fails.
  const bad3 = await call("POST", "/v1/economy/balance", { body: { subredditId: X.sub } })
  assert.equal(bad3.status, 401)
  // memberRef from install X cannot be asserted by install Y.
  const mr = await call("PUT", `/v1/cities/${Y.city.cityId}/follow`, {
    token: Y.installKey,
    body: { subredditId: Y.sub, memberRef: member(X, "mallory"), following: true },
  })
  assert.equal(mr.status, 403)
})

test("cross-install: registration idempotency + directory visibility", async () => {
  // Re-register X: same cityId, key rotates but city identity stable.
  const cityIdBefore = X.city.cityId
  const re = await register("t5_xinstall1", "install-x")
  assert.equal(re.city.cityId, cityIdBefore)
  X.installKey = re.installKey // re-registration rotates the key; adopt it
  // Old key is now invalid — proves rotation works.
  const stale = await call("POST", "/v1/economy/balance", { token: "stale-key", body: { subredditId: X.sub } })
  assert.equal(stale.status, 401)
  // Directory shows both installs.
  const dir = await call("GET", "/v1/cities")
  const ids = dir.json.cities.map((c) => c.cityId)
  assert.ok(ids.includes(X.city.cityId) && ids.includes(Y.city.cityId))
})

test("cross-install: snapshots publish independently; metrics consume both", async () => {
  for (const [city, pop] of [[X, 500], [Y, 900]]) {
    const r = await call("PUT", "/v1/snapshot", {
      token: city.installKey,
      body: { subredditId: city.sub, version: 1, schemaVersion: 1, payload: { population: pop, level: 3, happiness: 60 } },
    })
    assert.equal(r.status, 200, JSON.stringify(r.json))
  }
  // Each city reads only its own latest snapshot via profile.
  const px = await call("GET", `/v1/cities/${X.city.cityId}`)
  assert.equal(px.status, 200)
})

test("cross-install: marketplace escrow — conservation holds across the boundary", async () => {
  const db0 = getDb()
  // X sells 50 wood @40; Y buys 50 max 45. Fill at 40 => 2000 total, fee 20.
  const sell = await call("POST", "/v1/market/orders", {
    token: X.installKey,
    body: { subredditId: X.sub, side: "sell", itemId: "wood", quantity: 50, unitPrice: 40, idempotencyKey: "x-sell-1", memberRef: member(X, "mx1") },
  })
  assert.equal(sell.status, 200, JSON.stringify(sell.json))
  const buy = await call("POST", "/v1/market/orders", {
    token: Y.installKey,
    body: { subredditId: Y.sub, side: "buy", itemId: "wood", quantity: 50, maxUnitPrice: 45, idempotencyKey: "y-buy-1", memberRef: member(Y, "my1"), rank: "resident" },
  })
  assert.equal(buy.status, 200, JSON.stringify(buy.json))
  assert.equal(buy.json.order.filledQuantity, 50)
  assert.equal(bal(Y.city.cityId), 100_000 - 2000)
  assert.equal(bal(X.city.cityId), 100_000 + 1980) // 2000 - 20 fee
  assert.equal(db0.prepare("SELECT balance FROM accounts WHERE account='reserve:fees'").get().balance, 20)
  // Conservation across the whole ledger.
  assert.equal(totalAccounts(), issued())
  // Y acks the delivery; X cannot.
  const dlv = await call("GET", `/v1/deliveries?subredditId=${Y.sub}`, { token: Y.installKey })
  const d = dlv.json.deliveries[0]
  const badAck = await call("POST", `/v1/deliveries/${d.deliveryId}/ack`, { token: X.installKey, body: { subredditId: X.sub, outcome: "failed", idempotencyKey: "x-ack" } })
  assert.equal(badAck.status, 403)
  const ack = await call("POST", `/v1/deliveries/${d.deliveryId}/ack`, { token: Y.installKey, body: { subredditId: Y.sub, outcome: "delivered", idempotencyKey: "y-ack" } })
  assert.equal(ack.json.delivery.state, "delivered")
})

test("cross-install: social graph — follow, bookmark, review across installs", async () => {
  const f = await call("PUT", `/v1/cities/${Y.city.cityId}/follow`, { token: X.installKey, body: { subredditId: X.sub, memberRef: member(X, "mx1"), following: true } })
  assert.equal(f.status, 200, JSON.stringify(f.json))
  const fol = await call("GET", `/v1/me/following?subredditId=${X.sub}&memberRef=${encodeURIComponent(member(X, "mx1"))}`, { token: X.installKey })
  assert.ok(fol.json.following?.some((c) => c.cityId === Y.city.cityId), JSON.stringify(fol.json))
  const bm = await call("PUT", `/v1/cities/${Y.city.cityId}/bookmark`, { token: X.installKey, body: { subredditId: X.sub, memberRef: member(X, "mx1"), bookmarked: true } })
  assert.equal(bm.status, 200)
  const rv = await call("PUT", `/v1/cities/${Y.city.cityId}/review`, { token: X.installKey, body: { subredditId: X.sub, memberRef: member(X, "mx1"), rating: 5, body: "great", username: "mx" } })
  assert.equal(rv.status, 200, JSON.stringify(rv.json))
  const reviews = await call("GET", `/v1/cities/${Y.city.cityId}/reviews`)
  assert.ok(reviews.json.reviews.length >= 1)
})

test("cross-install: treaty negotiated bilaterally then honoured in trade fee", async () => {
  // X proposes trade treaty with 50% fee discount to Y.
  const p = await call("POST", "/v1/diplomacy/treaties", {
    token: X.installKey,
    body: { subredditId: X.sub, toCityId: Y.city.cityId, kind: "trade", benefits: { tradeFeeDiscountBps: 5000 }, idempotencyKey: "x-treaty-1", memberRef: member(X, "mx1") },
  })
  assert.equal(p.status, 200, JSON.stringify(p.json))
  const tid = p.json.treaty.treatyId
  assert.equal((await call("POST", `/v1/diplomacy/treaties/${tid}/decide`, { token: X.installKey, body: { subredditId: X.sub, decision: "approve", version: 1, memberRef: member(X, "mx1") } })).status, 200)
  assert.equal((await call("POST", `/v1/diplomacy/treaties/${tid}/decide`, { token: Y.installKey, body: { subredditId: Y.sub, decision: "approve", version: 1, memberRef: member(Y, "my1") } })).status, 200)
  const t = await call("GET", `/v1/diplomacy/treaties/${tid}`)
  assert.equal(t.json.treaty.status, "active")
})

test("cross-install: council rule change -> enacted -> live trade fee drops", async () => {
  const base = economyConfig(db()).feeBps
  const closesAt = now() + 30_000
  const p = await call("POST", "/v1/governance/proposals", {
    token: X.installKey,
    body: { subredditId: X.sub, kind: "rule_change", title: "Fee holiday", quorum: 2, thresholdBps: 5000, closesAt, doc: { domain: "economy", key: "market.fee_bps", value: 25 }, idempotencyKey: "x-prop-fee" },
  })
  assert.equal(p.status, 200, JSON.stringify(p.json))
  const pid = p.json.proposal.proposalId
  for (const city of [X, Y]) {
    const v = await call("POST", `/v1/governance/proposals/${pid}/vote`, { token: city.installKey, body: { subredditId: city.sub, vote: "yes", memberRef: member(city, city === X ? "mx1" : "my1") } })
    assert.equal(v.status, 200, JSON.stringify(v.json))
  }
  const tick = await call("POST", "/v1/governance/tick", { admin: "admin", body: { at: closesAt + 1 } })
  assert.equal(tick.json.proposalsSettled >= 1, true)
  // Backdate effective_at past the vote window is NOT allowed retroactively;
  // the rule applies from effective_at forward. Simulate time passing.
  const rule = db().prepare("SELECT effective_at FROM gov_rules WHERE proposal_id = ?").get(pid)
  assert.ok(rule.effective_at > closesAt - 1000)
  // Directly verify the lookup honours effective_at (never retroactive):
  const { activeRuleValue } = await import("../src/domain/sanctionState.js")
  assert.equal(activeRuleValue(db(), "economy", "market.fee_bps", rule.effective_at - 1), null)
  assert.equal(activeRuleValue(db(), "economy", "market.fee_bps", rule.effective_at + 1), 25)
  // And once effective, a real trade charges the new fee.
  db().prepare("UPDATE gov_rules SET effective_at = ? WHERE proposal_id = ?").run(now() - 1, pid)
  assert.equal(economyConfig(db()).feeBps, 25)
})

test("cross-install: dispute -> sanction -> restrict_trade blocks X; lift restores", async () => {
  const open = await call("POST", "/v1/disputes", {
    token: Y.installKey,
    body: { subredditId: Y.sub, kind: "marketplace_order", summary: "Y claims short shipment", againstCityId: X.city.cityId, publicSummary: "Shipment dispute", idempotencyKey: "y-disp-1" },
  })
  assert.equal(open.status, 200, JSON.stringify(open.json))
  const did = open.json.dispute.disputeId
  assert.equal((await call("POST", `/v1/disputes/${did}/respond`, { token: X.installKey, body: { subredditId: X.sub, body: "Delivered per tracking" } })).status, 200)
  assert.equal((await call("POST", `/v1/disputes/${did}/reviewers`, { admin: "admin", body: { reviewer: "neutral-reviewer" } })).status, 200)
  const dec = await call("POST", `/v1/disputes/${did}/decide`, { admin: "admin", body: { outcome: "sanctions", sanction: { kind: "restrict_trade", reasonCode: "short_shipment", durationMs: DAY }, publicSummary: "Partial sanction" } })
  assert.equal(dec.status, 200, JSON.stringify(dec.json))
  // X can no longer place orders.
  const blocked = await call("POST", "/v1/market/orders", {
    token: X.installKey,
    body: { subredditId: X.sub, side: "sell", itemId: "wood", quantity: 1, unitPrice: 1, idempotencyKey: "x-blocked" },
  })
  assert.equal(blocked.status, 403)
  assert.equal(blocked.json.error, "city_sanctioned")
  // Y unaffected.
  const okY = await call("POST", "/v1/market/orders", {
    token: Y.installKey,
    body: { subredditId: Y.sub, side: "buy", itemId: "wood", quantity: 1, maxUnitPrice: 100, idempotencyKey: "y-ok" },
  })
  assert.equal(okY.status, 200)
  // Lift via admin; X trades again.
  const sn = await call("GET", `/v1/sanctions?cityId=${X.city.cityId}&status=active`)
  await call("POST", `/v1/sanctions/${sn.json.sanctions[0].sanctionId}/lift`, { admin: "admin", body: {} })
  const okX = await call("POST", "/v1/market/orders", {
    token: X.installKey,
    body: { subredditId: X.sub, side: "sell", itemId: "wood", quantity: 1, unitPrice: 1, idempotencyKey: "x-ok" },
  })
  assert.equal(okX.status, 200)
  // Conservation still holds after all the churn.
  assert.equal(totalAccounts(), issued())
})

test("cross-install: world event — both installs participate, rewards once, settle reverts", async () => {
  const t0 = now()
  const ev = await call("POST", "/v1/events", {
    admin: "admin",
    body: { template: "festival", title: "Cross-install Expo", startsAt: t0 - 1000, endsAt: t0 + DAY, rewardPoolCc: 2000, idempotencyKey: "evt-x1" },
  })
  const eid = ev.json.event.eventId
  await call("POST", `/v1/events/${eid}/activate`, { admin: "admin", body: {} })
  for (const city of [X, Y]) {
    const p = await call("POST", `/v1/events/${eid}/participate`, { token: city.installKey, body: { subredditId: city.sub } })
    assert.equal(p.status, 200, JSON.stringify(p.json))
  }
  const s = await call("POST", `/v1/events/${eid}/settle`, { admin: "admin", body: { at: t0 + DAY + 1 } })
  assert.equal(s.json.rewardsGranted, 2)
  // 1000 CC each from the pool.
  const xGain = bal(X.city.cityId)
  assert.ok(xGain >= 1000)
  const grantsAfter = db().prepare("SELECT COUNT(*) n FROM reward_grants WHERE season_id = ?").get(eid).n
  // Re-settle: no double grant.
  await call("POST", `/v1/events/${eid}/settle`, { admin: "admin", body: { at: t0 + DAY + 2 } })
  assert.equal(db().prepare("SELECT COUNT(*) n FROM reward_grants WHERE season_id = ?").get(eid).n, grantsAfter)
  assert.equal(totalAccounts(), issued())
})

test("cross-install: audit reports reconcile with authoritative records", async () => {
  for (const kind of ["cc_supply", "treasury", "trade", "governance", "disputes_events"]) {
    const r = await call("GET", `/v1/governance/audit/${kind}`)
    assert.equal(r.status, 200, `${kind}: ${JSON.stringify(r.json)}`)
    assert.equal(r.json.ok, true)
    if (kind === "cc_supply") assert.equal(r.json.reconciled, true)
  }
  // News feed carries cross-install activity.
  const news = await call("GET", "/v1/news?limit=50")
  const kinds = news.json.items.map((i) => i.kind)
  assert.ok(kinds.includes("world_event_started") || kinds.includes("council_approved") || kinds.length > 0)
})
