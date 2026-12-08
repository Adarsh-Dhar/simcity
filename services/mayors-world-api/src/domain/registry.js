import { getDb, txn } from "../db.js"
import {
  assertMutable,
  config,
  isOnline,
  requireAdmin,
  requireGlobalSecret,
  requireInstallation,
} from "../auth.js"
import {
  badRequest,
  conflict,
  HttpError,
  isMemberRef,
  memberRef,
  newId,
  newToken,
  notFound,
  now,
  sha256,
  visitorHash,
} from "../util.js"

/**
 * Phase 1 — city registry, snapshots, directory, profiles, visits, stats.
 *
 * Identity rules:
 *  - cityId is generated once and NEVER changes (rename updates display name).
 *  - subredditId is the immutable ownership key: one city per subredditId.
 *  - The LOCAL "community" key inside an installation's Redis is unrelated;
 *    each installation maps its local shared city to its global cityId.
 */

export const CITY_STATUSES = ["pending", "active", "inactive", "suspended", "deregistered"]
export const SNAPSHOT_SCHEMA_VERSION = 1
export const SNAPSHOT_PAYLOAD_MAX_BYTES = () => config().snapshotMaxBytes

// Snapshot allowlist: these are the ONLY top-level keys a published payload
// may contain. Anything else (wallets, member records, sessions) is rejected.
export const SNAPSHOT_ALLOWLIST = new Set([
  "schemaVersion",
  "cityName",
  "level",
  "population",
  "happiness",
  "specialisation",
  "category",
  "stats",
  "buildings",
  "milestones",
  "activity",
])
const MAX_BUILDINGS = 2000
const MAX_ACTIVITY = 50
const MAX_MILESTONES = 100

// ---------------------------------------------------------------------------
// Row <-> view
// ---------------------------------------------------------------------------

function publicCity(row, t = now()) {
  return {
    cityId: row.city_id,
    subredditId: row.subreddit_id,
    subredditName: row.subreddit_name,
    displayName: row.display_name,
    appVersion: row.app_version,
    category: row.category,
    status: row.status,
    online: isOnline(row, config(), t),
    registeredAt: row.registered_at,
    lastHeartbeatAt: row.last_heartbeat_at,
    lastSnapshotAt: row.last_snapshot_at,
    snapshotVersion: row.snapshot_version,
    snapshotSchema: row.snapshot_schema,
    level: row.level,
    population: row.population,
    // snapshot freshness relative to now
    snapshotAgeMs: row.last_snapshot_at ? t - row.last_snapshot_at : null,
  }
}

const SUBREDDIT_ID_RE = /^t5_[a-z0-9]+$/
const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9 _\-'.]{0,99}$/

function cleanName(v, field) {
  if (typeof v !== "string" || !NAME_RE.test(v.trim())) throw badRequest(`invalid ${field}`)
  return v.trim()
}

// ---------------------------------------------------------------------------
// Registration & heartbeat
// ---------------------------------------------------------------------------

