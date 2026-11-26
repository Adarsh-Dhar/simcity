import { z } from "zod"
import { PASS_TRACKS } from "@/lib/game/config"
import { claimMayorsPass } from "@/lib/server/mayorsPass"
import { mutationFields, storePost } from "@/lib/server/storeHttp"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const Schema = z
  .object({
    ...mutationFields,
    track: z.enum(PASS_TRACKS as [string, ...string[]]),
    tier: z.number().int().min(1).max(1000),
    seasonId: z.string().uuid().optional(),
  })
  .strict()
/** POST /api/mayors-pass/claim: claims one tier reward once; closed after season end (Req 15.3, 15.6, 15.7). */
export const POST = storePost(Schema, "pass_claim", (base, b) =>
  claimMayorsPass({ ...base, track: b.track as "free" | "premium" | "premium_plus", tier: b.tier, seasonId: b.seasonId }),
)
