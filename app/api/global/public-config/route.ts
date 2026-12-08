import { withDatabaseGuard } from "@/lib/server/availability"
import { globalPublicApiUrl } from "@/lib/server/global"
import { errorResponse, okResponse, withAuth } from "@/lib/server/http"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * GET /api/global/public-config — exposes only the shared service's base URL
 * (never the secret) so the WebView client can read its public endpoints
 * directly while Reddit's fetch-domain approval is still pending.
 */
export const GET = withDatabaseGuard(
  withAuth(async () => {
    const apiUrl = await globalPublicApiUrl()
    if (!apiUrl) return errorResponse(404, "not_found")
    return okResponse({ apiUrl })
  }),
)
