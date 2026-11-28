import { z } from "zod"
import { contributeEpicProjectOp } from "@/lib/server/epicProjects"
import { mutationFields, storePost } from "@/lib/server/storeHttp"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const Schema = z
  .object({
    ...mutationFields,
    projectId: z.string().min(1).max(64),
    itemId: z.string().min(1).max(64),
    quantity: z.number().int().min(1).max(999_999),
  })
  .strict()
/** POST /api/epic-projects/contribute: contributes materials; the City row lock serializes concurrent calls (Req 16.12). */
export const POST = storePost(Schema, "epic_contribute", (base, b) =>
  contributeEpicProjectOp({ ...base, projectId: b.projectId, itemId: b.itemId, quantity: b.quantity }),
)
