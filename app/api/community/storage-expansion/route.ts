import { reddit } from "@devvit/web/server"
import { z } from "zod"
import { withDatabaseGuard, isDatabaseUnavailable } from "@/lib/server/availability"
import { checkCsrf } from "@/lib/server/auth"
import { communityExpandStorage, runCommunityAction } from "@/lib/server/community"
import { errorResponse, logRejection, withAuth, withValidation } from "@/lib/server/http"
import { hashRequest } from "@/lib/server/idempotency"
import { COMMUNITY_ERRORS } from "@/lib/shared/community"
import { ERROR_CODES } from "@/lib/shared/errorCodes"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// Moderator-only: grants one shared-warehouse storage expansion on the community city.
// `cityVersion` is accepted for envelope parity with /api/community/action; the runner
// serializes on the stored version itself.
const BodySchema = z.strictObject({
  cityVersion: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  idempotencyKey: z.string().regex(/^[A-Za-z0-9._:-]{8,128}$/),
})

/** POST /api/community/storage-expansion: one storage expansion on the shared city (moderators). */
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
          kind: "expandStorage",
          idempotencyKey: body.idempotencyKey,
          requestHash: hashRequest({ kind: "expandStorage" }),
          apply: communityExpandStorage(),
          payload: {},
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
        console.error("community storage expansion failed", { requestId: ctx.requestId, accountId: ctx.accountId, err })
        logRejection(ctx.requestId, ctx.accountId, "action_not_applied")
        return errorResponse(503, ERROR_CODES.databaseUnavailable)
      }
    })(req, ctx)
  }),
)
