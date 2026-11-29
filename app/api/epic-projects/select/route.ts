import { z } from "zod"
import { selectEpicTargetOp } from "@/lib/server/epicProjects"
import { mutationFields, storePost } from "@/lib/server/storeHttp"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const Schema = z
  .object({ ...mutationFields, buildingId: z.string().min(1).max(64), specializationId: z.string().min(1).max(64) })
  .strict()
/** POST /api/epic-projects/select: places or moves the Epic Project helmet (charges the move fee). */
export const POST = storePost(Schema, "epic_select", (base, b) =>
  selectEpicTargetOp({ ...base, buildingId: b.buildingId, specializationId: b.specializationId }),
)
