import { getMaxisManor } from "@/lib/server/maxisManor"
import { storeGet } from "@/lib/server/storeHttp"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
/** GET endpoint for the Manor: Manor state, availability and next cost (Req 17.9, 19.2). */
export const GET = storeGet((accountId) => getMaxisManor(accountId))
