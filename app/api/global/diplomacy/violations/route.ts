import { z } from "zod"
import { checkCsrf } from "@/lib/server/auth"
import { withDatabaseGuard } from "@/lib/server/availability"
import { globalReportViolation, globalViolations } from "@/lib/server/globalDiplomacy"
import { globalResponse } from "@/lib/server/globalHttp"
import { errorResponse, logRejection, withAuth, withValidation } from "@/lib/server/http"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const CATEGORIES = ["treaty_breach", "trade_default", "shipment_loss", "sabotage", "other"] as const
const Schema = z
  .object({
    reportedCityId: z.string().min(1).max(64),
    category: z.enum(CATEGORIES),
    description: z.string().min(1).max(2000),
    treatyId: z.string().max(64).optional(),
    evidence: z.array(z.object({ type: z.string().max(32), id: z.string().max(128) }).strict()).max(10).optional(),
    idempotencyKey: z.string().min(1).max(128).optional(),
  })
  .strict()

/** GET /api/global/diplomacy/violations?role=&status= */
export const GET = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    const params = new URL(req.url).searchParams
    const query: Record<string, string> = {}
    const role = params.get("role")
    const status = params.get("status")
    if (role === "reported" || role === "reported_by") query.role = role
    if (status) query.status = status
    return globalResponse(ctx, await globalViolations(query))
  }),
)

/** POST /api/global/diplomacy/violations: report a violation with evidence refs. */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    return withValidation(Schema, async (_req, body) => globalResponse(ctx, await globalReportViolation(body)))(req, ctx)
  }),
)
