import { withDatabaseGuard } from "@/lib/server/availability"
import { globalCompare } from "@/lib/server/global"
import { globalResponse } from "@/lib/server/globalHttp"
import { withAuth } from "@/lib/server/http"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/global/compare?cities=a,b: side-by-side public comparison (max 4). */
export const GET = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    const cities = new URL(req.url).searchParams.get("cities") ?? ""
    return globalResponse(ctx, await globalCompare(cities.split(",").map((s) => s.trim()).filter(Boolean)))
  }),
)
