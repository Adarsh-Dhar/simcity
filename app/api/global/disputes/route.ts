import { z } from "zod"
import { checkCsrf } from "@/lib/server/auth"
import { withDatabaseGuard } from "@/lib/server/availability"
import { globalMyDisputes, globalOpenDispute } from "@/lib/server/globalGovernance"
import { globalResponse } from "@/lib/server/globalHttp"
import { errorResponse, logRejection, withAuth, withValidation } from "@/lib/server/http"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const KINDS = ["marketplace_order", "delivery", "treaty_violation", "route_funding", "project_contribution", "governance", "election", "other"] as const
const Schema = z
  .object({
    kind: z.enum(KINDS),
    summary: z.string().min(1).max(4000),
    publicSummary: z.string().max(1000).optional(),
    againstCityId: z.string().max(64).optional(),
    refType: z.string().max(40).optional(),
    refId: z.string().max(80).optional(),
    evidence: z.record(z.string(), z.unknown()).optional(),
    idempotencyKey: z.string().min(1).max(128).optional(),
  })
  .strict()

/** GET /api/global/disputes?status=: disputes where this city is a party. */
export const GET = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    const params = new URL(req.url).searchParams
    const query: Record<string, string | undefined> = {}
    const status = params.get("status")
    if (status) query.status = status
    return globalResponse(ctx, await globalMyDisputes(query))
  }),
)

/** POST /api/global/disputes: open a dispute (evidence stays party-scoped). */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    return withValidation(Schema, async (_req, body) => globalResponse(ctx, await globalOpenDispute(body)))(req, ctx)
  }),
)
