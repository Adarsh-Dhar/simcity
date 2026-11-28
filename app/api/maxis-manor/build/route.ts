import { z } from "zod"
import { maxisManorActionOp } from "@/lib/server/maxisManor"
import { mutationFields, storePost } from "@/lib/server/storeHttp"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const Schema = z.object({ ...mutationFields }).strict()
/** POST build endpoint for the Manor: builds the next Manor (Req 17.5, 19.3). */
export const POST = storePost(Schema, "manor_build", (base) => maxisManorActionOp({ ...base, action: { type: "build" } }))
