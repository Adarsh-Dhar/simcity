import { withDatabaseGuard } from "@/lib/server/availability"
import { globalAuditReport } from "@/lib/server/globalGovernance"
import { globalResponse } from "@/lib/server/globalHttp"
import { withAuth } from "@/lib/server/http"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/global/governance/audit/:kind?since=&until=: generated transparency report. */
export const GET = withDatabaseGuard(
  withAuth(async (req, ctx, route: { params: Promise<{ kind: string }> }) => {
    const { kind } = await route.params
    const params = new URL(req.url).searchParams
    const query: Record<string, string> = {}
    for (const k of ["since", "until"]) {
      const v = params.get(k)
      if (v) query[k] = v
    }
    return globalResponse(ctx, await globalAuditReport(kind, query))
  }),
)
