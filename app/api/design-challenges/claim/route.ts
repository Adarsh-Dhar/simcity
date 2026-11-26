import { z } from "zod"
import { checkCsrf } from "@/lib/server/auth"
import { isDatabaseUnavailable, withDatabaseGuard } from "@/lib/server/availability"
import { claimChallengeReward } from "@/lib/server/designChallenges"
import { errorResponse, logRejection, okResponse, withAuth, withValidation } from "@/lib/server/http"
import { hashRequest } from "@/lib/server/idempotency"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const ClaimSchema = z
  .object({
    rewardId: z.string().regex(/^[a-z0-9_]{1,64}$/),
    idempotencyKey: z.string().regex(/^[A-Za-z0-9._:-]{8,128}$/),
  })
  .strict()
/** POST /api/design-challenges/claim: claims one reward-track entry (Req 14.6, 14.9). */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    return withValidation(ClaimSchema, async (_req, body) => {
      try {
        const r = await claimChallengeReward({
          accountId: ctx.accountId,
          rewardId: body.rewardId,
          idempotencyKey: body.idempotencyKey,
          requestHash: hashRequest({ op: "design_claim", rewardId: body.rewardId }),
        })
        if (r.ok) return okResponse(r.body)
        logRejection(ctx.requestId, ctx.accountId, r.error)
        return errorResponse(r.error === ERROR_CODES.notFound ? 404 : 400, r.error, r.fields)
      } catch (err) {
        if (isDatabaseUnavailable(err)) throw err
        logRejection(ctx.requestId, ctx.accountId, "design_claim_not_applied")
        return errorResponse(503, ERROR_CODES.databaseUnavailable)
      }
    })(req, ctx)
  }),
)
