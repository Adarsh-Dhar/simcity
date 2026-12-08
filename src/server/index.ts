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

/**
 * onCommentCreate trigger: `!` admin commands on the shared community city.
 * Only moderators of r/simcity_test may use them:
 *   !level <n>      set level (xp reset to 0 — the minimum for that level)
 *   !xp <n>         set xp progress within the current level
 *   !simoleons <n>  set Simoleons
 *   !citycash <n>   set City Cash
 *   !population <n> set population
 */
const ADMIN_COMMENT_SUBREDDIT = "simcity_test"
const ADMIN_COMMENT_COMMANDS: Record<string, string> = {
  level: "level",
  xp: "xp",
  simoleons: "simoleons",
  citycash: "cityCash",
  population: "population",
}

app.post("/internal/admin/comment", async (c) => {
  const raw = await c.req.text().catch(() => "")
  let body: Record<string, unknown> | null = null
  try {
    body = raw ? (JSON.parse(raw) as Record<string, unknown>) : null
  } catch {
    body = null
  }
  const comment = (body?.comment ?? {}) as Record<string, unknown>
  const text = String(comment.body ?? "").trim()
  if (!text.startsWith("!")) return c.json({ ok: true, ignored: "not_command" })

  // Devvit trigger payloads are protobuf-JSON; log the raw body once per
  // command attempt so shape mismatches are visible in playtest logs.
  const sub = (body?.subreddit ?? {}) as Record<string, unknown>
  const author = (body?.author ?? {}) as Record<string, unknown>
  let ctxSub = ""
  try {
    ctxSub = context.subredditName ?? ""
  } catch {
    ctxSub = ""
  }
  const subName = String(sub.name ?? ctxSub)
  const authorName = String(author.name ?? comment.author ?? "")
  console.log("[admin-comment]", JSON.stringify({ text, subName, authorName, keys: body ? Object.keys(body) : null }))

  const { applyCommunityAdminPatch, placeCommunityBuilding } = await import("../../lib/server/communityAdmin")

  // !place <buildingId> — engine-valid placement anywhere on the road network.
  const placeMatch = /^!place\s+([a-z0-9_]+)/i.exec(text)
  if (placeMatch) {
    if (subName !== ADMIN_COMMENT_SUBREDDIT || !authorName) {
      return c.json({ ok: true, ignored: "not_allowed" })
    }
    try {
      const mods = await reddit.getModerators({ subredditName: ADMIN_COMMENT_SUBREDDIT }).all()
      if (!mods.some((m) => m.username.toLowerCase() === authorName.toLowerCase())) {
        return c.json({ ok: true, ignored: "not_mod" })
      }
      const r = await placeCommunityBuilding(placeMatch[1].toLowerCase())
      console.log("[admin-comment] place result", JSON.stringify(r))
      return c.json(r.ok ? { ok: true, applied: r.applied } : { ok: false, error: r.error }, r.ok ? 200 : 400)
    } catch (error) {
      console.error("[admin-comment] place failed:", error)
      return c.json({ ok: false, error: "internal" }, 500)
    }
  }

  const match = /^!(\w+?)\s*(-?\d+(?:\.\d+)?)/.exec(text)
  if (!match) {
    console.log("[admin-comment] ignored: no command match")
    return c.json({ ok: true, ignored: "no_match" })
  }
  if (subName !== ADMIN_COMMENT_SUBREDDIT || !authorName) {
    console.log("[admin-comment] ignored: wrong subreddit or missing author", { subName, authorName })
    return c.json({ ok: true, ignored: "not_allowed" })
  }

  try {
    // Check mods directly against the known subreddit — context.subredditName
    // is not guaranteed inside trigger handlers, and isModerator() depends on it.
    const mods = await reddit.getModerators({ subredditName: ADMIN_COMMENT_SUBREDDIT }).all()
    const isMod = mods.some((m) => m.username.toLowerCase() === authorName.toLowerCase())
    if (!isMod) {
      console.log("[admin-comment] ignored: not a moderator", { authorName })
      return c.json({ ok: true, ignored: "not_mod" })
    }

    const field = ADMIN_COMMENT_COMMANDS[match[1].toLowerCase()]
    if (!field) {
      console.log("[admin-comment] ignored: unknown command", { cmd: match[1] })
      return c.json({ ok: true, ignored: "unknown_command" })
    }
    const value = Number(match[2])
    // Level patches omit xp — applyCommunityAdminPatch derives it from the
    // direction of the level change (min XP going up, max XP going down).
    const patch: Record<string, unknown> =
      field === "level" ? { level: value } : { [field]: value }
    const { applyCommunityAdminPatch } = await import("../../lib/server/communityAdmin")
    const r = await applyCommunityAdminPatch(patch)
    console.log("[admin-comment] result", JSON.stringify(r))
    return c.json({ ok: r.ok, ...(r.ok ? { applied: r.applied } : { error: r.error }) })
  } catch (error) {
    console.error("[admin-comment] failed:", error)
    return c.json({ ok: false, error: "internal" }, 500)
  }
})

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
