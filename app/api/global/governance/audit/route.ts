import { withDatabaseGuard } from "@/lib/server/availability"
import { globalAuditHistory } from "@/lib/server/globalGovernance"
import { globalResponse } from "@/lib/server/globalHttp"
import { withAuth } from "@/lib/server/http"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/global/governance/audit: generated report history. */
export const GET = withDatabaseGuard(withAuth(async (_req, ctx) => globalResponse(ctx, await globalAuditHistory())))
