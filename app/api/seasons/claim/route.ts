import { z } from "zod"
import { checkCsrf } from "@/lib/server/auth"
import { withDatabaseGuard } from "@/lib/server/availability"
import { competitionFailureResponse } from "@/lib/server/competitionsHttp"
import { errorResponse, logRejection, okResponse, withAuth, withValidation } from "@/lib/server/http"
import { claimSeasonTier } from "@/lib/server/seasons"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const ClaimSchema = z.object({ tier: z.number().int().min(0).max(1000) }).strict()

/** POST /api/seasons/claim: claims a reached tier reward once (Req 27.10, 27.11). */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    return withValidation(ClaimSchema, async (_req, body) => {
      const r = await claimSeasonTier(ctx.accountId, body.tier)
      if (!r.ok) return competitionFailureResponse(ctx, r)
      return okResponse({ simoleons: r.simoleons })
    })(req, ctx)
  }),
)
