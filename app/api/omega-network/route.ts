import { withDatabaseGuard } from "@/lib/server/availability"
import "@/lib/server/auth"
import { errorResponse, logRejection, okResponse, withAuth } from "@/lib/server/http"
import { getOmegaNetwork } from "@/lib/server/omegaNetwork"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/omega-network: the Account's OMEGA Network aggregate across all owned cities (Update 83). */
export const GET = withDatabaseGuard(
  withAuth(async (_req, ctx) => {
    const serverTime = Date.now()
    const r = await getOmegaNetwork(ctx.accountId, () => serverTime)
    if (!r.ok) {
      logRejection(ctx.requestId, ctx.accountId, r.error)
      return errorResponse(404, r.error)
    }
    return okResponse({ network: r.network, serverTime }, { headers: { "Cache-Control": "no-store" } })
  }),
)
