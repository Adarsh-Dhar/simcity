# Test_Manifest

`scripts/test-manifest.mjs` lists every `*.test.ts` and `*.test.tsx` file (skipping `node_modules`, `.next`, `.git`, `.kiro`, `test-results`, `coverage`, `e2e`) and writes `test-results/test-manifest.json`.

| Command | Effect |
| --- | --- |
| `pnpm test:manifest:list` | Print the manifest. |
| `pnpm test:pure` | Run the `unit` project (no PostgreSQL), then diff executed files against the pure part of the manifest. |
| `pnpm test:db` | Run the `db` project (`*.db.test.*`, needs Docker), then diff against the DB part. |
| `pnpm test:manifest` | Run everything and diff against the full manifest. |

The run fails (exit 1) when a manifest file was not executed (listed as missing) or an executed file is not in the manifest. It prints files and tests executed and skipped. The diff logic is exported as pure functions (`reconcile`, `summarizeReport`, `groupManifest`, `formatSummary`) for tests.

CI (`.github/workflows/ci.yml`) runs the pure job and the DB job separately.

## Cause of the file-count gap (Req 23.5)

At the time of this task the repository holds 170 test files: 137 pure and 33 `*.db.test.ts`. Findings against `vitest.config.mjs`:

- The `unit` and `db` projects only included `**/*.test.ts`. Any `*.test.tsx` file would have been silently ignored. None exist today, so this did not cause the current gap, but both projects now include `**/*.test.{ts,tsx}`.
- The `db` project depends on Docker (testcontainers). Without Docker the 33 DB files are skipped or fail, so a run without a database reports only the pure files. This is the main reason a run can report far fewer files than exist on disk.
- The historical "72 files / 198 tests" figure cannot be reproduced from the repository (no CI history or cache is available), so its exact origin is unconfirmed. The earlier "142 files" figure also predates later additions (now 170).

## Excluded files

No test file is excluded from the manifest. Pure-run result at the time of writing: 137 of 137 files executed, 0 skipped. One failing test exists independently of the tooling: `components/store-logic.test.ts` reports a forbidden-pattern hit in `components/city-scene-transit.tsx`. It is outside this task's scope.

## Browser tests
Playwright specs live in `e2e/*.spec.ts` and are run with `pnpm test:e2e` (`pnpm test:e2e:install` installs Chromium). They are outside the manifest and Vitest: `e2e` is skipped by the manifest walk and excluded from both Vitest projects. The `webServer` runs `scripts/e2e-server.mjs`, which starts a disposable PostgreSQL container (or uses `E2E_DATABASE_URL`), migrates, builds and serves the production app on port 3100 (`E2E_PORT`; `E2E_SKIP_BUILD=1` reuses `.next`). Projects: `desktop` (1440x900) and `mobile` (390x844, touch).
