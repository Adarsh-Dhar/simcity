import { z } from "zod"
import { checkCsrf } from "@/lib/server/auth"
import { withDatabaseGuard } from "@/lib/server/availability"
import { globalTransfer } from "@/lib/server/globalEconomy"
import { globalResponse } from "@/lib/server/globalHttp"
import { errorResponse, logRejection, withAuth, withValidation } from "@/lib/server/http"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const Schema = z
  .object({
    toCityId: z.string().min(1).max(64),
    amount: z.number().int().positive(),
    idempotencyKey: z.string().min(1).max(128).optional(),
  })
  .strict()

/** POST /api/global/treasury/transfer: city-to-city CC transfer (integer minor units). */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    return withValidation(Schema, async (_req, body) =>
      globalResponse(ctx, await globalTransfer(body)),
    )(req, ctx)
  }),
)
