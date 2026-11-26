import { randomBytes } from "node:crypto"
import type { Browser, BrowserContext, Page } from "@playwright/test"

export const E2E_PASSWORD = "e2e-password-123"

export interface E2EAccount {
  readonly username: string
  readonly email: string
  readonly password: string
}

/** Unique, valid account credentials (username: 3-16 of [A-Za-z0-9_]). */
export function newAccount(prefix = "e2e"): E2EAccount {
  const id = randomBytes(4).toString("hex")
  const username = `${prefix.slice(0, 6)}_${id}`
  return { username, email: `${username}@example.test`, password: E2E_PASSWORD }
}

export interface Session {
  readonly account: E2EAccount
  readonly context: BrowserContext
  readonly page: Page
  /** Server account id (from the register or login response). */
  readonly accountId: string
}

/** Browser contexts are same-origin API callers; the CSRF check needs a matching Origin. */
function originOf(context: BrowserContext, baseURL: string | undefined): string {
  if (!baseURL) throw new Error("baseURL is not configured")
  void context
  return new URL(baseURL).origin
}

/**
 * POSTs to an unauthenticated endpoint, waiting out the per-address rate limit (20 requests a
 * minute) so a suite that creates many accounts does not fail with 429.
 */
async function postWithRetry(context: BrowserContext, url: string, data: unknown, headers: Record<string, string>) {
  for (let attempt = 0; ; attempt++) {
    const res = await context.request.post(url, { data, headers })
    if (res.status() !== 429 || attempt >= 4) return res
    const wait = Number(res.headers()["retry-after"] ?? 15)
    await new Promise((r) => setTimeout(r, (Number.isFinite(wait) ? wait : 15) * 1000 + 250))
  }
}

/** Registers a new account and signs it in on a fresh browser context (cookies live in that context). */
export async function createSession(
  browser: Browser,
  baseURL: string | undefined,
  prefix?: string,
  contextOptions: Parameters<Browser["newContext"]>[0] = {},
): Promise<Session> {
  const context = await browser.newContext({ baseURL, ...contextOptions })
  const headers = { origin: originOf(context, baseURL) }
  const account = newAccount(prefix)
  const reg = await postWithRetry(context, "/api/auth/register", account, headers)
  if (!reg.ok()) throw new Error(`register failed: ${reg.status()} ${await reg.text()}`)
  const accountId = ((await reg.json()) as { accountId: string }).accountId
  const login = await postWithRetry(context, "/api/auth/login", { identifier: account.username, password: account.password }, headers)
  if (!login.ok()) throw new Error(`login failed: ${login.status()} ${await login.text()}`)
  const page = await context.newPage()
  return { account, context, page, accountId }
}

/**
 * Two independent signed-in sessions (account A and account B), each in its own context.
 * Also usable for the same-account two-device case via `createSignedInDevice`.
 */
export async function createTwoAccounts(
  browser: Browser,
  baseURL: string | undefined,
  contextOptions: Parameters<Browser["newContext"]>[0] = {},
): Promise<{ a: Session; b: Session }> {
  const a = await createSession(browser, baseURL, "e2ea", contextOptions)
  const b = await createSession(browser, baseURL, "e2eb", contextOptions)
  return { a, b }
}

/** A second context ("device B") signed in as an existing account. */
export async function createSignedInDevice(
  browser: Browser,
  baseURL: string | undefined,
  account: E2EAccount,
  contextOptions: Parameters<Browser["newContext"]>[0] = {},
): Promise<Session> {
  const context = await browser.newContext({ baseURL, ...contextOptions })
  const login = await postWithRetry(
    context,
    "/api/auth/login",
    { identifier: account.username, password: account.password },
    { origin: originOf(context, baseURL) },
  )
  if (!login.ok()) throw new Error(`login failed: ${login.status()} ${await login.text()}`)
  const accountId = ((await login.json()) as { accountId: string }).accountId
  return { account, context, page: await context.newPage(), accountId }
}

/** True when the document is wider than the viewport (horizontal scroll). */
export async function hasHorizontalOverflow(page: Page): Promise<boolean> {
  return page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)
}

/** Calls the JSON API from a session's context (cookies and Origin included). Returns status and parsed body. */
export async function api<T = Record<string, unknown>>(
  session: Session,
  method: "GET" | "POST" | "DELETE",
  url: string,
  data?: unknown,
): Promise<{ status: number; body: T }> {
  const base = session.context.request
  const headers = { origin: apiOrigin() }
  const res =
    method === "GET"
      ? await base.get(url, { headers })
      : method === "POST"
        ? await base.post(url, { data: data ?? {}, headers })
        : await base.delete(url, { data: data ?? {}, headers })
  return { status: res.status(), body: (await res.json().catch(() => ({}))) as T }
}

function apiOrigin(): string {
  return `http://127.0.0.1:${process.env.E2E_PORT || "3100"}`
}

/** A fresh idempotency key matching the server's pattern. */
export function idemKey(prefix = "e2e"): string {
  return `${prefix}-${randomBytes(8).toString("hex")}`
}
