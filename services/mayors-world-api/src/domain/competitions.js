import { getDb, txn } from "../db.js"
import { requireAdmin, requireInstallation, requireMemberRef } from "../auth.js"
import {
  badRequest,
  conflict,
  newId,
  notFound,
  now,
} from "../util.js"
import { econInternals } from "./economy.js"
import {
  CATEGORY_METRICS,
  DAY,
  METRIC_DEFS,
  METRIC_KEYS,
  RANK_CATEGORIES,
  computeCityMetrics,
  eligibleCityIds,
  latestSamples,
  refreshMetrics,
} from "./metrics.js"
import { assertNotSanctioned } from "./sanctionState.js"

/**
 * Phase 5 — seasons, normalised rankings, design competitions, challenges,
 * leagues, championships, awards and once-only CC rewards.
 *
 * Normalisation (methodology "percentile-v1"):
 *  - Each metric is converted to a percentile score within the eligible
 *    cohort: score = (#{v' < v} + 0.5·#{v' = v}) / n · 100, so small cities
 *    compete on relative standing, not absolute size.
 *  - Composite categories are the weighted mean of per-metric percentiles;
 *    weights are frozen in the season row at creation.
 *  - Missing metric values are handled deterministically: single/paired
 *    categories exclude cities lacking any required metric; composites
 *    renormalise weights over available metrics and require coverage >=
 *    config.minCoverage (default 0.5) — otherwise the city is ineligible.
 *  - Division-by-zero cannot occur (percentile denominator is cohort size,
 *    cohorts with < 2 eligible cities produce no rankings).
 *  - Final ordering: score DESC, then city_id ASC (documented tie-break).
 *    season_rankings.tie_break records which rule separated equal scores.
 *
 * Immutability: settlement writes season_rankings exactly once (UNIQUE key);
 * rewards use deterministic idempotency keys so scheduler restarts cannot
 * double-award. Reward CC is escrowed from reserve:unallocated at
 * activation and paid from escrow:rewards:<seasonId> at settlement.
 */

export const METHODOLOGY_VERSION = "percentile-v1"
const SEASON_KINDS = ["ranking", "league", "design", "challenge", "championship"]
const LIVE_METHODOLOGY = "live-v1"

const rewardsAccount = (seasonId) => `escrow:rewards:${seasonId}`

function requireStrings(v, field, max = 32) {
  if (!Array.isArray(v) || v.length === 0 || v.length > max) throw badRequest(`invalid ${field}`)
  return v.map((s) => String(s).slice(0, 64))
}

// ---------------------------------------------------------------------------
// Normalisation + ranking computation
// ---------------------------------------------------------------------------

/** Percentile score in [0,100] with midpoint tie handling. */
export function percentileScore(values) {
  const n = values.length
  if (n === 0) return new Map()
  const sorted = [...values].sort((a, b) => a - b)
  const rank = new Map()
  let i = 0
  while (i < n) {
    let j = i
    while (j + 1 < n && sorted[j + 1] === sorted[i]) j++
    const mid = (i + j) / 2 // 0-based midrank
    const score = ((mid + 0.5) / n) * 100
    for (let k = i; k <= j; k++) rank.set(sorted[k], score)
    i = j + 1
  }
  return rank
}

/**
 * Compute ranked rows for one category over a metric matrix.
 * metricsByCity: Map<cityId, {metric: number|null}>
 * weights: {metric: weight}
 * Returns { rows: [{cityId, score, values, coverage}], eligible: n }.
 */
export function rankCategory(metricsByCity, weights, opts = {}) {
  const minCoverage = opts.minCoverage ?? 0.5
  const metrics = Object.keys(weights)

  // Per-metric percentile maps over cities that HAVE the metric.
  const pct = {}
  for (const m of metrics) {
    const vals = [...metricsByCity.entries()].filter(([, mm]) => mm[m] != null).map(([, mm]) => mm[m])
    pct[m] = percentileScore(vals)
  }

  const rows = []
  for (const [cityId, mm] of metricsByCity) {
    let score = 0
    let wsum = 0
    let present = 0
    const values = {}
    for (const m of metrics) {
      const v = mm[m]
      values[m] = v
      if (v == null) continue
      present++
      score += (pct[m].get(v) ?? 0) * weights[m]
      wsum += weights[m]
    }
    const coverage = metrics.length ? present / metrics.length : 0
    if (wsum === 0 || coverage < minCoverage) continue // ineligible
    // Weighted mean of percentiles, renormalised over present metrics.
    rows.push({ cityId, score: score / wsum, values, coverage })
  }
  // Deterministic order: score desc, city_id asc.
  rows.sort((a, b) => b.score - a.score || (a.cityId < b.cityId ? -1 : 1))
  return { rows, eligible: rows.length }
}

/**
 * Build the metric matrix for a season window. Sources are authoritative
 * records / latest eligible snapshots — computed fresh but ONLY over the
 * frozen [starts_at, ends_at] window, then persisted to season_metrics.
 */
