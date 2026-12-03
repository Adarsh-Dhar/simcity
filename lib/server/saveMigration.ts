import type { CityState } from "../game/types"
import { ERROR_CODES } from "../shared/errorCodes"

/**
 * Devvit port: there are no browser Local_Saves to migrate (the game always
 * runs online inside Reddit). The stubs keep `/api/city/migrate` and the
 * `/api/city` pipeline compiling and returning safe results.
 */

export type SavedCity = CityState

export type PrepareResult =
  | { ok: true; city: CityState; warnings: string[] }
  | { ok: false; error: typeof ERROR_CODES.invalidSave | typeof ERROR_CODES.newerVersion; message: string }

export function prepareLocalSave(_save: { v?: number; city: Record<string, unknown> }, _now: number): PrepareResult {
  return { ok: false, error: ERROR_CODES.invalidSave, message: "local saves are not supported on Reddit" }
}

export async function writeConversionAudits(_client: unknown, _accountId: string, _details: Record<string, unknown>): Promise<void> {}

export type MigrateOutcome =
  | { ok: true; city: CityState; cityVersion: number; serverTime: number; warnings: string[] }
  | { ok: false; error: string; fields?: Record<string, string> }

export async function migrateLocalSave(_accountId: string, _save: { v?: number; city: Record<string, unknown> }, _clock?: () => number): Promise<MigrateOutcome> {
  return { ok: false, error: ERROR_CODES.invalidSave }
}

export type ChainOutcome = { ok: true; migrated: boolean } | { ok: false; error: string }

export async function migrateStoredCity(_accountId: string, _clock: () => number = Date.now): Promise<ChainOutcome> {
  return { ok: true, migrated: false }
}
