import { withDatabaseGuard } from "@/lib/server/availability"
import { globalMissions } from "@/lib/server/globalDiplomacy"
import { globalResponse } from "@/lib/server/globalHttp"
import { withAuth } from "@/lib/server/http"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/global/diplomacy/missions?status= */
export const GET = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    const status = new URL(req.url).searchParams.get("status")
    return globalResponse(ctx, await globalMissions(status ? { status } : {}))
  }),
)
