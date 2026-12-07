import { withDatabaseGuard } from "@/lib/server/availability"
import { globalChallengeProgress } from "@/lib/server/globalCompetitions"
import { globalResponse } from "@/lib/server/globalHttp"
import { withAuth } from "@/lib/server/http"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/global/seasons/:seasonId/challenge: live server-side progress. */
export const GET = withDatabaseGuard(
  withAuth(async (_req, ctx, route: { params: Promise<{ seasonId: string }> }) => {
    const { seasonId } = await route.params
    return globalResponse(ctx, await globalChallengeProgress(seasonId))
  }),
)
