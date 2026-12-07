import { Hono } from "hono"
import { setSessionVerifier } from "../../lib/server/http"
import { devvitSessionVerifier } from "../../lib/server/auth"
import { context, reddit, createServer, getServerPort } from "@devvit/web/server"

/**
 * Devvit server entry. Mounts every existing `/api/...` route handler
 * (they are plain `Request -> Response` functions) onto a Hono app, wires
 * Reddit identity as the session, and exposes `/internal/...` endpoints for
 * triggers, menu items and the scheduler.
 */

setSessionVerifier(devvitSessionVerifier)

export const app = new Hono()

// Auto-mount all route handlers under app/api/**/route.ts.
// Vite's import.meta.glob keeps this file free of 79 manual imports.
const routeModules = import.meta.glob("../../app/api/**/route.ts", { eager: true }) as Record<
  string,
  Record<string, unknown>
>

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"] as const
const DISABLED_API_PREFIXES = ["market", "contracts", "clubs", "city-wars", "region/links"] as const

for (const [file, mod] of Object.entries(routeModules)) {
  const rel = file.split("/api/")[1]?.replace(/\/route\.ts$/, "") ?? ""
  if (!rel) continue
  const disabled = DISABLED_API_PREFIXES.some((prefix) => rel === prefix || rel.startsWith(`${prefix}/`))
  if (disabled) continue
  const path = "/api/" + rel.replace(/\[\.\.\.([^\]]+)\]/g, "*$1").replace(/\[([^\]]+)\]/g, ":$1")
  for (const method of METHODS) {
    const handler = mod[method]
    if (typeof handler !== "function") continue
    app.on(method, path, (c) => (handler as (req: Request) => Promise<Response> | Response)(c.req.raw))
  }
}

// ---------------------------------------------------------------------------
// Internal endpoints (triggers, menu items, scheduler) — POST /internal/...
// ---------------------------------------------------------------------------

app.post("/internal/health", (c) => c.json({ ok: true, serverTime: Date.now() }))

app.post("/internal/install", async (c) => {
  // onAppInstall trigger: create the one permanent game post and the shared city.
  try {
    const { ensureCommunityCity } = await import("../../lib/server/community")
    const { ensureGamePost } = await import("../../lib/server/gamePost")
    await ensureCommunityCity()
    const result = await ensureGamePost()
    // Mayor's World: register this installation's city with the shared service.
    // Best-effort — a missing/unreachable shared service must not fail install.
    const { ensureGlobalRegistration } = await import("../../lib/server/global")
    const g = await ensureGlobalRegistration().catch(() => ({ ok: false as const, error: "exception" }))
    return c.json({ ok: true, ...result, global: g.ok ? { cityId: g.install.cityId } : { error: "error" in g ? g.error : "failed" } })
  } catch (error) {
    console.error("install failed:", error)
    return c.json({ ok: false }, 500)
  }
})

app.post("/internal/global/heartbeat", async (c) => {
  // Hourly scheduler: keep the shared-service registration alive.
  try {
    const { globalHeartbeat } = await import("../../lib/server/global")
    const r = await globalHeartbeat()
    return c.json({ ok: r.ok, ...(r.ok ? {} : { error: r.error }) })
  } catch (error) {
    console.error("global heartbeat failed:", error)
    return c.json({ ok: false }, 500)
  }
})

app.post("/internal/menu/create-post", async (c) => {
  try {
    const { ensureGamePost } = await import("../../lib/server/gamePost")
    const result = await ensureGamePost()
    if (result.created) return c.json({ showToast: "Community city post created and pinned." })
    if (result.postId) return c.json({ showToast: "The community city post already exists." })
    return c.json({ showToast: "A post is already being created. Try again in a moment." })
  } catch (error) {
    console.error("Failed to create SimCity post:", error)
    return c.json({ showToast: "Could not create the game post. Check server logs." }, 500)
  }
})

app.post("/internal/scheduler/reputation", async (c) => {
  // Hourly: judge 24h-old tasks, update ranks, refresh the activity leaderboards.
  try {
    const { runReputationJob } = await import("../../lib/server/reputation")
    const result = await runReputationJob(Date.now())
    return c.json({ ok: true, ...result })
  } catch (error) {
    console.error("reputation job failed:", error)
    return c.json({ ok: false }, 500)
  }
})

app.post("/internal/scheduler/marketplace", async (c) => {
  // Hourly: retry pending marketplace escrows, inbound deliveries and returns.
  try {
    const { processMarketplaceSaga } = await import("../../lib/server/globalMarketplace")
    const result = await processMarketplaceSaga()
    return c.json({ ok: true, ...result })
  } catch (error) {
    console.error("marketplace saga failed:", error)
    return c.json({ ok: false }, 500)
  }
})

app.post("/internal/scheduler/daily", async (c) => {
  const { settleDueProjects } = await import("../../lib/server/projects")
  const { settleDueEvents } = await import("../../lib/server/regionEvents")
  const { refreshLeaderboards } = await import("../../lib/server/leaderboards")
  const { recordDailySnapshot, ensureCommunityCity } = await import("../../lib/server/community")
  const { ensureDayAllocation } = await import("../../lib/server/treasury")
  const { publishGlobalSnapshot } = await import("../../lib/server/global")

  const now = Date.now()

  const results = await Promise.allSettled([
    settleDueProjects(now),
    settleDueEvents(now),
    refreshLeaderboards(0),
    recordDailySnapshot(now),
    // Publish the allowlisted public snapshot to the Mayor's World network.
    publishGlobalSnapshot(now).then((r) => ({ globalSnapshot: r.ok ? r.snapshotVersion : r.error })),
    // Pre-warm today's treasury allocation (it is also created lazily on first use).
    ensureCommunityCity(now)
      .then(() => ensureDayAllocation(now))
      .then((a) => ({ allocationDay: a.day, dailyBudget: a.budget })),
  ])

  return c.json({
    ok: true,
    results: results.map((r) =>
      r.status === "fulfilled" ? r.value : String(r.reason)
    ),
  })
})

// Devvit calls the server entry as a fetch handler for /api and /internal.
export default {
  fetch: (request: Request) => app.fetch(request),
}

// Node-style fallback used by `devvit dev`/upload when it wraps createServer.
export const server = createServer(async (req, res) => {
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(chunk as Buffer)
  const url = `http://localhost${req.url ?? "/"}`
  const request = new Request(url, {
    method: req.method,
    headers: req.headers as Record<string, string>,
    body: chunks.length ? Buffer.concat(chunks) : undefined,
  })
  const response = await app.fetch(request)
  res.statusCode = response.status
  response.headers.forEach((value, key) => res.setHeader(key, value))
  const body = Buffer.from(await response.arrayBuffer())
  res.end(body)
})
