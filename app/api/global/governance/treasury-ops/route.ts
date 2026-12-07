import { z } from "zod"
import { checkCsrf } from "@/lib/server/auth"
import { withDatabaseGuard } from "@/lib/server/availability"
import { globalProposeTreasuryOp, globalTreasuryOps } from "@/lib/server/globalGovernance"
import { globalResponse } from "@/lib/server/globalHttp"
import { errorResponse, logRejection, withAuth, withValidation } from "@/lib/server/http"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const Schema = z
  .object({
    action: z.enum(["issue", "allocate", "burn", "reserve_move"]),
    amountCc: z.number().int().positive(),
    params: z.record(z.string(), z.unknown()).optional(),
    idempotencyKey: z.string().min(1).max(128).optional(),
  })
  .strict()

/** GET /api/global/governance/treasury-ops: proposed/approved/executed ops. */
export const GET = withDatabaseGuard(withAuth(async (_req, ctx) => globalResponse(ctx, await globalTreasuryOps())))

/** POST /api/global/governance/treasury-ops: propose a treasury op (separate approver required). */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    return withValidation(Schema, async (_req, body) => globalResponse(ctx, await globalProposeTreasuryOp(body)))(req, ctx)
  }),
)
