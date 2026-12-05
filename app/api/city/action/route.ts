import { z } from "zod"
import { withDatabaseGuard, isDatabaseUnavailable } from "@/lib/server/availability"
import { checkCsrf } from "@/lib/server/auth"
import { CityActionSchema, engineCallFor, stripClientTimestamps } from "@/lib/server/cityActions"
import { errorResponse, logRejection, withAuth, withValidation } from "@/lib/server/http"
import { hashRequest } from "@/lib/server/idempotency"
import { runAction, toActionResponse } from "@/lib/server/pipeline"
import { ERROR_CODES } from "@/lib/shared/errorCodes"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// Client timestamps are dropped before validation (Req 9.3); unknown fields,
// including balances and system prices, fail the strict schemas (Req 10.6).
const BodySchema = z.preprocess(stripClientTimestamps, CityActionSchema)

/** POST /api/city/action: runs one Engine Action through the pipeline (Req 9.4, 9.7, 9.10, 9.11). */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    return withValidation(BodySchema, async (_req, body) => {
      try {
        const result = await runAction({
          accountId: ctx.accountId,
          cityVersion: body.cityVersion,
          idempotencyKey: body.idempotencyKey,
          requestHash: hashRequest({ kind: body.kind, payload: body.payload }),
          reason: body.kind,
          apply: engineCallFor(body),
        })
        return toActionResponse(ctx, result)
      } catch (err) {
        if (isDatabaseUnavailable(err)) throw err
        // Commit failure: the transaction rolled back, so nothing was applied (Req 8.12, 11.3).
        console.error("action commit failed", { requestId: ctx.requestId, accountId: ctx.accountId, kind: body.kind, err })
        logRejection(ctx.requestId, ctx.accountId, "action_not_applied")
        return errorResponse(503, ERROR_CODES.databaseUnavailable)
      }
    })(req, ctx)
  }),
)
