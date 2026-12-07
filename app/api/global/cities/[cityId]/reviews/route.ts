import { withDatabaseGuard } from "@/lib/server/availability"
import { globalListReviews } from "@/lib/server/global"
import { globalResponse } from "@/lib/server/globalHttp"
import { withAuth } from "@/lib/server/http"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/global/cities/:cityId/reviews: public review list + aggregate. */
export const GET = withDatabaseGuard(
  withAuth(async (req, ctx, route: { params: Promise<{ cityId: string }> }) => {
    const { cityId } = await route.params
    const params = new URL(req.url).searchParams
    const query: Record<string, string> = {}
    for (const k of ["limit", "offset"]) {
      const v = params.get(k)
      if (v) query[k] = v
    }
    return globalResponse(ctx, await globalListReviews(cityId, query))
  }),
)
