import { z } from "zod"
import { expandLand } from "@/lib/server/store"
import { mutationFields, storePost } from "@/lib/server/storeHttp"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const Schema = z.object({ ...mutationFields, plotId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/) }).strict()
/** POST /api/store/land-expansion: uses one Land_Expansion_Item on an adjacent locked Plot (Req 16.7, 16.8). */
export const POST = storePost(Schema, "land_expansion", (base, b) => expandLand({ ...base, plotId: b.plotId }))
