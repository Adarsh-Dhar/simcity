import { z } from "zod"
import { checkCsrf } from "@/lib/server/auth"
import { withDatabaseGuard } from "@/lib/server/availability"
import { globalGovProposals, globalProposeGov } from "@/lib/server/globalGovernance"
import { globalResponse } from "@/lib/server/globalHttp"
import { errorResponse, logRejection, withAuth, withValidation } from "@/lib/server/http"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const KINDS = ["rule_change", "appointment", "sanction", "event", "treasury"] as const
const Schema = z
  .object({
    kind: z.enum(KINDS),
    title: z.string().min(1).max(140),
    doc: z.record(z.string(), z.unknown()).optional(),
    opensAt: z.number().int().optional(),
    closesAt: z.number().int().optional(),
    quorum: z.number().int().positive().optional(),
    thresholdBps: z.number().int().min(1).max(10000).optional(),
    idempotencyKey: z.string().min(1).max(128).optional(),
  })
  .strict()

/** GET /api/global/governance/proposals?status= */
export const GET = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    const params = new URL(req.url).searchParams
    const query: Record<string, string> = {}
    const status = params.get("status")
    if (status) query.status = status
    return globalResponse(ctx, await globalGovProposals(query))
  }),
)

/** POST /api/global/governance/proposals: open a council proposal (one city one vote). */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    return withValidation(Schema, async (_req, body) => globalResponse(ctx, await globalProposeGov(body)))(req, ctx)
  }),
)
