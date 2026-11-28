import { z } from "zod"
import { rerollContestSlot } from "@/lib/server/contest"
import { mutationFields, storePost } from "@/lib/server/storeHttp"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const Schema = z
  .object({
    ...mutationFields,
    slotIndex: z.number().int().min(0),
  })
  .strict()
/** POST /api/contest/reroll: rerolls a slot's choices and charges the Reroll cost (Req 8.2). */
export const POST = storePost(Schema, "contest_reroll", (base, b) => rerollContestSlot({ ...base, slotIndex: b.slotIndex }))
