import { withDatabaseGuard } from "@/lib/server/availability"
import { globalReputation } from "@/lib/server/globalDiplomacy"
import { globalResponse } from "@/lib/server/globalHttp"
import { withAuth } from "@/lib/server/http"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/global/diplomacy/reputation/:cityId: score + audited event history (public). */
export const GET = withDatabaseGuard(
  withAuth(async (_req, ctx, route: { params: Promise<{ cityId: string }> }) => {
    const { cityId } = await route.params
    return globalResponse(ctx, await globalReputation(cityId))
  }),
)
