import { HEALTH_TIMEOUT_MS, databaseUnavailableResponse, withTimeout } from "@/lib/server/availability"
import { isSchemaCurrent } from "@/lib/server/migrate"
import { newContext, okResponse } from "@/lib/server/http"
import { getRedis } from "@/lib/server/db"

export const dynamic = "force-dynamic"

/** Health check: Redis ping + schema check (Redis needs no schema). */
export async function GET(req: Request): Promise<Response> {
  const ctx = newContext(req)
  try {
    await withTimeout(getRedis().ping(), HEALTH_TIMEOUT_MS)
    const current = await withTimeout(isSchemaCurrent(), HEALTH_TIMEOUT_MS)
    if (!current) return Response.json({ status: "schema_outdated" }, { status: 503 })
    return okResponse({ status: "ok" })
  } catch (err) {
    return databaseUnavailableResponse(ctx, err)
  }
}
