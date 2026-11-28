import { z } from "zod"
import { skipAirportTimer } from "@/lib/server/airport"
import { mutationFields, storePost } from "@/lib/server/storeHttp"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const Schema = z.object({ ...mutationFields }).strict()
/** POST /api/airport/skip: pays SimCash to finish the build (Req 15.4, 19.3). */
export const POST = storePost(Schema, "airport_skip", (base) => skipAirportTimer(base))
