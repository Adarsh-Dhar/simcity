import { withDatabaseGuard } from "@/lib/server/availability"
import { globalMarketplaceMySales } from "@/lib/server/globalMarketplace"
import { globalResponse } from "@/lib/server/globalHttp"
import { withAuth } from "@/lib/server/http"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/global/marketplace/my-sales: purchases where this city was the seller. */
export const GET = withDatabaseGuard(
  withAuth(async (_req, ctx) => globalResponse(ctx, await globalMarketplaceMySales())),
)
