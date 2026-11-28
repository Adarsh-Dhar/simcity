import { z } from "zod"
import { claimPlaneReward } from "@/lib/server/airport"
import { mutationFields, storePost } from "@/lib/server/storeHttp"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const Schema = z
  .object({
    ...mutationFields,
    planeId: z.string().min(1).max(64),
  })
  .strict()
/** POST /api/airport/claim: grants a finished dispatch's reward once (Req 15.9 to 15.11, 19.4). */
export const POST = storePost(Schema, "airport_claim", (base, b) => claimPlaneReward({ ...base, planeId: b.planeId }))
