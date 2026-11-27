// Writer for docs/asset-ledger.md. Runs only via `npm run ledger` (LEDGER_WRITE=1);
// the ledger's own verification tests are separate (task 15.14).
import { writeFileSync } from "node:fs"
import path from "node:path"
import { describe, it } from "vitest"
import { buildLedger } from "./asset-ledger-builder"

describe.skipIf(!process.env.LEDGER_WRITE)("asset ledger generator", () => {
  it("writes docs/asset-ledger.md", () => {
    writeFileSync(path.resolve(__dirname, "..", "docs", "asset-ledger.md"), buildLedger())
  })
})
