import { withDatabaseGuard } from "@/lib/server/availability"
import { globalListFollowing } from "@/lib/server/global"
import { globalResponse } from "@/lib/server/globalHttp"
import { withAuth } from "@/lib/server/http"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/global/me/following: cities the member follows + latest public activity. */
export const GET = withDatabaseGuard(
  withAuth(async (req, ctx) => globalResponse(ctx, await globalListFollowing())),
)
