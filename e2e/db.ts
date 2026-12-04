/**
 * E2E admin client for the Redis-backed dev server (src/server/e2e.ts).
 * Replaces the old Postgres helpers: specs call typed functions that hit the
 * server's `/internal/e2e/*` endpoints in the same process as the game state.
 */

const BASE = `http://127.0.0.1:${process.env.E2E_PORT || "3100"}`

async function admin<T = unknown>(op: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${BASE}/internal/e2e/${op}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  })
  const json = (await res.json()) as { ok: boolean; result?: T; error?: string }
  if (!res.ok || !json.ok) throw new Error(`e2e admin ${op} failed: ${res.status()} ${json.error ?? ""}`)
  return json.result as T
}

/** Always available on the e2e stack (in-memory Redis lives in the server process). */
export function e2eDatabaseUrl(): string | undefined {
  return "redis-memory"
}

/** Shallow-merge `patch` into the account's CityState; `mergeInventory` merges item quantities. */
export function seedCityState(accountId: string, patch: Record<string, unknown>, mergeInventory?: Record<string, number>): Promise<unknown> {
  return admin("city-patch", { accountId, patch, mergeInventory })
}

/** Returns the account's raw CityState and version. */
export function getCityState(accountId: string): Promise<{ state: Record<string, unknown>; version: number }> {
  return admin("city-get", { accountId })
}

/** Patches time fields (epoch ms) on a City Wars round. */
export function patchWarRound(roundId: string, fields: Record<string, number>): Promise<unknown> {
  return admin("war-round-patch", { roundId, ...fields })
}

/** Clears the war matchmaking queue and unsettled rounds. */
export function resetCityWars(): Promise<unknown> {
  return admin("war-reset", {})
}

/** Adds Design_Currency to an account. */
export function grantDesignCurrency(accountId: string, amount: number): Promise<unknown> {
  return admin("dc-grant", { accountId, amount })
}

/** Sets Pass points for the account in the current season. */
export function setPassPoints(accountId: string, points: number): Promise<unknown> {
  return admin("pass-points", { accountId, points })
}
