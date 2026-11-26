import { z } from "zod"
import { checkCsrf } from "@/lib/server/auth"
import { isDatabaseUnavailable, withDatabaseGuard } from "@/lib/server/availability"
import { errorResponse, logRejection, okResponse, withAuth, withValidation } from "@/lib/server/http"
import { hashRequest } from "@/lib/server/idempotency"
import { transferBetweenCities } from "@/lib/server/satellite"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
// Quantities are checked by the Engine rules (positive integer within stock), so
// zero, negative and fractional values reach them and are rejected there (Req 26.8).
const TransferSchema = z
  .object({
    direction: z.enum(["to_satellite", "to_main"]),
    items: z.record(z.string().min(1).max(64), z.number()).refine((r) => Object.keys(r).length <= 64),
    themeId: z.string().min(1).max(64).optional(),
    cityVersion: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
    idempotencyKey: z.string().regex(/^[A-Za-z0-9._:-]{8,128}$/),
  })
  .strict()
/** POST /api/city/transfer: moves items between the City and its Satellite_City atomically (Req 26.6-26.8). */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    return withValidation(TransferSchema, async (_req, body) => {
      try {
        const r = await transferBetweenCities({
          accountId: ctx.accountId,
          direction: body.direction,
          items: body.items,
          themeId: body.themeId,
          cityVersion: body.cityVersion,
          idempotencyKey: body.idempotencyKey,
          requestHash: hashRequest({ direction: body.direction, items: body.items, ...(body.themeId ? { themeId: body.themeId } : {}) }),
        })
        if (r.ok) return okResponse(r.body)
        logRejection(ctx.requestId, ctx.accountId, r.error)
        if (r.error === ERROR_CODES.versionConflict && r.conflict) {
          return Response.json({ ok: false, error: r.error, ...r.conflict }, { status: 409 })
        }
        const status = r.error === ERROR_CODES.notFound ? 404 : r.error === ERROR_CODES.versionConflict ? 409 : 400
        return errorResponse(status, r.error, r.fields)
      } catch (err) {
        if (isDatabaseUnavailable(err)) throw err
        // The transaction rolled back, so neither Inventory changed (Req 26.6).
        logRejection(ctx.requestId, ctx.accountId, "transfer_not_applied")
        return errorResponse(503, ERROR_CODES.databaseUnavailable)
      }
    })(req, ctx)
  }),
)
