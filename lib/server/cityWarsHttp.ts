import { z } from "zod"
import { ERROR_CODES, type ErrorCode } from "../shared/errorCodes"
import { idempotencyKeyField } from "./contractsHttp"
import { errorResponse, logRejection, type RequestContext } from "./http"

/** Common fields of the City_Wars combat POST bodies. */
export const combatBaseShape = {
  cityVersion: z.number().int().min(0),
  idempotencyKey: idempotencyKeyField,
}

/** Maps a City_Wars combat failure to its HTTP response. */
export function combatFailureResponse(
  ctx: RequestContext,
  f: { error: ErrorCode; fields?: Record<string, string> },
): Response {
  logRejection(ctx.requestId, ctx.accountId, f.error)
  const status =
    f.error === ERROR_CODES.notFound ? 404
    : f.error === ERROR_CODES.forbidden ? 403
    : f.error === ERROR_CODES.versionConflict ? 409
    : 400
  return errorResponse(status, f.error, f.fields)
}
