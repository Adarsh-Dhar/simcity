import { getDb } from "../db.js"
import { now } from "../util.js"

/**
 * Phase 5 — verified global metrics.
 *
 * Every metric is computed SERVER-SIDE from trusted sources only:
 *  - 'snapshot'        : fields inside the authenticated, versioned city
 *                        snapshot (published via install-key credential).
 *  - 'snapshot_history': derived from the immutable `snapshots` version
 *                        history (e.g. population growth over a window).
 *  - 'trades'          : `trades` rows (Phase 2 authoritative records).
 *  - 'deliveries'      : `deliveries` rows acked in the window.
 *  - 'routes'          : `routes` rows (Phase 3).
 *  - 'treaties'        : `treaties` rows (Phase 4).
 *  - 'projects'        : `ip_projects` rows (Phase 4).
 *  - 'reputation'      : `city_reputation` audited score (Phase 4).
 *
 * No browser-submitted score is ever accepted. A metric whose source data is
 * absent returns NULL (UNAVAILABLE) — rankings flag it rather than invent a
 * proxy. `freshMs` bounds how old the underlying source may be for a city to
 * stay eligible in live leaderboards.
 */

export const DAY = 24 * 60 * 60 * 1000

export const METRIC_DEFS = {
  // --- snapshot-sourced (city-published, authenticated channel) ---
  level: {
    source: "snapshot", unit: "level", freshMs: 7 * DAY,
    normalisation: "percentile",
    doc: "City level from the latest published snapshot.",
  },
  population: {
    source: "snapshot", unit: "citizens", freshMs: 7 * DAY,
    normalisation: "percentile",
    doc: "City population from the latest published snapshot.",
  },
  happiness: {
    source: "snapshot", unit: "index_0_100", freshMs: 7 * DAY, optional: true,
    normalisation: "percentile",
    doc: "Happiness index (0-100) from the snapshot; UNAVAILABLE when the installation does not publish it.",
  },
  population_growth_pct: {
    source: "snapshot_history", unit: "percent", freshMs: 7 * DAY, windowMs: 7 * DAY,
    normalisation: "percentile",
    doc: "Population growth % between the newest snapshot and the newest snapshot at least `windowMs` older. Requires two snapshots spanning the window.",
  },
  // --- Phase 2 records ---
  trade_volume_cc: {
    source: "trades", unit: "cc", freshMs: 7 * DAY, windowMs: 7 * DAY,
    normalisation: "percentile",
    doc: "Sum of trade totals (buyer+seller each credited for participation) settled in the window.",
  },
  trade_count: {
    source: "trades", unit: "trades", freshMs: 7 * DAY, windowMs: 7 * DAY,
    normalisation: "percentile",
    doc: "Number of settled trades the city participated in during the window.",
  },
  deliveries_completed: {
    source: "deliveries", unit: "deliveries", freshMs: 7 * DAY, windowMs: 7 * DAY,
    normalisation: "percentile",
    doc: "Deliveries acked (state='delivered') for the city in the window.",
  },
  // --- Phase 3 records ---
  routes_active: {
    source: "routes", unit: "routes", freshMs: null,
    normalisation: "percentile",
    doc: "Count of routes in status 'active' that have the city as an endpoint.",
  },
  // --- Phase 4 records ---
  treaties_active: {
    source: "treaties", unit: "treaties", freshMs: null,
    normalisation: "percentile",
    doc: "Count of treaties in status 'active' involving the city.",
  },
  projects_completed: {
    source: "projects", unit: "projects", freshMs: 30 * DAY, windowMs: 30 * DAY,
    normalisation: "percentile",
    doc: "International projects completed in the window that listed the city as participant/proposer.",
  },
  reputation_score: {
    source: "reputation", unit: "points", freshMs: null,
    normalisation: "percentile",
    doc: "Audited reputation aggregate (verified events only; can be negative).",
  },
}

export const METRIC_KEYS = Object.keys(METRIC_DEFS)

/** Ranking categories exposed by the API. */
export const RANK_CATEGORIES = [
  "fastest_growing",
  "economic_powerhouse",
  "industrial_giant",
  "trade_champion",
  "greenest",
  "happiest",
  "infrastructure_champion",
  "best_designed",
  "worlds_best",
]

