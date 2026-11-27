import { z } from "zod"
import { claimVipMilestone } from "@/lib/server/vipClub"
import { mutationFields, storePost } from "@/lib/server/storeHttp"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const Schema = z
  .object({
    ...mutationFields,
    milestoneId: z.string().min(1).max(64),
  })
  .strict()
/** POST /api/vip/claim: claims one VIP milestone once (Req 14.7). */
export const POST = storePost(Schema, "vip_claim", (base, b) => claimVipMilestone({ ...base, milestoneId: b.milestoneId }))
