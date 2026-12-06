# SimCity BuildIt parity test plan

Goal: one command that says which mechanics match EA, which differ, and which
have no evidence yet. Existing tests prove the app agrees with *itself*; this
suite compares it with *recorded real-game values*.

## Three layers

| Layer | Where | Answers | Needs the real game? |
|---|---|---|---|
| 1. Internal | `tests/buildit-parity/internal/` | Is the app self-consistent (capacity limits, contiguous coverage, clamps, determinism, caps)? | No |
| 2. References | `tests/buildit-parity/references/*.json` | What did the game (or the community) show? | Yes - captured once |
| 3. Parity | `tests/buildit-parity/parity/` | Does the app produce the reference value? | Uses Layer 2 |

Layer 3 runs every **scenario** (a controlled experiment in `scenarios/`) and
compares each **metric** with the matching **observation**. Outcomes:

- **PASS** - within tolerance of the reference.
- **FAIL** - outside tolerance. Fails the test run.
- **UNVERIFIED** - no reference yet. Skipped (fails under `PARITY_STRICT=1`).
- **CONFLICT** - references disagree with each other. Skipped (fails under strict). The app is never compared to "the winner".

Evidence grades: `ea_capture` (screenshot, version, platform, timestamp
required) > `ea_official` (URL required) > `community` > `none` (ignored).
A PASS on `community` evidence is reported as such; it is not EA parity.

## Scenario map (17 features)

| Feature | Scenario ids | Metrics |
|---|---|---|
| Population | `population.stage-capacity`, `population.stage-count` | capacity per stage (15 buildings), stage count, max capacity |
| Happiness | `happiness.house-services`, `.bounds`, `.park-bonus` | happiness as each service is removed, clamps, park gain |
| Housing occupancy | `occupancy.house`, `.constants` | residents/capacity with and without services/utilities |
| Electricity / Water / Sewage / Garbage / Fire / Police / Healthcare / Education / Transportation | `service.<feature>.provider`, `service.<feature>.unserved-penalty` | capacity, range, homes supported, farthest served tile, happiness penalty, tax multiplier |
| Traffic | `traffic.road-capacity`, `traffic.single-route` | road capacity, peak segment load, congested segments |
| Pollution | `pollution.source-effect`, `.radius` | pollution points, happiness lost adjacent, farthest gap with effect |
| Complaints | `complaints.trigger`, `.abandonment`, `.display` | bubble type per missing service, hours to abandonment, display cap, happy-tax multiplier |
| Taxes | `tax.daily` | City Hall daily tax (community model and app engine), rate %, population base |
| Specialisations | `spec.building-bonus`, `.stacking-cap`, `.caps` | bonus type/value, reach, stacking, caps |

Each scenario carries a `capture` list: the exact steps to reproduce it in the game.

## Workflow

1. `pnpm test:parity:report` - see status; "Evidence still needed" lists scenarios and steps in collection order.
2. Run the experiment in the game. Fill the matching CSV (templates in `captures/*.csv.example`, name files `service_coverage*.csv`, `residential_stage*.csv`, `city_hall_tax*.csv`). Screenshot, game version, platform and timestamp are mandatory.
3. `pnpm parity:import` (add `--dry-run` first). Rows lacking provenance or naming unknown buildings are rejected with a warning.
4. `pnpm test:parity` / `pnpm test:parity:report`.
5. On a FAIL, decide first whether the **reference**, the **implementation** or the **interpretation** (scenario layout, rounding, tolerance) is wrong. Do not edit formulas just to turn a row green.

For references that don't fit the CSV templates (happiness, occupancy, pollution, traffic, complaints, specialisations), add observations directly to the JSON file; `internal/references.test.ts` validates schema and evidence rules.

## Collection order

population -> happiness/occupancy -> electricity/water -> sewage/garbage -> fire/police/healthcare/education -> transportation -> traffic/pollution -> complaints -> taxes -> specialisations.

## Commands

| Command | Purpose |
|---|---|
| `pnpm test:parity` | Layers 1 + 3 |
| `pnpm test:parity:strict` | Same, UNVERIFIED/CONFLICT also fail (release gate) |
| `pnpm test:parity:report` | Writes `tests/buildit-parity/report/parity-report.{md,json}`; exit 1 on any FAIL (`--strict`: any non-PASS) |
| `pnpm parity:import` | Captures CSV -> reference JSON |
| `pnpm test:parity:all` | `validate:data` + full suite + parity |

## Known limits

- Scenarios measure the app's behaviour in simplified layouts (one provider, lone zones on a grid). Layouts must be reproduced the same way in-game; each scenario's `capture` steps say how.
- Service providers have no upgrade levels in the app (one building per tier), so CSV rows with `service_level > 1` import only if `service_building_id` matches an app building.
- The engine's per-resident-hour tax has no City Hall daily formula; `engine_daily` is measured so a capture exposes the gap.
- Pollution/traffic scenarios cover the mechanics the engine implements; complaints for park/pollution are not evaluated by the engine at all.
