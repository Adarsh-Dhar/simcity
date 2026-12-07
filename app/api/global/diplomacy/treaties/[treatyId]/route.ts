import { withDatabaseGuard } from "@/lib/server/availability"
import { globalTreatyDetail } from "@/lib/server/globalDiplomacy"
import { globalResponse } from "@/lib/server/globalHttp"
import { withAuth } from "@/lib/server/http"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/global/diplomacy/treaties/:treatyId: treaty + version history + events. */
export const GET = withDatabaseGuard(
  withAuth(async (_req, ctx, route: { params: Promise<{ treatyId: string }> }) => {
    const { treatyId } = await route.params
    return globalResponse(ctx, await globalTreatyDetail(treatyId))
  }),
)
