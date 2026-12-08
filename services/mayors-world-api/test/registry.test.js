import { test, before, after } from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"

process.env.MW_DATABASE_PATH = path.join(mkdtempSync(path.join(tmpdir(), "mww-")), "test.db")
process.env.MW_GLOBAL_SECRET = "test-global-secret"
process.env.MW_ADMIN_TOKEN = "test-admin-token"
process.env.MW_ONLINE_WINDOW_MS = String(3 * 3600 * 1000)

const { createApp } = await import("../src/server.js")
const { closeDb } = await import("../src/db.js")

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

async function call(method, pathName, { body, key, token, admin } = {}) {
  const headers = { "content-type": "application/json" }
  if (key) headers["x-mw-key"] = key
  if (token) headers.authorization = `Bearer ${token}`
  if (admin) headers.authorization = `Bearer ${admin}`
  const res = await fetch(base + pathName, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { status: res.status, json: await res.json() }
}

const SUB_A = "t5_aaaaaaaaaa"
const SUB_B = "t5_bbbbbbbbbb"

async function registerCity(subredditId, subredditName, extra = {}) {
  const r = await call("POST", "/v1/registry/register", {
    key: "test-global-secret",
    body: { subredditId, subredditName, appVersion: "1.0.0", ...extra },
  })
  assert.equal(r.status, 200, JSON.stringify(r.json))
  return r.json
}

async function publish(token, subredditId, version, payload) {
  return call("PUT", "/v1/snapshot", {
    token,
    body: { subredditId, version, schemaVersion: 1, payload },
  })
}

test("registration is idempotent and issues per-city keys", async () => {
  const a1 = await registerCity(SUB_A, "cityville", { category: "trading" })
  const a2 = await registerCity(SUB_A, "cityville-renamed")
  assert.equal(a1.registered, true)
  assert.equal(a2.registered, false)
  assert.equal(a1.city.cityId, a2.city.cityId) // rename keeps cityId
  assert.equal(a2.city.displayName, "cityville-renamed")
  assert.notEqual(a1.installKey, a2.installKey) // key rotated
  // old key no longer works
  const stale = await call("POST", "/v1/heartbeat", { token: a1.installKey, body: { subredditId: SUB_A } })
  assert.equal(stale.status, 401)
  // bad global secret rejected
  const bad = await call("POST", "/v1/registry/register", { key: "wrong", body: { subredditId: "t5_cccccccccc", subredditName: "x" } })
  assert.equal(bad.status, 401)
})

test("two installations register two distinct cities", async () => {
  const b = await registerCity(SUB_B, "othercity", { category: "industry" })
  assert.notEqual(b.city.cityId, (await registerCity(SUB_A, "cityville")).city.cityId)
})

test("heartbeat activates city and derives online status", async () => {
  const a = await registerCity(SUB_A, "cityville")
  let r = await call("POST", "/v1/heartbeat", { token: a.installKey, body: { subredditId: SUB_A } })
  assert.equal(r.json.city.status, "active")
  assert.equal(r.json.city.online, true)
})

test("snapshot publish: version-checked, idempotent, allowlisted", async () => {
  const a = await registerCity(SUB_A, "cityville")
  const good = {
    schemaVersion: 1, cityName: "Cityville", level: 12, population: 3456,
    happiness: 0.8, specialisation: "trading", category: "trading",
    stats: { treasury: 123 }, buildings: [{ id: "b1", type: "cottage", x: 1, y: 2, level: 1, rotation: 0 }],
    milestones: ["level_10"], activity: [{ at: 1, kind: "build", summary: "built cottage" }],
  }
  let r = await publish(a.installKey, SUB_A, 1, good)
  assert.equal(r.status, 200)
  assert.equal(r.json.snapshotVersion, 1)
  // identical retry is a no-op
  r = await publish(a.installKey, SUB_A, 1, good)
  assert.equal(r.json.idempotent, true)
  // same version different payload -> conflict
  r = await publish(a.installKey, SUB_A, 1, { ...good, level: 13 })
  assert.equal(r.status, 409)
  // stale version -> conflict
  r = await publish(a.installKey, SUB_A, 0, good)
  assert.equal(r.status, 400)
  r = await publish(a.installKey, SUB_A, 1, good) // still fine
  // non-allowlisted field rejected (private data cannot leak)
  r = await publish(a.installKey, SUB_A, 2, { ...good, wallets: { u1: 999 } })
  assert.equal(r.status, 400)
  assert.match(r.json.message, /not allowed/)
  r = await publish(a.installKey, SUB_A, 2, good)
  assert.equal(r.status, 200)
})

test("directory search/filter/sort from server data", async () => {
  const a = await registerCity(SUB_A, "cityville")
  await call("POST", "/v1/heartbeat", { token: a.installKey, body: { subredditId: SUB_A } })
  await publish(a.installKey, SUB_A, 3, { level: 12, population: 3456, category: "trading" })
  const b = await registerCity("t5_dddddddddd", "factorytown", { category: "industry" })
  await publish(b.installKey, "t5_dddddddddd", 1, { level: 30, population: 900, category: "industry" })

  let r = await call("GET", "/v1/cities?search=cityville")
  assert.equal(r.json.total, 1)
  assert.equal(r.json.cities[0].displayName, "cityville")

  r = await call("GET", "/v1/cities?category=industry&sort=level&order=desc")
  assert.ok(r.json.cities.every((c) => c.category === "industry"))
  assert.equal(r.json.cities[0].displayName, "factorytown")

  r = await call("GET", "/v1/cities?sort=population&order=asc&limit=1")
  assert.equal(r.json.cities.length, 1)

  // online=1 keeps only installs with a fresh heartbeat (app installed and running)
  r = await call("GET", "/v1/cities?online=1")
  assert.ok(r.json.cities.length > 0)
  assert.ok(r.json.cities.every((c) => c.online === true))
  assert.ok(r.json.cities.some((c) => c.cityId === a.city.cityId))
  assert.ok(!r.json.cities.some((c) => c.cityId === b.city.cityId)) // registered but never heartbeated

  r = await call("GET", "/v1/cities?search=factorytown&online=1")
  assert.equal(r.json.total, 0)
})

test("profile + snapshot are public and read-only; private fields absent", async () => {
  const a = await registerCity(SUB_A, "cityville")
  await publish(a.installKey, SUB_A, 4, {
    level: 12, population: 3456, buildings: [{ id: "b1", type: "cottage", x: 1, y: 1 }],
    stats: { treasury: 1 },
  })
  const cityId = a.city.cityId
  const p = await call("GET", `/v1/cities/${cityId}`)
  assert.equal(p.status, 200)
  assert.equal(p.json.city.cityId, cityId)
  assert.equal(p.json.snapshot.level, 12)
  const s = await call("GET", `/v1/cities/${cityId}/snapshot`)
  assert.equal(s.json.snapshot.payload.level, 12)
  // No private fields anywhere in public payloads
  const raw = JSON.stringify(s.json)
  assert.ok(!raw.includes("installKey") && !raw.includes("install_key") && !raw.includes("wallet"))
  // Public routes cannot mutate: no POST/PUT public mutation endpoints exist
  const mut = await call("POST", `/v1/cities/${cityId}/snapshot`, { body: {} })
  assert.equal(mut.status, 404)
})

test("compare returns side-by-side data", async () => {
  const a = await registerCity(SUB_A, "cityville")
  const b = await registerCity(SUB_B, "othercity")
  const r = await call("GET", `/v1/compare?cities=${a.city.cityId},${b.city.cityId}`)
  assert.equal(r.status, 200)
  assert.equal(r.json.cities.length, 2)
})

test("social: bookmark, follow, review lifecycle", async () => {
  const a = await registerCity(SUB_A, "cityville")
  const b = await registerCity(SUB_B, "othercity")
  await publish(b.installKey, SUB_B, 1, { level: 5, population: 100 })
  const memberA = `${a.city.cityId}:reddit-user-1`

  // B's member bookmarks A's city
  let r = await call("PUT", `/v1/cities/${a.city.cityId}/bookmark`, {
    token: b.installKey,
    body: { subredditId: SUB_B, memberRef: `${b.city.cityId}:u2`, username: "fan", save: true },
  })
  assert.equal(r.status, 200)
  // memberRef from wrong home city rejected
  r = await call("PUT", `/v1/cities/${a.city.cityId}/bookmark`, {
    token: b.installKey,
    body: { subredditId: SUB_B, memberRef: `${a.city.cityId}:u2`, username: "x", save: true },
  })
  assert.equal(r.status, 403)
  // list bookmarks as B's member
  r = await call("GET", `/v1/me/bookmarks?subredditId=${SUB_B}&memberRef=${encodeURIComponent(`${b.city.cityId}:u2`)}` , { token: b.installKey })
  assert.equal(r.status, 200)
  assert.equal(r.json.bookmarks.length, 1)
  assert.equal(r.json.bookmarks[0].cityId, a.city.cityId)

  // follow + feed
  r = await call("PUT", `/v1/cities/${b.city.cityId}/follow`, {
    token: a.installKey,
    body: { subredditId: SUB_A, memberRef: memberA, username: "mayor1", follow: true },
  })
  assert.equal(r.status, 200)
  r = await call("GET", `/v1/me/following?subredditId=${SUB_A}&memberRef=${encodeURIComponent(memberA)}`, { token: a.installKey })
  assert.equal(r.json.following.length, 1)
  assert.equal(r.json.following[0].cityId, b.city.cityId)

  // review: create, edit (upsert), delete
  r = await call("PUT", `/v1/cities/${b.city.cityId}/review`, {
    token: a.installKey,
    body: { subredditId: SUB_A, memberRef: memberA, username: "mayor1", rating: 5, title: "Great", body: "Loved it" },
  })
  assert.equal(r.status, 200)
  assert.equal(r.json.edited, false)
  r = await call("PUT", `/v1/cities/${b.city.cityId}/review`, {
    token: a.installKey,
    body: { subredditId: SUB_A, memberRef: memberA, username: "mayor1", rating: 4, title: "Great", body: "Updated" },
  })
  assert.equal(r.json.edited, true)
  assert.equal(r.json.version, 2)
  const reviews = await call("GET", `/v1/cities/${b.city.cityId}/reviews`)
  assert.equal(reviews.json.reviews.length, 1)
  assert.equal(reviews.json.aggregate.averageRating, 4)
  // invalid rating rejected
  r = await call("PUT", `/v1/cities/${b.city.cityId}/review`, {
    token: a.installKey,
    body: { subredditId: SUB_A, memberRef: memberA, rating: 9 },
  })
  assert.equal(r.status, 400)
  // second member can also review (one per member)
  r = await call("PUT", `/v1/cities/${b.city.cityId}/review`, {
    token: a.installKey,
    body: { subredditId: SUB_A, memberRef: `${a.city.cityId}:u2`, rating: 3, title: "ok" },
  })
  assert.equal(r.status, 200)
})

test("visits: public + attributed, stats aggregate", async () => {
  const a = await registerCity(SUB_A, "cityville")
  const b = await registerCity(SUB_B, "othercity")
  await publish(b.installKey, SUB_B, 1, { level: 5 })
  const cityId = b.city.cityId

  // anonymous visit
  let r = await call("POST", `/v1/cities/${cityId}/visit`, { body: {} })
  assert.equal(r.status, 200)
  // attributed visit from A's installation
  r = await call("POST", `/v1/cities/${cityId}/visit`, {
    token: a.installKey,
    body: { homeCityId: a.city.cityId, memberRef: `${a.city.cityId}:visitor1` },
  })
  assert.equal(r.status, 200)
  // memberRef of another city rejected
  r = await call("POST", `/v1/cities/${cityId}/visit`, {
    token: a.installKey,
    body: { homeCityId: a.city.cityId, memberRef: `${b.city.cityId}:x` },
  })
  assert.equal(r.status, 403)
  const p = await call("GET", `/v1/cities/${cityId}`)
  assert.equal(p.json.visitors.visitStarts, 2)
  assert.equal(p.json.visitors.uniqueVisitors, 1)
})

test("suspended city cannot mutate; admin controls status", async () => {
  const a = await registerCity(SUB_A, "cityville")
  let r = await call("POST", `/v1/admin/cities/${a.city.cityId}/status`, {
    admin: "test-admin-token",
    body: { status: "suspended", reason: "test" },
  })
  assert.equal(r.status, 200)
  assert.equal(r.json.city.status, "suspended")
  // snapshot publish rejected
  r = await publish(a.installKey, SUB_A, 1, { level: 1 })
  assert.equal(r.status, 403)
  // public profile still visible, marked not online
  const p = await call("GET", `/v1/cities/${a.city.cityId}`)
  assert.equal(p.json.city.status, "suspended")
  assert.equal(p.json.city.online, false)
  // admin disabled without token config is covered by env; wrong token rejected
  r = await call("POST", `/v1/admin/cities/${a.city.cityId}/status`, { admin: "wrong", body: { status: "active" } })
  assert.equal(r.status, 401)
})

test("stale heartbeat sweeper demotes to inactive", async () => {
  const { sweepStaleHeartbeats } = await import("../src/domain/registry.js")
  const c = await registerCity("t5_eeeeeeeeee", "staletown")
  // heartbeat long ago: simulate by direct DB update
  const { getDb } = await import("../src/db.js")
  getDb().prepare("UPDATE cities SET last_heartbeat_at = ? WHERE city_id = ?").run(Date.now() - 30 * 3600 * 1000, c.city.cityId)
  getDb().prepare("UPDATE cities SET status = 'active' WHERE city_id = ?").run(c.city.cityId)
  const res = sweepStaleHeartbeats()
  assert.ok(res.demoted >= 1)
  const p = await call("GET", `/v1/cities/${c.city.cityId}`)
  assert.equal(p.json.city.status, "inactive")
  assert.equal(p.json.city.online, false)
})
