import { getDb, txn } from "../db.js"
import { assertMutable, requireInstallation, requireMemberRef } from "../auth.js"
import { badRequest, conflict, forbidden, newId, notFound, now, HttpError } from "../util.js"
import { SNAPSHOT_SCHEMA_VERSION } from "./registry.js"

/**
 * Phase 1 social features — all member state is keyed by
 * member_ref = "<homeCityId>:<redditUserId>" asserted by the member's own
 * installation (verified by installKey + home-city prefix check).
 *
 *  - bookmarks: save/unsave a city (per member, per target city)
 *  - follows:   follow/unfollow a city; following feed of live snapshots
 *  - reviews:   one ACTIVE review per member per city; editable, rate-limited
 */

const REVIEW_TITLE_MAX = 120
const REVIEW_BODY_MAX = 2000
const REVIEW_CREATE_PER_DAY = 5   // per member across all cities
const REVIEW_EDIT_WINDOW_MS = 10 * 60 * 1000 // edits allowed for 10 min? -> use count instead
const REVIEW_MAX_EDITS = 10

const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g
const clean = (s, max) => String(s ?? "").replace(CONTROL_CHARS, "").trim().slice(0, max)

function callerCity(req, body) {
  const city = requireInstallation(req, { subredditId: body?.subredditId, cityId: body?.cityId })
  return city
}

function targetCity(cityId) {
  const row = getDb().prepare("SELECT * FROM cities WHERE city_id = ?").get(cityId)
  if (!row || row.status === "deregistered") throw notFound("city not found")
  return row
}

function memberView(memberRefValue, username) {
  return { memberRef: memberRefValue, username }
}

// ---------------------------------------------------------------------------
// Bookmarks
// ---------------------------------------------------------------------------

export function setBookmark(req, cityId, body) {
  const caller = callerCity(req, body)
  const target = targetCity(cityId)
  const { memberRef: ref } = requireMemberRef(body.memberRef, caller.city_id)
  const username = clean(body.username, 64) || "unknown"
  const save = body.save !== false
  const db = getDb()
  const t = now()
  txn(db, () => {
    if (save) {
      db.prepare(
        "INSERT INTO bookmarks (city_id, member_ref, username, created_at) VALUES (?,?,?,?) ON CONFLICT(city_id, member_ref) DO UPDATE SET username = excluded.username",
      ).run(target.city_id, ref, username, t)
    } else {
      db.prepare("DELETE FROM bookmarks WHERE city_id = ? AND member_ref = ?").run(target.city_id, ref)
    }
  })
  return { ok: true, bookmarked: save }
}

export function listBookmarks(req, body) {
  const caller = callerCity(req, body)
  // memberRef identifies WHICH member's list — must belong to caller's city.
  const { memberRef: ref } = requireMemberRef(body.memberRef, caller.city_id)
  const db = getDb()
  const rows = db.prepare(
    `SELECT b.city_id, b.created_at, c.display_name, c.subreddit_name, c.status, c.last_heartbeat_at,
            c.snapshot_version, c.snapshot_json
     FROM bookmarks b JOIN cities c ON c.city_id = b.city_id
     WHERE b.member_ref = ? ORDER BY b.created_at DESC`,
  ).all(ref)
  const t = now()
  const cfgOnline = 3 * 3600 * 1000
  return {
    ok: true,
    bookmarks: rows.map((r) => ({
      cityId: r.city_id,
      displayName: r.display_name,
      subredditName: r.subreddit_name,
      status: r.status,
      online: r.last_heartbeat_at != null && t - r.last_heartbeat_at <= cfgOnline && r.status !== "suspended" && r.status !== "deregistered",
      level: r.snapshot_json ? (JSON.parse(r.snapshot_json).level ?? null) : null,
      population: r.snapshot_json ? (JSON.parse(r.snapshot_json).population ?? null) : null,
      snapshotVersion: r.snapshot_version,
      savedAt: r.created_at,
    })),
    serverTime: t,
  }
}

// ---------------------------------------------------------------------------
// Follows + feed
// ---------------------------------------------------------------------------

export function setFollow(req, cityId, body) {
  const caller = callerCity(req, body)
  const target = targetCity(cityId)
  const { memberRef: ref } = requireMemberRef(body.memberRef, caller.city_id)
  const username = clean(body.username, 64) || "unknown"
  const follow = body.follow !== false
  const db = getDb()
  const t = now()
  txn(db, () => {
    if (follow) {
      db.prepare(
        "INSERT INTO follows (city_id, member_ref, username, created_at) VALUES (?,?,?,?) ON CONFLICT(city_id, member_ref) DO UPDATE SET username = excluded.username",
      ).run(target.city_id, ref, username, t)
    } else {
      db.prepare("DELETE FROM follows WHERE city_id = ? AND member_ref = ?").run(target.city_id, ref)
    }
  })
  return { ok: true, following: follow }
}

