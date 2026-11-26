import { getStore } from "@/lib/server/store"
import { storeGet } from "@/lib/server/storeHttp"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
/** GET /api/store: catalogue, balances and exchange limits; all purchases are Simulated (Req 17.1, 17.2, 17.7). */
export const GET = storeGet((accountId) => getStore(accountId))
