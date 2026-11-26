import { z } from "zod"
import { purchaseMayorsPass } from "@/lib/server/mayorsPass"
import { mutationFields, storePost } from "@/lib/server/storeHttp"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const Schema = z.object({ ...mutationFields, track: z.enum(["premium", "premium_plus"]) }).strict()
/** POST /api/mayors-pass/purchase: Simulated purchase of a paid track with City_Cash (Req 15.4, 15.5, 17.2). */
export const POST = storePost(Schema, "pass_purchase", (base, b) => purchaseMayorsPass({ ...base, track: b.track }))
