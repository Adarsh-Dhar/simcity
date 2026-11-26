import { query } from "@/lib/server/db"
import { HEALTH_TIMEOUT_MS, databaseUnavailableResponse, withTimeout } from "@/lib/server/availability"
import { isSchemaCurrent } from "@/lib/server/migrate"
import { newContext, okResponse } from "@/lib/server/http"

export const dynamic = "force-dynamic"

/** Req 32.6, 28.4: `SELECT 1` plus schema-version check, 2 second timeout. */
export async function GET(req: Request): Promise<Response> {
  const ctx = newContext(req)
  try {
    await withTimeout(query("SELECT 1"), HEALTH_TIMEOUT_MS)
    const current = await withTimeout(isSchemaCurrent((sql) => query<{ name: string }>(sql)), HEALTH_TIMEOUT_MS)
    if (!current) return Response.json({ status: "schema_outdated" }, { status: 503 })
    return okResponse({ status: "ok" })
  } catch (err) {
    return databaseUnavailableResponse(ctx, err)
  }
}
