import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual, type BinaryLike } from "node:crypto"
import { ERROR_CODES } from "../shared/errorCodes"
import { getConfig } from "./config"
import { query } from "./db"
import { errorResponse, logRejection, newContext, setSessionVerifier, type VerifiedSession } from "./http"

/**
 * Password hashing, sessions, login throttling and CSRF/Origin checks
 * (Req 5.6, 6.2-6.5, 6.8, 6.10-6.12). Plaintext passwords and session tokens
 * are never stored or logged; only a SHA-256 hash of each token is persisted.
 */

// ---------------------------------------------------------------------------
// Password hashing (Req 5.6)
// ---------------------------------------------------------------------------

const SCRYPT_N = 2 ** 15
const SCRYPT_R = 8
const SCRYPT_P = 1
const SCRYPT_KEYLEN = 32
const SALT_BYTES = 16
const ARGON2ID = 2 // @node-rs/argon2 Algorithm.Argon2id

type Argon2Module = {
  hash(password: string, options?: { algorithm?: number }): Promise<string>
  verify(hash: string, password: string): Promise<boolean>
}

let argon2Promise: Promise<Argon2Module | null> | undefined

function loadArgon2(): Promise<Argon2Module | null> {
  argon2Promise ??= import("@node-rs/argon2")
    .then((m) => m as unknown as Argon2Module)
    .catch(() => null)
  return argon2Promise
}

function scryptAsync(password: BinaryLike, salt: Buffer, n: number, r: number, p: number, keylen: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, keylen, { N: n, r, p, maxmem: 256 * n * r }, (err, key) => (err ? reject(err) : resolve(key)))
  })
}

/** Hashes with Argon2id (random 16-byte salt per call), falling back to scrypt. */
export async function hashPassword(password: string): Promise<string> {
  const argon2 = await loadArgon2()
  if (argon2) {
    try {
      return await argon2.hash(password, { algorithm: ARGON2ID })
    } catch {
      // fall through to scrypt
    }
  }
  const salt = randomBytes(SALT_BYTES)
  const key = await scryptAsync(password.normalize("NFKC"), salt, SCRYPT_N, SCRYPT_R, SCRYPT_P, SCRYPT_KEYLEN)
  return ["scrypt", SCRYPT_N, SCRYPT_R, SCRYPT_P, salt.toString("base64"), key.toString("base64")].join("$")
}

/** Value for `accounts.password_algo` for a stored hash. */
export function passwordAlgo(stored: string): "argon2id" | "scrypt" {
  return stored.startsWith("scrypt$") ? "scrypt" : "argon2id"
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  try {
    if (stored.startsWith("scrypt$")) {
      const [, n, r, p, saltB64, keyB64] = stored.split("$")
      const expected = Buffer.from(keyB64 ?? "", "base64")
      if (!n || !r || !p || expected.length === 0) return false
      const actual = await scryptAsync(
        password.normalize("NFKC"),
        Buffer.from(saltB64 ?? "", "base64"),
        Number(n),
        Number(r),
        Number(p),
        expected.length,
      )
      return actual.length === expected.length && timingSafeEqual(actual, expected)
    }
    const argon2 = await loadArgon2()
    if (!argon2) return false
    return await argon2.verify(stored, password)
  } catch {
    return false
  }
}

// ---------------------------------------------------------------------------
// Sessions (Req 6.3, 6.4, 6.5, 6.8)
// ---------------------------------------------------------------------------

export const SESSION_COOKIE = "mn_session"
export const SESSION_IDLE_SECONDS = 30 * 24 * 60 * 60 // 2,592,000 (Req 6.5)
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/ // base64url of 32 bytes

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex")
}

/** Creates a Session with a 256-bit token; only its hash is stored. */
export async function createSession(accountId: string): Promise<{ token: string }> {
  const token = randomBytes(32).toString("base64url")
  await query(
    `INSERT INTO sessions (account_id, token_hash, expires_at)
     VALUES ($1, $2, now() + make_interval(secs => $3))`,
    [accountId, hashSessionToken(token), SESSION_IDLE_SECONDS],
  )
  return { token }
}

export async function deleteSession(token: string): Promise<void> {
  await query("DELETE FROM sessions WHERE token_hash = $1", [hashSessionToken(token)])
}

export function readCookie(req: Request, name: string): string | null {
  const header = req.headers.get("cookie")
  if (!header) return null
  for (const part of header.split(";")) {
    const idx = part.indexOf("=")
    if (idx < 0) continue
    if (part.slice(0, idx).trim() === name) return part.slice(idx + 1).trim()
  }
  return null
}

export function readSessionToken(req: Request): string | null {
  const token = readCookie(req, SESSION_COOKIE)
  return token && TOKEN_PATTERN.test(token) ? token : null
}

/**
 * Resolves a token to its account. A Session idle for 30 days is deleted and
 * rejected; otherwise its idle window is renewed.
 */
export async function verifySession(token: string): Promise<VerifiedSession | null> {
  if (!TOKEN_PATTERN.test(token)) return null
  const hash = hashSessionToken(token)
  const res = await query<{ account_id: string }>(
    `UPDATE sessions
        SET last_seen_at = now(), expires_at = now() + make_interval(secs => $2)
      WHERE token_hash = $1
        AND last_seen_at > now() - make_interval(secs => $2)
        AND expires_at > now()
      RETURNING account_id`,
    [hash, SESSION_IDLE_SECONDS],
  )
  if (res.rows[0]) return { accountId: res.rows[0].account_id }
  await query("DELETE FROM sessions WHERE token_hash = $1", [hash]) // expired or unknown
  return null
}