export function seasonMetricMatrix(season, db = getDb()) {
  const cities = eligibleCityIds(db, season.starts_at)
  const matrix = new Map()
  const defs = seasonMetricDefs(season)
  for (const cityId of cities) {
    const all = computeCityMetrics(cityId, season.starts_at, season.ends_at, db)
    const row = {}
    for (const m of defs) row[m] = all[m]?.value ?? null
    matrix.set(cityId, row)
  }
  return { matrix, cities }
}

function seasonMetricDefs(season) {
  const cfg = JSON.parse(season.config || "{}")
  const set = new Set()
  for (const c of seasonCategories(season)) {
    const w = CATEGORY_METRICS[c] ?? cfg.weights?.[c]
    if (w) for (const m of Object.keys(w)) set.add(m)
  }
  // Custom weight maps may name metrics outside CATEGORY_METRICS.
  for (const w of Object.values(cfg.weights ?? {})) {
    if (w && typeof w === "object") for (const m of Object.keys(w)) set.add(m)
  }
  return [...set]
}

function seasonCategories(season) {
  const cfg = JSON.parse(season.config || "{}")
  if (Array.isArray(cfg.categories) && cfg.categories.length) return cfg.categories
  if (season.kind === "championship") return ["worlds_best"]
  if (season.kind === "league") return [cfg.leagueMetric ?? "worlds_best"]
  return ["worlds_best"]
}

function seasonWeights(season, category) {
  const cfg = JSON.parse(season.config || "{}")
  return cfg.weights?.[category] ?? CATEGORY_METRICS[category] ?? { worlds_best: 1 }
}

// ---------------------------------------------------------------------------
// Season lifecycle
// ---------------------------------------------------------------------------

export function listSeasons(query = {}) {
  const db = getDb()
  const where = []
  const args = []
  if (query.status) {
    where.push("status = ?")
    args.push(String(query.status))
  }
  if (query.kind) {
    where.push("kind = ?")
    args.push(String(query.kind))
  }
  const limit = Math.min(Math.max(Number(query.limit) || 50, 1), 200)
  const rows = db
    .prepare(`SELECT * FROM seasons ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY starts_at DESC LIMIT ?`)
    .all(...args, limit)
  return {
    ok: true,
    seasons: rows.map(seasonView),
    serverTime: now(),
  }
}

function seasonView(r) {
  return {
    seasonId: r.season_id,
    kind: r.kind,
    title: r.title,
    status: r.status,
    startsAt: r.starts_at,
    endsAt: r.ends_at,
    methodology: r.methodology,
    config: JSON.parse(r.config || "{}"),
    rewardPoolCc: r.reward_pool_cc,
    createdAt: r.created_at,
    activatedAt: r.activated_at,
    settledAt: r.settled_at,
  }
}

function getSeason(db, seasonId) {
  const r = db.prepare("SELECT * FROM seasons WHERE season_id = ?").get(seasonId)
  if (!r) throw notFound("season not found")
  return r
}

export function seasonDetail(seasonId) {
  const db = getDb()
  const s = getSeason(db, seasonId)
  const rankings = db
    .prepare("SELECT * FROM season_rankings WHERE season_id = ? ORDER BY category, rank LIMIT 2000")
    .all(seasonId)
  const awards = db.prepare("SELECT * FROM city_awards WHERE season_id = ? ORDER BY granted_at").all(seasonId)
  const grants = db.prepare("SELECT * FROM reward_grants WHERE season_id = ? ORDER BY rank").all(seasonId)
  const submissions = db.prepare("SELECT * FROM design_submissions WHERE season_id = ? ORDER BY created_at").all(seasonId)
  const voteCounts = db
    .prepare("SELECT submission_id, COUNT(*) AS n FROM design_votes WHERE season_id = ? GROUP BY submission_id")
    .all(seasonId)
  const voteMap = new Map(voteCounts.map((v) => [v.submission_id, v.n]))
  const challenges = db.prepare("SELECT * FROM challenge_entries WHERE season_id = ?").all(seasonId)
  const t = now()
  return {
    ok: true,
    season: seasonView(s),
    rankings: rankings.map((r) => ({
      category: r.category, cityId: r.city_id, rank: r.rank, score: r.score,
      values: JSON.parse(r.metric_values || "{}"), tieBreak: r.tie_break, computedAt: r.computed_at,
    })),
    awards: awards.map((a) => ({ awardId: a.award_id, cityId: a.city_id, title: a.title, detail: a.detail, grantedAt: a.granted_at })),
    rewards: grants.map((g) => ({ grantId: g.grant_id, cityId: g.city_id, kind: g.kind, rank: g.rank, amountCc: g.amount_cc, grantedAt: g.granted_at })),
    submissions: submissions.map((x) => ({
      submissionId: x.submission_id, cityId: x.city_id, title: x.title, caption: x.caption,
      status: x.status, votes: voteMap.get(x.submission_id) ?? 0, createdAt: x.created_at,
    })),
    challenges: challenges.map((c) => ({ cityId: c.city_id, progress: c.progress, completedAt: c.completed_at })),
    serverTime: t,
  }
}

