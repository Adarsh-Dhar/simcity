import { z } from "zod"
import { completeEpicTaskOp } from "@/lib/server/epicProjects"
import { mutationFields, storePost } from "@/lib/server/storeHttp"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const Schema = z.object({ ...mutationFields, taskId: z.string().min(1).max(96) }).strict()
/** POST /api/epic-projects/task: completes one Epic Task, deducting its item and awarding Epic Points. */
export const POST = storePost(Schema, "epic_task", (base, b) => completeEpicTaskOp({ ...base, taskId: b.taskId }))
