# Validation Report: Task 1.1

## Results

| Command | Result |
|---|---|
| `pnpm install --frozen-lockfile` | Passed ("Already up to date", pnpm 11.23.0) |
| `pnpm test` (`vitest run`) | Passed: 72 files, 198 tests, 0 failures |
| `pnpm build` (`next build`) | Passed: compiled, 3 static pages generated |
| `pnpm exec tsc --noEmit` (extra check) | Passed with no type errors |

## Fixes

None. No failing test, type error or compile error was found, so no code was changed.

| File path | Failing test name | Reason |
|---|---|---|
| (none) | (none) | (none) |

## Note on type checking

`next.config.mjs` sets `typescript.ignoreBuildErrors: true`, so `next build` skips type validation. `tsc --noEmit` was run separately to cover this gap and reported zero errors. The config was not changed.

## Property-test configuration

- Every `fc.assert` call in `lib/` passes an explicit `numRuns`: 110 use 100 and 13 use 200. None is below 100.
- `craft.test.ts` and `integration.test.ts` contain no `fc.assert` calls, so no property tests there.
- fast-check 4.x prints the seed, shrink path and counterexample when a property fails. This was checked with a deliberately failing property outside the repo:
  ```
  Property failed after 1 tests
  { seed: 748209332, path: "0:1:0:...", endOnFailure: true }
  Counterexample: [5]
  Shrunk 30 time(s)
  ```
  A failing run can be replayed with `fc.assert(prop, { seed, path })`.
