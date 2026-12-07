import { getDb } from "./db.js"
import { badRequest, forbidden, isMemberRef, notFound, unauthorized, HttpError, safeEqual, sha256 } from "./util.js"

/**
 * Authentication model
 * --------------------
 * Three caller classes:
 *
 *  1. INSTALLATIONS (Devvit servers). Two credentials:
 *     - MW_GLOBAL_SECRET (`MW_GLOBAL_SECRET` env): proves the caller is a
 *       legitimate install of the app. Required ONLY for registration.
 *     - per-city installKey: random token issued at registration, stored
 *       hashed (sha256). Presented as `Authorization: Bearer <key>` on every
 *       other installation call. Rotated on each successful registration.
 *     A compromised global secret lets an attacker squat NEW subredditIds but
 *     cannot hijack or mutate existing cities (they need the installKey).
 *
 *  2. ADMINS: `Authorization: Bearer <MW_ADMIN_TOKEN>` on /v1/admin/*. If
 *     MW_ADMIN_TOKEN is unset, admin routes are disabled entirely.
 *
 *  3. PUBLIC: unauthenticated GETs for directory, profiles, snapshots,
 *     compare and read-only aggregates. No public route may mutate state.
 *
 * Member identity (bookmarks, follows, reviews, visits) is asserted by the
 * calling installation via `memberRef = "<homeCityId>:<redditUserId>"`.
 * The service verifies the homeCityId prefix matches the authenticated
 * installation's city, so one installation cannot write social state for
 * members of another city.
 */

export function config() {
  return {
    globalSecret: process.env.MW_GLOBAL_SECRET ?? "",
    adminToken: process.env.MW_ADMIN_TOKEN ?? "",
    visitorSalt: process.env.MW_VISITOR_SALT ?? "mayors-world",
    onlineWindowMs: Number(process.env.MW_ONLINE_WINDOW_MS ?? 3 * 3600 * 1000),
    snapshotMaxBytes: Number(process.env.MW_SNAPSHOT_MAX_BYTES ?? 96 * 1024),
    staleHeartbeatMs: Number(process.env.MW_STALE_HEARTBEAT_MS ?? 26 * 3600 * 1000),
  }
}

export function requireGlobalSecret(req) {
  const cfg = config()
  if (!cfg.globalSecret) throw new HttpError(503, "not_configured", "registration is not configured (MW_GLOBAL_SECRET unset)")
  const key = req.headers["x-mw-key"] ?? ""
  if (!safeEqual(String(key), cfg.globalSecret)) throw unauthorized("bad installation key")
}

export function requireAdmin(req) {
  const cfg = config()
  if (!cfg.adminToken) throw new HttpError(404, "not_found", "admin api disabled")
  const auth = req.headers.authorization ?? ""
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : ""
  if (!safeEqual(token, cfg.adminToken)) throw unauthorized("bad admin token")
}

function bearerToken(req) {
  const auth = req.headers.authorization ?? ""
  return auth.startsWith("Bearer ") ? auth.slice(7) : ""
}

/**
 * Authenticates an installation call by its per-city installKey and returns
 * the city row. Specify exactly one of `subredditId` / `cityId`.
 */
export function requireInstallation(req, { subredditId, cityId } = {}) {
  const token = bearerToken(req)
  if (!token) throw unauthorized("missing install key")
  const db = getDb()
  const row = cityId
    ? db.prepare("SELECT * FROM cities WHERE city_id = ?").get(cityId)
    : subredditId
      ? db.prepare("SELECT * FROM cities WHERE subreddit_id = ?").get(subredditId)
      : null
  if (!row) throw notFound("city not registered")
  if (!safeEqual(sha256(token), row.install_key_hash)) throw unauthorized("bad install key")
  return row
}

/** Suspended/deregistered cities may read their own state but never mutate. */
export function cityMutable(city) {
  return city.status !== "suspended" && city.status !== "deregistered"
}

export function assertMutable(city) {
  if (!cityMutable(city)) throw new HttpError(403, "city_not_active", `city is ${city.status}`)
}

/**
 * Validates a memberRef belongs to the calling installation's city.
 * Returns the parsed { homeCityId, redditUserId }.
 */
export function requireMemberRef(memberRefValue, homeCityId) {
  if (!isMemberRef(memberRefValue)) throw badRequest("invalid memberRef")
  const [home, user] = memberRefValue.split(":")
  if (home !== homeCityId) throw forbidden("memberRef does not belong to this installation")
  return { memberRef: memberRefValue, homeCityId: home, redditUserId: user }
}

/** Effective online flag: heartbeat fresh AND status allows it. */
export function isOnline(city, cfg = config(), t = Date.now()) {
  if (city.status === "suspended" || city.status === "deregistered") return false
  if (!city.last_heartbeat_at) return false
  return t - city.last_heartbeat_at <= cfg.onlineWindowMs
}
