import { withDatabaseGuard } from "@/lib/server/availability"
import { globalListRoutes, globalRouteGraph } from "@/lib/server/globalTransport"
import { globalResponse } from "@/lib/server/globalHttp"
import { withAuth } from "@/lib/server/http"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const STATUSES = new Set(["under_construction", "active", "suspended", "disrupted", "maintenance_overdue", "retired"])
const MODES = new Set(["road", "railway", "sea", "air", "bridge"])

/** GET /api/global/routes: route list (?status=,&mode=) or ?graph=1 for nodes+edges. */
export const GET = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    const params = new URL(req.url).searchParams
    if (params.get("graph") === "1") return globalResponse(ctx, await globalRouteGraph())
    const query: Record<string, string> = {}
    const status = params.get("status")
    const mode = params.get("mode")
    if (status && STATUSES.has(status)) query.status = status
    if (mode && MODES.has(mode)) query.mode = mode
    return globalResponse(ctx, await globalListRoutes(query))
  }),
)
