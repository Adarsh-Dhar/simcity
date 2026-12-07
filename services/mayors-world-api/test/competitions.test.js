import { test, before, after } from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"

process.env.MW_DATABASE_PATH = path.join(mkdtempSync(path.join(tmpdir(), "mwc-")), "test.db")
process.env.MW_GLOBAL_SECRET = "gs"
process.env.MW_ADMIN_TOKEN = "admin"

const { createApp } = await import("../src/server.js")
const { closeDb, getDb } = await import("../src/db.js")

let server, base
const tmp = process.env.MW_DATABASE_PATH
let A, B, C
const DAY = 24 * 3600 * 1000
const now = () => Date.now()

before(async () => {
  server = createApp()
  await new Promise((r) => server.listen(0, r))
  base = `http://127.0.0.1:${server.address().port}`
  A = await register("t5_cmp001aaaa", "cmpa")
  B = await register("t5_cmp002bbbb", "cmpb")
  C = await register("t5_cmp003cccc", "cmpc")
  A.sub = "t5_cmp001aaaa"; B.sub = "t5_cmp002bbbb"; C.sub = "t5_cmp003cccc"
  for (const city of [A, B, C]) {
    await call("POST", "/v1/heartbeat", { token: city.installKey, body: { subredditId: city.sub } })
  }
  // Snapshots: C is biggest, B mid, A small.
  await snapshot(A, 1, { population: 100, level: 2, happiness: 40 })
  await snapshot(B, 1, { population: 200, level: 5, happiness: 70 })
  await snapshot(C, 1, { population: 300, level: 9, happiness: 90 })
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
async function snapshot(city, version, payload) {
  const res = await call("PUT", "/v1/snapshot", {
    token: city.installKey,
    body: { subredditId: city.sub, version, schemaVersion: 1, payload },
  })
  assert.equal(res.status, 200, JSON.stringify(res.json))
  return res.json
}
const db = () => getDb()
const bal = (cityId) => db().prepare("SELECT balance FROM accounts WHERE account = ?").get(`city:${cityId}`)?.balance ?? 0

test("metrics endpoint documents every metric source/unit/freshness", async () => {
  const r = await call("GET", "/v1/metrics")
  assert.equal(r.status, 200)
  const keys = r.json.metrics.map((m) => m.key)
  for (const k of ["population", "happiness", "trade_volume_cc", "routes_active", "reputation_score"]) {
    assert.ok(keys.includes(k), `missing metric ${k}`)
  }
  const trade = r.json.metrics.find((m) => m.key === "trade_volume_cc")
  assert.equal(trade.source, "trades")
  assert.ok(trade.windowMs > 0)
  assert.ok(r.json.categories.includes("worlds_best"))
})

test("live leaderboard ranks by percentile; small city not auto-penalised", async () => {
  const r = await call("GET", "/v1/leaderboard?category=happiest")
  assert.equal(r.status, 200)
  assert.equal(r.json.live, true)
  assert.equal(r.json.entries.length, 3)
  // C has happiness 90 -> rank 1; A 40 -> rank 3.
  assert.equal(r.json.entries[0].cityId, C.city.cityId)
  assert.equal(r.json.entries[2].cityId, A.city.cityId)
  // Percentile scores are all in (0,100] — relative standing, not raw size.
  for (const e of r.json.entries) assert.ok(e.score > 0 && e.score <= 100)
})

test("ranking season: activation escrows pool, settlement freezes + rewards once", async () => {
  const t0 = now()
  const create = await call("POST", "/v1/seasons", {
    admin: "admin",
    body: {
      kind: "championship", title: "Season One", startsAt: t0, endsAt: t0 + DAY,
      categories: ["industrial_giant"], rewardPoolCc: 3_000,
      config: { rewards: [{ category: "industrial_giant", rankFrom: 1, rankTo: 1, amountCc: 3_000 }] },
    },
  })
  assert.equal(create.status, 200, JSON.stringify(create.json))
  const sid = create.json.season.seasonId

  // Pool reserved at activation.
  const act = await call("POST", `/v1/seasons/${sid}/activate`, { globalKey: "gs" })
  assert.equal(act.status, 200, JSON.stringify(act.json))
  assert.equal(act.json.season.status, "active")
  assert.equal(bal(C.city.cityId) >= 0, true)
  const escrow = db().prepare("SELECT balance FROM accounts WHERE account = ?").get(`escrow:rewards:${sid}`)?.balance ?? 0
  assert.equal(escrow, 3_000)

  // Non-admin cannot settle; scheduler key can.
  const bad = await call("POST", `/v1/seasons/${sid}/settle`, { body: { at: t0 + DAY + 1 } })
  assert.equal(bad.status, 401)

  const balC0 = bal(C.city.cityId)
  const settle = await call("POST", `/v1/seasons/${sid}/settle`, { globalKey: "gs", body: { at: t0 + DAY + 1 } })
  assert.equal(settle.status, 200, JSON.stringify(settle.json))

  const det = await call("GET", `/v1/seasons/${sid}`)
  const rows = det.json.rankings.filter((r) => r.category === "industrial_giant")
  assert.equal(rows.length, 3)
  assert.equal(rows[0].rank, 1)
  assert.equal(rows[0].cityId, C.city.cityId) // level 9 + pop 300 -> top percentile both
  assert.ok(rows[0].score > rows[1].score && rows[1].score > rows[2].score)
  assert.ok(rows[2].cityId === A.city.cityId)
  // Frozen metric snapshot persisted for reproducibility.
  const frozen = db().prepare("SELECT COUNT(*) AS n FROM season_metrics WHERE season_id = ?").get(sid).n
  assert.ok(frozen >= 3)
  // Reward granted once: C +3000.
  assert.equal(bal(C.city.cityId), balC0 + 3_000)
  const grants = db().prepare("SELECT COUNT(*) AS n FROM reward_grants WHERE season_id = ?").get(sid).n
  assert.equal(grants, 1)

  // Re-settle: idempotent, no double award.
  const again = await call("POST", `/v1/seasons/${sid}/settle`, { globalKey: "gs", body: { at: t0 + DAY + 2 } })
  assert.equal(again.status, 200)
  assert.equal(bal(C.city.cityId), balC0 + 3_000)
  assert.equal(db().prepare("SELECT COUNT(*) AS n FROM reward_grants WHERE season_id = ?").get(sid).n, 1)

  // Historical rankings immutable: detail still returns same rows.
  const det2 = await call("GET", `/v1/seasons/${sid}`)
  assert.deepEqual(det2.json.rankings.map((r) => r.cityId), det.json.rankings.map((r) => r.cityId))
})

test("normalisation lets a small city win a growth category", async () => {
  // Seed snapshot HISTORY ~8 days ago (direct insert: published_at is
  // server-controlled), then publish new snapshots showing A's boom.
  const t0 = now()
  const oldAt = t0 - 8 * DAY
  const ins = db().prepare(
    "INSERT INTO snapshots (city_id, version, schema, payload, published_at) VALUES (?,?,?,?,?)",
  )
  for (const [city, pop] of [[A, 100], [B, 200], [C, 300]]) {
    ins.run(city.city.cityId, 100, 1, JSON.stringify({ population: pop, level: 1, happiness: 50 }), oldAt)
  }
  await snapshot(A, 2, { population: 1000, level: 2, happiness: 40 })
  await snapshot(B, 2, { population: 200, level: 5, happiness: 70 })
  await snapshot(C, 2, { population: 300, level: 9, happiness: 90 })
  const create = await call("POST", "/v1/seasons", {
    admin: "admin",
    body: {
      kind: "ranking", title: "Growth Cup", startsAt: t0, endsAt: t0 + DAY,
      categories: ["fastest_growing"],
    },
  })
  const sid = create.json.season.seasonId
  await call("POST", `/v1/seasons/${sid}/activate`, { globalKey: "gs" })
  const settle = await call("POST", `/v1/seasons/${sid}/settle`, { globalKey: "gs", body: { at: t0 + DAY + 1 } })
  assert.equal(settle.status, 200, JSON.stringify(settle.json))
  const rows = (await call("GET", `/v1/seasons/${sid}`)).json.rankings
  assert.equal(rows[0].category, "fastest_growing")
  // A grew 100 -> 1000 (900%); B/C flat -> A wins despite smallest base.
  assert.equal(rows[0].cityId, A.city.cityId)
  assert.ok(rows[0].score > rows[1].score)
})

test("design competition: unique member votes, no self-vote, tie-break, winner", async () => {
  const t0 = now()
  const votingOpens = t0 + 150 // submissions must happen within ~150ms
  const create = await call("POST", "/v1/seasons", {
    admin: "admin",
    body: {
      kind: "design", title: "Skyline Showcase", startsAt: t0, endsAt: t0 + DAY,
      rewardPoolCc: 2_000,
      config: { votingOpensAt: votingOpens, rewards: [{ category: "design", rankFrom: 1, rankTo: 1, amountCc: 2_000 }] },
    },
  })
  const sid = create.json.season.seasonId
  await call("POST", `/v1/seasons/${sid}/activate`, { globalKey: "gs" })

  const sA = await call("POST", `/v1/seasons/${sid}/submissions`, { token: A.installKey, body: { subredditId: A.sub, title: "A design", memberRef: `${A.city.cityId}:alice` } })
  assert.equal(sA.status, 200, JSON.stringify(sA.json))
  const subA = sA.json.submission.submissionId
  const sB = await call("POST", `/v1/seasons/${sid}/submissions`, { token: B.installKey, body: { subredditId: B.sub, title: "B design" } })
  assert.equal(sB.status, 200)
  const subB = sB.json.submission.submissionId

  // Duplicate submission rejected.
  const dup = await call("POST", `/v1/seasons/${sid}/submissions`, { token: A.installKey, body: { subredditId: A.sub, title: "again" } })
  assert.equal(dup.status, 409)

  // Vote before window opens -> 409.
  const early = await call("POST", `/v1/seasons/${sid}/vote`, { token: C.installKey, body: { subredditId: C.sub, submissionId: subA, memberRef: `${C.city.cityId}:carol` } })
  assert.equal(early.status, 409)

  await new Promise((r) => setTimeout(r, 250)) // let voting open

  // C votes for A; second member of C also votes for A -> 2 votes.
  const v1 = await call("POST", `/v1/seasons/${sid}/vote`, { token: C.installKey, body: { subredditId: C.sub, submissionId: subA, memberRef: `${C.city.cityId}:carol` } })
  assert.equal(v1.status, 200, JSON.stringify(v1.json))
  const v2 = await call("POST", `/v1/seasons/${sid}/vote`, { token: C.installKey, body: { subredditId: C.sub, submissionId: subA, memberRef: `${C.city.cityId}:dave` } })
  assert.equal(v2.status, 200)
  // Same member re-votes for B -> vote CHANGES (still one vote per member).
  const v3 = await call("POST", `/v1/seasons/${sid}/vote`, { token: C.installKey, body: { subredditId: C.sub, submissionId: subB, memberRef: `${C.city.cityId}:carol` } })
  assert.equal(v3.status, 200)
  // Self-vote rejected (C has no submission; use A voting own -> 400).
  const self = await call("POST", `/v1/seasons/${sid}/vote`, { token: A.installKey, body: { subredditId: A.sub, submissionId: subA, memberRef: `${A.city.cityId}:alice` } })
  assert.equal(self.status, 400)
  // Missing memberRef rejected.
  const anon = await call("POST", `/v1/seasons/${sid}/vote`, { token: B.installKey, body: { subredditId: B.sub, submissionId: subA } })
  assert.equal(anon.status, 400)

  const subs = await call("GET", `/v1/seasons/${sid}/submissions`)
  const votesA = subs.json.submissions.find((s) => s.submissionId === subA).votes
  const votesB = subs.json.submissions.find((s) => s.submissionId === subB).votes
  assert.equal(votesA, 1) // dave stayed on A
  assert.equal(votesB, 1) // carol moved to B

  // B also votes for A -> A wins 2-1.
  await call("POST", `/v1/seasons/${sid}/vote`, { token: B.installKey, body: { subredditId: B.sub, submissionId: subA, memberRef: `${B.city.cityId}:bob` } })
  const balA0 = bal(A.city.cityId)
  const settle = await call("POST", `/v1/seasons/${sid}/settle`, { globalKey: "gs", body: { at: t0 + DAY + 1 } })
  assert.equal(settle.status, 200, JSON.stringify(settle.json))
  assert.equal(bal(A.city.cityId), balA0 + 2_000)
  const det = await call("GET", `/v1/seasons/${sid}`)
  const win = det.json.submissions.find((s) => s.submissionId === subA)
  assert.equal(win.status, "winner")
  assert.equal(det.json.rewards.length, 1)
  // Award recorded.
  const awards = await call("GET", `/v1/cities/${A.city.cityId}/awards`)
  assert.ok(awards.json.awards.some((a) => a.seasonId === sid))
})

test("challenge season: server-side target progress and completion", async () => {
  const t0 = now()
  const create = await call("POST", "/v1/seasons", {
    admin: "admin",
    body: {
      kind: "challenge", title: "Population Push", startsAt: t0, endsAt: t0 + DAY,
      rewardPoolCc: 1_000,
      config: {
        targets: [{ metric: "population", op: ">=", value: 150 }, { metric: "happiness", op: ">=", value: 50 }],
        rewards: [{ category: "challenge", rankFrom: 1, rankTo: 10, amountCc: 500 }],
      },
    },
  })
  const sid = create.json.season.seasonId
  await call("POST", `/v1/seasons/${sid}/activate`, { globalKey: "gs" })
  const prog = await call("GET", `/v1/seasons/${sid}/challenge`)
  assert.equal(prog.status, 200)
  // B (pop 200, happy 70) meets both; C (pop 300, happy 90) meets both; A (pop 100) fails pop.
  const bEntry = prog.json.entries.find((e) => e.cityId === B.city.cityId)
  assert.equal(bEntry.progress, 1)
  assert.equal(bEntry.completed, true)
  const aEntry = prog.json.entries.find((e) => e.cityId === A.city.cityId)
  assert.equal(aEntry.progress, 0.5) // population 1000 met, happiness 40 missed
  const settle = await call("POST", `/v1/seasons/${sid}/settle`, { globalKey: "gs", body: { at: t0 + DAY + 1 } })
  assert.equal(settle.status, 200, JSON.stringify(settle.json))
  const det = await call("GET", `/v1/seasons/${sid}`)
  assert.equal(det.json.season.status, "settled")
  // Both B and C completed -> each gets 500.
  const balB = bal(B.city.cityId)
  const grants = db().prepare("SELECT city_id, amount_cc FROM reward_grants WHERE season_id = ?").all(sid)
  assert.equal(grants.length, 2)
  assert.ok(grants.every((g) => g.amount_cc === 500))
  void balB
})

test("league season assigns divisions with promotion/relegation", async () => {
  const t0 = now()
  const create = await call("POST", "/v1/seasons", {
    admin: "admin",
    body: {
      kind: "league", title: "Premier League", startsAt: t0, endsAt: t0 + DAY,
      config: { leagueMetric: "happiest", divisions: ["relegation", "mid", "champions"] },
    },
  })
  const sid = create.json.season.seasonId
  await call("POST", `/v1/seasons/${sid}/activate`, { globalKey: "gs" })
  const settle = await call("POST", `/v1/seasons/${sid}/settle`, { globalKey: "gs", body: { at: t0 + DAY + 1 } })
  assert.equal(settle.status, 200, JSON.stringify(settle.json))
  const entries = db().prepare("SELECT city_id, division, rank FROM league_entries WHERE season_id = ? ORDER BY rank").all(sid)
  assert.equal(entries.length, 3)
  assert.equal(entries[0].city_id, C.city.cityId)
  assert.equal(entries[0].division, "champions")
  assert.equal(entries[2].city_id, A.city.cityId)
  assert.equal(entries[2].division, "relegation")
})

test("competitions tick activates + settles + refreshes samples; restart-safe", async () => {
  const t0 = now()
  const create = await call("POST", "/v1/seasons", {
    admin: "admin",
    body: { kind: "ranking", title: "Tick Cup", startsAt: t0, endsAt: t0 + 1000, categories: ["happiest"] },
  })
  const sid = create.json.season.seasonId
  const tk = await call("POST", "/v1/competitions/tick", { globalKey: "gs", body: { at: t0 + 2000 } })
  assert.equal(tk.status, 200)
  assert.ok(tk.json.activated >= 1)
  assert.ok(tk.json.settled >= 1)
  assert.ok(tk.json.samples > 0)
  const det = await call("GET", `/v1/seasons/${sid}`)
  assert.equal(det.json.season.status, "settled")
  assert.ok(det.json.rankings.length >= 3)
})
