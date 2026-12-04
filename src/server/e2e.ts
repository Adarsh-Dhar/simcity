import { app } from "./index"
import { setRedisClient, getRedis, docGet, docSet, tableAll } from "../../lib/server/db"
import { setSessionVerifier } from "../../lib/server/http"
import { createMemoryRedis } from "../../lib/server/memoryRedis"
import { ensureAccount } from "../../lib/server/accounts"
import { loadCity, commitCity } from "../../lib/server/cities"
import { randomUUID } from "node:crypto"

/**
 * Playwright e2e entry (`vite build --ssr src/server/e2e.ts`).
 *
 * Same swaps as `dev.ts` — in-memory Redis and an `x-dev-account` header as
 * the session — plus `/internal/e2e/*` admin endpoints so specs can seed
 * state the HTTP API cannot produce (city fields, war-round timing, pass
 * points, design currency). The admin endpoints bypass the session verifier
 * and take the target accountId in the body; they exist only in this bundle.
 */

const ensured = new Set<string>()

async function ensure(accountId: string): Promise<void> {
  if (ensured.has(accountId)) return
  ensured.add(accountId)
  const r = await ensureAccount(accountId)
  if (!r.ok) ensured.delete(accountId)
}

setRedisClient(createMemoryRedis())
setSessionVerifier(async (req) => {
  const accountId = req.headers.get("x-dev-account") ?? "e2e-default"
  await ensure(accountId)
  return { accountId }
})
void ensure("e2e-default")

// ---------------------------------------------------------------------------
// E2E admin endpoints (only mounted in this bundle)
// ---------------------------------------------------------------------------

const admin = (fn: (body: any) => Promise<unknown>) => async (c: any) => {
  try {
    const body = await c.req.json().catch(() => ({}))
    return c.json({ ok: true, result: await fn(body) })
  } catch (e) {
    return c.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, 500)
  }
}

app.post("/internal/e2e/ping", admin(async () => "pong"))

/** Shallow-merges `patch` into the account's CityState and commits (inventory merges when `mergeInventory` set). */
app.post(
  "/internal/e2e/city-patch",
  admin(async ({ accountId, patch, mergeInventory }) => {
    const r = getRedis()
    const loaded = await loadCity(accountId, { redis: r })
    if (!loaded.ok) throw new Error(`city not found: ${accountId}`)
    const state: any = { ...loaded.city.state, ...(patch ?? {}) }
    if (mergeInventory) state.inventory = { ...(loaded.city.state.inventory ?? {}), ...mergeInventory }
    const committed = await commitCity(accountId, state, loaded.city.version, { redis: r })
    if (!committed.ok) throw new Error(`commit failed: ${committed.error}`)
    return { version: committed.city.version }
  }),
)

/** Returns the account's raw CityState (for read-modify-write specs). */
app.post(
  "/internal/e2e/city-get",
  admin(async ({ accountId }) => {
    const r = getRedis()
    const loaded = await loadCity(accountId, { redis: r })
    if (!loaded.ok) throw new Error(`city not found: ${accountId}`)
    return { state: loaded.city.state, version: loaded.city.version }
  }),
)

/** Patches time fields on a City Wars round doc (startsAt/attackStartsAt/endsAt, epoch ms). */
app.post(
  "/internal/e2e/war-round-patch",
  admin(async ({ roundId, ...fields }) => {
    const r = getRedis()
    const doc = await docGet<any>("cw_round", roundId, r)
    if (!doc) throw new Error(`round not found: ${roundId}`)
    doc.round = { ...doc.round, ...fields }
    await docSet("cw_round", roundId, doc, r)
    return { id: roundId }
  }),
)

/** Clears the matchmaking queue and unsettled rounds so clubs re-pair (old `DELETE FROM city_war_runs`). */
app.post(
  "/internal/e2e/war-reset",
  admin(async () => {
    const r = getRedis()
    const queue = await tableAll<any>("cw_queue", r)
    for (const q of queue) await r.del(`doc:cw_queue:${q.accountId}`)
    const rounds = await tableAll<any>("cw_round", r)
    for (const d of rounds) {
      if (!d.round?.settled) await r.del(`doc:cw_round:${d.id}`)
    }
    return { cleared: queue.length }
  }),
)

/** Adds Design_Currency to an account (doc:dc_account:{accountId} -> {league, designCurrency}). */
app.post(
  "/internal/e2e/dc-grant",
  admin(async ({ accountId, amount }) => {
    const r = getRedis()
    const key = `dc_account:${accountId}`
    const acc = (await docGet<any>("dc_account", accountId, r)) ?? { league: "bronze", designCurrency: 0 }
    acc.designCurrency = (acc.designCurrency ?? 0) + (amount ?? 0)
    await docSet("dc_account", accountId, acc, r)
    void key
    return { designCurrency: acc.designCurrency }
  }),
)

/** Sets Pass points for the account in the current season. */
app.post(
  "/internal/e2e/pass-points",
  admin(async ({ accountId, points }) => {
    const { passSeasonAt, seasonWindow } = await import("../../lib/game/mayorsPass")
    const r = getRedis()
    const def = passSeasonAt(Date.now())
    if (!def) throw new Error("no active pass season")
    const window = seasonWindow(def)
    const seasonKey = `pass_season:${window.startsAt}`
    let season = await docGet<any>("pass_seasons", seasonKey, r)
    if (!season) {
      season = { id: randomUUID(), ...window }
      await docSet("pass_seasons", seasonKey, season, r)
    }
    const pkey = `${season.id}:${accountId}`
    const progress = (await docGet<any>("pass_progress", pkey, r)) ?? {
      points: 0,
      premiumUnlocked: false,
      premiumPlusUnlocked: false,
      weekIndex: 0,
      weeklyPoints: 0,
      claims: { free: [], premium: [], premium_plus: [] },
    }
    progress.points = points
    await docSet("pass_progress", pkey, progress, r)
    return { seasonId: season.id, points }
  }),
)

export default {
  fetch: (request: Request) => app.fetch(request),
}
