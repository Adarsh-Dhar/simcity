import { withDatabaseGuard } from "@/lib/server/availability"
import { getCityWar } from "@/lib/server/cityWars"
import { competitionFailureResponse } from "@/lib/server/competitionsHttp"
import { okResponse, withAuth } from "@/lib/server/http"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/city-wars: the caller's Club round (current or latest), scores and reward states (Req 30.3, 30.5-30.8). */
export const GET = withDatabaseGuard(
  withAuth(async (_req, ctx) => {
    const r = await getCityWar(ctx.accountId)
    if (!r.ok) return competitionFailureResponse(ctx, r)
    return okResponse({ war: r.war, serverTime: r.serverTime }, { headers: { "Cache-Control": "no-store" } })
  }),
)
