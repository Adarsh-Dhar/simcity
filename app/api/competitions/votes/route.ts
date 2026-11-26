import { z } from "zod"
import { checkCsrf } from "@/lib/server/auth"
import { withDatabaseGuard } from "@/lib/server/availability"
import { voteOnSubmission } from "@/lib/server/competitions"
import { competitionFailureResponse } from "@/lib/server/competitionsHttp"
import { errorResponse, logRejection, okResponse, withAuth, withValidation } from "@/lib/server/http"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const VoteSchema = z.object({ submissionAccountId: z.uuid() }).strict()

/** POST /api/competitions/votes: one vote on another Player's submission (Req 27.4-27.6). */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    return withValidation(VoteSchema, async (_req, body) => {
      const r = await voteOnSubmission(ctx.accountId, body.submissionAccountId)
      if (!r.ok) return competitionFailureResponse(ctx, r)
      return okResponse({ votes: r.votes })
    })(req, ctx)
  }),
)
