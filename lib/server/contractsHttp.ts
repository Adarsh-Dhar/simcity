import type { ContractFailure } from "./contracts"
import { errorResponse, logRejection, type RequestContext } from "./http"
import { ERROR_CODES } from "../shared/errorCodes"

/** Maps a contract failure to its HTTP response. */
export function contractFailureResponse(ctx: RequestContext, f: ContractFailure): Response {
  logRejection(ctx.requestId, ctx.accountId, f.error)
  const status = f.error === ERROR_CODES.notFound ? 404 : f.error === ERROR_CODES.forbidden ? 403 : 400
  return errorResponse(status, f.error, f.fields)
}
