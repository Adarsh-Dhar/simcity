import { withDatabaseGuard } from "@/lib/server/availability"
import { globalRouteDetail } from "@/lib/server/globalTransport"
import { globalResponse } from "@/lib/server/globalHttp"
import { withAuth } from "@/lib/server/http"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/global/routes/:routeId: route detail incl. capacity usage. */
export const GET = withDatabaseGuard(
  withAuth(async (_req, ctx, route: { params: Promise<{ routeId: string }> }) => {
    const { routeId } = await route.params
    return globalResponse(ctx, await globalRouteDetail(routeId))
  }),
)
