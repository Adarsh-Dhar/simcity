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
  // onAppInstall trigger: ensure the install's first game post exists.
  return c.json({ ok: true })
})

app.post("/internal/menu/create-post", async (c) => {
  const subredditName = context.subredditName

  if (!subredditName) {
    return c.json({ showToast: "Could not identify the subreddit." }, 400)
  }

  try {
    const post = await reddit.submitCustomPost({
      subredditName,
      title: "SimCity — Build Your City",
      entry: "default",
      textFallback: {
        text: "Play SimCity and build your own city!",
      },
    })

    console.log("SimCity post created:", post.id)

    return c.json({ showToast: "SimCity game post created successfully!" })
  } catch (error) {
    console.error("Failed to create SimCity post:", error)

    return c.json({
      showToast: "Could not create the game post. Check server logs.",
    }, 500)
  }
})

app.post("/internal/scheduler/daily", async (c) => {
  // Daily rollover: expire orders, settle events/seasons/city wars, refresh leaderboards.
  const { expireDueOrders } = await import("../../lib/server/market")
  const { expireDueContracts } = await import("../../lib/server/contracts")
  const { settleDueProjects } = await import("../../lib/server/projects")
  const { settleDueEvents } = await import("../../lib/server/regionEvents")
  const { settleDueRounds, processDueRewards, processMonsterStrikes, sweepCityWars } = await import("../../lib/server/cityWars")
  const { refreshLeaderboards } = await import("../../lib/server/leaderboards")
  const now = Date.now()
  const results = await Promise.allSettled([
    expireDueOrders(now),
    expireDueContracts(now),
    settleDueProjects(now),
    settleDueEvents(now),
    settleDueRounds(now),
    processDueRewards(now),
    processMonsterStrikes(now),
    sweepCityWars(now),
    refreshLeaderboards(0),
  ])
  return c.json({ ok: true, results: results.map((r) => (r.status === "fulfilled" ? r.value : String(r.reason))) })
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
