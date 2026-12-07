import { withDatabaseGuard } from "@/lib/server/availability"
import { globalMarketplacePriceHistory } from "@/lib/server/globalMarketplace"
import { globalResponse } from "@/lib/server/globalHttp"
import { withAuth } from "@/lib/server/http"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/global/marketplace/history/prices?materialId=&days=: public material price history. */
export const GET = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    const params = new URL(req.url).searchParams
    return globalResponse(
      ctx,
      await globalMarketplacePriceHistory({
        materialId: params.get("materialId") ?? undefined,
        days: params.get("days") ? Number(params.get("days")) : undefined,
      }),
    )
  }),
)
