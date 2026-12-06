# EA capture collection guide

How to fill the parity suite with real SimCity BuildIt observations. Everything
lands in `tests/buildit-parity/captures/`; `pnpm parity:import` turns it into
`ea_capture` references that override community data automatically.

**Before you start**

- Note the installed game version (App Store / Play Store listing) and your
  platform (ios or android) — every row needs both.
- Create `tests/buildit-parity/captures/screenshots/` and save every screenshot
  there with the exact filename the manifest suggests
  (`docs/ea-verification/missing-ea-observations.md`, column *Screenshot needed*).
- Work in one city per experiment group; the scenarios assume isolated setups
  (one provider, no overlapping coverage) so numbers are attributable.

**Per experiment**

1. Do the steps (each scenario's `capture` list is also in the parity report's
   "Evidence still needed" section).
2. Screenshot the number(s) shown in game.
3. Add a row to the family's capture file, copying the column layout from the
   matching `*_capture_template.*.example` file:

   | What you measured | File to fill | Lands in |
   |---|---|---|
   | Residential stage capacity / stage count / max pop | `residential_stage_ea.csv` | `references/population.json` |
   | Service capacity, range, homes supported, distance, penalties, upgrade price | `service_coverage_ea.csv` | `references/services.json` |
   | City Hall daily tax | `city_hall_tax_ea.csv` | `references/taxes.json` |
   | Happiness, occupancy, traffic, pollution, complaints, specialisations | `happiness_ea.json`, `occupancy_ea.json`, `traffic_ea.json`, `pollution_ea.json`, `complaints_ea.json`, `specialisations_ea.json` | matching `references/*.json` |

4. `pnpm parity:import --dry-run` to check rows are accepted, then
   `pnpm parity:import`, then `pnpm test:parity:report`.

CSV rows are rejected unless they have `game_version`, `platform`
(ios/android), a valid `captured_at_utc` and a `screenshot_file` that exists
inside `captures/`. JSON observations need `source.gameVersion`,
`source.platform`, `source.capturedAt` and `source.screenshot` for
`evidence: "ea_capture"`. Never write `ea_capture` by hand for something you
did not screenshot.

**Example files cannot become EA captures.** Anything under
`captures/examples/`, any file or field containing "example"/placeholder
markers (`REPLACE_WITH_*`, `TODO`, ...), and JSON rows whose description or
notes read like a worked example are rejected with a warning when they claim
`ea_capture`. Worked examples therefore use `evidence: "none"` — move a
finished capture out of `captures/examples/` and strip the markers before
importing it for real.

## Experiment order

Do these in order — later experiments reuse the city you build early on.

### 1. Population (residential stages) — `residential_stage_ea.csv`

For each residential building you can place, open its info panel and record
population capacity per evolution stage, plus stage count and max capacity.
Prioritise the CONFLICT rows first: **Residential Zone final stage** and
**Tokyo Town Zone final stage** (the two stage-5 capacity disputes).
Regional zones need their region city; OMEGA Zone needs a completed NeoMall;
Cozy Homes is event-limited (skip if unavailable — it stays UNVERIFIED).
One CSV row per stage; `stage_number` + `current_population_capacity`, and
`next_stage_population_capacity` for the following stage. Fill
`stage_count`/`max_population_capacity` on the final row.

### 2. Happiness & occupancy — `happiness_ea.json`, `occupancy_ea.json`

Build one fully-served house (power, water, sewage, garbage, fire, police,
health, education; no polluters in range). Record city happiness %, then
residents/capacity. Remove one service at a time, re-recording after each.
Then restore services but cut power/water for the occupancy rows. Park bonus:
happiness before/after placing one park of each type nearby.

### 3. Electricity & water — `service_coverage_ea.csv`

Per provider building (Wind Turbine → Fusion, Coal, Deluxe Wind, Solar, Oil,
Nuclear; Water Tower, Pumping Station): place alone, screenshot the info
panel (capacity + level), then ring it with lowest-demand homes until coverage
stops — that count is `homes_supported`. Move one home tile-by-tile for
`max_served_distance_tiles`. One row per building; the same row's
`unserved_*` columns capture the happiness/tax penalty when you remove it.

