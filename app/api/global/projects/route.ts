import { z } from "zod"
import { checkCsrf } from "@/lib/server/auth"
import { withDatabaseGuard } from "@/lib/server/availability"
import { globalProjects, globalProposeProject } from "@/lib/server/globalProjects"
import { globalResponse } from "@/lib/server/globalHttp"
import { errorResponse, logRejection, withAuth, withValidation } from "@/lib/server/http"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const Schema = z
  .object({
    templateId: z.string().max(64).optional(),
    title: z.string().min(1).max(140),
    purpose: z.string().max(2000).optional(),
    targetCc: z.number().int().positive().optional(),
    rewardCc: z.number().int().nonnegative().optional(),
    durationMs: z.number().int().positive().optional(),
    fundingWindowMs: z.number().int().positive().optional(),
    participants: z.array(z.string().min(1).max(64)).max(32).optional(),
    milestones: z.array(z.object({ title: z.string().max(120).optional(), targetCc: z.number().int().positive() }).strict()).max(20).optional(),
    requiredMaterials: z.array(z.object({ itemId: z.string().max(64), quantity: z.number().int().positive() }).strict()).max(20).optional(),
    idempotencyKey: z.string().min(1).max(128).optional(),
  })
  .strict()

/** GET /api/global/projects?status=&templateId=&cityId= (public list). */
export const GET = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    const params = new URL(req.url).searchParams
    const query: Record<string, string> = {}
    for (const k of ["status", "templateId", "cityId"] as const) {
      const v = params.get(k)
      if (v) query[k] = v
    }
    return globalResponse(ctx, await globalProjects(query))
  }),
)

/** POST /api/global/projects: propose an international project. */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    return withValidation(Schema, async (_req, body) => globalResponse(ctx, await globalProposeProject(body)))(req, ctx)
  }),
)
