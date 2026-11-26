import { z } from "zod"
import { purchaseItem } from "@/lib/server/store"
import { mutationFields, storePost } from "@/lib/server/storeHttp"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const Schema = z.object({ ...mutationFields, itemId: z.string().regex(/^[a-z0-9_]{1,64}$/) }).strict()
/** POST /api/store/purchase: atomic, ledgered Simulated purchase (Req 17.3, 17.4). */
export const POST = storePost(Schema, "store_purchase", (base, b) => purchaseItem({ ...base, itemId: b.itemId }))
