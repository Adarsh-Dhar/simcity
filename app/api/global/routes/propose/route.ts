import { z } from "zod"
import { checkCsrf } from "@/lib/server/auth"
import { withDatabaseGuard } from "@/lib/server/availability"
import { globalProposeRoute } from "@/lib/server/globalTransport"
import { globalResponse } from "@/lib/server/globalHttp"
import { errorResponse, logRejection, withAuth, withValidation } from "@/lib/server/http"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const Schema = z
  .object({
    toCityId: z.string().min(1).max(64),
    mode: z.enum(["road", "railway", "sea", "air", "bridge"]),
    capacity: z.number().int().positive().max(1_000_000),
    durationMs: z.number().int().positive(),
    buildMs: z.number().int().positive().optional(),
    costCc: z.number().int().positive(),
    maintenanceFeeCc: z.number().int().nonnegative().optional(),
    maintenanceIntervalMs: z.number().int().positive().optional(),
    idempotencyKey: z.string().min(1).max(128).optional(),
  })
  .strict()

/** POST /api/global/routes/propose: propose a bilateral route (either endpoint city). */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    return withValidation(Schema, async (_req, body) =>
      globalResponse(ctx, await globalProposeRoute(body)),
    )(req, ctx)
  }),
)