export function verifySessionRequest(req: Request): Promise<VerifiedSession | null> {
  const token = readSessionToken(req)
  return token ? verifySession(token) : Promise.resolve(null)
}

setSessionVerifier(verifySessionRequest)

export function sessionCookie(token: string): string {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_IDLE_SECONDS}`
}

export function clearSessionCookie(): string {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`
}

// ---------------------------------------------------------------------------
// Login with failure tracking (Req 6.2, 6.8, 6.11, 6.12)
// ---------------------------------------------------------------------------

export const LOGIN_MAX_FAILURES = 5
export const LOGIN_WINDOW_SECONDS = 15 * 60

export type LoginResult =
  | { ok: true; accountId: string; token: string }
  | { ok: false; error: typeof ERROR_CODES.invalidCredentials | typeof ERROR_CODES.rateLimited; retryAfterSeconds?: number }

let dummyHash: Promise<string> | undefined

/** True when the last 5 attempts in the window all failed. Returns seconds until unlock. */
async function lockoutRemaining(usernameLower: string): Promise<number> {
  const res = await query<{ succeeded: boolean; remaining: string }>(
    `SELECT succeeded,
            CEIL(EXTRACT(EPOCH FROM (attempted_at + make_interval(secs => $2) - now())))::text AS remaining
       FROM login_attempts
      WHERE username_lower = $1 AND attempted_at > now() - make_interval(secs => $2)
      ORDER BY attempted_at DESC, id DESC
      LIMIT $3`,
    [usernameLower, LOGIN_WINDOW_SECONDS, LOGIN_MAX_FAILURES],
  )
  if (res.rows.length < LOGIN_MAX_FAILURES || res.rows.some((r) => r.succeeded)) return 0
  return Math.max(1, Number(res.rows[0].remaining))
}

/**
 * Authenticates by username or email. Unknown users and wrong passwords yield
 * the identical `invalid_credentials` result, with a password verification
 * performed in both cases to keep timing comparable. A successful login
 * deletes `presentedToken`'s Session, issues a new token and clears the
 * failure count.
 */
export async function loginWithPassword(
  identifier: string,
  password: string,
  presentedToken?: string | null,
): Promise<LoginResult> {
  const key = identifier.trim().toLowerCase()

  const locked = await lockoutRemaining(key)
  if (locked > 0) return { ok: false, error: ERROR_CODES.rateLimited, retryAfterSeconds: locked }

  const found = await query<{ id: string; password_hash: string }>(
    "SELECT id, password_hash FROM accounts WHERE username_lower = $1 OR email_lower = $1 LIMIT 1",
    [key],
  )
  const account = found.rows[0]
  dummyHash ??= hashPassword("dummy-password-for-timing")
  const matches = await verifyPassword(password, account ? account.password_hash : await dummyHash)

  if (!account || !matches) {
    await query("INSERT INTO login_attempts (username_lower, succeeded) VALUES ($1, false)", [key])
    return { ok: false, error: ERROR_CODES.invalidCredentials }
  }

  await query("DELETE FROM login_attempts WHERE username_lower = $1", [key])
  if (presentedToken) await deleteSession(presentedToken)
  const { token } = await createSession(account.id)
  return { ok: true, accountId: account.id, token }
}

// ---------------------------------------------------------------------------
// CSRF / Origin (Req 6.10)
// ---------------------------------------------------------------------------

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"])
export const CSRF_HEADER = "x-csrf-token"

/** CSRF token bound to a Session token via HMAC with the server signing key. */
export function csrfTokenFor(sessionToken: string, signingKey: string): string {
  return createHmac("sha256", signingKey).update(sessionToken).digest("hex")
}

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a)
  const bb = Buffer.from(b)
  return ba.length === bb.length && timingSafeEqual(ba, bb)
}

/**
 * True when a state-changing request has an `Origin` matching the server
 * origin or a valid CSRF token header. Safe methods always pass.
 */
export function checkCsrf(req: Request, opts: { allowedOrigin?: string; signingKey?: string } = {}): boolean {
  if (SAFE_METHODS.has(req.method.toUpperCase())) return true

  const origin = req.headers.get("origin")
  if (origin) {
    let allowed = opts.allowedOrigin
    if (!allowed) {
      try {
        allowed = getConfig().allowedOrigin
      } catch {
        allowed = undefined
      }
    }
    allowed ??= new URL(req.url).origin
    if (safeEqual(origin, allowed.replace(/\/+$/, ""))) return true
  }

  const header = req.headers.get(CSRF_HEADER)
  const sessionToken = readSessionToken(req)
  if (header && sessionToken) {
    const key = opts.signingKey ?? getConfig().sessionSigningKey
    return safeEqual(header, csrfTokenFor(sessionToken, key))
  }
  return false
}

/**
 * Wraps a Route Handler so a state-changing request without a matching
 * `Origin` (or valid CSRF token) is refused with 403 `forbidden_origin`
 * before anything else runs (Req 6.10).
 */
export function withCsrf<A extends unknown[]>(
  handler: (req: Request, ...rest: A) => Promise<Response> | Response,
): (req: Request, ...rest: A) => Promise<Response> {
  return async (req, ...rest) => {
    if (!checkCsrf(req)) {
      logRejection(newContext(req).requestId, null, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    return handler(req, ...rest)
  }
}
