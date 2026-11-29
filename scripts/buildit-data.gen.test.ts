import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { describe, expect, it } from "vitest"
import { builditDataFiles } from "./buildit-data"

// Regenerates data/buildit/*.json from the live catalogues.
// Run: BUILDIT_WRITE=1 pnpm vitest run scripts/buildit-data.gen.test.ts
// Freshness (disk vs generated) is enforced by scripts/validate-buildit-data.test.ts.

const WRITE = process.env.BUILDIT_WRITE === "1"

describe("data/buildit export", () => {
  it("produces one document per system", () => {
    const files = builditDataFiles()
    expect(files.length).toBeGreaterThanOrEqual(20)
    for (const f of files) {
      expect(f.file).toMatch(/^data\/buildit\/[a-z-]+\.json$/)
      expect(() => JSON.stringify(f.data)).not.toThrow()
    }
    if (!WRITE) {
      // Every generated snapshot must match the runtime catalogues on disk.
      for (const f of files) {
        const abs = join(process.cwd(), f.file)
        expect(existsSync(abs), `${f.file} missing; run BUILDIT_WRITE=1 pnpm vitest run scripts/buildit-data.gen.test.ts`).toBe(true)
        expect(JSON.parse(readFileSync(abs, "utf8"))).toEqual(f.data)
      }
      return
    }
    for (const f of files) {
      const abs = join(process.cwd(), f.file)
      mkdirSync(dirname(abs), { recursive: true })
      writeFileSync(abs, `${JSON.stringify(f.data, null, 2)}\n`)
    }
  })
})
