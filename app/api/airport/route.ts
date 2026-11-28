import { getAirport } from "@/lib/server/airport"
import { storeGet } from "@/lib/server/storeHttp"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
/** GET /api/airport: Airport state, plane timers and destinations (Req 15.14, 19.2). */
export const GET = storeGet((accountId) => getAirport(accountId))
