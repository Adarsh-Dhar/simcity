import { z } from "zod"
import type { ContractFailure } from "./contracts"
import { errorResponse, logRejection, type RequestContext } from "./http"
import { ERROR_CODES } from "../shared/errorCodes"

/** Maps a contract failure to its HTTP response. */
export function contractFailureResponse(ctx: RequestContext, f: ContractFailure): Response {
  logRejection(ctx.requestId, ctx.accountId, f.error)
  const status = f.error === ERROR_CODES.notFound ? 404 : f.error === ERROR_CODES.forbidden ? 403 : 400
  return errorResponse(status, f.error, f.fields)
}

const KEY_PATTERN = /^[A-Za-z0-9._:-]{8,128}$/

/** Zod field for the optional Idempotency_Key in a Contracts request body. */
export const idempotencyKeyField = z.string().regex(KEY_PATTERN).optional()

/**
 * Resolves the Idempotency_Key from the body field or the `Idempotency-Key`
 * header. Returns an error `fields` map when the header is malformed or
 * disagrees with the body.
 */
export function resolveIdempotencyKey(
  req: Request,
  bodyKey: string | undefined,
): { ok: true; key: string | undefined } | { ok: false; fields: Record<string, string> } {
  const header = req.headers.get("idempotency-key")
  if (header !== null && !KEY_PATTERN.test(header)) return { ok: false, fields: { idempotencyKey: "invalid" } }
  if (header !== null && bodyKey !== undefined && header !== bodyKey) {
    return { ok: false, fields: { idempotencyKey: "header_body_mismatch" } }
  }
  return { ok: true, key: bodyKey ?? header ?? undefined }
}
