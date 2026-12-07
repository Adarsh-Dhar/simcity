import { z } from "zod"
import { reddit } from "@devvit/web/server"
import { checkCsrf } from "@/lib/server/auth"
import { withDatabaseGuard } from "@/lib/server/availability"
import { globalMarketplaceCancelListing } from "@/lib/server/globalMarketplace"
import { globalResponse } from "@/lib/server/globalHttp"
import { errorResponse, logRejection, withAuth, withValidation } from "@/lib/server/http"
import { ERROR_CODES } from "@/lib/shared/errorCodes"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const Schema = z.object({ idempotencyKey: z.string().min(8).max(128).optional() }).strict()

/** POST /api/global/marketplace/listings/:listingId/cancel: cancel and queue unsold units for return. */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx, route: { params: Promise<{ listingId: string }> }) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    const { listingId } = await route.params
    const username = (await reddit.getCurrentUsername().catch(() => undefined)) ?? ctx.accountId
    return withValidation(Schema, async (_req, body) =>
      globalResponse(ctx, await globalMarketplaceCancelListing(listingId, body.idempotencyKey, { accountId: ctx.accountId, username })),
    )(req, ctx)
  }),
)
