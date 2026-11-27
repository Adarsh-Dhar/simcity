import { getVipClub } from "@/lib/server/vipClub"
import { storeGet } from "@/lib/server/storeHttp"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
/** GET /api/vip: VIP points and milestone states (Req 14.5). */
export const GET = storeGet((accountId) => getVipClub(accountId))
