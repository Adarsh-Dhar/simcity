import { query } from "@/lib/server/db"
import { HEALTH_TIMEOUT_MS, databaseUnavailableResponse, withTimeout } from "@/lib/server/availability"
import { newContext, okResponse } from "@/lib/server/http"

export const dynamic = "force-dynamic"

/** Req 32.6: lightweight `SELECT 1` with a 2 second timeout. */
export async function GET(req: Request): Promise<Response> {
  const ctx = newContext(req)
  try {
    await withTimeout(query("SELECT 1"), HEALTH_TIMEOUT_MS)
    return okResponse({ status: "ok" })
  } catch (err) {
    return databaseUnavailableResponse(ctx, err)
  }
}
