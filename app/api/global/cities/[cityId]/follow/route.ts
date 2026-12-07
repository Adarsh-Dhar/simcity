import { z } from "zod"
import { checkCsrf } from "@/lib/server/auth"
import { withDatabaseGuard } from "@/lib/server/availability"
import { currentUsername } from "@/lib/server/auth"
import { globalSetFollow } from "@/lib/server/global"
import { globalResponse } from "@/lib/server/globalHttp"
import { errorResponse, logRejection, withAuth, withValidation } from "@/lib/server/http"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const Schema = z.object({ follow: z.boolean() }).strict()

/** POST /api/global/cities/:cityId/follow: `{follow}` follows or unfollows a global city. */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx, route: { params: Promise<{ cityId: string }> }) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    const { cityId } = await route.params
    return withValidation(Schema, async (_req, body) => {
      const r = await globalSetFollow(cityId, body.follow, currentUsername() ?? "unknown")
      return globalResponse(ctx, r, (j) => ({ following: (j as { following?: boolean }).following === true }))
    })(req, ctx)
  }),
)
