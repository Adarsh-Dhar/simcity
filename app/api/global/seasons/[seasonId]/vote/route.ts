import { z } from "zod"
import { checkCsrf } from "@/lib/server/auth"
import { withDatabaseGuard } from "@/lib/server/availability"
import { globalVoteDesign } from "@/lib/server/globalCompetitions"
import { globalResponse } from "@/lib/server/globalHttp"
import { errorResponse, logRejection, withAuth, withValidation } from "@/lib/server/http"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const Schema = z.object({ submissionId: z.string().min(1).max(64) }).strict()

/** POST /api/global/seasons/:seasonId/vote: one valid vote per member per competition. */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx, route: { params: Promise<{ seasonId: string }> }) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    const { seasonId } = await route.params
    return withValidation(Schema, async (_req, body) => globalResponse(ctx, await globalVoteDesign(seasonId, body.submissionId)))(req, ctx)
  }),
)
