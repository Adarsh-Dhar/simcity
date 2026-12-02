import { z } from "zod"
import { LEADERBOARD_METRICS } from "@/lib/game/leaderboard"
import { withDatabaseGuard } from "@/lib/server/availability"
import { errorResponse, okResponse, withAuth } from "@/lib/server/http"
import { accountRegion, getLeaderboard } from "@/lib/server/leaderboards"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const QuerySchema = z.object({
  metric: z.enum(LEADERBOARD_METRICS),
  scope: z.enum(["all", "region", "friends"]),
  regionId: z.uuid().optional(),
})
/**
 * GET /api/leaderboards/:metric?scope=all|region|friends[&regionId=]: the top 100 and the
 * caller's own rank for one Leaderboard (Req 21.1-21.5). `scope=region` uses the
 * caller's Region; `regionId` selects any Region.
 */
export const GET = withDatabaseGuard(
  withAuth(async (req, ctx, route: { params: Promise<{ metric: string }> }) => {
    const { metric } = await route.params
    const params = new URL(req.url).searchParams
    const parsed = QuerySchema.safeParse({
      metric,
      scope: params.get("scope") ?? "all",
      regionId: params.get("regionId") ?? undefined,
    })
    if (!parsed.success) return errorResponse(400, ERROR_CODES.invalidRequest, { metric: "invalid" })
    let regionId: string | null = parsed.data.regionId ?? null
    if (!regionId && parsed.data.scope === "region") {
      regionId = await accountRegion(ctx.accountId)
      if (!regionId) return errorResponse(404, ERROR_CODES.notFound, { region: "no_region" })
    }
    const result = await getLeaderboard(parsed.data.metric, regionId, ctx.accountId, parsed.data.scope === "friends")
    return okResponse(result, { headers: { "Cache-Control": "no-store" } })
  }),
)
