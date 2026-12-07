import { withDatabaseGuard } from "@/lib/server/availability"
import { globalEventDetail } from "@/lib/server/globalGovernance"
import { globalResponse } from "@/lib/server/globalHttp"
import { withAuth } from "@/lib/server/http"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/global/events/:eventId: event + participants + effects + rewards. */
export const GET = withDatabaseGuard(
  withAuth(async (_req, ctx, route: { params: Promise<{ eventId: string }> }) => {
    const { eventId } = await route.params
    return globalResponse(ctx, await globalEventDetail(eventId))
  }),
)
