import { z } from "zod"
import { ALL_REGION_DEFS } from "@/lib/game/config"
import { OFFICIAL_REGIONS } from "@/lib/game/regions"
import { checkCsrf } from "@/lib/server/auth"
import { isDatabaseUnavailable, withDatabaseGuard } from "@/lib/server/availability"
import { errorResponse, logRejection, okResponse, withAuth, withValidation } from "@/lib/server/http"
import { createSatellite, getSatellite } from "@/lib/server/satellite"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const CreateSchema = z.object({ themeId: z.string().min(1).max(64) }).strict()
/** GET /api/city/satellite: the Satellite_City settled to Server_Time, if any (Req 26.4, 26.9). */
export const GET = withDatabaseGuard(
  withAuth(async (_req, ctx) => {
    const r = await getSatellite(ctx.accountId)
    return okResponse(
      {
        satellite: r.satellite ? { id: r.satellite.id, theme: r.satellite.theme, version: r.satellite.version, city: r.city } : null,
        satellites: r.satellites.map((x) => ({ id: x.satellite.id, theme: x.satellite.theme, version: x.satellite.version, city: x.city })),
        regions: r.regions,
        themes: ALL_REGION_DEFS.filter((t) => OFFICIAL_REGIONS.some((o) => o.id === t.id)).map((t) => ({ id: t.id, name: t.name, outputMultipliers: t.outputMultipliers, terrain: t.mapLayout.terrain, theme: t.theme })),
        unmappedRegions: r.unmappedRegions,
        serverTime: r.serverTime,
      },
      { headers: { "Cache-Control": "no-store" } },
    )
  }),
)
/** POST /api/city/satellite: founds the Account's Satellite_City in a Themed_Region (Req 26.1-26.3). */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    return withValidation(CreateSchema, async (_req, body) => {
      try {
        const r = await createSatellite(ctx.accountId, body.themeId)
        if (!r.ok) {
          logRejection(ctx.requestId, ctx.accountId, r.error)
          const status = r.error === ERROR_CODES.notFound ? 404 : r.error === ERROR_CODES.forbidden ? 403 : 400
          return errorResponse(status, r.error, r.fields)
        }
        return okResponse({
          satellite: { id: r.satellite.id, theme: r.satellite.theme, version: r.satellite.version, city: r.satellite.state },
          serverTime: r.serverTime,
        })
      } catch (err) {
        if (isDatabaseUnavailable(err)) throw err
        logRejection(ctx.requestId, ctx.accountId, "satellite_not_created")
        return errorResponse(503, ERROR_CODES.databaseUnavailable)
      }
    })(req, ctx)
  }),
)
