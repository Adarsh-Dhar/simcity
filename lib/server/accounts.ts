import { z } from "zod"
import { createInitialCity } from "../game/engine"
import { ERROR_CODES } from "../shared/errorCodes"
import { hashPassword, passwordAlgo } from "./auth"
import { createCity } from "./cities"
import { query, withTransaction } from "./db"
import { assignRegionIn } from "./regions"

/**
 * Account registration and demo-account policy (Req 4.1-4.6, 5.1-5.10).
 * No grants are applied anywhere: a new City is exactly `createInitialCity`.
 */

export const DEMO_USERNAME = "demo_account"
const DEMO_EMAIL = "demo_account@demo.invalid"
// Development only. This module is server-side and never part of the client bundle.
const DEMO_PASSWORD = "demo-account-dev-only"

export function isProduction(): boolean {
  return process.env.NODE_ENV === "production"
}

/** True when `identifier` names the demo account by username or email (case-insensitive). */
export function isDemoIdentifier(identifier: string): boolean {
  const k = identifier.trim().toLowerCase()
  return k === DEMO_USERNAME || k === DEMO_EMAIL
}

// ---------------------------------------------------------------------------
// Validation (Req 5.2, 5.3, 5.4)
// ---------------------------------------------------------------------------

export const usernameSchema = z.string().regex(/^[A-Za-z0-9_]{3,16}$/)
export const emailSchema = z.string().max(254).email()
export const passwordSchema = z.string().min(10).max(128)

export type RegistrationCheck =
  | { ok: true; username: string; email: string; password: string }
  | { ok: false; error: typeof ERROR_CODES.invalidUsername | typeof ERROR_CODES.invalidEmail | typeof ERROR_CODES.invalidPassword }

/** Reports the first failing check in the order username, email, password (Req 5.10). */
export function checkRegistrationInput(input: { username: string; email: string; password: string }): RegistrationCheck {
  if (!usernameSchema.safeParse(input.username).success) return { ok: false, error: ERROR_CODES.invalidUsername }
  if (!emailSchema.safeParse(input.email).success) return { ok: false, error: ERROR_CODES.invalidEmail }
  if (!passwordSchema.safeParse(input.password).success) return { ok: false, error: ERROR_CODES.invalidPassword }
  return { ok: true, ...input }
}

// ---------------------------------------------------------------------------
// Registration (Req 5.1, 5.5, 5.7, 5.9)
// ---------------------------------------------------------------------------

export type RegisterResult =
  | { ok: true; accountId: string; username: string }
  | { ok: false; error: typeof ERROR_CODES.alreadyExists | "registration_failed" }

class RegistrationRollback extends Error {}

function isUniqueViolation(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { code?: string }).code === "23505"
}

/**
 * Inserts the Account and its initial City in one transaction. A duplicate
 * username or email (including a concurrent twin) yields `already_exists`;
 * any other failure after the Account row is written rolls everything back.
 */
export async function registerAccount(username: string, email: string, password: string): Promise<RegisterResult> {
  if (isProduction() && (isDemoIdentifier(username) || isDemoIdentifier(email))) return { ok: false, error: ERROR_CODES.alreadyExists }
  const hash = await hashPassword(password)
  try {
    return await withTransaction(async (client) => {
      const inserted = await client.query<{ id: string }>(
        "INSERT INTO accounts (username, email, password_hash, password_algo) VALUES ($1, $2, $3, $4) RETURNING id",
        [username, email, hash, passwordAlgo(hash)],
      )
      const accountId = inserted.rows[0].id
      // Region assignment commits with the Account and City (Req 19.1, 19.2).
      const regionId = await assignRegionIn(client)
      const city = await createCity(accountId, createInitialCity(`city-${accountId}`, Date.now()), { db: client, regionId })
      if (!city.ok) throw new RegistrationRollback("city not created")
      return { ok: true as const, accountId, username }
    })
  } catch (err) {
    if (isUniqueViolation(err)) return { ok: false, error: ERROR_CODES.alreadyExists }
    if (err instanceof RegistrationRollback) return { ok: false, error: "registration_failed" }
    throw err
  }
}

// ---------------------------------------------------------------------------
// Demo account (Req 4.2, 4.3)
// ---------------------------------------------------------------------------

/** Removes the demo Account (its City and Sessions cascade). */
export async function removeDemoAccount(): Promise<void> {
  await query("DELETE FROM accounts WHERE username_lower = $1 OR email_lower = $2", [DEMO_USERNAME, DEMO_EMAIL])
}

/**
 * Startup policy: in development create `demo_account` if missing; in
 * production never create it and delete any existing one.
 */
export async function applyDemoAccountPolicy(): Promise<void> {
  if (isProduction()) {
    await removeDemoAccount()
    return
  }
  const existing = await query("SELECT 1 FROM accounts WHERE username_lower = $1", [DEMO_USERNAME])
  if (existing.rows.length > 0) return
  await registerAccount(DEMO_USERNAME, DEMO_EMAIL, DEMO_PASSWORD)
}
