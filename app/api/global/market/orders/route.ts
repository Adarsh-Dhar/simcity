import { z } from "zod"
import { checkCsrf } from "@/lib/server/auth"
import { withDatabaseGuard } from "@/lib/server/availability"
import { globalPlaceOrder } from "@/lib/server/globalEconomy"
import { globalResponse } from "@/lib/server/globalHttp"
import { errorResponse, logRejection, withAuth, withValidation } from "@/lib/server/http"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const Schema = z
  .object({
    side: z.enum(["buy", "sell"]),
    itemId: z.string().min(1).max(64),
    quantity: z.number().int().positive().max(1_000_000),
    unitPrice: z.number().int().positive().optional(),
    maxUnitPrice: z.number().int().positive().optional(),
    idempotencyKey: z.string().min(1).max(128).optional(),
    expiresAt: z.number().int().positive().optional(),
  })
  .strict()

/** POST /api/global/market/orders: place a buy or sell order on the global book. */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    return withValidation(Schema, async (_req, body) =>
      globalResponse(ctx, await globalPlaceOrder(body)),
    )(req, ctx)
  }),
)
