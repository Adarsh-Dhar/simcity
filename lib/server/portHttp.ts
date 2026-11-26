import { errorResponse, logRejection, okResponse } from "./http"
import type { PortOutcome } from "./port"
import { ERROR_CODES } from "../shared/errorCodes"

/** Maps a Port mutation outcome to an HTTP response (shared by load and skip). */
export function portOutcomeResponse(r: PortOutcome, requestId: string, accountId: string): Response {
  if (r.ok) return okResponse(r.body)
  logRejection(requestId, accountId, r.error)
  if (r.error === ERROR_CODES.versionConflict && r.conflict) {
    return Response.json({ ok: false, error: r.error, ...r.conflict }, { status: 409 })
  }
  const status = r.error === ERROR_CODES.notFound ? 404 : r.error === ERROR_CODES.versionConflict ? 409 : 400
  return errorResponse(status, r.error, r.fields)
}
