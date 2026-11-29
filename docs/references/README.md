# Reference captures

This directory holds evidence for original-game values: screenshots, screen
recordings, extracted tables and measurement notes used to verify the
`data/buildit/` catalogues.

## Layout

- `buildings/` — per-building cost, build time, footprint, unlock level, capacity.
- `residential/` — zone evolution stages, upgrade plans, construction timers, styles.
- `production/` — factory and shop recipes, quantities, durations, storage.
- `services/` — coverage radii, capacities, happiness and service effects.
- `specializations/` — specialization buildings, Hot Spots, area and boost rules.
- `regions/` — regional catalogues, currencies, goods, unlocks.
- `transportation/` — train cars, dispatch, deliveries, Port, Airport.
- `events/` — Contest of Mayors, Mayor's Pass, Festival, VIP Club, City Wars.
- `visual/` — reference screenshots for model, road, terrain, camera and UI parity.

## Conventions

- Name each capture `<system>-<what>-<YYYY-MM-DD>.<ext>` (e.g.
  `residential-upgrade-timer-2026-11-29.png`).
- Record the observed game version and capture date in the filename or a
  sibling `.md` note.
- A value may only be marked `verified` in `data/buildit/` when it traces to a
  capture or published source recorded in `docs/parity-sources.md` (or a
  `GameDataProvenance` record with `sourceType` `official`,
  `in_game_capture` or `community_reference`).
