import { z } from "zod"
import { checkCsrf } from "@/lib/server/auth"
import { withDatabaseGuard } from "@/lib/server/availability"
import { globalReviseTreaty } from "@/lib/server/globalDiplomacy"
import { globalResponse } from "@/lib/server/globalHttp"
import { errorResponse, logRejection, withAuth, withValidation } from "@/lib/server/http"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const Schema = z
  .object({
    kind: z.enum(["friendship", "trade", "transport", "economic_alliance", "exclusive_trade", "defence", "research"]).optional(),
    terms: z.record(z.string(), z.unknown()).optional(),
    benefits: z.record(z.string(), z.number().int()).optional(),
    obligations: z.record(z.string(), z.unknown()).optional(),
    durationMs: z.number().int().positive().nullable().optional(),
    renewal: z.enum(["none", "auto"]).optional(),
    noticeMs: z.number().int().nonnegative().optional(),
    cancelPenaltyBps: z.number().int().min(0).max(10000).optional(),
    bondCc: z.number().int().nonnegative().optional(),
    requiresCommunityVote: z.boolean().optional(),
  })
  .strict()

/** POST /api/global/diplomacy/treaties/:treatyId/revise: counterproposal (new version, approvals reset). */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx, route: { params: Promise<{ treatyId: string }> }) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    const { treatyId } = await route.params
    return withValidation(Schema, async (_req, body) => globalResponse(ctx, await globalReviseTreaty(treatyId, body)))(req, ctx)
  }),
)
