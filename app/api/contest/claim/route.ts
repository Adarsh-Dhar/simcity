import { z } from "zod"
import { claimContestAssignment } from "@/lib/server/contest"
import { mutationFields, storePost } from "@/lib/server/storeHttp"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const Schema = z
  .object({
    ...mutationFields,
    templateId: z.string().min(1).max(64),
  })
  .strict()
/** POST /api/contest/claim: claims one completed Assignment once per week (Req 9.10 to 9.12, 9.18). */
export const POST = storePost(Schema, "contest_claim", (base, b) => claimContestAssignment({ ...base, templateId: b.templateId }))