### 4. Sewage & garbage — `service_coverage_ea.csv`

Same procedure for Small/Basic/Deluxe Sewage and Small/Basic/Deluxe Garbage
buildings (septic tank, outlet, plant; compost, dump, incinerator, recycling).

### 5. Fire, police, health — `service_coverage_ea.csv`

Same procedure for Small/Basic/Deluxe Fire, Police and Health buildings.
These also need `coverage_radius_or_area`/`coverage_shape` (the rectangle) and,
for the announced extension levels, `service_level` rows at the new max levels
— capacity and `upgrade_cost` are unpublished, so any number you see is new
evidence. If the Compact/Central buildings appear in your build, screenshot
their info panels too (they are announced-only in the app).

`service_coverage_ea.csv` column → scenario map:

- `service_level` + `displayed_capacity` → `service.<feature>.provider-upgrade-capacity` `capacity` (inputs `building`+`level`); `upgrade_cost` → `price_simoleons` on the same scenario. A level-1 capacity also feeds `service.<feature>.provider` `capacity`.
- `coverage_width_tiles` / `coverage_height_tiles` → `service.<feature>.coverage-rectangle` (fire/police/healthcare only).
- `target_residential_id` + `target_residential_stage` + `service_units_required` → `service.residential-demand-by-tier` `demand_units`; `covered_or_not` is kept as a note on that observation.
- `additional_levels` → `service.<feature>.2026-area-service-additional-levels` `additional_levels` (the nine existing fire/police/health buildings only — count the levels above the pre-announcement maximum).
- `max_capacity` → `service.<feature>.2026-compact-max-capacity` `max_capacity` (the three announced Compact buildings only — upgrade to max and record displayed capacity).
- `in_game_build_menu` (yes/no) → `service.<feature>.2026-area-service-runtime-catalogue` `present_in_runtime_catalogue` (the six announced Compact/Central buildings only — does the building appear in the game's build menu).
- City Hall rows use `service_building_id` = `city_hall`: `city_hall_power_covered` / `city_hall_water_covered` (yes/no) → `service.electricity.city-hall` / `service.water.city-hall` `provides_coverage` (boolean). `covered_or_not` on a `city_hall` row answers both probes at once — use the dedicated columns when power and water differ.
- `footprint_width`/`footprint_height`/`unlock_level` have no parity scenario yet — they are preserved in observation notes, not dropped.

### 6. Education & transportation — `service_coverage_ea.csv`

Kindergarten/School/College and Bus Stop/Train Station: capacity, range,
homes supported, distance. Note: EA files these under Specializations — the
app models them as coverage networks, so captures decide whether that model is
right.

### 7. Traffic & pollution — `traffic_ea.json`, `pollution_ea.json`

Traffic: straight road, one home + one shop, grow residents until the jam
warning appears; record the population (`congestion_onset_residents`) per road
type. Pollution: fully-served house, place each polluter adjacent then move it
away one tile at a time; record happiness loss and the last gap that still
hurts.

### 8. Complaints — `complaints_ea.json`

Remove one service at a time from a served zone; screenshot the request bubble
text. Time how long until residents abandon after an unresolved complaint, and
count the max simultaneous bubbles.

### 9. Taxes — `city_hall_tax_ea.csv`

City Hall: record population, happiness %, displayed tax amount, balance
before/after collect, and time to next claim. Priority rows — these resolve
CONFLICTS: population **5,000 / 50,000 / 100,000 at 90% happiness** (band
boundaries) and **336,710 at 99%** (the 8,153 vs 16,260 anomaly). Then fill in
the rest of the grid as convenience allows.

### 10. Specialisations — `specialisations_ea.json`

For each specialisation building: happiness/tax before and after placing it
near a served house, and the farthest tile the bonus reaches. Stack 1/3/6/12
copies to find the cap; record the blue-bar population boost % shown in
blueprint mode (the app currently reports 0 — the three FAIL rows).

## After capturing

`pnpm parity:import --dry-run` → `pnpm parity:import` → `pnpm test:parity` →
`pnpm test:parity:report`. On a FAIL, check first whether the *reference*, the
*app*, or the *scenario layout* is wrong before touching formulas.
