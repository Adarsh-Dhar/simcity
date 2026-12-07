import { z } from "zod"
import { checkCsrf } from "@/lib/server/auth"
import { withDatabaseGuard } from "@/lib/server/availability"
import { currentUsername } from "@/lib/server/auth"
import { globalSetBookmark } from "@/lib/server/global"
import { globalResponse } from "@/lib/server/globalHttp"
import { errorResponse, logRejection, okResponse, withAuth, withValidation } from "@/lib/server/http"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const Schema = z.object({ save: z.boolean() }).strict()

/** POST /api/global/cities/:cityId/bookmark: `{save}` saves or removes a bookmark. */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx, route: { params: Promise<{ cityId: string }> }) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    const { cityId } = await route.params
    return withValidation(Schema, async (_req, body) => {
      const r = await globalSetBookmark(cityId, body.save, currentUsername() ?? "unknown")
      return globalResponse(ctx, r, (j) => ({ bookmarked: (j as { bookmarked?: boolean }).bookmarked === true }))
    })(req, ctx)
  }),
)
