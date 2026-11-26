import { z } from "zod"
import { checkCsrf } from "@/lib/server/auth"
import { isDatabaseUnavailable, withDatabaseGuard } from "@/lib/server/availability"
import { actOnContract } from "@/lib/server/contracts"
import { contractFailureResponse, idempotencyKeyField, resolveIdempotencyKey } from "@/lib/server/contractsHttp"
import { errorResponse, logRejection, okResponse, withAuth, withValidation } from "@/lib/server/http"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const ActionSchema = z.enum(["accept", "cancel", "decline"])
const BodySchema = z.object({ idempotencyKey: idempotencyKeyField }).strict()

/** POST /api/contracts/:id/:action where action is accept, cancel or decline (Req 16.5-16.10). */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx, route: { params: Promise<{ id: string; action: string }> }) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    const { id, action } = await route.params
    const parsedAction = ActionSchema.safeParse(action)
    if (!z.uuid().safeParse(id).success) return errorResponse(404, ERROR_CODES.notFound)
    if (!parsedAction.success) return errorResponse(404, ERROR_CODES.notFound)
    return withValidation(BodySchema, async (_req, body) => {
      const key = resolveIdempotencyKey(req, body.idempotencyKey)
      if (!key.ok) return errorResponse(400, ERROR_CODES.invalidRequest, key.fields)
      try {
        const r = await actOnContract({
          accountId: ctx.accountId,
          contractId: id,
          action: parsedAction.data,
          idempotencyKey: key.key,
        })
        if (!r.ok) return contractFailureResponse(ctx, r)
        return okResponse({ contract: r.contract, city: r.city, cityVersion: r.cityVersion, serverTime: r.serverTime })
      } catch (err) {
        if (isDatabaseUnavailable(err)) throw err
        logRejection(ctx.requestId, ctx.accountId, "contract_not_applied")
        return errorResponse(503, ERROR_CODES.databaseUnavailable)
      }
    })(req, ctx)
  }),
)
