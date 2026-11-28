import { z } from "zod"
import { dispatchPlane } from "@/lib/server/airport"
import { mutationFields, storePost } from "@/lib/server/storeHttp"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const Schema = z
  .object({
    ...mutationFields,
    planeId: z.string().min(1).max(64),
    destinationId: z.string().min(1).max(64),
  })
  .strict()
/** POST /api/airport/dispatch: sends a plane to an Airline_Destination (Req 15.6 to 15.8, 19.4). */
export const POST = storePost(Schema, "airport_dispatch", (base, b) => dispatchPlane({ ...base, planeId: b.planeId, destinationId: b.destinationId }))
