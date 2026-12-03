/**
 * Devvit port: there is no SQL schema to migrate — Redis needs none.
 * These stubs keep the call sites (`isSchemaCurrent`, startup checks) working.
 */

export class MigrationError extends Error {
  readonly version: string | undefined
  readonly rolledBack = true
  constructor(version: string | undefined, cause: unknown) {
    super(`Migration failed${version ? ` at version ${version}` : ""}`, { cause })
    this.name = "MigrationError"
    this.version = version
  }
}

export interface MigrateOptions {
  databaseUrl?: string
  dir?: string
  log?: (msg: string) => void
}

export async function runMigrations(_options: MigrateOptions = {}): Promise<string[]> {
  return []
}

export function listMigrationNames(_dir?: string): string[] {
  return []
}

export async function isSchemaCurrent(_databaseUrl?: string): Promise<boolean> {
  return true
}

export async function migrateOrExit(_databaseUrl?: string): Promise<void> {}
