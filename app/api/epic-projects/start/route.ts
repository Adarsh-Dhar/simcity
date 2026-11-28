import { z } from "zod"
import { startEpicProjectOp } from "@/lib/server/epicProjects"
import { mutationFields, storePost } from "@/lib/server/storeHttp"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const Schema = z.object({ ...mutationFields, projectId: z.string().min(1).max(64) }).strict()
/** POST /api/epic-projects/start: starts an unlocked Epic Project (Req 16.11). */
export const POST = storePost(Schema, "epic_start", (base, b) => startEpicProjectOp({ ...base, projectId: b.projectId }))
