import { z } from "zod"
import { CONTRACT_MESSAGE_CODES } from "@/lib/game/contractMessages"
import { checkCsrf } from "@/lib/server/auth"
import { isDatabaseUnavailable, withDatabaseGuard } from "@/lib/server/availability"
import { listContracts, proposeContract } from "@/lib/server/contracts"
import { contractFailureResponse, idempotencyKeyField, resolveIdempotencyKey } from "@/lib/server/contractsHttp"
import { errorResponse, logRejection, okResponse, withAuth, withValidation } from "@/lib/server/http"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const SideSchema = z
  .object({ items: z.record(z.string(), z.number()).optional(), simoleons: z.number().optional() })
  .strict()
const ProposeSchema = z
  .object({
    recipientAccountId: z.uuid(),
    offered: SideSchema.optional(),
    requested: SideSchema.optional(),
    expiresAt: z.number(),
    messageCode: z.enum(CONTRACT_MESSAGE_CODES).nullable().optional(),
    idempotencyKey: idempotencyKeyField,
  })
  .strict()
const StatusSchema = z.enum(["pending", "completed", "cancelled", "declined", "expired"])

/** GET /api/contracts: the Account's contracts (optional `?status=`). */
export const GET = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    const raw = new URL(req.url).searchParams.get("status")
    const status = raw === null ? undefined : StatusSchema.safeParse(raw)
    if (status && !status.success) return errorResponse(400, ERROR_CODES.invalidRequest, { status: "invalid" })
    const contracts = await listContracts(ctx.accountId, { status: status?.data })
    return okResponse({ contracts }, { headers: { "Cache-Control": "no-store" } })
  }),
)

/** POST /api/contracts: proposes a Trade_Contract and escrows the offered goods (Req 16.1-16.4, 16.11, 16.12). */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    return withValidation(ProposeSchema, async (_req, body) => {
      const key = resolveIdempotencyKey(req, body.idempotencyKey)
      if (!key.ok) return errorResponse(400, ERROR_CODES.invalidRequest, key.fields)
      try {
        const r = await proposeContract({ ...body, accountId: ctx.accountId, idempotencyKey: key.key })
        if (!r.ok) return contractFailureResponse(ctx, r)
        return okResponse({ contract: r.contract, city: r.city, cityVersion: r.cityVersion, serverTime: r.serverTime })
      } catch (err) {
        if (isDatabaseUnavailable(err)) throw err
        // The transaction rolled back: nothing was escrowed.
        logRejection(ctx.requestId, ctx.accountId, "contract_not_applied")
        return errorResponse(503, ERROR_CODES.databaseUnavailable)
      }
    })(req, ctx)
  }),
)
