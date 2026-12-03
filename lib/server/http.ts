import { randomUUID } from "node:crypto"
import { context } from "@devvit/web/server"
import { z } from "zod"
import { ERROR_CODES, type ErrorCode } from "../shared/errorCodes"
import {
  ACCOUNT_ACTION_LIMIT,
  ADDRESS_UNAUTH_LIMIT,
  checkAndIncrement,
} from "./rateLimit"

/**
 * HTTP middleware helpers for Route Handlers (Req 7.1-7.7, 32.4).
 *
 * Every response is `{ ok: true, ... }` or
 * `{ ok: false, error: ErrorCode, fields?: Record<string, string> }`.
 */

export const MAX_BODY_BYTES = 256 * 1024 // 262,144 (Req 7.3)

export interface ErrorBody {
  ok: false
  error: ErrorCode
  fields?: Record<string, string>
}

export interface RequestContext {
  readonly requestId: string
  /** Account id once authenticated, otherwise empty string. */
  accountId: string
}

// ---------------------------------------------------------------------------
// Responses and logging
// ---------------------------------------------------------------------------

export function okResponse<T extends object>(body: T, init?: ResponseInit): Response {
  return Response.json({ ok: true, ...body }, init)
}

export function errorResponse(
  status: number,
  error: ErrorCode,
  fields?: Record<string, string>,
  headers?: Record<string, string>,
): Response {
  const body: ErrorBody = fields && Object.keys(fields).length > 0 ? { ok: false, error, fields } : { ok: false, error }
  return Response.json(body, { status, headers })
}

/**
 * Writes one structured log line for a rejected Action or failed
 * authentication attempt (Req 32.4). Logs only the request id, the account id
 * (empty when unknown) and the result code; never bodies, passwords or tokens
 * (Req 7.9).
 */
export function logRejection(requestId: string, accountId: string | null | undefined, resultCode: string): void {
  console.warn(
    JSON.stringify({
      event: "rejection",
      requestId,
      accountId: accountId ?? "",
      resultCode,
      ts: new Date().toISOString(),
    }),
  )
}

function reject(
  ctx: RequestContext,
  status: number,
  error: ErrorCode,
  fields?: Record<string, string>,
  headers?: Record<string, string>,
): Response {
  logRejection(ctx.requestId, ctx.accountId, error)
  return errorResponse(status, error, fields, headers)
}

export function newContext(req: Request): RequestContext {
  const incoming = req.headers.get("x-request-id")
  const requestId = incoming && /^[A-Za-z0-9._-]{1,64}$/.test(incoming) ? incoming : randomUUID()
  return { requestId, accountId: "" }
}

/**
 * Next.js calls a Route Handler as `(request, { params })`. Internal callers
 * (the wrappers below and the tests) call it as `(request, ctx?, route?)`.
 * This resolves either shape to `[ctx, ...handlerArgs]`.
 */
export function resolveCall<A extends unknown[]>(req: Request, second: unknown, rest: Partial<A>): [RequestContext, A] {
  if (isRequestContext(second)) return [second, rest as A]
  const args = second === undefined ? rest : [second, ...rest.slice(1)]
  return [newContext(req), args as A]
}

function isRequestContext(v: unknown): v is RequestContext {
  return typeof v === "object" && v !== null && typeof (v as { requestId?: unknown }).requestId === "string"
}

/** Best-effort client network address (first X-Forwarded-For hop, else X-Real-IP). */
export function clientAddress(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
  return fwd || req.headers.get("x-real-ip")?.trim() || "unknown"
}

// ---------------------------------------------------------------------------
// Body reading with size limit
// ---------------------------------------------------------------------------

export class BodyTooLargeError extends Error {
  constructor() {
    super("request body too large")
    this.name = "BodyTooLargeError"
  }
}

/**
 * Reads the raw body, rejecting with BodyTooLargeError as soon as it exceeds
 * `maxBytes`. The Content-Length header is checked first so oversized bodies
 * are refused before any bytes are read or parsed (Req 7.3).
 */
export async function readBodyLimited(req: Request, maxBytes = MAX_BODY_BYTES): Promise<string> {
  const declared = req.headers.get("content-length")
  if (declared !== null) {
    const n = Number(declared)
    if (Number.isFinite(n) && n > maxBytes) throw new BodyTooLargeError()
  }
  if (!req.body) return ""
  const reader = req.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined)
      throw new BodyTooLargeError()
    }
    chunks.push(value)
  }
  const buf = new Uint8Array(total)
  let off = 0
  for (const c of chunks) {
    buf.set(c, off)
    off += c.byteLength
  }
  return new TextDecoder().decode(buf)
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

/** Maps a Zod error to `{ "a.b.0": "message" }` listing every failing field. */
export function zodFields(error: z.ZodError): Record<string, string> {
  const fields: Record<string, string> = {}
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? issue.path.map(String).join(".") : "_body"
    if (!(key in fields)) fields[key] = issue.message
  }
  return fields
}

export type ValidatedHandler<S extends z.ZodType> = (
  req: Request,
  body: z.output<S>,
  ctx: RequestContext,
) => Promise<Response> | Response

/**
 * Enforces the 256 KiB limit (413), parses JSON and validates it against
 * `schema` before the handler runs, so no state is read or changed for
 * invalid requests (Req 7.1, 7.2, 7.3).
 */
