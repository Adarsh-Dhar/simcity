import { withDatabaseGuard } from "@/lib/server/availability"
import { globalEconomyBalance } from "@/lib/server/globalEconomy"
import { globalResponse } from "@/lib/server/globalHttp"
import { withAuth } from "@/lib/server/http"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/global/economy/balance: this city's CC balance + daily limits. */
export const GET = withDatabaseGuard(
  withAuth(async (_req, ctx) => globalResponse(ctx, await globalEconomyBalance())),
)
