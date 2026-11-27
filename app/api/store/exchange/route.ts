import { z } from "zod"
import { ALL_REGION_DEFS } from "@/lib/game/config"
import { exchangeCurrency } from "@/lib/server/store"
import { mutationFields, storePost } from "@/lib/server/storeHttp"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const Schema = z
  .object({
    ...mutationFields,
    regionId: z.enum(ALL_REGION_DEFS.map((r) => r.id) as [string, ...string[]]),
    amount: z.number().int().min(1).max(1_000_000),
  })
  .strict()
/** POST /api/store/exchange: Regional_Currency to Simoleons within the daily limit (Req 17.8). */
export const POST = storePost(Schema, "regional_exchange", (base, b) => exchangeCurrency({ ...base, regionId: b.regionId, amount: b.amount }))
