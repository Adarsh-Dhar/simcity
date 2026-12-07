import { z } from "zod"
import { checkCsrf } from "@/lib/server/auth"
import { withDatabaseGuard } from "@/lib/server/availability"
import { globalSubmissions, globalSubmitDesign } from "@/lib/server/globalCompetitions"
import { globalResponse } from "@/lib/server/globalHttp"
import { errorResponse, logRejection, withAuth, withValidation } from "@/lib/server/http"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const Schema = z
  .object({
    title: z.string().min(1).max(140),
    caption: z.string().max(2000).optional(),
    snapshotVersion: z.number().int().positive().optional(),
    idempotencyKey: z.string().min(1).max(128).optional(),
  })
  .strict()

/** GET /api/global/seasons/:seasonId/submissions: entries + vote counts. */
export const GET = withDatabaseGuard(
  withAuth(async (_req, ctx, route: { params: Promise<{ seasonId: string }> }) => {
    const { seasonId } = await route.params
    return globalResponse(ctx, await globalSubmissions(seasonId))
  }),
)

/** POST /api/global/seasons/:seasonId/submissions: enter a design competition. */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx, route: { params: Promise<{ seasonId: string }> }) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    const { seasonId } = await route.params
    return withValidation(Schema, async (_req, body) => globalResponse(ctx, await globalSubmitDesign(seasonId, body)))(req, ctx)
  }),
)
