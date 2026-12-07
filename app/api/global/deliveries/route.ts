import { withDatabaseGuard } from "@/lib/server/availability"
import { globalDeliveries } from "@/lib/server/globalEconomy"
import { globalResponse } from "@/lib/server/globalHttp"
import { withAuth } from "@/lib/server/http"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const ROLES = new Set(["buyer", "seller"])

/** GET /api/global/deliveries?role=&state=: this city's delivery claims. */
export const GET = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    const params = new URL(req.url).searchParams
    const role = params.get("role")
    const state = params.get("state") ?? undefined
    return globalResponse(ctx, await globalDeliveries(role && ROLES.has(role) ? (role as "buyer" | "seller") : "buyer", state))
  }),
)
