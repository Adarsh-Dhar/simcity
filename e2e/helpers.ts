import { randomBytes } from "node:crypto"
import type { Browser, BrowserContext, Page } from "@playwright/test"

export const E2E_PASSWORD = "e2e-password-123"

export interface E2EAccount {
  readonly username: string
  readonly email: string
  readonly password: string
}

/** Unique account id (also the e2e server's `x-dev-account` session id). */
export function newAccount(prefix = "e2e"): E2EAccount {
  const id = randomBytes(4).toString("hex")
  const username = `${prefix.slice(0, 6)}_${id}`
  return { username, email: `${username}@example.test`, password: E2E_PASSWORD }
}

export interface Session {
  readonly account: E2EAccount
  readonly context: BrowserContext
  readonly page: Page
  /** Server account id — on the e2e stack this is the `x-dev-account` header value. */
  readonly accountId: string
}

/** The e2e server treats the `x-dev-account` header as the Reddit-style session. */
function sessionHeaders(account: E2EAccount): Record<string, string> {
  return { "x-dev-account": account.username }
}

/** A signed-in session: a fresh browser context carrying the e2e account header. */
export async function createSession(
  browser: Browser,
  baseURL: string | undefined,
  prefix?: string,
  contextOptions: Parameters<Browser["newContext"]>[0] = {},
): Promise<Session> {
  const account = newAccount(prefix)
  const context = await browser.newContext({
    baseURL,
    extraHTTPHeaders: sessionHeaders(account),
    ...contextOptions,
  })
  // First API call provisions the Account and its initial City server-side.
  const res = await context.request.get("/api/city")
  if (!res.ok()) throw new Error(`session init failed: ${res.status()} ${await res.text()}`)
  return { account, context, page: await context.newPage(), accountId: account.username }
}

/** Two independent sessions (account A and account B), each in its own context. */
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
  const context = await browser.newContext({
    baseURL,
    extraHTTPHeaders: sessionHeaders(account),
    ...contextOptions,
  })
  const res = await context.request.get("/api/city")
  if (!res.ok()) throw new Error(`session init failed: ${res.status()} ${await res.text()}`)
  return { account, context, page: await context.newPage(), accountId: account.username }
}

/** True when the document is wider than the viewport (horizontal scroll). */
export async function hasHorizontalOverflow(page: Page): Promise<boolean> {
  return page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)
}

/** Calls the JSON API from a session's context (account header and Origin included). */
export async function api<T = Record<string, unknown>>(
  session: Session,
  method: "GET" | "POST" | "DELETE",
  url: string,
  data?: unknown,
): Promise<{ status: number; body: T }> {
  const base = session.context.request
  const res =
    method === "GET"
      ? await base.get(url)
      : method === "POST"
        ? await base.post(url, { data: data ?? {} })
        : await base.delete(url, { data: data ?? {} })
  return { status: res.status(), body: (await res.json().catch(() => ({}))) as T }
}

/** A fresh idempotency key matching the server's pattern. */
export function idemKey(prefix = "e2e"): string {
  return `${prefix}-${randomBytes(8).toString("hex")}`
}