// Category -> ordered metric weights for composite categories.
// Single-metric categories map to one entry.
export const CATEGORY_METRICS = {
  fastest_growing: { population_growth_pct: 1 },
  economic_powerhouse: { trade_volume_cc: 0.6, trade_count: 0.4 },
  industrial_giant: { level: 0.5, population: 0.5 },
  trade_champion: { trade_volume_cc: 0.7, deliveries_completed: 0.3 },
  greenest: { happiness: 1 }, // documented proxy: no defensible green metric exists yet
  happiest: { happiness: 1 },
  infrastructure_champion: { routes_active: 0.6, level: 0.4 },
  best_designed: { reputation_score: 1 }, // design votes handled by design seasons
  worlds_best: {
    population_growth_pct: 0.15,
    trade_volume_cc: 0.2,
    trade_count: 0.1,
    deliveries_completed: 0.1,
    routes_active: 0.1,
    treaties_active: 0.05,
    projects_completed: 0.1,
    reputation_score: 0.1,
    happiness: 0.05,
    level: 0.05,
  },
}

// ---------------------------------------------------------------------------
// Per-city metric computation (window-bounded, deterministic)
// ---------------------------------------------------------------------------

function num(v) {
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

/** Latest snapshot payload published at or before `t` for a city. */
function snapshotAt(db, cityId, t) {
  const row = db
    .prepare("SELECT payload, published_at, version FROM snapshots WHERE city_id = ? AND published_at <= ? ORDER BY published_at DESC, version DESC LIMIT 1")
    .get(cityId, t)
  return row ? { payload: JSON.parse(row.payload), publishedAt: row.published_at, version: row.version } : null
}

/** Population at-or-before `t` using snapshot history. */
function populationAt(db, cityId, t) {
  const snap = snapshotAt(db, cityId, t)
  if (!snap) return null
  const p = num(snap.payload.population)
  return p === null ? null : p
}

/**
 * Compute every defined metric for one city over the window [start, end].
 * Returns { metric: { value, inputs } } — value NULL means UNAVAILABLE.
 */
export function computeCityMetrics(cityId, start, end, db = getDb()) {
  const t = end
  const out = {}
  const latest = snapshotAt(db, cityId, t)

  // Snapshot point-in-time metrics use the newest snapshot <= end.
  const snapVal = (key) => {
    if (!latest) return null
    if (key === "population") return num(latest.payload.population)
    if (key === "level") return num(latest.payload.level)
    if (key === "happiness") return num(latest.payload.happiness)
    return null
  }

  out.level = { value: snapVal("level"), inputs: { snapshotAt: latest?.publishedAt ?? null } }
  out.population = { value: snapVal("population"), inputs: { snapshotAt: latest?.publishedAt ?? null } }
  out.happiness = { value: snapVal("happiness"), inputs: { snapshotAt: latest?.publishedAt ?? null } }

  // Growth: newest snapshot <= end vs newest snapshot <= end - windowMs.
  const windowMs = METRIC_DEFS.population_growth_pct.windowMs
  const basePop = populationAt(db, cityId, end - windowMs)
  const curPop = num(latest?.payload.population)
  out.population_growth_pct = {
    value: basePop !== null && curPop !== null && basePop > 0 ? ((curPop - basePop) / basePop) * 100 : null,
    inputs: { basePopulation: basePop, currentPopulation: curPop, windowMs },
  }

  // Phase 2: trades the city participated in (either side) inside window.
  const tradeRow = db
    .prepare(
      `SELECT COUNT(*) AS n, COALESCE(SUM(total),0) AS vol FROM trades
       WHERE created_at > ? AND created_at <= ? AND (buyer_city = ? OR seller_city = ?)`,
    )
    .get(start, end, cityId, cityId)
  out.trade_count = { value: tradeRow.n, inputs: {} }
  out.trade_volume_cc = { value: tradeRow.vol, inputs: {} }

  const delRow = db
    .prepare(
      `SELECT COUNT(*) AS n FROM deliveries
       WHERE acked_at IS NOT NULL AND acked_at > ? AND acked_at <= ? AND (buyer_city = ? OR seller_city = ?)`,
    )
    .get(start, end, cityId, cityId)
  out.deliveries_completed = { value: delRow.n, inputs: {} }

  out.routes_active = {
    value: db.prepare("SELECT COUNT(*) AS n FROM routes WHERE status = 'active' AND (city_a = ? OR city_b = ?)").get(cityId, cityId).n,
    inputs: {},
  }
  out.treaties_active = {
    value: db.prepare("SELECT COUNT(*) AS n FROM treaties WHERE status = 'active' AND (city_a = ? OR city_b = ?)").get(cityId, cityId).n,
    inputs: {},
  }
  out.projects_completed = {
    value: db
      .prepare(
        `SELECT COUNT(*) AS n FROM ip_projects p
         JOIN ip_project_cities c ON c.project_id = p.project_id
         WHERE p.status = 'completed' AND p.completed_at > ? AND p.completed_at <= ? AND c.city_id = ?`,
      )
      .get(start, end, cityId).n,
    inputs: {},
  }
  out.reputation_score = {
    value: num(db.prepare("SELECT score FROM city_reputation WHERE city_id = ?").get(cityId)?.score ?? 0),
    inputs: {},
  }

  return out
}

/** Eligible cities for ranking: registered, not suspended/deregistered. */
export function eligibleCityIds(db = getDb(), before = null) {
  const rows = before
    ? db.prepare("SELECT city_id FROM cities WHERE status = 'active' AND registered_at <= ?").all(before)
    : db.prepare("SELECT city_id FROM cities WHERE status = 'active'").all()
  return rows.map((r) => r.city_id)
}

/**
 * Compute + persist metric_samples rows for every eligible city.
 * period_end buckets samples so re-running inside the same bucket is a no-op
 * upsert (UNIQUE(city_id, metric, period_end)).
 */
export function refreshMetrics(t = now(), bucketMs = DAY) {
  const db = getDb()
  const periodEnd = Math.floor(t / bucketMs) * bucketMs
  // period_end is the bucket LABEL (bucket start). Measurements run through
  // the bucket's exclusive end so same-day sources published after midnight
  // are included; the window is deterministic per bucket.
  const measureEnd = periodEnd + bucketMs - 1
  const windowMs = 30 * DAY
  const start = measureEnd - windowMs
  const cities = eligibleCityIds(db)
  const upsert = db.prepare(
    `INSERT INTO metric_samples (city_id, metric, value, inputs, period_start, period_end, methodology, computed_at)
     VALUES (?,?,?,?,?,?,?,?)
     ON CONFLICT(city_id, metric, period_end) DO UPDATE SET
       value = excluded.value, inputs = excluded.inputs, computed_at = excluded.computed_at`,
  )
  let written = 0
  for (const cityId of cities) {
    const metrics = computeCityMetrics(cityId, start, measureEnd, db)
    for (const [metric, m] of Object.entries(metrics)) {
      if (m.value === null) continue // UNAVAILABLE metrics are not sampled
      upsert.run(cityId, metric, m.value, JSON.stringify(m.inputs), start, periodEnd, METRIC_DEFS[metric].normalisation, t)
      written++
    }
  }
  return { ok: true, periodEnd, cities: cities.length, samples: written }
}

/** Latest sample value per metric for a city (live leaderboard source). */
export function latestSamples(db = getDb()) {
  const rows = db
    .prepare(
      `SELECT s.city_id, s.metric, s.value, s.period_end FROM metric_samples s
       JOIN (SELECT metric, MAX(period_end) AS pe FROM metric_samples GROUP BY metric) latest
         ON latest.metric = s.metric AND latest.pe = s.period_end`,
    )
    .all()
  const map = new Map() // cityId -> { metric: {value, periodEnd} }
  for (const r of rows) {
    if (!map.has(r.city_id)) map.set(r.city_id, {})
    map.get(r.city_id)[r.metric] = { value: r.value, periodEnd: r.period_end }
  }
  return map
}
