# SimCity BuildIt parity public reference and capture pack

Generated 6 December 2026 from the latest uploaded repository and public source research.

## What is included

- `buildit-parity-public-reference-collection-2026-12-06.md`: readable summary of currently available data, provenance, known conflicts and live capture requirements.
- `buildit-parity-public-reference-data-2026-12-06.csv`: flattened export of 417 reference observations already present in the repository. Evidence grades are preserved.
- `buildit-parity-specialization-public-reference-2026-12-06.csv`: HubsInfo population-boost percentages, marked community reference and unmapped until app building IDs are confirmed.
- `buildit-parity-area-service-coverage-reference-2026-12-06.csv`: HubsInfo coverage-area tile counts for legacy Fire/Police/Health buildings. These are areas, not confirmed rectangle dimensions.
- `buildit-parity-live-capture-queue-2026-12-06.csv`: combined 889-row task list for outstanding tests, existing public references to supersede and new 2026 Area Service gaps.
- `buildit-parity-live-capture-queue-batch-A/B/C/D-2026-12-06.csv`: the same task list split into the requested batches.

## Critical evidence boundary

This pack does not contain fabricated gameplay captures. It does not add any `ea_capture` observations or screenshots. EA's publicly announced information is labelled `ea_official`; player-maintained references are labelled `community`. Both are useful starting points but are not direct observations of the installed game.

No actual mobile-game screenshots or live UI measurements were available to this process. The six Compact/Central Area Service building names and upgrade extension counts are EA-confirmed, but their full numeric capacity, cost and coverage tables are not published in the announcement.

## Use with the app

Keep these planning/reference documents under `docs/`, not `tests/buildit-parity/captures/`. Only put completed capture CSV/JSON files and their real screenshots under `tests/buildit-parity/captures/`. After collecting real observations, run:

```bash
pnpm parity:import --dry-run
pnpm parity:import
pnpm test:parity
pnpm test:parity:report
```

Do not mark public references as `ea_capture`. Do not add placeholder screenshot paths to the importer directory.
