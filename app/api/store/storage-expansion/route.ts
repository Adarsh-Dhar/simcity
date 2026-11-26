import { z } from "zod"
import { expandStorage } from "@/lib/server/store"
import { mutationFields, storePost } from "@/lib/server/storeHttp"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const Schema = z.object({ ...mutationFields }).strict()
/** POST /api/store/storage-expansion: uses one Storage_Expansion_Item (Req 16.5, 16.6). */
export const POST = storePost(Schema, "storage_expansion", (base) => expandStorage(base))
