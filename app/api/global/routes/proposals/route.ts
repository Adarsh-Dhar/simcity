import { withDatabaseGuard } from "@/lib/server/availability"
import { globalListProposals } from "@/lib/server/globalTransport"
import { globalResponse } from "@/lib/server/globalHttp"
import { withAuth } from "@/lib/server/http"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const STATUSES = new Set(["open", "approved", "funded", "rejected", "withdrawn", "expired", "superseded"])

/** GET /api/global/routes/proposals?status=: route proposals. */
export const GET = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    const status = new URL(req.url).searchParams.get("status")
    return globalResponse(ctx, await globalListProposals(status && STATUSES.has(status) ? { status } : {}))
  }),
)
