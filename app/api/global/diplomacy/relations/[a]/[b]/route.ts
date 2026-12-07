import { withDatabaseGuard } from "@/lib/server/availability"
import { globalRelationPair } from "@/lib/server/globalDiplomacy"
import { globalResponse } from "@/lib/server/globalHttp"
import { withAuth } from "@/lib/server/http"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/global/diplomacy/relations/:a/:b: derived relationship level + treaties (public). */
export const GET = withDatabaseGuard(
  withAuth(async (_req, ctx, route: { params: Promise<{ a: string; b: string }> }) => {
    const { a, b } = await route.params
    return globalResponse(ctx, await globalRelationPair(a, b))
  }),
)
