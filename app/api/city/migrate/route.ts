import { z } from "zod"
import { withDatabaseGuard } from "@/lib/server/availability"
import { errorResponse, logRejection, withAuth, withValidation } from "@/lib/server/http"
import { migrateLocalSave } from "@/lib/server/saveMigration"
import { ERROR_CODES } from "@/lib/shared/errorCodes"

export const dynamic = "force-dynamic"

const BodySchema = z.object({
  save: z.object({
    v: z.number().int().optional(),
    city: z.record(z.string(), z.unknown()),
  }),
})

/** POST /api/city/migrate: Local_Save upload. On Reddit there are no local saves; always invalid_save. */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx, body: z.infer<typeof BodySchema>) => {
    const r = await migrateLocalSave(ctx.accountId, body.save)
    if (!r.ok) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.invalidSave)
      return errorResponse(400, ERROR_CODES.invalidSave, { save: r.error })
    }
    return Response.json(
      { ok: true, city: r.city, cityVersion: r.cityVersion, serverTime: r.serverTime, messages: r.warnings },
      { headers: { "Cache-Control": "no-store" } },
    )
  }),
)
