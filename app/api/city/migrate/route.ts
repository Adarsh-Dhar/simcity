import { z } from "zod"
import { checkCsrf } from "@/lib/server/auth"
import { isDatabaseUnavailable, withDatabaseGuard } from "@/lib/server/availability"
import { withTransaction } from "@/lib/server/db"
import { writeAudit } from "@/lib/server/audit"
import { errorResponse, logRejection, withAuth, withValidation } from "@/lib/server/http"
import { migrateLocalSave } from "@/lib/server/saveMigration"
import { ERROR_CODES } from "@/lib/shared/errorCodes"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// Top-level unknown keys (grant flags) are stripped; the City itself is checked
// strictly by `prepareLocalSave` (Req 12.5, 12.6).
const BodySchema = z.object({
  save: z.object({
    v: z.number().int().optional(),
    city: z.record(z.string(), z.unknown()),
  }),
})

/** POST /api/city/migrate: one-time upload of a Local_Save (Req 12.3 to 12.8, 12.10). */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    return withValidation(BodySchema, async (_req, body) => {
      try {
        const r = await migrateLocalSave(ctx.accountId, body.save)
        switch (r.kind) {
          case "migrated":
            return Response.json(
              { ok: true, city: r.city, cityVersion: r.cityVersion, serverTime: r.serverTime, messages: r.messages },
              { headers: { "Cache-Control": "no-store" } },
            )
          case "city_exists":
            logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.cityExists)
            return Response.json(
              { ok: false, error: ERROR_CODES.cityExists, city: r.city, cityVersion: r.cityVersion, serverTime: r.serverTime },
              { status: 409 },
            )
          case "invalid_save":
            logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.invalidSave)
            return errorResponse(400, ERROR_CODES.invalidSave, { save: r.reason })
          case "newer_version":
            logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.newerVersion)
            return errorResponse(409, ERROR_CODES.newerVersion)
          case "not_found":
            logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.notFound)
            return errorResponse(404, ERROR_CODES.notFound)
        }
      } catch (err) {
        if (isDatabaseUnavailable(err)) throw err
        // The transaction rolled back, so the City is unchanged (Req 12.8). Record the failure.
        logRejection(ctx.requestId, ctx.accountId, "migration_failed")
        await withTransaction((c) =>
          writeAudit(c, ctx.accountId, "save_migration", { outcome: "failure", code: "migration_failed" }),
        ).catch(() => undefined)
        return errorResponse(500, ERROR_CODES.invalidRequest, { save: "migration_failed" })
      }
    })(req, ctx)
  }),
)
