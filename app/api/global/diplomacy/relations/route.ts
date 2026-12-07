import { withDatabaseGuard } from "@/lib/server/availability"
import { globalRelations } from "@/lib/server/globalDiplomacy"
import { globalResponse } from "@/lib/server/globalHttp"
import { withAuth } from "@/lib/server/http"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/global/diplomacy/relations: this city's relationships + pending invitations. */
export const GET = withDatabaseGuard(withAuth(async (req, ctx) => globalResponse(ctx, await globalRelations())))
