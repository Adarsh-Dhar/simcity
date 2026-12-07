import { getDb } from "../db.js"
import { HttpError, now } from "../util.js"

/**
 * Phase 6 — sanction state lookups. Standalone module (no domain imports) so
 * economy/transport/diplomacy/projects/competitions can enforce sanctions
 * without import cycles.
 *
 * Sanction kinds -> blocked capabilities:
 *  - restrict_trade          : marketplace orders + shipments
 *  - suspend_treaties        : treaty proposals/decisions + invitations
 *  - suspend_participation   : ALL global mutations (orders, routes,
 *                              treaties, projects, submissions, votes,
 *                              contributions) — never touches local assets.
 */

export const SANCTION_KINDS = ["restrict_trade", "suspend_treaties", "suspend_participation"]

/** Active sanction kinds for a city at time t (status='active', window live). */
export function activeSanctions(cityId, t = now(), db = getDb()) {
  return db
    .prepare("SELECT kind, reason_code, ends_at FROM sanctions WHERE city_id = ? AND status = 'active' AND starts_at <= ? AND ends_at > ?")
    .all(cityId, t, t)
    .map((r) => r.kind)
}

/** Throws HttpError(403) when the city is sanctioned for the capability. */
export function assertNotSanctioned(cityId, capability, t = now(), db = getDb()) {
  const kinds = activeSanctions(cityId, t, db)
  if (!kinds.length) return
  if (kinds.includes("suspend_participation") || kinds.includes(capability)) {
    throw new HttpError(403, "city_sanctioned", `city is under sanction (${capability} suspended)`, { sanctions: kinds })
  }
}

/** Expire sanctions whose window ended. Called from governance tick. */
export function expireSanctions(t = now(), db = getDb()) {
  const r = db
    .prepare("UPDATE sanctions SET status = 'expired' WHERE status = 'active' AND ends_at <= ?")
    .run(t)
  return { expired: r.changes }
}

/**
 * Newest ACTIVE gov_rule for (domain, key) effective at t — or null.
 * Cycle-free so economy/transport can consume enacted council rules without
 * importing governance.js (which itself imports economy internals).
 * effective_at <= t guarantees rules are never retroactive.
 */
export function activeRuleValue(db, domain, key, t = now()) {
  const row = db
    .prepare(
      `SELECT value FROM gov_rules WHERE domain = ? AND rkey = ? AND status = 'active' AND effective_at <= ?
       ORDER BY effective_at DESC, version DESC LIMIT 1`,
    )
    .get(domain, key, t)
  if (!row) return null
  try {
    return JSON.parse(row.value)
  } catch {
    return null
  }
}
