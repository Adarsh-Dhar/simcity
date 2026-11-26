import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, describe, expect, it } from "vitest"
import { ConfigError, assertProductionConfig, REQUIRED_PRODUCTION_VARIABLES } from "../config"
import { isSchemaCurrent, listMigrationNames } from "../migrate"

/** Req 28.4, 28.6, 28.7: production config check and schema-currency check (no database needed). */
describe("assertProductionConfig", () => {
  const valid = { NODE_ENV: "production", DATABASE_URL: "postgres://x", SESSION_SIGNING_KEY: "k".repeat(40), ALLOWED_ORIGIN: "https://a.example" }

  it("is a no-op outside production", () => {
    expect(() => assertProductionConfig({ NODE_ENV: "development" } as NodeJS.ProcessEnv)).not.toThrow()
    expect(() => assertProductionConfig({ NODE_ENV: "test" } as NodeJS.ProcessEnv)).not.toThrow()
  })

  it("accepts a complete production environment", () => {
    expect(() => assertProductionConfig(valid as NodeJS.ProcessEnv)).not.toThrow()
  })

  it.each(REQUIRED_PRODUCTION_VARIABLES)("refuses to start when %s is missing or blank, naming it but not any value", (name) => {
    for (const bad of [undefined, "", "   "]) {
      const env = { ...valid, [name]: bad } as NodeJS.ProcessEnv
      let thrown: unknown
      try {
        assertProductionConfig(env)
      } catch (e) {
        thrown = e
      }
      expect(thrown).toBeInstanceOf(ConfigError)
      expect((thrown as ConfigError).variables).toContain(name)
      expect((thrown as ConfigError).message).not.toContain(valid.SESSION_SIGNING_KEY)
      expect((thrown as ConfigError).message).not.toContain(valid.DATABASE_URL)
    }
  })

  it("rejects a signing key shorter than 32 characters", () => {
    expect(() => assertProductionConfig({ ...valid, SESSION_SIGNING_KEY: "short" } as NodeJS.ProcessEnv)).toThrow(ConfigError)
  })
})

describe("isSchemaCurrent", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "schema-current-"))
  fs.writeFileSync(path.join(dir, "0001_a.sql"), "-- Up Migration\nSELECT 1;\n")
  fs.writeFileSync(path.join(dir, "0002_b.sql"), "-- Up Migration\nSELECT 1;\n")
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

  const rows = (...names: string[]) => async () => ({ rows: names.map((name) => ({ name })) })

  it("lists migration names in ascending order", () => {
    expect(listMigrationNames(dir)).toEqual(["0001_a", "0002_b"])
  })

  it("is true when every migration file is recorded as applied", async () => {
    expect(await isSchemaCurrent(rows("0001_a", "0002_b"), dir)).toBe(true)
    expect(await isSchemaCurrent(rows("0002_b", "0001_a", "0003_extra"), dir)).toBe(true)
  })

  it("is false when a migration is missing from the applied set", async () => {
    expect(await isSchemaCurrent(rows("0001_a"), dir)).toBe(false)
    expect(await isSchemaCurrent(rows(), dir)).toBe(false)
  })

  it("is false when the pgmigrations table cannot be read", async () => {
    const failing = async () => {
      throw new Error('relation "pgmigrations" does not exist')
    }
    expect(await isSchemaCurrent(failing, dir)).toBe(false)
  })
})
