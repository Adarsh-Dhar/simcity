import { z } from "zod"
import { claimEpicProjectOp } from "@/lib/server/epicProjects"
import { mutationFields, storePost } from "@/lib/server/storeHttp"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const Schema = z.object({ ...mutationFields, projectId: z.string().min(1).max(64) }).strict()
/** POST /api/epic-projects/claim: claims a completed project's reward once (Req 16.11). */
export const POST = storePost(Schema, "epic_claim", (base, b) => claimEpicProjectOp({ ...base, projectId: b.projectId }))
