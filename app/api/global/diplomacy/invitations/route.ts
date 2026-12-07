import { z } from "zod"
import { checkCsrf } from "@/lib/server/auth"
import { withDatabaseGuard } from "@/lib/server/availability"
import { globalInvite, globalInvitations } from "@/lib/server/globalDiplomacy"
import { globalResponse } from "@/lib/server/globalHttp"
import { errorResponse, logRejection, withAuth, withValidation } from "@/lib/server/http"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const Schema = z
  .object({
    toCityId: z.string().min(1).max(64),
    kind: z.enum(["mission", "treaty_interest"]).optional(),
    message: z.string().max(1000).optional(),
    idempotencyKey: z.string().min(1).max(128).optional(),
  })
  .strict()

/** GET /api/global/diplomacy/invitations?direction=&status= */
export const GET = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    const params = new URL(req.url).searchParams
    const query: Record<string, string> = {}
    const direction = params.get("direction")
    const status = params.get("status")
    if (direction === "sent" || direction === "received") query.direction = direction
    if (status) query.status = status
    return globalResponse(ctx, await globalInvitations(query))
  }),
)

/** POST /api/global/diplomacy/invitations: send a mission/treaty-interest invitation. */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    return withValidation(Schema, async (_req, body) => globalResponse(ctx, await globalInvite(body)))(req, ctx)
  }),
)
