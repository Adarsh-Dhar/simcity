import { z } from "zod"
import { checkCsrf } from "@/lib/server/auth"
import { withDatabaseGuard } from "@/lib/server/availability"
import { globalMarketplaceCreateListing, globalMarketplaceListings } from "@/lib/server/globalMarketplace"
import { globalResponse } from "@/lib/server/globalHttp"
import { errorResponse, logRejection, withAuth, withValidation } from "@/lib/server/http"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
import { reddit } from "@devvit/web/server"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const CreateSchema = z
  .object({
    materialId: z.string().min(1).max(64),
    materialName: z.string().min(1).max(80).optional(),
    category: z.string().min(1).max(40).optional(),
    quantity: z.number().int().positive().max(1_000_000),
    unitPriceCc: z.number().int().positive().max(1_000_000_000),
    idempotencyKey: z.string().min(8).max(128).optional(),
  })
  .strict()

async function actor(ctx: { accountId: string }) {
  const username = (await reddit.getCurrentUsername().catch(() => undefined)) ?? ctx.accountId
  return { accountId: ctx.accountId, username }
}

/** GET /api/global/marketplace/listings: browse the one global material marketplace. */
export const GET = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    const params = new URL(req.url).searchParams
    return globalResponse(
      ctx,
      await globalMarketplaceListings({
        search: params.get("search") ?? undefined,
        materialId: params.get("materialId") ?? undefined,
        category: params.get("category") ?? undefined,
        cityId: params.get("cityId") ?? undefined,
        limit: params.get("limit") ? Number(params.get("limit")) : undefined,
        offset: params.get("offset") ? Number(params.get("offset")) : undefined,
      }),
    )
  }),
)

/** POST /api/global/marketplace/listings: reserve warehouse units, then publish the listing. */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    return withValidation(CreateSchema, async (_req, body) =>
      globalResponse(ctx, await globalMarketplaceCreateListing(body, await actor(ctx)), (r) => ({
        listing: r.listing,
        city: r.city,
        cityVersion: r.cityVersion,
        serverTime: r.serverTime,
      })),
    )(req, ctx)
  }),
)
