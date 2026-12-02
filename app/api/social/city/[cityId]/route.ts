import { z } from "zod"
import { withDatabaseGuard } from "@/lib/server/availability"
import { errorResponse, logRejection, okResponse, withAuth } from "@/lib/server/http"
import { getCitySocial } from "@/lib/server/social"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/social/city/:cityId: reaction counts, the caller's reaction and follow state for one city. */
export const GET = withDatabaseGuard(
  withAuth(async (_req, ctx, route: { params: Promise<{ cityId: string }> }) => {
    const { cityId } = await route.params
    if (!z.uuid().safeParse(cityId).success) return errorResponse(400, ERROR_CODES.invalidRequest, { cityId: "invalid" })
    const r = await getCitySocial(cityId, ctx.accountId)
    if (!r.ok) {
      logRejection(ctx.requestId, ctx.accountId, r.error)
      return errorResponse(404, r.error)
    }
    const { ok: _ok, ...social } = r
    return okResponse({ social }, { headers: { "Cache-Control": "no-store" } })
  }),
)
