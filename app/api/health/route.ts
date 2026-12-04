import {
  HEALTH_TIMEOUT_MS,
  databaseUnavailableResponse,
  withTimeout,
} from "@/lib/server/availability"
import { newContext, okResponse } from "@/lib/server/http"
import { getRedis } from "@/lib/server/db"

export const dynamic = "force-dynamic"

export async function GET(req: Request): Promise<Response> {
  const ctx = newContext(req)

  try {
    // Check that Redis responds to a read operation.
    await withTimeout(
      getRedis().get("__simcity_health_check__"),
      HEALTH_TIMEOUT_MS
    )

    return okResponse({ status: "ok" })
  } catch (err) {
    return databaseUnavailableResponse(ctx, err)
  }
}
