import { z } from "zod"
import { checkCsrf } from "@/lib/server/auth"
import { withDatabaseGuard } from "@/lib/server/availability"
import { getCurrentCompetition, getSubmissionSnapshot, submitDesign } from "@/lib/server/competitions"
import { errorResponse, logRejection, okResponse, withAuth, withValidation } from "@/lib/server/http"
import { competitionFailureResponse } from "@/lib/server/competitionsHttp"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const SubmitSchema = z.object({}).strict()

/** GET /api/competitions: current Design_Competition with ranked entries; `?snapshot=<accountId>` returns one entry's City snapshot. */
export const GET = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    const snapshotOf = new URL(req.url).searchParams.get("snapshot")
    if (snapshotOf !== null) {
      if (!z.uuid().safeParse(snapshotOf).success) return errorResponse(400, ERROR_CODES.invalidRequest, { snapshot: "invalid" })
      const snapshot = await getSubmissionSnapshot(snapshotOf)
      if (snapshot === null) return errorResponse(404, ERROR_CODES.notFound)
      return okResponse({ snapshot }, { headers: { "Cache-Control": "no-store" } })
    }
    const competition = await getCurrentCompetition(ctx.accountId)
    return okResponse({ competition }, { headers: { "Cache-Control": "no-store" } })
  }),
)

/** POST /api/competitions: submits a snapshot of the caller's City (Req 27.1-27.3). */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    return withValidation(SubmitSchema, async () => {
      const r = await submitDesign(ctx.accountId)
      if (!r.ok) return competitionFailureResponse(ctx, r)
      return okResponse({ competitionId: r.competitionId })
    })(req, ctx)
  }),
)