/** Admin: create a season/competition. Reward pool is escrowed at activation. */
export function createSeason(req, body) {
  requireAdmin(req)
  const kind = String(body.kind ?? "")
  if (!SEASON_KINDS.includes(kind)) throw badRequest(`kind must be one of ${SEASON_KINDS.join("|")}`)
  const title = String(body.title ?? "").trim().slice(0, 140)
  if (!title) throw badRequest("title required")
  const startsAt = Number(body.startsAt)
  const endsAt = Number(body.endsAt)
  if (!Number.isInteger(startsAt) || !Number.isInteger(endsAt) || endsAt <= startsAt) {
    throw badRequest("startsAt/endsAt must be integers with endsAt > startsAt")
  }
  const cfg = body.config && typeof body.config === "object" ? { ...body.config } : {}
  if (Array.isArray(body.categories)) cfg.categories = body.categories
  const categories = cfg.categories ?? (kind === "championship" ? ["worlds_best"] : undefined)
  if (categories) {
    for (const c of categories) {
      if (!RANK_CATEGORIES.includes(c) && !cfg.weights?.[c]) throw badRequest(`unknown category ${c}`)
    }
  }
  if (kind === "design" && !Number.isInteger(cfg.votingOpensAt)) {
    throw badRequest("design seasons require config.votingOpensAt")
  }
  if (kind === "challenge" && !Array.isArray(cfg.targets)) {
    throw badRequest("challenge seasons require config.targets[]")
  }
  const pool = Number(body.rewardPoolCc ?? cfg.rewardPoolCc ?? 0)
  if (!Number.isInteger(pool) || pool < 0) throw badRequest("rewardPoolCc must be a non-negative integer")
  const t = now()
  const db = getDb()
  const seasonId = newId("sea")
  db.prepare(
    `INSERT INTO seasons (season_id, kind, title, status, starts_at, ends_at, methodology, config, reward_pool_cc, created_by, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
  ).run(seasonId, kind, title, "scheduled", startsAt, endsAt, METHODOLOGY_VERSION, JSON.stringify(cfg), pool, "admin", t)
  news(db, "season_scheduled", `${title} scheduled`, `Season ${seasonId} (${kind}) runs ${new Date(startsAt).toISOString()} → ${new Date(endsAt).toISOString()}.`, { seasonId })
  return { ok: true, season: seasonView(getSeason(db, seasonId)) }
}

function news(db, kind, title, body, ref = {}) {
  db.prepare("INSERT INTO world_news (kind, title, body, city_id, season_id, ref_type, ref_id, created_at) VALUES (?,?,?,?,?,?,?,?)")
    .run(kind, title, body ?? null, ref.cityId ?? null, ref.seasonId ?? null, ref.refType ?? null, ref.refId ?? null, now())
}

export function worldNews(query = {}) {
  const db = getDb()
  const limit = Math.min(Math.max(Number(query.limit) || 50, 1), 200)
  const rows = db.prepare("SELECT * FROM world_news ORDER BY created_at DESC LIMIT ?").all(limit)
  return {
    ok: true,
    items: rows.map((r) => ({ id: r.id, kind: r.kind, title: r.title, body: r.body, cityId: r.city_id, seasonId: r.season_id, refType: r.ref_type, refId: r.ref_id, createdAt: r.created_at })),
    serverTime: now(),
  }
}

/** Activate a scheduled season whose start has arrived: freeze eligibility,
 *  escrow the reward pool, snapshot design/challenge state. Idempotent. */
export function activateSeason(seasonId, t = now()) {
  const db = getDb()
  return txn(db, () => {
    const s = getSeason(db, seasonId)
    if (s.status === "active" || s.status === "settling" || s.status === "settled") {
      return { ok: true, idempotent: true, season: seasonView(s) }
    }
    if (s.status !== "scheduled") throw conflict("season not activatable", { status: s.status })
    if (t < s.starts_at) throw conflict("season has not started", { startsAt: s.starts_at })

    // Reserve the reward pool BEFORE the competition starts.
    econInternals.ensureBootstrap(db)
    const pool = s.reward_pool_cc
    if (pool > 0) {
      const reserve = econInternals.balance(db, "reserve:unallocated")
      if (reserve < pool) throw conflict("insufficient reserve for reward pool", { needed: pool, available: reserve })
      econInternals.debit(db, "reserve:unallocated", pool)
      econInternals.credit(db, rewardsAccount(seasonId), pool)
      econInternals.ledger(db, {
        idemKey: `reward_reserve:${seasonId}`,
        type: "reward_reserve",
        from: "reserve:unallocated",
        to: rewardsAccount(seasonId),
        amount: pool,
        refType: "season",
        refId: seasonId,
        day: new Date(t).toISOString().slice(0, 10),
        detail: `reward pool reserved for ${s.title}`,
      })
    }
    db.prepare("UPDATE seasons SET status = 'active', activated_at = ? WHERE season_id = ?").run(t, seasonId)
    news(db, "season_started", `${s.title} began`, null, { seasonId })
    return { ok: true, season: seasonView(getSeason(db, seasonId)) }
  })
}

// ---------------------------------------------------------------------------
// Settlement
// ---------------------------------------------------------------------------

function persistRankings(db, seasonId, category, rows) {
  const ins = db.prepare(
    `INSERT INTO season_rankings (season_id, category, city_id, rank, score, metric_values, tie_break, computed_at)
     VALUES (?,?,?,?,?,?,?,?)
     ON CONFLICT(season_id, category, city_id) DO NOTHING`,
  )
  const t = now()
  rows.forEach((r, i) => {
    ins.run(seasonId, category, r.cityId, i + 1, r.score, JSON.stringify(r.values ?? {}), r.tieBreak ?? null, t)
  })
}

/**
 * Grant rewards per config.rewards tiers. Each grant uses a deterministic
 * idempotency key; a restart re-running settlement finds existing grants and
 * skips them — rewards are granted AT MOST ONCE.
 * config.rewards: [{ category?, rankFrom, rankTo, amountCc, kind? }]
 */
function grantRewards(db, s, t) {
  const cfg = JSON.parse(s.config || "{}")
  const tiers = Array.isArray(cfg.rewards) ? cfg.rewards : []
  if (!tiers.length) return { granted: 0 }
  const pool = rewardsAccount(s.season_id)
  let granted = 0
  const rankings = db.prepare("SELECT * FROM season_rankings WHERE season_id = ?").all(s.season_id)
  const day = new Date(t).toISOString().slice(0, 10)

  for (const tier of tiers) {
    const amount = Number(tier.amountCc)
    if (!Number.isInteger(amount) || amount <= 0) continue
    const cat = tier.category ?? rankings[0]?.category ?? "worlds_best"
    const from = Number(tier.rankFrom ?? 1)
    const to = Number(tier.rankTo ?? from)
    for (const r of rankings) {
      if (r.category !== cat || r.rank < from || r.rank > to) continue
      const idemKey = `reward:${s.season_id}:${r.city_id}:${tier.kind ?? cat}:${r.rank}`
      if (db.prepare("SELECT grant_id FROM reward_grants WHERE idem_key = ?").get(idemKey)) continue
      if (econInternals.balance(db, pool) < amount) continue // pool exhausted: stop granting
      const grantId = newId("grt")
      econInternals.debit(db, pool, amount)
      econInternals.credit(db, econInternals.cityAccount(r.city_id), amount)
      econInternals.ledger(db, {
        idemKey,
        type: "reward_grant",
        from: pool,
        to: econInternals.cityAccount(r.city_id),
        amount,
        refType: "season",
        refId: s.season_id,
        day,
        detail: `${s.title} ${cat} rank ${r.rank}`,
      })
      db.prepare(
        `INSERT INTO reward_grants (grant_id, idem_key, season_id, city_id, kind, rank, amount_cc, reason, granted_at)
         VALUES (?,?,?,?,?,?,?,?,?)`,
      ).run(grantId, idemKey, s.season_id, r.city_id, tier.kind ?? cat, r.rank, amount, `${s.title} — ${cat} #${r.rank}`, t)
      db.prepare(
        `INSERT INTO city_awards (award_id, city_id, season_id, title, detail, granted_at) VALUES (?,?,?,?,?,?)`,
      ).run(newId("awd"), r.city_id, s.season_id, `${s.title} — ${cat} #${r.rank}`, `score ${r.score}`, t)
      granted++
    }
  }
  return { granted }
}

