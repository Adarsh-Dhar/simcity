import { withDatabaseGuard } from "@/lib/server/availability"
import "@/lib/server/auth"
import { ensureCommunityCity } from "@/lib/server/community"
import { okResponse, withAuth } from "@/lib/server/http"
import { getTreasuryView } from "@/lib/server/treasury"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/community/treasury: treasury, today's spending budget, what's allocated/spent, and the per-rank limits. */
export const GET = withDatabaseGuard(
  withAuth(async () => {
    const now = Date.now()
    await ensureCommunityCity(now)
    return okResponse({ treasury: await getTreasuryView(now) }, { headers: { "Cache-Control": "no-store" } })
  }),
)
