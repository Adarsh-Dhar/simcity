import { z } from "zod"
import { checkCsrf } from "@/lib/server/auth"
import { isDatabaseUnavailable, withDatabaseGuard } from "@/lib/server/availability"
import { errorResponse, logRejection, okResponse, withAuth, withValidation, type RequestContext } from "@/lib/server/http"
import { cancelOrder, listOrders, listRegionListings, placeOrder, type MarketFailure } from "@/lib/server/market"
import { ERROR_CODES } from "@/lib/shared/errorCodes"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const PlaceSchema = z
  .object({
    side: z.enum(["buy", "sell"]),
    itemId: z.string().min(1).max(64),
    quantity: z.number(),
    unitPrice: z.number(),
    listingId: z.uuid().optional(),
    idempotencyKey: z.string().min(1).max(64).optional(),
  })
  .strict()

const CancelSchema = z.object({ orderId: z.uuid() }).strict()

const StatusSchema = z.enum(["open", "filled", "cancelled", "expired"])

function failureResponse(ctx: RequestContext, f: MarketFailure): Response {
  logRejection(ctx.requestId, ctx.accountId, f.error)
  if (f.error === ERROR_CODES.rateLimited) {
    return errorResponse(429, f.error, undefined, { "Retry-After": String(Math.max(1, f.retryAfterSeconds ?? 1)) })
  }
  const status =
    f.error === ERROR_CODES.notFound ? 404 : f.error === ERROR_CODES.versionConflict ? 409 : 400
  return errorResponse(status, f.error, f.fields)
}

function notApplied(ctx: RequestContext, err: unknown): Response {
  if (isDatabaseUnavailable(err)) throw err
  // The transaction rolled back, so no item or Simoleons moved (Req 14.7).
  logRejection(ctx.requestId, ctx.accountId, "market_not_applied")
  return errorResponse(503, ERROR_CODES.databaseUnavailable)
}

/** GET /api/market/orders: the Account's orders (optional `?status=`). */
export const GET = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    const params = new URL(req.url).searchParams
    // `?scope=region`: other Players' open Sell_Listings in this Region (Global_Trade_HQ).
    if (params.get("scope") === "region") {
      const listings = await listRegionListings(ctx.accountId)
      return okResponse({ listings }, { headers: { "Cache-Control": "no-store" } })
    }
    const raw = params.get("status")
    const status = raw === null ? undefined : StatusSchema.safeParse(raw)
    if (status && !status.success) return errorResponse(400, ERROR_CODES.invalidRequest, { status: "invalid" })
    const orders = await listOrders(ctx.accountId, { status: status?.data })
    return okResponse({ orders }, { headers: { "Cache-Control": "no-store" } })
  }),
)

/** POST /api/market/orders: places a Sell_Listing or Buy_Order and matches it (Req 13, 14, 18). */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    return withValidation(PlaceSchema, async (_req, body) => {
      try {
        const r = await placeOrder({ accountId: ctx.accountId, ...body })
        if (!r.ok) return failureResponse(ctx, r)
        return okResponse({
          order: r.order,
          executions: r.executions,
          city: r.city,
          cityVersion: r.cityVersion,
          serverTime: r.serverTime,
        })
      } catch (err) {
        return notApplied(ctx, err)
      }
    })(req, ctx)
  }),
)

/** DELETE /api/market/orders: cancels an open order and returns its Escrow (Req 13.9, 18.8). */
export const DELETE = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    return withValidation(CancelSchema, async (_req, body) => {
      try {
        const r = await cancelOrder({ accountId: ctx.accountId, orderId: body.orderId })
        if (!r.ok) return failureResponse(ctx, r)
        return okResponse({ order: r.order, city: r.city, cityVersion: r.cityVersion, serverTime: r.serverTime })
      } catch (err) {
        return notApplied(ctx, err)
      }
    })(req, ctx)
  }),
)
