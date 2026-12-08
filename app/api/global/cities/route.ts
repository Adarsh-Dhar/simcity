import { withDatabaseGuard } from "@/lib/server/availability"
import { ensureGlobalPresence, globalDirectory } from "@/lib/server/global"
import { globalResponse } from "@/lib/server/globalHttp"
import { withAuth } from "@/lib/server/http"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const ALLOWED = ["search", "category", "status", "sort", "order", "limit", "offset", "online"] as const

/** GET /api/global/cities: global city directory (search/filter/sort). */
export const GET = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    const params = new URL(req.url).searchParams
    const query: Record<string, string> = {}
    for (const k of ALLOWED) {
      const v = params.get(k)
      if (v) query[k] = v
    }
    // Keep this installation registered/online/visitable while the network is in use.
    void ensureGlobalPresence()
    return globalResponse(ctx, await globalDirectory(query))
  }),
)
