import { withDatabaseGuard } from "@/lib/server/availability"
import { globalEvents } from "@/lib/server/globalGovernance"
import { globalResponse } from "@/lib/server/globalHttp"
import { withAuth } from "@/lib/server/http"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/global/events?status=&template=: world event calendar. */
export const GET = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    const params = new URL(req.url).searchParams
    const query: Record<string, string> = {}
    for (const k of ["status", "template"]) {
      const v = params.get(k)
      if (v) query[k] = v
    }
    return globalResponse(ctx, await globalEvents(query))
  }),
)
