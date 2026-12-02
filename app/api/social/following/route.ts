import { withDatabaseGuard } from "@/lib/server/availability"
import { okResponse, withAuth } from "@/lib/server/http"
import { listFollowing } from "@/lib/server/social"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/social/following: the mayors the caller follows, with their current level and population. */
export const GET = withDatabaseGuard(
  withAuth(async (_req, ctx) => {
    const following = await listFollowing(ctx.accountId)
    return okResponse({ following }, { headers: { "Cache-Control": "no-store" } })
  }),
)
