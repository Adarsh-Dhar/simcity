import { z } from "zod"
import { checkCsrf } from "@/lib/server/auth"
import { withDatabaseGuard } from "@/lib/server/availability"
import { globalRespondProject } from "@/lib/server/globalProjects"
import { globalResponse } from "@/lib/server/globalHttp"
import { errorResponse, logRejection, withAuth, withValidation } from "@/lib/server/http"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const Schema = z.object({ response: z.enum(["approve", "decline"]) }).strict()

/** POST /api/global/projects/:projectId/respond: participant approval. */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx, route: { params: Promise<{ projectId: string }> }) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    const { projectId } = await route.params
    return withValidation(Schema, async (_req, body) => globalResponse(ctx, await globalRespondProject(projectId, body.response)))(req, ctx)
  }),
)
