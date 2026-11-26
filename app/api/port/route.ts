import { withDatabaseGuard } from "@/lib/server/availability"
import { errorResponse, logRejection, okResponse, withAuth } from "@/lib/server/http"
import { getPort } from "@/lib/server/port"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
/** GET /api/port: the Port and its Cargo_Ship settled to Server_Time (Req 13.1, 13.2, 13.7). */
export const GET = withDatabaseGuard(
  withAuth(async (_req, ctx) => {
    const r = await getPort(ctx.accountId)
    if (!r.ok) {
      logRejection(ctx.requestId, ctx.accountId, r.error)
      return errorResponse(r.error === ERROR_CODES.notFound ? 404 : 400, r.error, r.fields)
    }
    return okResponse(r.body, { headers: { "Cache-Control": "no-store" } })
  }),
)
