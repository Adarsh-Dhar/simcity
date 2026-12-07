import { withDatabaseGuard } from "@/lib/server/availability"
import { globalConstitution } from "@/lib/server/globalGovernance"
import { globalResponse } from "@/lib/server/globalHttp"
import { withAuth } from "@/lib/server/http"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/global/governance/constitution: safety invariants + authority matrix + versions. */
export const GET = withDatabaseGuard(withAuth(async (_req, ctx) => globalResponse(ctx, await globalConstitution())))
