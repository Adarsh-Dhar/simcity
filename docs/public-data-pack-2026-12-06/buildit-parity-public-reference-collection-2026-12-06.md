# Public reference collection and live capture gap — 6 December 2026

## Scope and evidence boundary

This file records the public evidence currently available and the real-game observations still required. **No values in this document are fabricated as EA captures.** `community` means player-maintained references; `ea_official` means EA-authored Help Center / EA staff forum material; `ea_capture` would mean a real in-game observation with a screenshot. There are currently no `ea_capture` rows in the reference files.

The repository currently contains 291 service observations (276 community and 15 EA-authored), 56 population observations, 8 pollution references, 59 tax references and 3 specialization references. The 19 Nov Services 2.0 chart is community-authored, though it is the best consolidated current public schedule found. It explicitly includes levels 1–10 for many service types and a full residential demand matrix. Source: [UWorld / PlasmaBo chart](https://plasma-boy.github.io/services-chart-2.0/) and [the author's 19 Nov 2026 Reddit post](https://www.reddit.com/r/SCBuildIt/comments/1y0l4xt/services_update_20_chart_simoleons_neosimoleons/).

EA's July 14, 2026 announcement confirms the new Compact/Central Fire, Police and Health building names and the number of extra levels for existing area services, but publishes **no numeric capacities, upgrade costs, coverage dimensions or unlock levels**: [EA Area Services announcement](https://forums.ea.com/discussions/simcity-buildit-en/area-services-improvements-are-coming-to-simcity-buildit/13555482).

## Batch A — residential stages and service demand

### Residential definitions and public max/stage data

The current community residential catalogue reports these stage counts and maximums. It is not a verified population-per-stage table:

| Residential type | Stages | Reported max population | Evidence |
|---|---:|---:|---|
| `art_nouveau_zone` | 4 | 1836 | community |
| `cactus_canyon_zone` | 6 | 2347 | community |
| `cozy_homes` | 4 | 1836 | community |
| `florentine_zone` | 4 | 1836 | community |
| `frosty_fjords_zone` | 6 | 2347 | community |
| `green_valley_zone` | 6 | 2347 | community |
| `kyoto_house` | 4 | 1836 | EA official |
| `latin_america_zone` | 4 | 1836 | community |
| `limestone_cliffs_zone` | 6 | 2347 | community |
| `london_town_zone` | 6 | 2111 | community |
| `old_town_house` | 2 | 300 | community |
| `omega_zone` | 6 | 2550 | community |
| `parisian_zone` | 6 | 2019 | community |
| `residential_zone` | 6 | 1836 | community |
| `sunny_isles_zone` | 6 | 2347 | community |
| `tokyo_town_zone` | 6 | 2204 | community |

### Population values by stage currently available in the repository

| Residential type | Stage values in current public references | Evidence |
|---|---|---|
| `art_nouveau_zone` | No per-stage values in current references | community |
| `cactus_canyon_zone` | No per-stage values in current references | community |
| `cozy_homes` | No per-stage values in current references | community |
| `florentine_zone` | No per-stage values in current references | community |
| `frosty_fjords_zone` | No per-stage values in current references | community |
| `green_valley_zone` | No per-stage values in current references | community |
| `kyoto_house` | L1=52; L2=104; L3=313; L4=1836 | community, ea_official |
| `latin_america_zone` | No per-stage values in current references | community |
| `limestone_cliffs_zone` | No per-stage values in current references | community |
| `london_town_zone` | No per-stage values in current references | community |
| `old_town_house` | No per-stage values in current references | community |
| `omega_zone` | No per-stage values in current references | community |
| `parisian_zone` | L1=52; L2=125; L3=185; L4=375; L5=902; L6=2019 | community |
| `residential_zone` | L1=52; L2=104; L3=154; L4=313; L5=752; L6=836 | community |
| `sunny_isles_zone` | No per-stage values in current references | community |
| `tokyo_town_zone` | L1=52; L2=125; L3=185; L4=375; L5=902; L6=2206 | community |

The population-per-stage data is incomplete. An EA Community Manager post provides Kyoto values directly: Level 1 52, Level 2 104, Level 3 313, Level 4 1,836. The HubsInfo stage schedule reports Tokyo's final Population Increase as 2,206 while the Fandom max-population catalogue reports 2,204; keep this as an explicit source conflict rather than silently selecting one value. See [EA's Kyoto post](https://forums.ea.com/discussions/simcity-buildit-en/discover-and-build-your-own-kyoto/12378035). HubsInfo lists population-increase values for Standard, Paris and Tokyo schedules; because the page labels them “Population Increase” and they do not cleanly reconcile with the separate max-population listing, treat those schedule entries as community references that still need an in-game capture: [HubsInfo Residential Zones](https://scbuildit.hubsinfo.net/residential-zones/).

### Services 2.0 demand matrix (community reference, not EA capture)

The repository already contains 82 per-tier demand observations:

- `residential_zone`: T1=1, T2=2, T3=3, T4=5, T5=15, T6=35
- `parisian_zone`: T1=1, T2=2, T3=5, T4=10, T5=15, T6=40
- `london_town_zone`: T1=1, T2=2, T3=5, T4=10, T5=15, T6=40
- `tokyo_town_zone`: T1=1, T2=2, T3=5, T4=10, T5=15, T6=40
- `green_valley_zone`: T1=1, T2=2, T3=3, T4=5, T5=20, T6=45
- `cactus_canyon_zone`: T1=1, T2=2, T3=3, T4=5, T5=20, T6=45
- `sunny_isles_zone`: T1=1, T2=2, T3=3, T4=5, T5=20, T6=45
- `frosty_fjords_zone`: T1=1, T2=2, T3=3, T4=5, T5=20, T6=45
- `limestone_cliffs_zone`: T1=1, T2=2, T3=3, T4=5, T5=20, T6=45
- `florentine_zone`: T1=1, T2=2, T3=5, T4=30
- `kyoto_house`: T1=1, T2=2, T3=5, T4=30
- `art_nouveau_zone`: T1=1, T2=2, T3=5, T4=30
- `latin_america_zone`: T1=1, T2=2, T3=5, T4=30
- `cozy_homes`: T1=1, T2=2, T3=5, T4=30
- `old_town_house`: T1=1, T2=2
- `omega_zone`: T1=1, T2=2, T3=5, T4=10, T5=20, T6=50

The demand matrix is sourced to the 19 November 2026 community chart; that Reddit post credits the per-tier demand data to another community contributor. Use these as a starting reference, but collect screenshots/current UI observations for all types/tiers before treating them as verified.

## Batch B — provider capacities and coverage

The current `references/services.json` already contains these service capacity sequences from the 19 Nov Services 2.0 community chart. Each arrow is a level progression; values are demand-capacity units per published chart, not per-building count. They are not EA-authored capture evidence.

### Electricity
- `wind_turbine`: 6 → 12 → 20
- `power_plant`: 10 → 25 → 35
- `deluxe_wind_power`: 15 → 30 → 55 → 75 → 90
- `solar_farm`: 20 → 55 → 70 → 90 → 180
- `oil_power_plant`: 35 → 90 → 135 → 180 → 270
- `nuclear_power_plant`: 90 → 225 → 315 → 405 → 495 → 585 → 675 → 810
- `fusion_power_plant`: 450 → 765 → 1080 → 1350 → 1575 → 1710 → 1845 → 1980 → 2070 → 2250
### Water
- `water_tower`: 10 → 30 → 70
- `water_pump`: 45 → 135 → 225 → 315 → 450
### Sewage
- `septic_tank`: 55 → 90 → 135 → 160 → 180
- `sewage_outlet`: 90 → 160 → 250 → 360 → 470 → 585 → 700 → 810
- `sewage_plant`: 180 → 360 → 490 → 630 → 720 → 800 → 900 → 1000 → 1100 → 1350
### Garbage
- `compost_site`: 55 → 90 → 135 → 160 → 180
- `garbage_dump`: 135 → 315 → 430 → 540 → 675
- `garbage_incinerator`: 110 → 340 → 430 → 520 → 610 → 700 → 790 → 900
- `recycling_center`: 450 → 765 → 1080 → 1350 → 1575 → 1710 → 1845 → 1980 → 2070 → 2250
### Fire
- `fire_post`: 50 → 125 → 200
- `fire_station`: 100 → 175 → 250 → 350 → 500
- `fire_hq`: 200 → 500 → 750 → 1000 → 1250 → 1500 → 1750 → 2000
### Police
- `police_kiosk`: 100 → 150 → 200
- `police_station`: 200 → 300 → 400 → 500 → 600
- `police_hq`: 250 → 750 → 1000 → 1250 → 1500 → 1750 → 2000 → 2500
### Healthcare
- `first_aid_post`: 100 → 150 → 200
- `clinic`: 200 → 300 → 400 → 500 → 600
- `hospital`: 250 → 750 → 1000 → 1250 → 1500 → 1750 → 2000 → 2500

### Area-service coverage reference

HubsInfo reports area sizes for legacy Small/Basic/Deluxe Fire, Police and Health buildings. The current app has rectangular assumptions in code (for example 6×8, 10×12, 22×22 for Fire). HubsInfo's efficiency list publishes `Coverage Area` tile counts (e.g., 48, 120, 484) rather than unambiguous width×height orientation. **Do not treat the current width/height rectangles as verified solely because their product matches an area count.** Capture the actual overlay geometry in-game.

Useful public reference pages: [HubsInfo Efficiency List](https://scbuildit.hubsinfo.net/simcity-buildIt-efficiency-list/) and the individual [Fire](https://scbuildit.hubsinfo.net/list-of-service-buildings-in-simcity-buildit/fire/), [Police](https://scbuildit.hubsinfo.net/list-of-service-buildings-in-simcity-buildit/police/) and [Health](https://scbuildit.hubsinfo.net/list-of-service-buildings-in-simcity-buildit/health/) pages.

### Six new Compact/Central buildings

EA officially confirms the names:

- Compact Fire Station; Compact Police Station; Compact Health Clinic
- Central Fire Station; Central Police Station; Central Health Clinic

EA also confirms extra upgrade levels on existing buildings: Small Fire/Police/Clinic +2; Basic Fire/Police/Health +3; Deluxe Fire/Police/Hospital +2. No numeric capacities/footprints/coverage are published in the announcement.

A single player comment in the July 2026 forum thread reports *maximum Compact* capacities of Fire 450, Police 600 and Health 600. This is low-confidence community evidence, not a level-by-level schedule and not a Central capacity reference. Keep it as provisional only.

## Batch C — happiness, occupancy, traffic, pollution and complaints

| Metric | Public numeric reference found? | What can safely be stated |
|---|---|---|
| Happiness | No authoritative numerical formula | EA explains happiness and service dependencies qualitatively. Capture displayed happiness changes for controlled service removals. |
| Occupancy | No reliable public percentage formula | The game does not expose the app's internal occupancy formula. Capture only an actual UI-resident count if shown. Otherwise mark not observable / incomparable. |
| Traffic | No authoritative congestion equation/threshold | Compare visible traffic-jam warning onset in controlled road layouts, not internal `peak_load`. |
| Pollution | Partial community dirty-area tile counts | HubsInfo lists dirty-area sizes for several buildings; this does not prove the actual happiness-loss boundary. Capture the visible impact and distance. |
| Complaints | No authoritative numeric bubble-cap or abandonment-time spec found | Record complaint wording, when it appears, and actual abandonment timing using a real clock. |

The EA beginner guide confirms the categories: Government, Basic Services (Power, Water, Sewage, Waste), Emergency Services (Fire, Police, Health), and Specializations (Parks, Gambling, Entertainment, Landmarks, Education, Worship, Transport). It also says the blue bars shown during specialization placement indicate population boost: [EA beginner guide](https://help.ea.com/en/articles/simcity/simcity-buildit/beginner-guide/).

### Pollution data currently available

The repository has eight community dirty-area tile-count observations in `references/pollution.json`: coal/utility, oil/utility, nuclear, sewage, garbage, incinerator and small utility providers. HubsInfo also lists pollution dirty areas for factories: Small Factory 12×12 (144 tiles), Basic Factory 10×10 (100), Mass Production 8×8 (64), High-tech 6×6 (36), Nano-tech 6×6 (36): [HubsInfo Factory database](https://scbuildit.hubsinfo.net/database/?ISubCateg=Factory). Check ID/name mapping before applying these to your code; app IDs and EA names may differ.

## Batch D — City Hall tax and specialization boosts

### City Hall taxes

EA says tax collection depends on Capital City population and happiness, but does not publish a complete formula in the available official guide. Current `references/taxes.json` contains 59 community observations and seven conflicting report comparisons. Keep those disputes visible. The observed tax amount should be collected over a full 24-hour cycle at the recorded population/happiness; do not infer a formula from a single screenshot.

### Public specialization blue-bar boosts (HubsInfo community reference)

These are population boost percentages reported by HubsInfo. They are useful public values to prefill community references, not EA captures:

| Specialization | Building | Reported population boost |
|---|---|---:|
| Parks | Small Fountain Park | 5% |
| Parks | Modern Art Park | 10% |
| Parks | Plumbob Park | 20% |
| Parks | Reflecting Pool Park | 20% |
| Parks | Larry the Llama | 25% |
| Parks | Peaceful Park | 25% |
| Parks | Urban Plaza | 20% |
| Parks | World's Largest Ball of Twine | 30% |
| Parks | Sculpture Garden | 30% |
| Parks | Row of Trees | 30% |
| Parks | Soccer Field | 25% |
| Parks | Jogging Path | 30% |
| Parks | Water Park Playground | 25% |
| Parks | Giant Garden Gnome | 30% |
| Parks | Basketball Court | 30% |
| Parks | Dolly the Dinosaur | 40% |
| Parks | Skate Park | 40% |
| Education | Department of Education | 25% |
| Education | Grade School | 25% |
| Education | Public Library | 25% |
| Education | High School | 30% |
| Education | Community College | 40% |
| Education | University | 50% |
| Transportation | Department of Transportation | 30% |
| Transportation | Bus Terminal | 20% |
| Transportation | Airship Hangar | 30% |
| Transportation | Balloon Park | 40% |
| Transportation | Heliport | 50% |
| Entertainment | Entertainment HQ | 20% |
| Entertainment | Hotel / Amphitheater | 25% |
| Entertainment | Expo Center | 40% |
| Entertainment | Stadium | 50% |
| Entertainment | Sydney Opera House / Ferris Wheel | 60% |
| Gambling | Gambling HQ / Gambling House | 20% |
| Gambling | Sleek Casino / Tower | 25% |
| Gambling | Sci-fi Casino | 30% |
| Gambling | Luxurious Casino | 50% |
| Gambling | Luxurious Casino Tower | 60% |
| Landmarks | Department of Culture / Tower of Pisa | 20% |
| Landmarks | Big Ben | 30% |
| Landmarks | Arc de Triomphe / Brandenburg Gate / Empire State Building | 40% |
| Landmarks | Statue of Liberty / Washington Monument | 60% |

Source: [HubsInfo Efficiency List](https://scbuildit.hubsinfo.net/simcity-buildIt-efficiency-list/). Names and mappings to the app's custom `spec_*` IDs must be confirmed before importing as parity observations. The app currently has only three mapped IDs in its dedicated EA boost scenario (Fountain Park, University, Stadium). Do not map unrelated custom buildings by resemblance.

## Exact remaining live captures

The companion CSV `docs/buildit-parity-live-capture-queue-2026-12-06.csv` enumerates the outstanding report cases plus public reference values that should ideally be superseded by actual EA screenshots. It includes scenario ID, inputs, metric, current app value, reference value/evidence, action and screenshot target.

The currently generated parity report in the supplied ZIP is a snapshot from before the latest scenario additions. For example, current `services.scenarios.ts` now defines `service.residential-demand-by-tier`, but that scenario has no rows in the stored report. Re-run `pnpm test:parity:report` on the Mac after installing dependencies before relying on the exact queue counts.

## How to record actual EA observations

For every CSV row / JSON observation:

1. Open the same named building in the real game.
2. Record the displayed value and building level/tier, not an estimate from an app overlay.
3. Record game version, iOS/Android platform, region and UTC timestamp.
4. Take a screenshot showing the relevant panel/overlay and target building.
5. Put the screenshot under `tests/buildit-parity/captures/screenshots/`.
6. Use the capture template columns; never type `ea_capture` for public sources.
7. Run `pnpm parity:import --dry-run`, inspect all warnings, then `pnpm parity:import`.
8. Re-run `pnpm test:parity` and `pnpm test:parity:report`.

The public-reference CSV companion is `docs/buildit-parity-public-reference-data-2026-12-06.csv`. It exports existing repo observations without changing their evidence grades.