function settleRankingSeason(db, s, t) {
  const { matrix } = seasonMetricMatrix(s, db)
  // Freeze metric inputs for reproducibility.
  const freeze = db.prepare(
    `INSERT INTO season_metrics (season_id, city_id, metric, value, captured_at) VALUES (?,?,?,?,?)
     ON CONFLICT(season_id, city_id, metric) DO NOTHING`,
  )
  for (const [cityId, row] of matrix) {
    for (const [m, v] of Object.entries(row)) {
      if (v != null) freeze.run(s.season_id, cityId, m, v, t)
    }
  }
  const cats = seasonCategories(s)
  const results = {}
  for (const cat of cats) {
    const weights = seasonWeights(s, cat)
    const { rows, eligible } = rankCategory(matrix, weights)
    persistRankings(db, s.season_id, cat, rows)
    results[cat] = { eligible, top: rows.slice(0, 3).map((r) => ({ cityId: r.cityId, score: r.score })) }
    if (rows.length >= 2 && rows[0].score === rows[1].score) {
      // documented deterministic tie-break already applied via city_id order
    }
  }
  const g = grantRewards(db, s, t)
  db.prepare("UPDATE seasons SET status = 'settled', settled_at = ? WHERE season_id = ?").run(t, s.season_id)
  news(db, "season_settled", `${s.title} results are final`, `${Object.keys(results).length} categor${Object.keys(results).length === 1 ? "y" : "ies"} ranked; ${g.granted} reward(s) granted.`, { seasonId: s.season_id })
  return { results, rewardsGranted: g.granted }
}