export function withValidation<S extends z.ZodType>(
  schema: S,
  handler: ValidatedHandler<S>,
): (req: Request, ctx?: unknown) => Promise<Response> {
  return async (req, second) => {
    const [ctx] = resolveCall<[]>(req, second, [])
    let text: string
    try {
      text = await readBodyLimited(req)
    } catch (e) {
      if (e instanceof BodyTooLargeError) return reject(ctx, 413, ERROR_CODES.invalidRequest, { _body: "too_large" })
      return reject(ctx, 400, ERROR_CODES.invalidRequest, { _body: "unreadable" })
    }
    let json: unknown
    try {
      json = text.length === 0 ? {} : JSON.parse(text)
    } catch {
      return reject(ctx, 400, ERROR_CODES.invalidRequest, { _body: "invalid_json" })
    }
    const parsed = schema.safeParse(json)
    if (!parsed.success) return reject(ctx, 400, ERROR_CODES.invalidRequest, zodFields(parsed.error))
    return handler(req, parsed.data, ctx)
  }
}

// ---------------------------------------------------------------------------
// Rate limiting
// ---------------------------------------------------------------------------

function tooMany(ctx: RequestContext, retryAfter: number): Response {
  return reject(ctx, 429, ERROR_CODES.rateLimited, undefined, { "Retry-After": String(retryAfter) })
}

/**
 * Per-address limit for unauthenticated requests: 20 per 60 s (Req 7.7).
 * Rejects before the handler runs, so the Database is otherwise unchanged.
 */
export function withRateLimit<A extends unknown[]>(
  handler: (req: Request, ctx: RequestContext, ...rest: A) => Promise<Response> | Response,
  opts: { limit?: number; windowSeconds?: number } = {},
): (req: Request, ctx?: unknown, ...rest: Partial<A>) => Promise<Response> {
  const limit = opts.limit ?? ADDRESS_UNAUTH_LIMIT.limit
  const windowSeconds = opts.windowSeconds ?? ADDRESS_UNAUTH_LIMIT.windowSeconds
  return async (req, second, ...restIn) => {
    const [ctx, rest] = resolveCall<A>(req, second, restIn)
    const r = await checkAndIncrement(`ip:${clientAddress(req)}`, limit, windowSeconds)
    if (!r.allowed) return tooMany(ctx, r.retryAfterSeconds)
    return handler(req, ctx, ...rest)
  }
}

// ---------------------------------------------------------------------------
// Authentication
// ---------------------------------------------------------------------------

export interface VerifiedSession {
  readonly accountId: string
}

/**
 * Resolves the Session from a request. On Devvit the "session" is the Reddit
 * user id exposed on the request context; tests may override via
 * `setSessionVerifier`. Returns null for logged-out requests.
 */
export type SessionVerifier = (req: Request) => Promise<VerifiedSession | null>

const devvitVerifier: SessionVerifier = async () => {
  try {
    const userId = context.userId
    return userId ? { accountId: userId } : null
  } catch {
    return null
  }
}

let sessionVerifier: SessionVerifier = devvitVerifier

export function setSessionVerifier(fn: SessionVerifier): void {
  sessionVerifier = fn
}

export type AuthedHandler<A extends unknown[]> = (
  req: Request,
  ctx: RequestContext & { accountId: string },
  ...rest: A
) => Promise<Response> | Response

/**
 * Requires a valid Session (401 `unauthenticated` otherwise) and applies the
 * per-Account limit of 120 requests per 60 s (Req 7.6, 6.9).
 */
export function withAuth<A extends unknown[]>(
  handler: AuthedHandler<A>,
  opts: { limit?: number; windowSeconds?: number } = {},
): (req: Request, ctx?: unknown, ...rest: Partial<A>) => Promise<Response> {
  const limit = opts.limit ?? ACCOUNT_ACTION_LIMIT.limit
  const windowSeconds = opts.windowSeconds ?? ACCOUNT_ACTION_LIMIT.windowSeconds
  return async (req, second, ...restIn) => {
    const [ctx, rest] = resolveCall<A>(req, second, restIn)
    const session = await sessionVerifier(req)
    if (!session) return reject(ctx, 401, ERROR_CODES.unauthenticated)
    ctx.accountId = session.accountId
    const r = await checkAndIncrement(`acct:${session.accountId}`, limit, windowSeconds)
    if (!r.allowed) return tooMany(ctx, r.retryAfterSeconds)
    return handler(req, ctx as RequestContext & { accountId: string }, ...rest)
  }
}

// ---------------------------------------------------------------------------
// Player text
// ---------------------------------------------------------------------------

const HTML_CONTROL = /[<>&"']/g
const HTML_ESCAPES: Record<string, string> = {
  "<": "&lt;",
  ">": "&gt;",
  "&": "&amp;",
  '"': "&quot;",
  "'": "&#39;",
}

export function hasHtmlControlChars(text: string): boolean {
  return /[<>&"']/.test(text)
}

/** Escapes `<`, `>`, `&`, `"`, `'` so the text renders as plain text (Req 7.5). */
export function escapePlayerText(text: string): string {
  return text.replace(HTML_CONTROL, (c) => HTML_ESCAPES[c])
}

/**
 * Either rejects text containing HTML control characters (`reject`) or returns
 * it escaped (`escape`, default). Returns `{ ok: false }` on rejection, which
 * callers report as `invalid_request` (Req 7.5).
 */
export function sanitizePlayerText(
  text: string,
  mode: "escape" | "reject" = "escape",
): { ok: true; text: string } | { ok: false; error: typeof ERROR_CODES.invalidRequest } {
  if (mode === "reject") {
    return hasHtmlControlChars(text) ? { ok: false, error: ERROR_CODES.invalidRequest } : { ok: true, text }
  }
  return { ok: true, text: escapePlayerText(text) }
}
