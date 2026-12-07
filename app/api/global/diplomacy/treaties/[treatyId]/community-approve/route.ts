import { z } from "zod"
import { checkCsrf } from "@/lib/server/auth"
import { withDatabaseGuard } from "@/lib/server/availability"
import { globalCommunityApproveTreaty } from "@/lib/server/globalDiplomacy"
import { globalResponse } from "@/lib/server/globalHttp"
import { errorResponse, logRejection, withAuth, withValidation } from "@/lib/server/http"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const Schema = z.object({ version: z.number().int().positive() }).strict()

/** POST /api/global/diplomacy/treaties/:treatyId/community-approve: attest this community's poll passed. */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx, route: { params: Promise<{ treatyId: string }> }) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    const { treatyId } = await route.params
    return withValidation(Schema, async (_req, body) => globalResponse(ctx, await globalCommunityApproveTreaty(treatyId, body.version)))(req, ctx)
  }),
)