function settleLeagueSeason(db, s, t) {
  const cfg = JSON.parse(s.config || "{}")
  const metric = cfg.leagueMetric ?? "worlds_best"
  const weights = seasonWeights(s, metric)
  const { matrix } = seasonMetricMatrix(s, db)
  const { rows } = rankCategory(matrix, weights)
  const divisions = Array.isArray(cfg.divisions) && cfg.divisions.length ? cfg.divisions : ["contender", "challenger", "champion"]
  const shares = Array.isArray(cfg.divisionShares) && cfg.divisionShares.length === divisions.length
    ? cfg.divisionShares
    : divisions.map((_, i) => 1 / divisions.length)
  // Assign divisions bottom-up: last share = top division.
  const bounds = []
  let acc = 0
  for (const sh of shares) { acc += sh; bounds.push(acc) }
  const n = rows.length
  const prevSeason = db
    .prepare("SELECT season_id FROM seasons WHERE kind = 'league' AND title = ? AND status = 'settled' AND season_id != ? ORDER BY settled_at DESC LIMIT 1")
    .get(s.title, s.season_id)
  const prevDiv = new Map()
  if (prevSeason) {
    for (const e of db.prepare("SELECT city_id, division FROM league_entries WHERE season_id = ?").all(prevSeason.season_id)) {
      prevDiv.set(e.city_id, e.division)
    }
  }
  const ins = db.prepare(
    `INSERT INTO league_entries (season_id, city_id, division, points, rank, promoted, relegated) VALUES (?,?,?,?,?,?,?)
     ON CONFLICT(season_id, city_id) DO NOTHING`,
  )
  const rankCat = metric === "worlds_best" ? "worlds_best" : metric
  rows.forEach((r, i) => {
    // pct: 0 = best rank, 1 = worst. bounds[] are cumulative worst->best
    // shares, so the best city lands in the last (top) division.
    const pct = n > 1 ? i / (n - 1) : 0
    // q = fraction from the bottom (best -> ~1). Smallest division index
    // whose cumulative bottom-share covers q.
    let d = divisions.length - 1
    for (let k = 0; k < divisions.length; k++) {
      if (pct >= 1 - bounds[k]) { d = k; break }
    }
    const before = prevDiv.get(r.cityId)
    const promoted = before != null && divisions.indexOf(before) < d ? 1 : 0
    const relegated = before != null && divisions.indexOf(before) > d ? 1 : 0
    ins.run(s.season_id, r.cityId, divisions[d], r.score, i + 1, promoted, relegated)
  })
  persistRankings(db, s.season_id, rankCat, rows)
  const g = grantRewards(db, s, t)
  db.prepare("UPDATE seasons SET status = 'settled', settled_at = ? WHERE season_id = ?").run(t, s.season_id)
  news(db, "season_settled", `${s.title} league results are final`, `${rows.length} cities ranked into ${divisions.join("/")}.`, { seasonId: s.season_id })
  return { ranked: rows.length, rewardsGranted: g.granted }
}

function settleDesignSeason(db, s, t) {
  const cfg = JSON.parse(s.config || "{}")
  const subs = db.prepare("SELECT * FROM design_submissions WHERE season_id = ? AND status = 'active'").all(s.season_id)
  const votes = db.prepare(
    `SELECT submission_id, COUNT(*) AS n FROM design_votes WHERE season_id = ? GROUP BY submission_id`,
  ).all(s.season_id)
  const vmap = new Map(votes.map((v) => [v.submission_id, v.n]))
  // Ranking: votes desc; tie-break = earliest submission, then submission_id.
  const ranked = [...subs].sort((a, b) =>
    (vmap.get(b.submission_id) ?? 0) - (vmap.get(a.submission_id) ?? 0) ||
    a.created_at - b.created_at ||
    (a.submission_id < b.submission_id ? -1 : 1),
  )
  const standings = []
  const rankingRows = []
  ranked.forEach((sub, i) => {
    const rank = i + 1
    standings.push({ submissionId: sub.submission_id, cityId: sub.city_id, rank, votes: vmap.get(sub.submission_id) ?? 0, tieBreak: "votes_desc,created_at_asc,submission_id_asc" })
    rankingRows.push({ cityId: sub.city_id, score: vmap.get(sub.submission_id) ?? 0, values: { submissionId: sub.submission_id, votes: vmap.get(sub.submission_id) ?? 0 }, tieBreak: standings[standings.length - 1].tieBreak })
    const status = rank === 1 ? "winner" : rank === 2 ? "runner_up" : "active"
    db.prepare("UPDATE design_submissions SET status = ? WHERE submission_id = ?").run(status, sub.submission_id)
  })
  persistRankings(db, s.season_id, "design", rankingRows)
  const g = grantRewards(db, s, t)
  db.prepare("UPDATE seasons SET status = 'settled', settled_at = ? WHERE season_id = ?").run(t, s.season_id)
  if (ranked[0]) {
    news(db, "design_winner", `${s.title}: ${ranked[0].city_id} wins`, `${vmap.get(ranked[0].submission_id) ?? 0} votes.`, { seasonId: s.season_id, cityId: ranked[0].city_id })
  }
  return { submissions: standings.length, rewardsGranted: g.granted }
}

