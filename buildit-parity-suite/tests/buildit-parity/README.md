# buildit-parity

See `docs/buildit-parity-test-plan.md`.

    pnpm test:parity           # Layers 1 + 3
    pnpm test:parity:report    # tests/buildit-parity/report/parity-report.md
    pnpm parity:import         # fill captures/*.csv first

Layout: `lib/` harness · `scenarios/` experiments the app can run and a person can
repeat in the game · `references/` recorded values (+ provenance) · `parity/`
one test per scenario/case/metric · `internal/` self-consistency + harness tests ·
`captures/` capture CSVs (copy `*.csv.example`, drop the suffix, rename to
`service_coverage_<date>.csv` etc.).

References seeded today are **community** only (tax model files already in the repo).
There is no `ea_capture` evidence yet.
