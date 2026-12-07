import { z } from "zod"
import { checkCsrf } from "@/lib/server/auth"
import { withDatabaseGuard } from "@/lib/server/availability"
import { globalDecideTreasuryOp } from "@/lib/server/globalGovernance"
import { globalResponse } from "@/lib/server/globalHttp"
import { errorResponse, logRejection, withAuth, withValidation } from "@/lib/server/http"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const Schema = z.object({ approve: z.boolean().optional() }).strict()

/** POST /api/global/governance/treasury-ops/:opId/decide: approve+execute or reject (approver != proposer). */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx, route: { params: Promise<{ opId: string }> }) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    const { opId } = await route.params
    return withValidation(Schema, async (_req, body) => globalResponse(ctx, await globalDecideTreasuryOp(opId, body.approve !== false)))(req, ctx)
  }),
)