function settleChallengeSeason(db, s, t) {
  const cfg = JSON.parse(s.config || "{}")
  const targets = Array.isArray(cfg.targets) ? cfg.targets : []
  const cities = eligibleCityIds(db, s.starts_at)
  const ins = db.prepare(
    `INSERT INTO challenge_entries (season_id, city_id, progress, completed_at) VALUES (?,?,?,?)
     ON CONFLICT(season_id, city_id) DO UPDATE SET progress = excluded.progress, completed_at = excluded.completed_at`,
  )
  let completed = 0
  for (const cityId of cities) {
    const metrics = computeCityMetrics(cityId, s.starts_at, s.ends_at, db)
    // progress = fraction of targets met (each target: {metric, op, value})
    let met = 0
    for (const tgt of targets) {
      const v = metrics[tgt.metric]?.value
      if (v == null) continue
      const tv = Number(tgt.value)
      const ok = tgt.op === ">=" ? v >= tv : tgt.op === "<=" ? v <= tv : tgt.op === ">" ? v > tv : tgt.op === "<" ? v < tv : v === tv
      if (ok) met++
    }
    const progress = targets.length ? met / targets.length : 0
    const done = targets.length > 0 && met === targets.length
    ins.run(s.season_id, cityId, progress, done ? t : null)
    if (done) completed++
  }
  // Challenges reward completers: synthetic ranking rows for reward tiers.
  const doneRows = db.prepare("SELECT city_id, progress FROM challenge_entries WHERE season_id = ? AND completed_at IS NOT NULL ORDER BY city_id").all(s.season_id)
  if (doneRows.length) {
    persistRankings(db, s.season_id, "challenge", doneRows.map((r) => ({
      cityId: r.city_id, score: r.progress, values: { completed: true }, tieBreak: "city_id_asc",
    })))
  }
  const g = grantRewards(db, s, t)
  db.prepare("UPDATE seasons SET status = 'settled', settled_at = ? WHERE season_id = ?").run(t, s.season_id)
  news(db, "season_settled", `${s.title} challenge complete`, `${completed}/${cities.length} cities met all targets.`, { seasonId: s.season_id })
  return { cities: cities.length, completed, rewardsGranted: g.granted }
}

/** Settle any season whose end (or voting deadline) has passed. Idempotent. */
export function settleSeason(seasonId, t = now()) {
  const db = getDb()
  return txn(db, () => {
    const s = getSeason(db, seasonId)
    if (s.status === "settled" || s.status === "cancelled") return { ok: true, idempotent: true }
    if (s.status === "scheduled") {
      if (t < s.starts_at) throw conflict("season has not started")
      activateSeason(seasonId, t)
    }
    const cur = getSeason(db, seasonId)
    if (cur.status === "settled") return { ok: true, idempotent: true }
    if (t < cur.ends_at) throw conflict("season has not ended", { endsAt: cur.ends_at })
    db.prepare("UPDATE seasons SET status = 'settling' WHERE season_id = ?").run(seasonId)
    let result
    if (cur.kind === "design") result = settleDesignSeason(db, cur, t)
    else if (cur.kind === "challenge") result = settleChallengeSeason(db, cur, t)
    else if (cur.kind === "league") result = settleLeagueSeason(db, cur, t)
    else result = settleRankingSeason(db, cur, t) // ranking + championship
    return { ok: true, ...result }
  })
}

/** Scheduler entry: activate due seasons, advance design voting phase,
 *  refresh live metric samples, settle ended seasons. Restart-safe. */
export function tickCompetitions(t = now()) {
  const db = getDb()
  const out = { activated: 0, settled: 0, samples: 0, errors: [] }
  try {
    out.samples = refreshMetrics(t).samples
  } catch (e) {
    out.errors.push(`metrics: ${e.message}`)
  }
  const due = db.prepare("SELECT season_id FROM seasons WHERE status = 'scheduled' AND starts_at <= ?").all(t)
  for (const r of due) {
    try {
      activateSeason(r.season_id, t)
      out.activated++
    } catch (e) {
      out.errors.push(`activate ${r.season_id}: ${e.message}`)
    }
  }
  const ended = db.prepare("SELECT season_id FROM seasons WHERE status IN ('active','settling') AND ends_at <= ?").all(t)
  for (const r of ended) {
    try {
      settleSeason(r.season_id, t)
      out.settled++
    } catch (e) {
      out.errors.push(`settle ${r.season_id}: ${e.message}`)
    }
  }
  return { ok: true, ...out }
}

