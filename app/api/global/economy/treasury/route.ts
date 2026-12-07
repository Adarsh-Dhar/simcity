import { withDatabaseGuard } from "@/lib/server/availability"
import { globalTreasurySummary } from "@/lib/server/globalEconomy"
import { globalResponse } from "@/lib/server/globalHttp"
import { withAuth } from "@/lib/server/http"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/global/economy/treasury: global CC conservation summary. */
export const GET = withDatabaseGuard(
  withAuth(async (_req, ctx) => globalResponse(ctx, await globalTreasurySummary())),
)
