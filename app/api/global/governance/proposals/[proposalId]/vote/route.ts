import { z } from "zod"
import { checkCsrf } from "@/lib/server/auth"
import { withDatabaseGuard } from "@/lib/server/availability"
import { globalVoteGov } from "@/lib/server/globalGovernance"
import { globalResponse } from "@/lib/server/globalHttp"
import { errorResponse, logRejection, withAuth, withValidation } from "@/lib/server/http"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const Schema = z.object({ vote: z.enum(["yes", "no", "abstain"]) }).strict()

/** POST /api/global/governance/proposals/:proposalId/vote: one valid vote per city. */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx, route: { params: Promise<{ proposalId: string }> }) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    const { proposalId } = await route.params
    return withValidation(Schema, async (_req, body) => globalResponse(ctx, await globalVoteGov(proposalId, body.vote)))(req, ctx)
  }),
)