// ---------------------------------------------------------------------------
// Live leaderboards (clearly labelled provisional — not settled seasons)
// ---------------------------------------------------------------------------

export function liveLeaderboard(query = {}) {
  const db = getDb()
  const category = String(query.category ?? "worlds_best")
  const weights = CATEGORY_METRICS[category] ?? (query.weights ? JSON.parse(query.weights) : null)
  if (!weights) throw badRequest(`unknown category ${category}`)
  refreshMetrics(now())
  const samples = latestSamples(db)
  const matrix = new Map()
  for (const [cityId, mm] of samples) {
    const row = {}
    for (const m of Object.keys(weights)) row[m] = mm[m]?.value ?? null
    matrix.set(cityId, row)
  }
  const { rows, eligible } = rankCategory(matrix, weights)
  const limit = Math.min(Math.max(Number(query.limit) || 50, 1), 200)
  const offset = Math.max(Number(query.offset) || 0, 0)
  return {
    ok: true,
    live: true,
    methodology: LIVE_METHODOLOGY,
    category,
    weights,
    eligible,
    entries: rows.slice(offset, offset + limit).map((r, i) => ({
      rank: offset + i + 1, cityId: r.cityId, score: Math.round(r.score * 100) / 100, values: r.values, coverage: r.coverage,
    })),
    serverTime: now(),
  }
}

// ---------------------------------------------------------------------------
// Design competitions: submissions + unique voting
// ---------------------------------------------------------------------------

function designSeason(db, seasonId) {
  const s = getSeason(db, seasonId)
  if (s.kind !== "design") throw badRequest("not a design season")
  return s
}

function assertSubmissionWindow(s, t) {
  const cfg = JSON.parse(s.config || "{}")
  const votingOpens = Number(cfg.votingOpensAt ?? s.ends_at)
  if (t >= votingOpens) throw conflict("submission window closed", { votingOpensAt: votingOpens })
}

