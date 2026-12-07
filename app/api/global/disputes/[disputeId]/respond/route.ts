import { z } from "zod"
import { checkCsrf } from "@/lib/server/auth"
import { withDatabaseGuard } from "@/lib/server/availability"
import { globalRespondDispute } from "@/lib/server/globalGovernance"
import { globalResponse } from "@/lib/server/globalHttp"
import { errorResponse, logRejection, withAuth, withValidation } from "@/lib/server/http"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const Schema = z
  .object({
    body: z.string().max(4000).optional(),
    evidence: z.record(z.string(), z.unknown()).optional(),
  })
  .strict()

/** POST /api/global/disputes/:disputeId/respond: respondent evidence within window. */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx, route: { params: Promise<{ disputeId: string }> }) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    const { disputeId } = await route.params
    return withValidation(Schema, async (_req, body) => globalResponse(ctx, await globalRespondDispute(disputeId, body)))(req, ctx)
  }),
)
