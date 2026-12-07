import { withDatabaseGuard } from "@/lib/server/availability"
import { globalProjectDetail } from "@/lib/server/globalProjects"
import { globalResponse } from "@/lib/server/globalHttp"
import { withAuth } from "@/lib/server/http"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/global/projects/:projectId: detail, contributions, material deliveries, events. */
export const GET = withDatabaseGuard(
  withAuth(async (_req, ctx, route: { params: Promise<{ projectId: string }> }) => {
    const { projectId } = await route.params
    return globalResponse(ctx, await globalProjectDetail(projectId))
  }),
)
