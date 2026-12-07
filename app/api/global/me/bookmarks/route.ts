import { withDatabaseGuard } from "@/lib/server/availability"
import { globalListBookmarks } from "@/lib/server/global"
import { globalResponse } from "@/lib/server/globalHttp"
import { withAuth } from "@/lib/server/http"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/global/me/bookmarks: the member's saved global cities. */
export const GET = withDatabaseGuard(
  withAuth(async (req, ctx) => globalResponse(ctx, await globalListBookmarks())),
)
