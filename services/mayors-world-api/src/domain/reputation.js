import { getDb } from "../db.js"
import { notFound, now } from "../util.js"

/**
 * Phase 4 — city reputation.
 *
 * The score is the audited SUM of reputation_events deltas; it is never
 * client-editable and every adjustment writes an immutable event row inside
 * the caller's transaction. Documented scoring (deltas, not multipliers):
 *
 *   fulfilment              +2  seller city: buyer acked a delivery 'delivered'
 *   successful_trade        +1  buyer city: same ack (trade completed cleanly)
 *   treaty_activated        +1  each endpoint city when a treaty activates
 *   treaty_renewed          +1  each endpoint city on auto-renewal
 *   project_completed       +2  each approved participant on project completion
 *   project_contribution    +1  once per city per completed project
 *   substantiated_violation -5  reported city when a violation is substantiated
 *   unsubstantiated_report  -1  reporter city when a violation is dismissed
 *   appeal_overturned       +4  reported city when an appeal dismisses it
 *
 * Scores are intentionally unbounded sums — history is the audit trail.
 */

export const REPUTATION_REASONS = [
  "fulfilment",
  "successful_trade",
  "treaty_activated",
  "treaty_renewed",
  "project_completed",
  "project_contribution",
  "substantiated_violation",
  "unsubstantiated_report",
  "appeal_overturned",
  "event_participation",
  "event_completed",
]

function cityExists(db, cityId) {
  return !!db.prepare("SELECT city_id FROM cities WHERE city_id = ?").get(cityId)
}

/**
 * Applies a reputation delta inside the caller's transaction.
 * Idempotent per (reason, ref_type, ref_id) — a replayed adjustment is a no-op.
 */
export function adjust(db, cityId, delta, reason, refType = null, refId = null, detail = null, t = now()) {
  if (!cityExists(db, cityId)) throw notFound("city not found")
  if (!REPUTATION_REASONS.includes(reason)) throw new Error(`unknown reputation reason: ${reason}`)
  if (!Number.isInteger(delta) || delta === 0) return { applied: false }
  const key = `${reason}:${refType ?? "-"}:${refId ?? "-"}:${cityId}`
  const dup = db.prepare("SELECT id FROM reputation_events WHERE city_id = ? AND reason = ? AND ref_type IS ? AND ref_id IS ? AND detail = ?")
    .get(cityId, reason, refType, refId, key)
  if (dup) return { applied: false, idempotent: true }
  db.prepare(
    `INSERT INTO reputation_events (city_id, delta, reason, ref_type, ref_id, detail, created_at)
     VALUES (?,?,?,?,?,?,?)`,
  ).run(cityId, delta, reason, refType, refId, key, t)
  db.prepare(
    `INSERT INTO city_reputation (city_id, score, updated_at) VALUES (?,?,?)
     ON CONFLICT(city_id) DO UPDATE SET score = score + excluded.score, updated_at = excluded.updated_at`,
  ).run(cityId, delta, t)
  return { applied: true }
}

export function score(db, cityId) {
  return db.prepare("SELECT score FROM city_reputation WHERE city_id = ?").get(cityId)?.score ?? 0
}

export function reputationView(db, cityId) {
  const events = db.prepare(
    "SELECT delta, reason, ref_type, ref_id, created_at FROM reputation_events WHERE city_id = ? ORDER BY created_at DESC, id DESC LIMIT 50",
  ).all(cityId)
  return {
    ok: true,
    cityId,
    score: score(db, cityId),
    events: events.map((e) => ({ delta: e.delta, reason: e.reason, refType: e.ref_type, refId: e.ref_id, at: e.created_at })),
    serverTime: now(),
  }
}

export function reputationBoard(db, { limit = 50 } = {}) {
  const rows = db.prepare(
    `SELECT r.city_id, r.score, c.display_name, c.status FROM city_reputation r
     JOIN cities c ON c.city_id = r.city_id ORDER BY r.score DESC, r.city_id LIMIT ?`,
  ).all(Math.min(200, Math.max(1, limit)))
  return {
    ok: true,
    board: rows.map((r, i) => ({ rank: i + 1, cityId: r.city_id, displayName: r.display_name, status: r.status, score: r.score })),
    serverTime: now(),
  }
}
