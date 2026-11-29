import { z } from "zod"
import { startEpicProjectOp } from "@/lib/server/epicProjects"
import { mutationFields, storePost } from "@/lib/server/storeHttp"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const Schema = z
  .object({ ...mutationFields, buildingId: z.string().min(1).max(64), specializationId: z.string().min(1).max(64) })
  .strict()
/** POST /api/epic-projects/start: starts an Epic Project on an eligible zone (Epic Projects rebuild). */
export const POST = storePost(Schema, "epic_start", (base, b) =>
  startEpicProjectOp({ ...base, buildingId: b.buildingId, specializationId: b.specializationId }),
)
