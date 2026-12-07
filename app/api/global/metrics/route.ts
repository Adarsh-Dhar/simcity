import { withDatabaseGuard } from "@/lib/server/availability"
import { globalMetricDefs } from "@/lib/server/globalCompetitions"
import { globalResponse } from "@/lib/server/globalHttp"
import { withAuth } from "@/lib/server/http"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/global/metrics: documented metric definitions (source, unit, freshness, normalisation). */
export const GET = withDatabaseGuard(withAuth(async (_req, ctx) => globalResponse(ctx, await globalMetricDefs())))
