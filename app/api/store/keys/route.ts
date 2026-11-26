import { z } from "zod"
import { openKey } from "@/lib/server/store"
import { mutationFields, storePost } from "@/lib/server/storeHttp"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const Schema = z.object({ ...mutationFields, tier: z.enum(["golden_key", "platinum_key"]) }).strict()
/** POST /api/store/keys: spends one key for a keyed reward; no key means no change (Req 16.2, 16.3). */
export const POST = storePost(Schema, "key_open", (base, b) => openKey({ ...base, tier: b.tier }))
