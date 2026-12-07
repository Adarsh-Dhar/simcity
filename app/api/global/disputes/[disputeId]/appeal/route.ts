import { z } from "zod"
import { checkCsrf } from "@/lib/server/auth"
import { withDatabaseGuard } from "@/lib/server/availability"
import { globalAppealDispute } from "@/lib/server/globalGovernance"
import { globalResponse } from "@/lib/server/globalHttp"
import { errorResponse, logRejection, withAuth, withValidation } from "@/lib/server/http"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const Schema = z.object({ body: z.string().max(2000).optional() }).strict()

/** POST /api/global/disputes/:disputeId/appeal: one appeal per party per dispute. */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx, route: { params: Promise<{ disputeId: string }> }) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    const { disputeId } = await route.params
    return withValidation(Schema, async (_req, body) => globalResponse(ctx, await globalAppealDispute(disputeId, body)))(req, ctx)
  }),
)
