import { getMayorsPass } from "@/lib/server/mayorsPass"
import { storeGet } from "@/lib/server/storeHttp"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
/** GET /api/mayors-pass: the current season, points, tiers and claim states (Req 15.1, 15.2, 15.8). */
export const GET = storeGet((accountId) => getMayorsPass(accountId))
