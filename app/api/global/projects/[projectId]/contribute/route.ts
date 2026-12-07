import { z } from "zod"
import { checkCsrf } from "@/lib/server/auth"
import { withDatabaseGuard } from "@/lib/server/availability"
import { globalContributeProject } from "@/lib/server/globalProjects"
import { globalResponse } from "@/lib/server/globalHttp"
import { errorResponse, logRejection, withAuth, withValidation } from "@/lib/server/http"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const Schema = z
  .object({
    kind: z.enum(["cc", "material"]).optional(),
    amount: z.number().int().positive().optional(),
    itemId: z.string().min(1).max(64).optional(),
    quantity: z.number().int().positive().optional(),
    idempotencyKey: z.string().min(1).max(128).optional(),
  })
  .strict()

/** POST /api/global/projects/:projectId/contribute: CC escrow or material promise. */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx, route: { params: Promise<{ projectId: string }> }) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    const { projectId } = await route.params
    return withValidation(Schema, async (_req, body) => globalResponse(ctx, await globalContributeProject(projectId, body)))(req, ctx)
  }),
)
