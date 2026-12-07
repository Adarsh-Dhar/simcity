import { z } from "zod"
import { checkCsrf } from "@/lib/server/auth"
import { withDatabaseGuard } from "@/lib/server/availability"
import { globalRespondInvitation } from "@/lib/server/globalDiplomacy"
import { globalResponse } from "@/lib/server/globalHttp"
import { errorResponse, logRejection, withAuth, withValidation } from "@/lib/server/http"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const Schema = z.object({ accept: z.boolean() }).strict()

/** POST /api/global/diplomacy/invitations/:invitationId/respond */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx, route: { params: Promise<{ invitationId: string }> }) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    const { invitationId } = await route.params
    return withValidation(Schema, async (_req, body) => globalResponse(ctx, await globalRespondInvitation(invitationId, body.accept)))(req, ctx)
  }),
)
