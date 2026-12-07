import { withDatabaseGuard } from "@/lib/server/availability"
import { globalAwardBoard } from "@/lib/server/globalCompetitions"
import { globalResponse } from "@/lib/server/globalHttp"
import { withAuth } from "@/lib/server/http"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/global/awards?limit=: public award history board. */
export const GET = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    const limit = Number(new URL(req.url).searchParams.get("limit")) || undefined
    return globalResponse(ctx, await globalAwardBoard(limit))
  }),
)
