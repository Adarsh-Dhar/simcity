import { createHash, randomBytes, timingSafeEqual } from "node:crypto"

export const now = () => Date.now()
export const dayKey = (t = Date.now()) => new Date(t).toISOString().slice(0, 10)

export const newId = (prefix) => `${prefix}_${randomBytes(9).toString("hex")}`
export const newToken = () => randomBytes(24).toString("hex")

export const sha256 = (s) => createHash("sha256").update(s).digest("hex")

export function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false
  const ba = Buffer.from(a)
  const bb = Buffer.from(b)
  return ba.length === bb.length && timingSafeEqual(ba, bb)
}

/** Canonical member reference: "<homeCityId>:<redditUserId>". */
const MEMBER_REF_RE = /^[A-Za-z0-9_-]{3,64}:[A-Za-z0-9_-]{1,64}$/
export const isMemberRef = (v) => typeof v === "string" && MEMBER_REF_RE.test(v)

export const memberRef = (homeCityId, redditUserId) => `${homeCityId}:${redditUserId}`

export class HttpError extends Error {
  constructor(status, code, message, extra) {
    super(message ?? code)
    this.status = status
    this.code = code
    this.extra = extra
  }
}

export const badRequest = (msg, extra) => new HttpError(400, "invalid_request", msg, extra)
export const unauthorized = (msg = "unauthorized") => new HttpError(401, "unauthorized", msg)
export const forbidden = (msg = "forbidden") => new HttpError(403, "forbidden", msg)
export const notFound = (msg = "not_found") => new HttpError(404, "not_found", msg)
export const conflict = (msg, extra) => new HttpError(409, "conflict", msg, extra)
export const tooMany = (msg = "rate_limited", retryAfter) => new HttpError(429, "rate_limited", msg, retryAfter ? { retryAfter } : undefined)

/** Privacy-safe visitor key: hash of member ref + service salt. */
export function visitorHash(memberRefValue, salt) {
  return sha256(`${salt}:${memberRefValue}`)
}

/** CORS for browser clients (e.g. a Devvit WebView fetching while its
 *  server-side domain is still pending Reddit approval). Read endpoints are
 *  already public; writes still require bearer secrets. */
export const CORS_HEADERS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, PUT, DELETE, OPTIONS",
  "access-control-allow-headers": "content-type, authorization, x-mw-key",
  "access-control-max-age": "86400",
}

export function json(res, status, body) {
  const data = JSON.stringify(body)
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...CORS_HEADERS })
  res.end(data)
}

export async function readJson(req, { maxBytes = 256 * 1024 } = {}) {
  const chunks = []
  let total = 0
  for await (const chunk of req) {
    total += chunk.length
    if (total > maxBytes) throw new HttpError(413, "payload_too_large", "request body too large")
    chunks.push(chunk)
  }
  if (total === 0) return {}
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"))
  } catch {
    throw badRequest("invalid JSON body")
  }
}