export function register(req, body) {
  requireGlobalSecret(req)
  const subredditId = String(body.subredditId ?? "")
  if (!SUBREDDIT_ID_RE.test(subredditId)) throw badRequest("invalid subredditId (expected t5_…)")
  const subredditName = cleanName(body.subredditName, "subredditName").replace(/^r\//, "")
  const displayName = body.displayName ? cleanName(body.displayName, "displayName") : subredditName
  const appVersion = typeof body.appVersion === "string" ? body.appVersion.slice(0, 64) : null
  const category = typeof body.category === "string" ? body.category.slice(0, 64) : null
  const t = now()
  const db = getDb()

  return txn(db, () => {
    const existing = db.prepare("SELECT * FROM cities WHERE subreddit_id = ?").get(subredditId)
    if (existing) {
      // Idempotent re-registration: same subredditId -> same cityId forever.
      // A suspended/deregistered city may re-register but keeps its status;
      // an admin must reactivate it.
      const installKey = newToken()
      db.prepare(
        `UPDATE cities SET subreddit_name = ?, display_name = ?, app_version = ?,
           install_key_hash = ?, updated_at = ? WHERE city_id = ?`,
      ).run(subredditName, displayName, appVersion, sha256(installKey), t, existing.city_id)
      const row = db.prepare("SELECT * FROM cities WHERE city_id = ?").get(existing.city_id)
      return { ok: true, registered: false, city: publicCity(row, t), installKey }
    }
    const cityId = newId("cty")
    const installKey = newToken()
    db.prepare(
      `INSERT INTO cities (city_id, subreddit_id, subreddit_name, display_name, app_version,
         category, status, install_key_hash, registered_at, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    ).run(cityId, subredditId, subredditName, displayName, appVersion, category, "pending", sha256(installKey), t, t, t)
    const row = db.prepare("SELECT * FROM cities WHERE city_id = ?").get(cityId)
    return { ok: true, registered: true, city: publicCity(row, t), installKey }
  })
}

export function heartbeat(req, body) {
  const city = requireInstallation(req, { subredditId: body.subredditId })
  const t = now()
  const db = getDb()
  txn(db, () => {
    // Heartbeat revives inactive/pending cities but never suspended/deregistered.
    const next = city.status === "suspended" || city.status === "deregistered" ? city.status : "active"
    db.prepare("UPDATE cities SET last_heartbeat_at = ?, status = ?, updated_at = ? WHERE city_id = ?")
      .run(t, next, t, city.city_id)
  })
  const row = db.prepare("SELECT * FROM cities WHERE city_id = ?").get(city.city_id)
  return { ok: true, city: publicCity(row, t) }
}

// ---------------------------------------------------------------------------
// Snapshot publish
// ---------------------------------------------------------------------------

function validateSnapshotPayload(payload) {
  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) throw badRequest("payload must be an object")
  for (const key of Object.keys(payload)) {
    if (!SNAPSHOT_ALLOWLIST.has(key)) throw badRequest(`payload field not allowed: ${key}`)
  }
  const size = Buffer.byteLength(JSON.stringify(payload))
  if (size > SNAPSHOT_PAYLOAD_MAX_BYTES()) throw badRequest("snapshot too large", { maxBytes: SNAPSHOT_PAYLOAD_MAX_BYTES() })

  const out = { ...payload }
  // Promote + bound scalar fields.
  const level = Number(out.level)
  const population = Number(out.population)
  out.level = Number.isFinite(level) && level >= 0 ? Math.floor(level) : 0
  out.population = Number.isFinite(population) && population >= 0 ? Math.floor(population) : 0
  if (out.buildings !== undefined) {
    if (!Array.isArray(out.buildings) || out.buildings.length > MAX_BUILDINGS) throw badRequest("invalid buildings")
    out.buildings = out.buildings.slice(0, MAX_BUILDINGS).map((b) => ({
      id: String(b?.id ?? "").slice(0, 64),
      type: String(b?.type ?? "").slice(0, 64),
      x: Number(b?.x) || 0,
      y: Number(b?.y) || 0,
      level: Number(b?.level) || 1,
      rotation: Number(b?.rotation) || 0,
    }))
  }
  if (out.milestones !== undefined) {
    if (!Array.isArray(out.milestones) || out.milestones.length > MAX_MILESTONES) throw badRequest("invalid milestones")
    out.milestones = out.milestones.slice(0, MAX_MILESTONES).map((m) => String(m).slice(0, 200))
  }
  if (out.activity !== undefined) {
    if (!Array.isArray(out.activity) || out.activity.length > MAX_ACTIVITY) throw badRequest("invalid activity")
    out.activity = out.activity.slice(0, MAX_ACTIVITY).map((a) => ({
      at: Number(a?.at) || 0,
      kind: String(a?.kind ?? "").slice(0, 48),
      summary: String(a?.summary ?? "").slice(0, 200),
    }))
  }
  if (out.stats !== undefined) {
    if (typeof out.stats !== "object" || out.stats === null || Array.isArray(out.stats)) throw badRequest("invalid stats")
    const stats = {}
    for (const [k, v] of Object.entries(out.stats)) {
      if (typeof v === "number" && Number.isFinite(v)) stats[String(k).slice(0, 40)] = v
    }
    out.stats = stats
  }
  if (out.specialisation !== undefined && typeof out.specialisation !== "string") throw badRequest("invalid specialisation")
  if (out.cityName !== undefined && typeof out.cityName !== "string") throw badRequest("invalid cityName")
  if (out.category !== undefined && typeof out.category !== "string") throw badRequest("invalid category")
  return out
}

/**
 * Idempotent, version-checked snapshot publish.
 *  - version must be > stored version, or == stored version with an identical
 *    payload (treated as a successful no-op retry).
 *  - version < stored -> 409 stale (caller must re-read and retry).
 */
export function publishSnapshot(req, body) {
  const city = requireInstallation(req, { subredditId: body.subredditId })
  assertMutable(city)
  const version = Number(body.version)
  if (!Number.isInteger(version) || version < 1) throw badRequest("version must be a positive integer")
  const schema = Number(body.schemaVersion ?? SNAPSHOT_SCHEMA_VERSION)
  if (!Number.isInteger(schema) || schema < 1) throw badRequest("invalid schemaVersion")
  if (schema > SNAPSHOT_SCHEMA_VERSION) throw badRequest("snapshot schema too new for this service")
  const payload = validateSnapshotPayload(body.payload ?? {})
  const t = now()
  const db = getDb()

  return txn(db, () => {
    const cur = db.prepare("SELECT * FROM cities WHERE city_id = ?").get(city.city_id)
    const payloadJson = JSON.stringify(payload)
    if (version < cur.snapshot_version) {
      throw conflict("stale snapshot version", { currentVersion: cur.snapshot_version })
    }
    if (version === cur.snapshot_version) {
      // Idempotent retry: identical version+schema+payload -> ok, no write.
      const existing = db.prepare("SELECT payload FROM snapshots WHERE city_id = ? AND version = ?").get(city.city_id, version)
      if (existing && existing.payload === payloadJson && cur.snapshot_schema === schema) {
        return { ok: true, idempotent: true, snapshotVersion: version }
      }
      throw conflict("snapshot version already used with different payload", { currentVersion: cur.snapshot_version })
    }
    db.prepare(
      "INSERT INTO snapshots (city_id, version, schema, payload, published_at) VALUES (?,?,?,?,?)",
    ).run(city.city_id, version, schema, payloadJson, t)
    db.prepare(
      `UPDATE cities SET snapshot_version = ?, snapshot_schema = ?, snapshot_json = ?,
         last_snapshot_at = ?, level = ?, population = ?, category = COALESCE(?, category), updated_at = ?
       WHERE city_id = ?`,
    ).run(version, schema, payloadJson, t, payload.level, payload.population, payload.category ?? null, t, city.city_id)
    return { ok: true, idempotent: false, snapshotVersion: version }
  })
}

// ---------------------------------------------------------------------------
// Public reads: directory, profile, snapshot, compare, visit
// ---------------------------------------------------------------------------

const SORTS = {
  registered: "registered_at",
  heartbeat: "last_heartbeat_at",
  snapshot: "last_snapshot_at",
  level: "level",
  population: "population",
  name: "display_name",
}
const STATUSES = new Set(CITY_STATUSES)

export function directory(query = {}) {
  const db = getDb()
  const t = now()
  const where = []
  const args = []
  if (query.search) {
    where.push("(display_name LIKE ? OR subreddit_name LIKE ?)")
    const like = `%${String(query.search).replace(/[%_]/g, "")}%`
    args.push(like, like)
  }
  if (query.category) {
    where.push("category = ?")
    args.push(String(query.category))
  }
  if (query.status && STATUSES.has(query.status)) {
    where.push("status = ?")
    args.push(query.status)
  } else {
    // Default: hide deregistered cities from the public directory.
    where.push("status != 'deregistered'")
  }
  // online=1: only installs that are running right now (fresh heartbeat,
  // not suspended/deregistered) — mirrors isOnline() in auth.js.
  if (String(query.online ?? "") === "1" || String(query.online ?? "") === "true") {
    where.push("status NOT IN ('suspended', 'deregistered')")
    where.push("last_heartbeat_at IS NOT NULL AND last_heartbeat_at >= ?")
    args.push(t - config().onlineWindowMs)
  }
  const sortKey = SORTS[query.sort] ?? "registered_at"
  const dir = String(query.order ?? "desc").toLowerCase() === "asc" ? "ASC" : "DESC"
  const limit = Math.min(Math.max(Number(query.limit) || 50, 1), 200)
  const offset = Math.max(Number(query.offset) || 0, 0)
  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : ""
  const rows = db
    .prepare(`SELECT * FROM cities ${whereSql} ORDER BY ${sortKey} ${dir} NULLS LAST LIMIT ? OFFSET ?`)
    .all(...args, limit, offset)
  const total = db.prepare(`SELECT COUNT(*) AS n FROM cities ${whereSql}`).get(...args).n
  return {
    ok: true,
    cities: rows.map((r) => publicCity(r, t)),
    total,
    limit,
    offset,
    serverTime: t,
  }
}

function getCityRow(id) {
  const db = getDb()
  const row = db.prepare("SELECT * FROM cities WHERE city_id = ?").get(id)
  if (!row) throw notFound("city not found")
  return row
}

export function profile(cityId) {
  const row = getCityRow(cityId)
  if (row.status === "deregistered") throw notFound("city not found")
  const t = now()
  const db = getDb()
  // Privacy-safe aggregate stats.
  const stats = db.prepare("SELECT * FROM city_stats WHERE city_id = ?").get(cityId) ?? {
    profile_views: 0, visit_starts: 0, unique_visitors: 0,
  }
  const reviewAgg = db.prepare(
    "SELECT COUNT(*) AS n, AVG(rating) AS avg FROM reviews WHERE city_id = ? AND status = 'active'",
  ).get(cityId)
  const snapshot = row.snapshot_json ? JSON.parse(row.snapshot_json) : null
  return {
    ok: true,
    city: publicCity(row, t),
    snapshot: snapshot
      ? {
          version: row.snapshot_version,
          schema: row.snapshot_schema,
          publishedAt: row.last_snapshot_at,
          cityName: snapshot.cityName ?? null,
          level: snapshot.level ?? null,
          population: snapshot.population ?? null,
          happiness: snapshot.happiness ?? null,
          specialisation: snapshot.specialisation ?? snapshot.category ?? null,
          stats: snapshot.stats ?? {},
          milestones: snapshot.milestones ?? [],
          activity: (snapshot.activity ?? []).slice(0, 20),
          // building showcase: capped summary only
          buildings: (snapshot.buildings ?? []).slice(0, 200).map((b) => ({
            id: b.id, type: b.type, x: b.x, y: b.y, level: b.level,
          })),
        }
      : null,
    reviews: {
      count: reviewAgg.n,
      averageRating: reviewAgg.avg === null ? null : Math.round(reviewAgg.avg * 10) / 10,
    },
    visitors: {
      profileViews: stats.profile_views,
      visitStarts: stats.visit_starts,
      uniqueVisitors: stats.unique_visitors,
    },
    serverTime: t,
  }
}

/** Raw public snapshot for the read-only global visit renderer. */
export function snapshot(cityId) {
  const row = getCityRow(cityId)
  if (row.status === "deregistered" || !row.snapshot_json) throw notFound("snapshot unavailable")
  if (row.snapshot_schema > SNAPSHOT_SCHEMA_VERSION) {
    throw new HttpError(409, "incompatible_snapshot", "snapshot schema too new", { schema: row.snapshot_schema })
  }
  const t = now()
  return {
    ok: true,
    city: publicCity(row, t),
    snapshot: { version: row.snapshot_version, schema: row.snapshot_schema, publishedAt: row.last_snapshot_at, payload: JSON.parse(row.snapshot_json) },
    serverTime: t,
  }
}

/** Side-by-side comparison of up to 4 cities. */
export function compare(query = {}) {
  const ids = String(query.cities ?? "").split(",").map((s) => s.trim()).filter(Boolean).slice(0, 4)
  if (ids.length < 2) throw badRequest("cities must list at least 2 cityIds")
  const db = getDb()
  const t = now()
  const cities = ids.map((id) => {
    const row = db.prepare("SELECT * FROM cities WHERE city_id = ?").get(id)
    if (!row || row.status === "deregistered") return { cityId: id, error: "not_found" }
    const snap = row.snapshot_json ? JSON.parse(row.snapshot_json) : {}
    return {
      city: publicCity(row, t),
      level: snap.level ?? row.level ?? null,
      population: snap.population ?? row.population ?? null,
      happiness: snap.happiness ?? null,
      specialisation: snap.specialisation ?? snap.category ?? row.category ?? null,
      stats: snap.stats ?? {},
      milestones: (snap.milestones ?? []).length,
      buildings: (snap.buildings ?? []).length,
    }
  })
  return { ok: true, cities, serverTime: t }
}

/**
 * Records a global visit start (privacy-safe: stores only a salted hash).
 * Optionally member-scoped when the installation asserts a memberRef.
 */
export function recordVisit(req, cityId, body = {}) {
  const row = getCityRow(cityId)
  if (row.status === "deregistered" || !row.snapshot_json) throw notFound("city not visitable")
  if (row.snapshot_schema > SNAPSHOT_SCHEMA_VERSION) {
    throw new HttpError(409, "incompatible_snapshot", "snapshot schema too new")
  }
  const t = now()
  const db = getDb()
  const day = new Date(t).toISOString().slice(0, 10)

  // Member attribution requires a valid installation credential; anonymous
  // visits still count toward aggregate stats.
  let vh = null
  const auth = req.headers.authorization ?? ""
  const wantsMember = isMemberRef(body.memberRef)
  if (wantsMember || auth.startsWith("Bearer ")) {
    if (!isMemberRef(body.memberRef) || !body.homeCityId) {
      throw badRequest("memberRef and homeCityId required for attributed visits")
    }
    const caller = requireInstallation(req, { cityId: String(body.homeCityId) })
    if (!body.memberRef.startsWith(`${caller.city_id}:`)) {
      throw new HttpError(403, "forbidden", "memberRef does not belong to this installation")
    }
    vh = visitorHash(body.memberRef, config().visitorSalt)
    db.prepare(
      "INSERT OR IGNORE INTO city_visitors (city_id, visitor_hash, day, kind, created_at) VALUES (?,?,?,?,?)",
    ).run(cityId, vh, day, "visit", t)
  }
  txn(db, () => {
    db.prepare(
      `INSERT INTO city_stats (city_id, profile_views, visit_starts, unique_visitors, updated_at)
       VALUES (?, 0, 1, 0, ?)
       ON CONFLICT(city_id) DO UPDATE SET visit_starts = visit_starts + 1, updated_at = excluded.updated_at`,
    ).run(cityId, t)
    if (vh) {
      // Count distinct visitors via the visitors table (bounded by day rows).
      db.prepare(
        `UPDATE city_stats SET unique_visitors = (
           SELECT COUNT(DISTINCT visitor_hash) FROM city_visitors WHERE city_id = ?
         ), updated_at = ? WHERE city_id = ?`,
      ).run(cityId, t, cityId)
    }
  })
  return { ok: true, cityId, serverTime: t }
}

export function recordProfileView(cityId) {
  const row = getCityRow(cityId)
  if (row.status === "deregistered") throw notFound("city not found")
  const t = now()
  getDb().prepare(
    `INSERT INTO city_stats (city_id, profile_views, visit_starts, unique_visitors, updated_at)
     VALUES (?, 1, 0, 0, ?)
     ON CONFLICT(city_id) DO UPDATE SET profile_views = profile_views + 1, updated_at = excluded.updated_at`,
  ).run(cityId, t)
  return { ok: true }
}

// ---------------------------------------------------------------------------
// Admin (suspension / deregistration / stale-heartbeat sweeper)
// ---------------------------------------------------------------------------

export function adminSetStatus(req, cityId, body) {
  requireAdmin(req)
  const status = String(body.status ?? "")
  if (!["active", "inactive", "suspended", "deregistered"].includes(status)) {
    throw badRequest("invalid status")
  }
  const db = getDb()
  const row = db.prepare("SELECT * FROM cities WHERE city_id = ?").get(cityId)
  if (!row) throw notFound("city not found")
  const t = now()
  txn(db, () => {
    db.prepare("UPDATE cities SET status = ?, updated_at = ? WHERE city_id = ?").run(status, t, cityId)
    db.prepare("INSERT INTO admin_audit (actor, action, city_id, detail, created_at) VALUES (?,?,?,?,?)")
      .run("admin", "set_status", cityId, JSON.stringify({ from: row.status, to: status, reason: String(body.reason ?? "").slice(0, 300) }), t)
  })
  const updated = db.prepare("SELECT * FROM cities WHERE city_id = ?").get(cityId)
  return { ok: true, city: publicCity(updated, t) }
}

/** Sweeper: active/pending cities whose heartbeat went stale become inactive. */
export function sweepStaleHeartbeats(t = now()) {
  const db = getDb()
  const cfg = config()
  const cutoff = t - cfg.staleHeartbeatMs
  const rows = db
    .prepare("SELECT city_id FROM cities WHERE status IN ('active','pending') AND (last_heartbeat_at IS NULL OR last_heartbeat_at < ?)")
    .all(cutoff)
  for (const r of rows) {
    db.prepare("UPDATE cities SET status = 'inactive', updated_at = ? WHERE city_id = ? AND status IN ('active','pending')")
      .run(t, r.city_id)
  }
  return { demoted: rows.length }
}
