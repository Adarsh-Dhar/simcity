import { withDatabaseGuard } from "@/lib/server/availability"
import { globalProfile } from "@/lib/server/global"
import { globalResponse } from "@/lib/server/globalHttp"
import { withAuth } from "@/lib/server/http"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/global/cities/:cityId: public global city profile. */
export const GET = withDatabaseGuard(
  withAuth(async (req, ctx, route: { params: Promise<{ cityId: string }> }) => {
    const { cityId } = await route.params
    return globalResponse(ctx, await globalProfile(cityId))
  }),
)