export function listFollowing(req, body) {
  const caller = callerCity(req, body)
  const { memberRef: ref } = requireMemberRef(body.memberRef, caller.city_id)
  const db = getDb()
  const rows = db.prepare(
    `SELECT f.city_id, f.created_at, c.display_name, c.subreddit_name, c.status,
            c.last_heartbeat_at, c.last_snapshot_at, c.snapshot_version, c.snapshot_json
     FROM follows f JOIN cities c ON c.city_id = f.city_id
     WHERE f.member_ref = ? ORDER BY f.created_at DESC`,
  ).all(ref)
  const t = now()
  const onlineWindow = 3 * 3600 * 1000
  const cities = rows.map((r) => {
    const snap = r.snapshot_json ? JSON.parse(r.snapshot_json) : {}
    return {
      cityId: r.city_id,
      displayName: r.display_name,
      subredditName: r.subreddit_name,
      status: r.status,
      online: r.last_heartbeat_at != null && t - r.last_heartbeat_at <= onlineWindow && r.status !== "suspended" && r.status !== "deregistered",
      level: snap.level ?? null,
      population: snap.population ?? null,
      snapshotVersion: r.snapshot_version,
      followedAt: r.created_at,
      latestActivity: (snap.activity ?? []).slice(0, 5),
    }
  })
  return { ok: true, following: cities, serverTime: t }
}

// ---------------------------------------------------------------------------
// Reviews — one active review per member per city; editable; rate-limited.
// ---------------------------------------------------------------------------

export function listReviews(cityId, query = {}) {
  targetCity(cityId)
  const db = getDb()
  const limit = Math.min(Math.max(Number(query.limit) || 20, 1), 100)
  const offset = Math.max(Number(query.offset) || 0, 0)
  const rows = db.prepare(
    `SELECT review_id, member_ref, username, rating, title, body, version, created_at, updated_at
     FROM reviews WHERE city_id = ? AND status = 'active' ORDER BY updated_at DESC LIMIT ? OFFSET ?`,
  ).all(cityId, limit, offset)
  const agg = db.prepare(
    "SELECT COUNT(*) AS n, AVG(rating) AS avg, MIN(rating) AS min, MAX(rating) AS max FROM reviews WHERE city_id = ? AND status = 'active'",
  ).get(cityId)
  return {
    ok: true,
    reviews: rows.map((r) => ({
      reviewId: r.review_id,
      username: r.username,
      rating: r.rating,
      title: r.title,
      body: r.body,
      version: r.version,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    })),
    aggregate: {
      count: agg.n,
      averageRating: agg.avg === null ? null : Math.round(agg.avg * 10) / 10,
      distribution: agg.n ? { min: agg.min, max: agg.max } : null,
    },
    limit,
    offset,
    serverTime: now(),
  }
}

function reviewRateCheck(db, ref, t) {
  const day = new Date(t).toISOString().slice(0, 10)
  const n = db.prepare(
    "SELECT COUNT(*) AS n FROM reviews WHERE member_ref = ? AND created_at >= ?",
  ).get(ref, t - 24 * 3600 * 1000).n
  if (n >= REVIEW_CREATE_PER_DAY) {
    throw new HttpError(429, "rate_limited", "too many reviews today", { retryAfter: 3600 })
  }
  void day
}

export function upsertReview(req, cityId, body) {
  const caller = callerCity(req, body)
  assertMutable(caller)
  const target = targetCity(cityId)
  const { memberRef: ref } = requireMemberRef(body.memberRef, caller.city_id)
  const username = clean(body.username, 64) || "unknown"
  const rating = Number(body.rating)
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw badRequest("rating must be an integer 1-5")
  const title = clean(body.title, REVIEW_TITLE_MAX)
  const text = clean(body.body, REVIEW_BODY_MAX)
  if (!title && !text) throw badRequest("review needs a title or body")
  const t = now()
  const db = getDb()

  return txn(db, () => {
    const existing = db.prepare(
      "SELECT * FROM reviews WHERE city_id = ? AND member_ref = ? AND status = 'active'",
    ).get(target.city_id, ref)
    if (existing) {
      // Edit path: bounded number of edits per review.
      if (existing.version >= REVIEW_MAX_EDITS) throw conflict("review edit limit reached")
      db.prepare(
        "UPDATE reviews SET rating = ?, title = ?, body = ?, username = ?, version = version + 1, updated_at = ? WHERE review_id = ?",
      ).run(rating, title, text, username, t, existing.review_id)
      return { ok: true, reviewId: existing.review_id, edited: true, version: existing.version + 1 }
    }
    reviewRateCheck(db, ref, t)
    const reviewId = newId("rev")
    db.prepare(
      `INSERT INTO reviews (review_id, city_id, member_ref, username, rating, title, body, status, version, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,'active',1,?,?)`,
    ).run(reviewId, target.city_id, ref, username, rating, title, text, t, t)
    return { ok: true, reviewId, edited: false, version: 1 }
  })
}

export function deleteReview(req, cityId, body) {
  const caller = callerCity(req, body)
  const target = targetCity(cityId)
  const { memberRef: ref } = requireMemberRef(body.memberRef, caller.city_id)
  const db = getDb()
  const t = now()
  const res = db.prepare(
    "UPDATE reviews SET status = 'deleted', updated_at = ? WHERE city_id = ? AND member_ref = ? AND status = 'active'",
  ).run(t, target.city_id, ref)
  if (res.changes === 0) throw notFound("no active review")
  return { ok: true, deleted: true }
}
