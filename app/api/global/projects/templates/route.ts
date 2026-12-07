import { withDatabaseGuard } from "@/lib/server/availability"
import { globalProjectTemplates } from "@/lib/server/globalProjects"
import { globalResponse } from "@/lib/server/globalHttp"
import { withAuth } from "@/lib/server/http"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/global/projects/templates: configurable project templates (public). */
export const GET = withDatabaseGuard(withAuth(async (req, ctx) => globalResponse(ctx, await globalProjectTemplates())))
