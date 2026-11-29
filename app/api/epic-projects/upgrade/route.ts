import { z } from "zod"
import { upgradeEpicProjectOp } from "@/lib/server/epicProjects"
import { mutationFields, storePost } from "@/lib/server/storeHttp"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const Schema = z.object({ ...mutationFields }).strict()
/** POST /api/epic-projects/upgrade: converts the finished project's zone into an Epic Building. */
export const POST = storePost(Schema, "epic_upgrade", (base) => upgradeEpicProjectOp(base))
