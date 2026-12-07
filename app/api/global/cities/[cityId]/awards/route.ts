import { withDatabaseGuard } from "@/lib/server/availability"
import { globalCityAwards } from "@/lib/server/globalCompetitions"
import { globalResponse } from "@/lib/server/globalHttp"
import { withAuth } from "@/lib/server/http"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/global/cities/:cityId/awards: a city's honour roll. */
export const GET = withDatabaseGuard(
  withAuth(async (_req, ctx, route: { params: Promise<{ cityId: string }> }) => {
    const { cityId } = await route.params
    return globalResponse(ctx, await globalCityAwards(cityId))
  }),
)
