import { z } from "zod"
import { buildAirport } from "@/lib/server/airport"
import { mutationFields, storePost } from "@/lib/server/storeHttp"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const Schema = z.object({ ...mutationFields }).strict()
/** POST /api/airport/build: pays the cost and starts the build timer (Req 15.3, 19.3). */
export const POST = storePost(Schema, "airport_build", (base) => buildAirport(base))
