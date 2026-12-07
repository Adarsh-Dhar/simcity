import { z } from "zod"
import { checkCsrf } from "@/lib/server/auth"
import { withDatabaseGuard } from "@/lib/server/availability"
import { globalReviseProposal } from "@/lib/server/globalTransport"
import { globalResponse } from "@/lib/server/globalHttp"
import { errorResponse, logRejection, withAuth, withValidation } from "@/lib/server/http"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const Schema = z
  .object({
    mode: z.enum(["road", "railway", "sea", "air", "bridge"]).optional(),
    capacity: z.number().int().positive().max(1_000_000).optional(),
    durationMs: z.number().int().positive().optional(),
    buildMs: z.number().int().positive().optional(),
    costCc: z.number().int().positive().optional(),
    maintenanceFeeCc: z.number().int().nonnegative().optional(),
    maintenanceIntervalMs: z.number().int().positive().nullable().optional(),
    maintenanceGraceMs: z.number().int().nonnegative().optional(),
    idempotencyKey: z.string().min(1).max(128).optional(),
  })
  .strict()

/** POST /api/global/routes/proposals/:proposalId/revise: counterproposal — new version, stale approvals invalidated. */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx, route: { params: Promise<{ proposalId: string }> }) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    const { proposalId } = await route.params
    return withValidation(Schema, async (_req, body) =>
      globalResponse(ctx, await globalReviseProposal(proposalId, body, body.idempotencyKey)),
    )(req, ctx)
  }),
)
