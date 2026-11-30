# SimCity BuildIt Supplemental Reference Data Pack

**Created:** 2026-11-30  
**Baseline:** `simcity-main (10).zip`  
**Purpose:** Fill reference-data gaps with public EA announcements/help pages and community-reconstructed tables.

## How to interpret confidence

- `documented_official`: EA directly states this behavior/value. This only verifies the exact field the source states.
- `official_community_manager`: an EA Community Manager forum post; treat as official gameplay guidance.
- `community_reference`: wiki/community documentation, not EA-confirmed.
- `community_reference_user_observations`: table based on player observations.
- `conflict`: source conflict; do not choose a value silently.
- `unknown_capture_required`: no credible exact value found.

## Contents

- `regions/`: five region unlock gates, regional item/service relationships, regional factories/shops, **15 regional commercial recipes**, and Export HQ reference.
- `hotspots/`: all 20 reported regional Hot Spots, two footprint-specific level tables, and population thresholds.
- `trains/`: EA car unlock ranks, community 45-rank ladder, community locomotive observations, official dispatch/delivery rule summary.
- `omega/`: EA-confirmed mechanics and named items; community production parameters separately labelled.
- `vu/`: community 18-disaster table and tower upgrade costs.
- `city_wars/`: 24 reported card names/classes/target descriptions; arena information deliberately partial.
- `epic_projects/`: EA-confirmed lifecycle plus separate community numeric observations.
- `services/`: official 2026 Area Service names and extra upgrade counts; numerical capacity/range blanks.
- `airport/`, `events/`: partial reference facts and explicit gaps.
- `captures/`, `visuals/`: templates for collecting missing in-game measurements.
- `sources.csv`, `field_status_matrix.csv`: provenance directory and implementation guidance.

## Critical caveats

1. This is a research/supplemental pack, **not** an import-ready replacement for `data/buildit/*.json`. The project uses its own IDs and schemas. Devin must map the records, review ID aliases, write migrations, and add tests.
2. Community reference values must retain community provenance. They are not in-game measured data.
3. Some data is version-sensitive (especially Trains, Mayor's Pass, Festival, Architect Shop and VIP). Target is the game publicly documented as of 2026-11-30.
4. The rank-3 Train reward conflicts: EA's train-car unlock table says a passenger car unlocks at rank 3 and the car reference calls it `1st Class Car`; a community rank reward table says `1st Class Sleeper`. This row is flagged `conflict`.
5. The regional product table's `default_trade_depot_listing_price` and `max_trade_depot_listing_price` are product-listing reference values. They are not Citizen Deal reward values or resident sale prices. Face Cream and Tropical Drink default listing prices remain blank where the source only exposed a maximum.
6. Some Fandom pages were inaccessible to automated open (HTTP 402), so their values are based on indexed page/search results and prior source excerpts, not a fresh direct capture. Verify before runtime authority.
7. No genuine game screenshots or EA assets are included. The templates are designed for the user to capture the original game.
8. Citizen Deal reward-generation formula, exact tax rounding, OMEGA probability, full service capacity/range values and current seasonal rewards remain unknown.

## Suggested import order

1. Import EA-official behavioral constraints: region gates, train unlock ranks, OMEGA official rules, VIP logic, update 83/84, Festival Small Canal mechanic, area-service additions.
2. Import community tables as `community_reference` (regions, factories, Hot Spots, Export HQ, trains, Vu, City Wars and Epic).
3. `regions/regional_commercial_recipes.csv` contains 15 regional product recipes. Its default/max values are Trade Depot reference prices, not resident/Citizen Deal rewards. `null` means the retrieved source did not provide that price or shop-star time.
4. Do not import blank/unknown fields as zeros. Represent them as `null` plus a provenance status.
4. Before enabling a numerical gameplay value, compare it against at least one current-version in-game capture.
5. Generate tests that assert the known constraints and fail if uncertain data is silently promoted to verified.
