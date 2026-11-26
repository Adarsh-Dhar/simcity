import { z } from "zod"
import { withDatabaseGuard } from "@/lib/server/availability"
import { errorResponse, okResponse, withAuth } from "@/lib/server/http"
import { getTradeHistory } from "@/lib/server/marketStats"
import { ERROR_CODES } from "@/lib/shared/errorCodes"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const PageSchema = z.coerce.number().int().min(0).max(1000)

/** GET /api/market/history?page=0: the Account's executions and contracts, newest first, 50 per page (Req 17.8, 17.9). */
export const GET = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    const raw = new URL(req.url).searchParams.get("page")
    const page = raw === null ? { success: true as const, data: 0 } : PageSchema.safeParse(raw)
    if (!page.success) return errorResponse(400, ERROR_CODES.invalidRequest, { page: "invalid" })
    const result = await getTradeHistory(ctx.accountId, page.data)
    return okResponse(result, { headers: { "Cache-Control": "no-store" } })
  }),
)
