import { reddit } from "@devvit/web/server"
import { withDatabaseGuard } from "@/lib/server/availability"
import "@/lib/server/auth"
import { ensureAccount } from "@/lib/server/accounts"
import { errorResponse, okResponse, withAuth } from "@/lib/server/http"
import { convertLegacyTrade } from "@/lib/server/legacyTrade"
import { loadSettledCity } from "@/lib/server/pipeline"
import { ensureRegion } from "@/lib/server/regions"
import { migrateStoredCity } from "@/lib/server/saveMigration"
import { ERROR_CODES } from "@/lib/shared/errorCodes"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/city: the City settled to Server_Time, with `serverTime` and `cityVersion` (Req 9.5, 11.8). */
export const GET = withDatabaseGuard(
  withAuth(async (_req, ctx) => {
    const redditUsername = await reddit.getCurrentUsername().catch(() => undefined)
    const account = await ensureAccount(ctx.accountId, redditUsername)
    if (!account.ok) return errorResponse(404, account.error)
    await ensureRegion(ctx.accountId) // Cities that predate Regions get one (Req 19.1)
    await convertLegacyTrade(ctx.accountId)
    await migrateStoredCity(ctx.accountId) // Applies pending save-migration steps once per City (markers guard re-runs)
    const r = await loadSettledCity(ctx.accountId)
    if (!r.ok) {
      return r.error === ERROR_CODES.newerVersion
        ? errorResponse(409, ERROR_CODES.newerVersion)
        : errorResponse(404, ERROR_CODES.notFound)
    }
    return okResponse({ city: r.city, cityVersion: r.cityVersion, serverTime: r.serverTime, username: account.username }, { headers: { "Cache-Control": "no-store" } })
  }),
)
