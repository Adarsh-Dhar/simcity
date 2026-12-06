# buildit-parity

See `docs/buildit-parity-test-plan.md`.

    pnpm test:parity           # Layers 1 + 3
    pnpm test:parity:report    # tests/buildit-parity/report/parity-report.md
    pnpm parity:import         # fill captures/*.csv first
    pnpm ea:manifest           # regenerate docs/ea-verification/missing-ea-observations.md

Capturing in the live game: `docs/ea-verification/COLLECTION-GUIDE.md` is the
ordered experiment list; `docs/ea-verification/missing-ea-observations.md` is
the per-observation shopping list (screenshot filename, template, destination).

Layout: `lib/` harness · `scenarios/` experiments the app can run and a person can
repeat in the game · `references/` recorded values (+ provenance) · `parity/`
one test per scenario/case/metric · `internal/` self-consistency + harness tests ·
`captures/` capture files (copy `*.csv.example`, drop the suffix, rename to
`service_coverage_<date>.csv` etc.; JSON observations use the
`*_capture_template.json.example` files as a guide).

CSV rules (`pnpm parity:import`): every row needs `game_version`, `platform`
(ios/android), `captured_at_utc` (valid timestamp) and a `screenshot_file` that
exists inside `captures/` (paths are repo-relative or captures-relative).
Residential stage rows also take `stage_count` + `max_population_capacity`;
service rows take `max_served_distance_tiles` and the `unserved_*` penalty
columns. Only metrics the game can actually display are parity metrics -
internal model values (peak load, pollution points, occupancy formula
constants) are kept for unit tests but are not compared.

Classification: `classify()` only lets the strongest evidence grade present
decide a result - an `ea_capture` overrides conflicting community/official
references, while two conflicting captures still produce CONFLICT.

References seeded today are **community** only (tax model files already in the repo).
There is no `ea_capture` evidence yet.
