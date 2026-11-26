import { withDatabaseGuard } from "@/lib/server/availability"
import { getDesignChallenge } from "@/lib/server/designChallenges"
import { errorResponse, logRejection, okResponse, withAuth } from "@/lib/server/http"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
/** GET /api/design-challenges: the current Design_Challenge with the Account's progress (Req 14.1, 14.2). */
export const GET = withDatabaseGuard(
  withAuth(async (_req, ctx) => {
    const r = await getDesignChallenge(ctx.accountId)
    if (!r.ok) {
      logRejection(ctx.requestId, ctx.accountId, r.error)
      return errorResponse(r.error === ERROR_CODES.notFound ? 404 : 400, r.error, r.fields)
    }
    return okResponse(r.body, { headers: { "Cache-Control": "no-store" } })
  }),
)
