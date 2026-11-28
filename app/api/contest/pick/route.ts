import { z } from "zod"
import { pickContestSlot } from "@/lib/server/contest"
import { mutationFields, storePost } from "@/lib/server/storeHttp"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const Schema = z
  .object({
    ...mutationFields,
    slotIndex: z.number().int().min(0),
    choiceId: z.string().min(1).max(64),
  })
  .strict()
/** POST /api/contest/pick: picks an offered choice for a slot and starts its timer (Req 8.1). */
export const POST = storePost(Schema, "contest_pick", (base, b) =>
  pickContestSlot({ ...base, slotIndex: b.slotIndex, choiceId: b.choiceId }),
)
