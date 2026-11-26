import { ERROR_CODES, type ErrorCode } from "../shared/errorCodes"
import { errorResponse, logRejection, type RequestContext } from "./http"

/** Maps a competition or season failure to its HTTP response (shared by both route families). */
export function competitionFailureResponse(
  ctx: RequestContext,
  f: { error: ErrorCode; fields?: Record<string, string> },
): Response {
  logRejection(ctx.requestId, ctx.accountId, f.error)
  const status = f.error === ERROR_CODES.notFound ? 404 : f.error === ERROR_CODES.alreadyExists ? 409 : 400
  return errorResponse(status, f.error, f.fields)
}
