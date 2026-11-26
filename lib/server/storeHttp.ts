import { z } from "zod"
import { checkCsrf } from "./auth"
import { isDatabaseUnavailable, withDatabaseGuard } from "./availability"
import { errorResponse, logRejection, okResponse, withAuth, withValidation } from "./http"
import { hashRequest } from "./idempotency"
import type { MutationInput, StoreOutcome } from "./store"
import { ERROR_CODES } from "../shared/errorCodes"

/** Maps a store or Mayor's Pass outcome to an HTTP response. */
export function storeOutcomeResponse(r: StoreOutcome, requestId: string, accountId: string): Response {
  if (r.ok) return okResponse(r.body, { headers: { "Cache-Control": "no-store" } })
  logRejection(requestId, accountId, r.error)
  if (r.error === ERROR_CODES.versionConflict && r.conflict) {
    return Response.json({ ok: false, error: r.error, ...r.conflict }, { status: 409 })
  }
  const status =
    r.error === ERROR_CODES.notFound ? 404 : r.error === ERROR_CODES.versionConflict ? 409 : 400
  return errorResponse(status, r.error, r.fields)
}

const KEY = /^[A-Za-z0-9._:-]{8,128}$/

/** Fields every mutating store route accepts (Req 10 idempotency, Req 8.5 versioning). */
export const mutationFields = {
  cityVersion: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  idempotencyKey: z.string().regex(KEY),
}

/** Builds a guarded, CSRF-checked, validated POST handler for a store operation. */
export function storePost<S extends z.ZodObject<z.ZodRawShape>>(
  schema: S,
  op: string,
  run: (base: MutationInput, body: z.infer<S>) => Promise<StoreOutcome>,
) {
  return withDatabaseGuard(
    withAuth(async (req, ctx) => {
      if (!checkCsrf(req)) {
        logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
        return errorResponse(403, ERROR_CODES.forbiddenOrigin)
      }
      return withValidation(schema, async (_req, body) => {
        try {
          const { cityVersion, idempotencyKey, ...rest } = body as { cityVersion: number; idempotencyKey: string }
          const r = await run(
            { accountId: ctx.accountId, cityVersion, idempotencyKey, requestHash: hashRequest({ op, ...rest }) },
            body,
          )
          return storeOutcomeResponse(r, ctx.requestId, ctx.accountId)
        } catch (err) {
          if (isDatabaseUnavailable(err)) throw err
          logRejection(ctx.requestId, ctx.accountId, `${op}_not_applied`)
          return errorResponse(503, ERROR_CODES.databaseUnavailable)
        }
      })(req, ctx)
    }),
  )
}

/** Builds a guarded GET handler. */
export function storeGet(run: (accountId: string) => Promise<StoreOutcome>) {
  return withDatabaseGuard(withAuth(async (_req, ctx) => storeOutcomeResponse(await run(ctx.accountId), ctx.requestId, ctx.accountId)))
}
