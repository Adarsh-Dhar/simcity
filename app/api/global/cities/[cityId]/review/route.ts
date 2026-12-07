import { z } from "zod"
import { checkCsrf, currentUsername } from "@/lib/server/auth"
import { withDatabaseGuard } from "@/lib/server/availability"
import { globalDeleteReview, globalUpsertReview } from "@/lib/server/global"
import { globalResponse } from "@/lib/server/globalHttp"
import { errorResponse, logRejection, withAuth, withValidation } from "@/lib/server/http"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const Schema = z
  .object({
    rating: z.number().int().min(1).max(5),
    title: z.string().max(120).optional(),
    body: z.string().max(2000).optional(),
  })
  .strict()

/** POST /api/global/cities/:cityId/review: create or edit the member's review (one active per member). */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx, route: { params: Promise<{ cityId: string }> }) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    const { cityId } = await route.params
    return withValidation(Schema, async (_req, body) => {
      const r = await globalUpsertReview(cityId, body, currentUsername() ?? "unknown")
      return globalResponse(ctx, r)
    })(req, ctx)
  }),
)

/** DELETE /api/global/cities/:cityId/review: remove the member's active review. */
export const DELETE = withDatabaseGuard(
  withAuth(async (req, ctx, route: { params: Promise<{ cityId: string }> }) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    const { cityId } = await route.params
    return globalResponse(ctx, await globalDeleteReview(cityId))
  }),
)
