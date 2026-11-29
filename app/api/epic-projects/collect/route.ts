import { z } from "zod"
import { collectEpicTokensOp } from "@/lib/server/epicProjects"
import { mutationFields, storePost } from "@/lib/server/storeHttp"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const Schema = z.object({ ...mutationFields, buildingId: z.string().min(1).max(64) }).strict()
/** POST /api/epic-projects/collect: collects Speed-Up Token Parts from an Epic Building. */
export const POST = storePost(Schema, "epic_collect", (base, b) => collectEpicTokensOp({ ...base, buildingId: b.buildingId }))
