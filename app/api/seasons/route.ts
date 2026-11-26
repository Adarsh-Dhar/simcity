import { withDatabaseGuard } from "@/lib/server/availability"
import { okResponse, withAuth } from "@/lib/server/http"
import { getSeason } from "@/lib/server/seasons"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/seasons: current Season, own progress and tier states (Req 27.9, 27.10). */
export const GET = withDatabaseGuard(
  withAuth(async (_req, ctx) => {
    const season = await getSeason(ctx.accountId)
    return okResponse({ season }, { headers: { "Cache-Control": "no-store" } })
  }),
)
