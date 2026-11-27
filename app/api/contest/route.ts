import { getContest } from "@/lib/server/contest"
import { storeGet } from "@/lib/server/storeHttp"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
/** GET /api/contest: current Assignments, progress, claim states and League (Req 9.18). */
export const GET = storeGet((accountId) => getContest(accountId))
