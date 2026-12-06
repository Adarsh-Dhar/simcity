import { reddit } from "@devvit/web/server"
import { z } from "zod"
import { withDatabaseGuard, isDatabaseUnavailable } from "@/lib/server/availability"
import { checkCsrf } from "@/lib/server/auth"
import { CityActionSchema, engineCallFor, stripClientTimestamps } from "@/lib/server/cityActions"
import { runCommunityAction } from "@/lib/server/community"
import { errorResponse, logRejection, withAuth, withValidation } from "@/lib/server/http"
import { hashRequest } from "@/lib/server/idempotency"
import { COMMUNITY_ERRORS } from "@/lib/shared/community"
import { ERROR_CODES } from "@/lib/shared/errorCodes"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// Same strict schema as /api/city/action. `cityVersion` is still required by the schema (the client
// sends it) but the community runner ignores it: concurrency is handled server-side.
const BodySchema = z.preprocess(stripClientTimestamps, CityActionSchema)

/** POST /api/community/action: one allowlisted City Action against the shared city, paid from the player's wallet. */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    return withValidation(BodySchema, async (_req, body) => {
      try {
        const username = (await reddit.getCurrentUsername().catch(() => undefined)) ?? ctx.accountId
        const result = await runCommunityAction({
          playerId: ctx.accountId,
          username,
          kind: body.kind,
          idempotencyKey: body.idempotencyKey,
          requestHash: hashRequest({ kind: body.kind, payload: body.payload }),
          apply: engineCallFor(body),
          payload: body.payload,
        })
        switch (result.kind) {
          case "applied":
            return Response.json({ ok: true, ...result.body })
          case "replayed":
            return Response.json(result.body)
          case "rejected":
            logRejection(ctx.requestId, ctx.accountId, result.code)
            return Response.json({ ok: false, error: result.code, message: result.message, serverTime: result.serverTime })
          case "key_reuse":
            logRejection(ctx.requestId, ctx.accountId, "idempotency_key_reuse")
            return errorResponse(409, ERROR_CODES.invalidRequest, { idempotencyKey: "key_reused_with_different_content" })
          case "busy":
            return Response.json({ ok: false, error: COMMUNITY_ERRORS.busy, message: "The city is busy. Try again.", serverTime: result.serverTime }, { status: 503 })
          case "newer_version":
            return errorResponse(409, ERROR_CODES.newerVersion)
          case "not_found":
            return errorResponse(404, ERROR_CODES.notFound)
        }
      } catch (err) {
        if (isDatabaseUnavailable(err)) throw err
        console.error("community action failed", { requestId: ctx.requestId, accountId: ctx.accountId, kind: body.kind, err })
        logRejection(ctx.requestId, ctx.accountId, "action_not_applied")
        return errorResponse(503, ERROR_CODES.databaseUnavailable)
      }
    })(req, ctx)
  }),
)
