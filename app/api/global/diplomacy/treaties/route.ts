import { z } from "zod"
import { checkCsrf } from "@/lib/server/auth"
import { withDatabaseGuard } from "@/lib/server/availability"
import { globalProposeTreaty, globalTreaties } from "@/lib/server/globalDiplomacy"
import { globalResponse } from "@/lib/server/globalHttp"
import { errorResponse, logRejection, withAuth, withValidation } from "@/lib/server/http"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const KINDS = ["friendship", "trade", "transport", "economic_alliance", "exclusive_trade", "defence", "research"] as const
const Schema = z
  .object({
    toCityId: z.string().min(1).max(64),
    kind: z.enum(KINDS),
    terms: z.record(z.string(), z.unknown()).optional(),
    benefits: z.record(z.string(), z.number().int()).optional(),
    obligations: z.record(z.string(), z.unknown()).optional(),
    durationMs: z.number().int().positive().nullable().optional(),
    renewal: z.enum(["none", "auto"]).optional(),
    noticeMs: z.number().int().nonnegative().optional(),
    cancelPenaltyBps: z.number().int().min(0).max(10000).optional(),
    bondCc: z.number().int().nonnegative().optional(),
    requiresCommunityVote: z.boolean().optional(),
    idempotencyKey: z.string().min(1).max(128).optional(),
  })
  .strict()

/** GET /api/global/diplomacy/treaties?cityId=&status=&kind= (public list). */
export const GET = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    const params = new URL(req.url).searchParams
    const query: Record<string, string> = {}
    for (const k of ["cityId", "status", "kind"] as const) {
      const v = params.get(k)
      if (v) query[k] = v
    }
    return globalResponse(ctx, await globalTreaties(query))
  }),
)

/** POST /api/global/diplomacy/treaties: propose a versioned treaty. */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    return withValidation(Schema, async (_req, body) => globalResponse(ctx, await globalProposeTreaty(body)))(req, ctx)
  }),
)
