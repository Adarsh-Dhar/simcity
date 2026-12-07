import { withDatabaseGuard } from "@/lib/server/availability"
import { globalReputationBoard } from "@/lib/server/globalDiplomacy"
import { globalResponse } from "@/lib/server/globalHttp"
import { withAuth } from "@/lib/server/http"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/global/diplomacy/reputation?limit=: reputation leaderboard (public). */
export const GET = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    const limit = Number(new URL(req.url).searchParams.get("limit")) || undefined
    return globalResponse(ctx, await globalReputationBoard(limit))
  }),
)