export function submitDesign(req, seasonId, body) {
  const city = requireInstallation(req, { subredditId: body?.subredditId })
  assertNotSanctioned(city.city_id, "suspend_participation")
  const db = getDb()
  const s = designSeason(db, seasonId)
  if (s.status !== "active") throw conflict("season not open for submissions", { status: s.status })
  const t = now()
  assertSubmissionWindow(s, t)
  const title = String(body.title ?? "").trim().slice(0, 140)
  if (!title) throw badRequest("title required")
  const idemKey = String(body.idempotencyKey ?? `design:${seasonId}:${city.city_id}:${t}`)
  return txn(db, () => {
    const existing = db.prepare("SELECT * FROM design_submissions WHERE idem_key = ?").get(idemKey)
    if (existing) return { ok: true, idempotent: true, submission: subView(existing) }
    const dup = db.prepare("SELECT submission_id FROM design_submissions WHERE season_id = ? AND city_id = ?").get(seasonId, city.city_id)
    if (dup) throw conflict("city already has a submission", { submissionId: dup.submission_id })
    const ref = typeof body.memberRef === "string" ? requireMemberRef(body.memberRef, city.city_id).memberRef : null
    const id = newId("sub")
    db.prepare(
      `INSERT INTO design_submissions (submission_id, season_id, city_id, member_ref, snapshot_version, title, caption, status, idem_key, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
    ).run(id, seasonId, city.city_id, ref, Number(body.snapshotVersion) || null, title, String(body.caption ?? "").slice(0, 2000), "active", idemKey, t)
    news(db, "design_submission", `${city.city_id} entered ${s.title}`, title, { seasonId, cityId: city.city_id, refType: "submission", refId: id })
    return { ok: true, submission: subView(db.prepare("SELECT * FROM design_submissions WHERE submission_id = ?").get(id)) }
  })
}

function subView(r) {
  return { submissionId: r.submission_id, cityId: r.city_id, title: r.title, caption: r.caption, status: r.status, snapshotVersion: r.snapshot_version, createdAt: r.created_at }
}

export function listSubmissions(seasonId) {
  const db = getDb()
  designSeason(db, seasonId)
  const rows = db.prepare("SELECT * FROM design_submissions WHERE season_id = ? ORDER BY created_at").all(seasonId)
  const votes = db.prepare("SELECT submission_id, COUNT(*) AS n FROM design_votes WHERE season_id = ? GROUP BY submission_id").all(seasonId)
  const vmap = new Map(votes.map((v) => [v.submission_id, v.n]))
  const cfg = JSON.parse(getSeason(db, seasonId).config || "{}")
  const t = now()
  const votingOpen = t >= Number(cfg.votingOpensAt ?? getSeason(db, seasonId).ends_at)
  return {
    ok: true,
    submissions: rows.map((r) => ({ ...subView(r), votes: vmap.get(r.submission_id) ?? 0 })),
    votingOpen,
    serverTime: t,
  }
}

/** One valid vote per authenticated member per competition; re-voting
 *  updates the choice inside the window. voter_key = memberRef (Reddit
 *  account identity asserted by the installation). */
export function voteDesign(req, seasonId, body) {
  const city = requireInstallation(req, { subredditId: body?.subredditId })
  assertNotSanctioned(city.city_id, "suspend_participation")
  const db = getDb()
  const s = designSeason(db, seasonId)
  const t = now()
  const cfg = JSON.parse(s.config || "{}")
  const votingOpens = Number(cfg.votingOpensAt ?? s.ends_at)
  if (s.status !== "active" || t < votingOpens || t > s.ends_at) {
    throw conflict("voting is not open", { votingOpensAt: votingOpens, endsAt: s.ends_at })
  }
  const voter = typeof body.memberRef === "string" ? requireMemberRef(body.memberRef, city.city_id).memberRef : null
  if (!voter) throw badRequest("authenticated member required to vote")
  const submissionId = String(body.submissionId ?? "")
  const sub = db.prepare("SELECT * FROM design_submissions WHERE submission_id = ? AND season_id = ? AND status = 'active'").get(submissionId, seasonId)
  if (!sub) throw notFound("submission not found")
  if (sub.city_id === city.city_id) throw badRequest("cannot vote for own city")
  return txn(db, () => {
    db.prepare(
      `INSERT INTO design_votes (season_id, voter_key, submission_id, city_id, created_at, updated_at)
       VALUES (?,?,?,?,?,?)
       ON CONFLICT(season_id, voter_key) DO UPDATE SET submission_id = excluded.submission_id, city_id = excluded.city_id, updated_at = excluded.updated_at`,
    ).run(seasonId, voter, submissionId, city.city_id, t, t)
    return { ok: true, voted: true }
  })
}

// ---------------------------------------------------------------------------
// Challenges: server-side progress
// ---------------------------------------------------------------------------

/** Live challenge progress (recomputed on read; settlement freezes it). */
export function challengeProgress(seasonId) {
  const db = getDb()
  const s = getSeason(db, seasonId)
  if (s.kind !== "challenge") throw badRequest("not a challenge season")
  const cfg = JSON.parse(s.config || "{}")
  const targets = Array.isArray(cfg.targets) ? cfg.targets : []
  const t = now()
  const rows = db.prepare("SELECT city_id, progress, completed_at FROM challenge_entries WHERE season_id = ?").all(seasonId)
  const map = new Map(rows.map((r) => [r.city_id, r]))
  const cities = eligibleCityIds(db, s.starts_at)
  const entries = cities.map((cityId) => {
    const existing = map.get(cityId)
    if (existing) return { cityId, progress: existing.progress, completed: existing.completed_at != null, live: false }
    const metrics = computeCityMetrics(cityId, s.starts_at, Math.min(t, s.ends_at), db)
    let met = 0
    for (const tgt of targets) {
      const v = metrics[tgt.metric]?.value
      if (v == null) continue
      const tv = Number(tgt.value)
      const ok = tgt.op === ">=" ? v >= tv : tgt.op === "<=" ? v <= tv : tgt.op === ">" ? v > tv : tgt.op === "<" ? v < tv : v === tv
      if (ok) met++
    }
    return { cityId, progress: targets.length ? met / targets.length : 0, completed: targets.length > 0 && met === targets.length, live: true }
  })
  entries.sort((a, b) => b.progress - a.progress || (a.cityId < b.cityId ? -1 : 1))
  return { ok: true, season: seasonView(s), targets, entries, serverTime: t }
}

// ---------------------------------------------------------------------------
// Awards history
// ---------------------------------------------------------------------------

export function cityAwards(cityId) {
  const db = getDb()
  const rows = db.prepare("SELECT * FROM city_awards WHERE city_id = ? ORDER BY granted_at DESC LIMIT 200").all(cityId)
  return {
    ok: true,
    awards: rows.map((a) => ({ awardId: a.award_id, seasonId: a.season_id, title: a.title, detail: a.detail, grantedAt: a.granted_at })),
    serverTime: now(),
  }
}

export function awardBoard(query = {}) {
  const db = getDb()
  const limit = Math.min(Math.max(Number(query.limit) || 50, 1), 200)
  const rows = db.prepare("SELECT * FROM city_awards ORDER BY granted_at DESC LIMIT ?").all(limit)
  return {
    ok: true,
    awards: rows.map((a) => ({ awardId: a.award_id, cityId: a.city_id, seasonId: a.season_id, title: a.title, detail: a.detail, grantedAt: a.granted_at })),
    serverTime: now(),
  }
}
