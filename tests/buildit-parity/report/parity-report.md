# SimCity BuildIt parity report

Generated 2026-12-06T20:07:44.283Z - 1015 checks: **535 PASS**, **6 FAIL**, **9 CONFLICT**, **465 UNVERIFIED**.

PASS/FAIL compare the app with a recorded reference; UNVERIFIED means no reference exists yet; CONFLICT means the references disagree with each other. A PASS against a *community* reference is weaker than one against an *ea_capture* reference (see the evidence column).

| Feature | Status | PASS | FAIL | CONFLICT | UNVERIFIED | Best evidence |
|---|---|---:|---:|---:|---:|---|
| population | CONFLICT | 130 | 0 | 2 | 64 | ea_official |
| happiness | UNVERIFIED | 0 | 0 | 0 | 15 | none |
| occupancy | UNVERIFIED | 0 | 0 | 0 | 5 | none |
| electricity | PARTIAL | 86 | 0 | 0 | 29 | community |
| water | PARTIAL | 19 | 0 | 0 | 8 | community |
| sewage | PARTIAL | 49 | 0 | 0 | 11 | community |
| garbage | PARTIAL | 60 | 0 | 0 | 14 | community |
| fire | FAIL | 46 | 1 | 0 | 25 | ea_official |
| police | FAIL | 46 | 1 | 0 | 25 | ea_official |
| healthcare | FAIL | 46 | 1 | 0 | 25 | ea_official |
| education | UNVERIFIED | 0 | 0 | 0 | 20 | none |
| transportation | UNVERIFIED | 0 | 0 | 0 | 14 | none |
| traffic | UNVERIFIED | 0 | 0 | 0 | 12 | none |
| pollution | PARTIAL | 8 | 0 | 0 | 32 | community |
| complaints | UNVERIFIED | 0 | 0 | 0 | 13 | none |
| taxes | CONFLICT | 45 | 0 | 7 | 20 | community |
| specialisations | FAIL | 0 | 3 | 0 | 133 | community |

## Failures

| Feature | Scenario | Inputs | Metric | App | Reference | Difference | Evidence | Why |
|---|---|---|---|---:|---:|---:|---|---|
| fire | service.fire.2026-compact-max-capacity | building=compact_fire_station | max_capacity | 0 | 450 | -450 | community | app=0 but community reference community-2026-compact_fire_station-max-capacity=450 |
| police | service.police.2026-compact-max-capacity | building=compact_police_station | max_capacity | 0 | 600 | -600 | community | app=0 but community reference community-2026-compact_police_station-max-capacity=600 |
| healthcare | service.healthcare.2026-compact-max-capacity | building=compact_health_clinic | max_capacity | 0 | 600 | -600 | community | app=0 but community reference community-2026-compact_health_clinic-max-capacity=600 |
| specialisations | spec.ea-population-boost-percent | building=spec_fountain_park | population_boost_percent | 0 | 5 | -5 | community | app=0 but community reference community-specialization-population-boost-spec_fountain_park=5 |
| specialisations | spec.ea-population-boost-percent | building=spec_university | population_boost_percent | 0 | 50 | -50 | community | app=0 but community reference community-specialization-population-boost-spec_university=50 |
| specialisations | spec.ea-population-boost-percent | building=spec_stadium | population_boost_percent | 0 | 50 | -50 | community | app=0 but community reference community-specialization-population-boost-spec_stadium=50 |

## Conflicting references

| Feature | Scenario | Inputs | Metric | App | Reference | Difference | Evidence | Why |
|---|---|---|---|---:|---:|---:|---|---|
| population | population.stage-capacity | definition=residential_zone stage=5 | capacity | 1836 | - | - | community | references disagree: community-residential-residential_zone-stage5-capacity=836 (community) vs community-fandom-residential_zone-stage5-capacity=1836 (community) |
| population | population.stage-capacity | definition=tokyo_town_zone stage=5 | capacity | 2204 | - | - | community | references disagree: community-residential-tokyo_town_zone-stage5-capacity=2206 (community) vs community-fandom-tokyo_town_zone-stage5-capacity=2204 (community) |
| taxes | tax.daily | population=5000 happiness=90 | model_daily | 2879.5 | - | - | community | references disagree: community-tax-csv-03-model_daily=2881.5 (community) vs community-tax-citytaxjson-5000-model_daily=2879 (community) |
| taxes | tax.daily | population=5000 happiness=90 | population_base | 14397.5 | - | - | community | references disagree: community-tax-csv-03-population_base=14407.5 (community) vs community-tax-citytaxjson-5000-population_base=14395 (community) |
| taxes | tax.daily | population=50000 happiness=90 | model_daily | 9580 | - | - | community | references disagree: community-tax-csv-05-model_daily=9580 (community) vs community-tax-citytaxjson-50000-model_daily=9598 (community) |
| taxes | tax.daily | population=50000 happiness=90 | population_base | 47900 | - | - | community | references disagree: community-tax-csv-05-population_base=47900 (community) vs community-tax-citytaxjson-50000-population_base=47990 (community) |
| taxes | tax.daily | population=100000 happiness=90 | model_daily | 12000 | - | - | community | references disagree: community-tax-csv-07-model_daily=12000 (community) vs community-tax-citytaxjson-100000-model_daily=12012 (community) |
| taxes | tax.daily | population=100000 happiness=90 | population_base | 60000 | - | - | community | references disagree: community-tax-csv-07-population_base=60000 (community) vs community-tax-citytaxjson-100000-population_base=60060 (community) |
| taxes | tax.daily | population=336710 happiness=99 | model_daily | 16260.78 | - | - | community | references disagree: community-tax-wiki-336710-h99=16260.78 (community) vs community-tax-forum-336710-h99=8153 (community) |

## Evidence still needed

One block per scenario that has unverified rows, in collection order.

### population

- **population.stage-capacity** - Residential population capacity by evolution stage (60 unverified rows; metrics: capacity)
  1. Place the residential building (or use an existing one) in the capital city.
  2. Open its info panel and note the population capacity at the current stage.
  3. Start the upgrade (hard hat) flow; note the capacity of the next stage before and after completing it.
  4. Repeat until the final stage. Record game version and screenshot for every stage.
- **service.residential-demand-by-tier** - Residential service-demand units by definition and evolution stage (4 unverified rows; metrics: demand_units)
  1. For each residential building type, note the service demand shown for the current evolution stage.
  2. Upgrade through every stage and record the demand at each stage.
  3. Record game version and screenshot for every stage.

### happiness

- **happiness.house-services** - Happiness of one house as services are removed (8 unverified rows; metrics: happiness)
  1. Build one residential building with power, water, sewage, garbage, fire, police, health and education all covering it. Keep polluting buildings out of range.
  2. Record the city happiness percentage.
  3. Remove one service at a time (and then all of them), recording happiness after each removal.
- **happiness.bounds** - Happiness baseline and clamps (3 unverified rows; metrics: base, min, max)
  1. Record the happiness of a brand-new city with no services, and the maximum happiness you can reach (100%?).
- **happiness.park-bonus** - Happiness gained from parks / plazas within range (4 unverified rows; metrics: happiness_gain)
  1. Take a fully served house, note happiness, then place one park within a few tiles and note the change. Repeat with several park types.

### occupancy

- **occupancy.house** - Occupancy of a house with and without services (5 unverified rows; metrics: occupancy)
  1. Take one residential building and record residents / capacity (occupancy) while fully served.
  2. Cut power, then water, then both; record residents / capacity each time.
  3. Restore utilities but remove all other services; record residents / capacity.

### electricity

- **service.electricity.provider** - Power: provider capacity, range and homes supported (25 unverified rows; metrics: capacity, range, homes_supported, max_served_distance_tiles)
  1. Start in an empty, road-connected area so no other provider overlaps.
  2. Place one provider and open its info panel: record displayed capacity and level.
  3. Place residential buildings of the lowest service demand around it until it stops covering new ones: record homes supported.
  4. Move a single residential building away one tile at a time: record the farthest tile where the service still reaches it.
  5. Repeat for every provider type and every upgrade level.
- **service.electricity.unserved-penalty** - Power: penalty for an unserved residential zone (2 unverified rows; metrics: happiness_penalty, tax_multiplier)
  1. Take a happy, fully served residential building and record its happiness and the city tax per hour.
  2. Demolish (or move out of range) only this service's provider.
  3. Record the happiness and tax change once the service is lost.
- **service.electricity.provider-upgrade-capacity** - Power: provider capacity at each upgrade level (2 unverified rows; metrics: capacity, price_simoleons)
  1. Place one provider of the named type at the stated upgrade level in a road-connected area.
  2. Open its info panel and record the displayed capacity number.
  3. Record the Simoleon price shown for that level (level 1 = construction price, level N = upgrade cost into level N).
  4. Repeat for every level from 1 to the maximum upgrade.

### water

- **service.water.provider** - Water: provider capacity, range and homes supported (6 unverified rows; metrics: capacity, range, homes_supported, max_served_distance_tiles)
  1. Start in an empty, road-connected area so no other provider overlaps.
  2. Place one provider and open its info panel: record displayed capacity and level.
  3. Place residential buildings of the lowest service demand around it until it stops covering new ones: record homes supported.
  4. Move a single residential building away one tile at a time: record the farthest tile where the service still reaches it.
  5. Repeat for every provider type and every upgrade level.
- **service.water.unserved-penalty** - Water: penalty for an unserved residential zone (2 unverified rows; metrics: happiness_penalty, tax_multiplier)
  1. Take a happy, fully served residential building and record its happiness and the city tax per hour.
  2. Demolish (or move out of range) only this service's provider.
  3. Record the happiness and tax change once the service is lost.

### sewage

- **service.sewage.provider** - Sewage: provider capacity, range and homes supported (9 unverified rows; metrics: capacity, range, homes_supported, max_served_distance_tiles)
  1. Start in an empty, road-connected area so no other provider overlaps.
  2. Place one provider and open its info panel: record displayed capacity and level.
  3. Place residential buildings of the lowest service demand around it until it stops covering new ones: record homes supported.
  4. Move a single residential building away one tile at a time: record the farthest tile where the service still reaches it.
  5. Repeat for every provider type and every upgrade level.
- **service.sewage.unserved-penalty** - Sewage: penalty for an unserved residential zone (2 unverified rows; metrics: happiness_penalty, tax_multiplier)
  1. Take a happy, fully served residential building and record its happiness and the city tax per hour.
  2. Demolish (or move out of range) only this service's provider.
  3. Record the happiness and tax change once the service is lost.

### garbage

- **service.garbage.provider** - Garbage: provider capacity, range and homes supported (12 unverified rows; metrics: capacity, range, homes_supported, max_served_distance_tiles)
  1. Start in an empty, road-connected area so no other provider overlaps.
  2. Place one provider and open its info panel: record displayed capacity and level.
  3. Place residential buildings of the lowest service demand around it until it stops covering new ones: record homes supported.
  4. Move a single residential building away one tile at a time: record the farthest tile where the service still reaches it.
  5. Repeat for every provider type and every upgrade level.
- **service.garbage.unserved-penalty** - Garbage: penalty for an unserved residential zone (2 unverified rows; metrics: happiness_penalty, tax_multiplier)
  1. Take a happy, fully served residential building and record its happiness and the city tax per hour.
  2. Demolish (or move out of range) only this service's provider.
  3. Record the happiness and tax change once the service is lost.

### fire

- **service.fire.provider** - Fire: provider capacity, range and homes supported (9 unverified rows; metrics: capacity, range, homes_supported, max_served_distance_tiles)
  1. Start in an empty, road-connected area so no other provider overlaps.
  2. Place one provider and open its info panel: record displayed capacity and level.
  3. Place residential buildings of the lowest service demand around it until it stops covering new ones: record homes supported.
  4. Move a single residential building away one tile at a time: record the farthest tile where the service still reaches it.
  5. Repeat for every provider type and every upgrade level.
- **service.fire.unserved-penalty** - Fire: penalty for an unserved residential zone (2 unverified rows; metrics: happiness_penalty, tax_multiplier)
  1. Take a happy, fully served residential building and record its happiness and the city tax per hour.
  2. Demolish (or move out of range) only this service's provider.
  3. Record the happiness and tax change once the service is lost.
- **service.fire.provider-upgrade-capacity** - Fire: provider capacity at each upgrade level (14 unverified rows; metrics: capacity, price_simoleons)
  1. Place one provider of the named type at the stated upgrade level in a road-connected area.
  2. Open its info panel and record the displayed capacity number.
  3. Record the Simoleon price shown for that level (level 1 = construction price, level N = upgrade cost into level N).
  4. Repeat for every level from 1 to the maximum upgrade.

### police

- **service.police.provider** - Police: provider capacity, range and homes supported (9 unverified rows; metrics: capacity, range, homes_supported, max_served_distance_tiles)
  1. Start in an empty, road-connected area so no other provider overlaps.
  2. Place one provider and open its info panel: record displayed capacity and level.
  3. Place residential buildings of the lowest service demand around it until it stops covering new ones: record homes supported.
  4. Move a single residential building away one tile at a time: record the farthest tile where the service still reaches it.
  5. Repeat for every provider type and every upgrade level.
- **service.police.unserved-penalty** - Police: penalty for an unserved residential zone (2 unverified rows; metrics: happiness_penalty, tax_multiplier)
  1. Take a happy, fully served residential building and record its happiness and the city tax per hour.
  2. Demolish (or move out of range) only this service's provider.
  3. Record the happiness and tax change once the service is lost.
- **service.police.provider-upgrade-capacity** - Police: provider capacity at each upgrade level (14 unverified rows; metrics: capacity, price_simoleons)
  1. Place one provider of the named type at the stated upgrade level in a road-connected area.
  2. Open its info panel and record the displayed capacity number.
  3. Record the Simoleon price shown for that level (level 1 = construction price, level N = upgrade cost into level N).
  4. Repeat for every level from 1 to the maximum upgrade.

### healthcare

- **service.healthcare.provider** - Health: provider capacity, range and homes supported (9 unverified rows; metrics: capacity, range, homes_supported, max_served_distance_tiles)
  1. Start in an empty, road-connected area so no other provider overlaps.
  2. Place one provider and open its info panel: record displayed capacity and level.
  3. Place residential buildings of the lowest service demand around it until it stops covering new ones: record homes supported.
  4. Move a single residential building away one tile at a time: record the farthest tile where the service still reaches it.
  5. Repeat for every provider type and every upgrade level.
- **service.healthcare.unserved-penalty** - Health: penalty for an unserved residential zone (2 unverified rows; metrics: happiness_penalty, tax_multiplier)
  1. Take a happy, fully served residential building and record its happiness and the city tax per hour.
  2. Demolish (or move out of range) only this service's provider.
  3. Record the happiness and tax change once the service is lost.
- **service.healthcare.provider-upgrade-capacity** - Health: provider capacity at each upgrade level (14 unverified rows; metrics: capacity, price_simoleons)
  1. Place one provider of the named type at the stated upgrade level in a road-connected area.
  2. Open its info panel and record the displayed capacity number.
  3. Record the Simoleon price shown for that level (level 1 = construction price, level N = upgrade cost into level N).
  4. Repeat for every level from 1 to the maximum upgrade.

### education

- **service.education.provider** - Education: provider capacity, range and homes supported (EA classifies this under Specializations - app coverage model, not confirmed EA parity) (12 unverified rows; metrics: capacity, range, homes_supported, max_served_distance_tiles)
  1. Start in an empty, road-connected area so no other provider overlaps.
  2. Place one provider and open its info panel: record displayed capacity and level.
  3. Place residential buildings of the lowest service demand around it until it stops covering new ones: record homes supported.
  4. Move a single residential building away one tile at a time: record the farthest tile where the service still reaches it.
  5. Repeat for every provider type and every upgrade level.
- **service.education.unserved-penalty** - Education: penalty for an unserved residential zone (EA classifies this under Specializations - app coverage model, not confirmed EA parity) (2 unverified rows; metrics: happiness_penalty, tax_multiplier)
  1. Take a happy, fully served residential building and record its happiness and the city tax per hour.
  2. Demolish (or move out of range) only this service's provider.
  3. Record the happiness and tax change once the service is lost.
- **service.education.provider-upgrade-capacity** - Education: provider capacity at each upgrade level (6 unverified rows; metrics: capacity, price_simoleons)
  1. Place one provider of the named type at the stated upgrade level in a road-connected area.
  2. Open its info panel and record the displayed capacity number.
  3. Record the Simoleon price shown for that level (level 1 = construction price, level N = upgrade cost into level N).
  4. Repeat for every level from 1 to the maximum upgrade.

### transportation

- **service.transportation.provider** - Transport: provider capacity, range and homes supported (EA classifies this under Specializations - app coverage model, not confirmed EA parity) (8 unverified rows; metrics: capacity, range, homes_supported, max_served_distance_tiles)
  1. Start in an empty, road-connected area so no other provider overlaps.
  2. Place one provider and open its info panel: record displayed capacity and level.
  3. Place residential buildings of the lowest service demand around it until it stops covering new ones: record homes supported.
  4. Move a single residential building away one tile at a time: record the farthest tile where the service still reaches it.
  5. Repeat for every provider type and every upgrade level.
- **service.transportation.unserved-penalty** - Transport: penalty for an unserved residential zone (EA classifies this under Specializations - app coverage model, not confirmed EA parity) (2 unverified rows; metrics: happiness_penalty, tax_multiplier)
  1. Take a happy, fully served residential building and record its happiness and the city tax per hour.
  2. Demolish (or move out of range) only this service's provider.
  3. Record the happiness and tax change once the service is lost.
- **service.transportation.provider-upgrade-capacity** - Transport: provider capacity at each upgrade level (4 unverified rows; metrics: capacity, price_simoleons)
  1. Place one provider of the named type at the stated upgrade level in a road-connected area.
  2. Open its info panel and record the displayed capacity number.
  3. Record the Simoleon price shown for that level (level 1 = construction price, level N = upgrade cost into level N).
  4. Repeat for every level from 1 to the maximum upgrade.

### traffic

- **traffic.road-capacity** - Population at which each road type first shows congestion (4 unverified rows; metrics: congestion_onset_residents)
  1. Build one residential area connected to one commercial building by a straight road of the type being tested.
  2. Grow the residential population (upgrades) until a traffic-jam warning appears on the road.
  3. Record the population at which congestion first appears. Repeat for dirt road, street, avenue and highway.
- **traffic.single-route** - Does one home and one shop on a straight road congest at a given population? (8 unverified rows; metrics: congested)
  1. Build a straight street joining one residential building to one shop.
  2. Increase the residents (upgrade stages) and watch for the traffic-jam indicator on the road.
  3. Record whether congestion appears at each tested population, for street / avenue / highway.

### pollution

- **pollution.source-effect** - Happiness lost to one pollution source, and how far the effect reaches (16 unverified rows; metrics: happiness_loss_adjacent, max_gap_with_effect_tiles)
  1. Take a fully served residential building and note its happiness.
  2. Place the polluting building directly beside it (no gap) and note the happiness change.
  3. Move the polluting building one empty tile farther each time until happiness stops changing; record the largest gap that still hurts.
- **pollution.dirty-area** - Configured pollution dirty area per source (16 unverified rows; metrics: dirty_area_width_tiles, dirty_area_height_tiles, dirty_area_tiles)
  1. For each polluting building, find the farthest tile distance at which it still lowers a house's happiness and record the rectangle it seems to cover.

### complaints

- **complaints.trigger** - Which complaint bubbles a zone shows when one service is missing (10 unverified rows; metrics: complaint_types)
  1. Take a fully served residential building with no bubbles.
  2. Remove one service and wait for the bubble to appear; record which request the residents make (power, water, sewage, ...).
- **complaints.abandonment** - Time an unresolved complaint takes to cause abandonment (1 unverified rows; metrics: grace_hours)
  1. Remove a service and time how long until the building is abandoned (residents leave).
- **complaints.display** - Complaint display cap and happy-resident bonus (2 unverified rows; metrics: display_cap, happy_tax_multiplier)
  1. Count the most bubbles shown over one building; record the tax change for a building with no bubbles.

### taxes

- **tax.daily** - Capital City Hall daily tax for a given population and happiness (20 unverified rows; metrics: model_daily, engine_daily, rate_percent, population_base)
  1. In the capital city, note population and happiness % shown on the City Hall / city info screen.
  2. Open City Hall and note the displayed tax amount ready to collect and the time until the next claim.
  3. Collect, wait the full collection period, and note the amount again. Screenshot both.
  4. Repeat at different population / happiness levels (the happiness brackets matter most).

### specialisations

- **spec.building-bonus** - Bonus a specialisation building gives a house in range, and how far it reaches (126 unverified rows; metrics: bonus_type, bonus_value, max_reach_tiles)
  1. Place a fully served house and record happiness and tax.
  2. Place the specialisation building and record the changes.
  3. Move the house away until the bonus disappears; record the farthest tile distance.
- **spec.stacking-cap** - Stacking several of the same building (bonus caps) (4 unverified rows; metrics: happiness_bonus)
  1. Place 1, 3, 6 and 12 copies of the same building near one house and record the cumulative bonus; find where it stops growing.
- **spec.caps** - Maximum bonus each specialisation type reaches before it stops growing (3 unverified rows; metrics: happiness_cap, tax_multiplier_cap, population_capacity_cap)
  1. Stack enough copies of happiness, tax-multiplier and population-capacity specialisation buildings near test houses.
  2. Record the maximum happiness bonus, tax multiplier and population capacity bonus observed - the point where more buildings stop helping.

## Missing measurements

UNVERIFIED rows grouped by feature, building, level, region and metric — the capture shopping list.

| Feature | Scenario | Building | Level | Region | Metric | Rows |
|---|---|---|---|---|---|---:|
| population | population.stage-capacity | old_town_house | 0 | - | capacity | 1 |
| population | population.stage-capacity | old_town_house | 1 | - | capacity | 1 |
| population | population.stage-capacity | latin_america_zone | 0 | - | capacity | 1 |
| population | population.stage-capacity | latin_america_zone | 1 | - | capacity | 1 |
| population | population.stage-capacity | latin_america_zone | 2 | - | capacity | 1 |
| population | population.stage-capacity | latin_america_zone | 3 | - | capacity | 1 |
| population | population.stage-capacity | florentine_zone | 0 | - | capacity | 1 |
| population | population.stage-capacity | florentine_zone | 1 | - | capacity | 1 |
| population | population.stage-capacity | florentine_zone | 2 | - | capacity | 1 |
| population | population.stage-capacity | florentine_zone | 3 | - | capacity | 1 |
| population | population.stage-capacity | art_nouveau_zone | 0 | - | capacity | 1 |
| population | population.stage-capacity | art_nouveau_zone | 1 | - | capacity | 1 |
| population | population.stage-capacity | art_nouveau_zone | 2 | - | capacity | 1 |
| population | population.stage-capacity | art_nouveau_zone | 3 | - | capacity | 1 |
| population | population.stage-capacity | london_town_zone | 0 | - | capacity | 1 |
| population | population.stage-capacity | london_town_zone | 1 | - | capacity | 1 |
| population | population.stage-capacity | london_town_zone | 2 | - | capacity | 1 |
| population | population.stage-capacity | london_town_zone | 3 | - | capacity | 1 |
| population | population.stage-capacity | london_town_zone | 4 | - | capacity | 1 |
| population | population.stage-capacity | london_town_zone | 5 | - | capacity | 1 |
| population | population.stage-capacity | omega_zone | 0 | - | capacity | 1 |
| population | population.stage-capacity | omega_zone | 1 | - | capacity | 1 |
| population | population.stage-capacity | omega_zone | 2 | - | capacity | 1 |
| population | population.stage-capacity | omega_zone | 3 | - | capacity | 1 |
| population | population.stage-capacity | omega_zone | 4 | - | capacity | 1 |
| population | population.stage-capacity | omega_zone | 5 | - | capacity | 1 |
| population | population.stage-capacity | green_valley_zone | 0 | - | capacity | 1 |
| population | population.stage-capacity | green_valley_zone | 1 | - | capacity | 1 |
| population | population.stage-capacity | green_valley_zone | 2 | - | capacity | 1 |
| population | population.stage-capacity | green_valley_zone | 3 | - | capacity | 1 |
| population | population.stage-capacity | green_valley_zone | 4 | - | capacity | 1 |
| population | population.stage-capacity | green_valley_zone | 5 | - | capacity | 1 |
| population | population.stage-capacity | cactus_canyon_zone | 0 | - | capacity | 1 |
| population | population.stage-capacity | cactus_canyon_zone | 1 | - | capacity | 1 |
| population | population.stage-capacity | cactus_canyon_zone | 2 | - | capacity | 1 |
| population | population.stage-capacity | cactus_canyon_zone | 3 | - | capacity | 1 |
| population | population.stage-capacity | cactus_canyon_zone | 4 | - | capacity | 1 |
| population | population.stage-capacity | cactus_canyon_zone | 5 | - | capacity | 1 |
| population | population.stage-capacity | sunny_isles_zone | 0 | - | capacity | 1 |
| population | population.stage-capacity | sunny_isles_zone | 1 | - | capacity | 1 |
| population | population.stage-capacity | sunny_isles_zone | 2 | - | capacity | 1 |
| population | population.stage-capacity | sunny_isles_zone | 3 | - | capacity | 1 |
| population | population.stage-capacity | sunny_isles_zone | 4 | - | capacity | 1 |
| population | population.stage-capacity | sunny_isles_zone | 5 | - | capacity | 1 |
| population | population.stage-capacity | frosty_fjords_zone | 0 | - | capacity | 1 |
| population | population.stage-capacity | frosty_fjords_zone | 1 | - | capacity | 1 |
| population | population.stage-capacity | frosty_fjords_zone | 2 | - | capacity | 1 |
| population | population.stage-capacity | frosty_fjords_zone | 3 | - | capacity | 1 |
| population | population.stage-capacity | frosty_fjords_zone | 4 | - | capacity | 1 |
| population | population.stage-capacity | frosty_fjords_zone | 5 | - | capacity | 1 |
| population | population.stage-capacity | limestone_cliffs_zone | 0 | - | capacity | 1 |
| population | population.stage-capacity | limestone_cliffs_zone | 1 | - | capacity | 1 |
| population | population.stage-capacity | limestone_cliffs_zone | 2 | - | capacity | 1 |
| population | population.stage-capacity | limestone_cliffs_zone | 3 | - | capacity | 1 |
| population | population.stage-capacity | limestone_cliffs_zone | 4 | - | capacity | 1 |
| population | population.stage-capacity | limestone_cliffs_zone | 5 | - | capacity | 1 |
| population | population.stage-capacity | cozy_homes | 0 | - | capacity | 1 |
| population | population.stage-capacity | cozy_homes | 1 | - | capacity | 1 |
| population | population.stage-capacity | cozy_homes | 2 | - | capacity | 1 |
| population | population.stage-capacity | cozy_homes | 3 | - | capacity | 1 |
| population | service.residential-demand-by-tier | cozy_homes | 0 | - | demand_units | 1 |
| population | service.residential-demand-by-tier | cozy_homes | 1 | - | demand_units | 1 |
| population | service.residential-demand-by-tier | cozy_homes | 2 | - | demand_units | 1 |
| population | service.residential-demand-by-tier | cozy_homes | 3 | - | demand_units | 1 |
| happiness | happiness.bounds | - | - | - | base | 1 |
| happiness | happiness.bounds | - | - | - | max | 1 |
| happiness | happiness.bounds | - | - | - | min | 1 |
| happiness | happiness.house-services | - | - | - | happiness | 8 |
| happiness | happiness.park-bonus | park | - | - | happiness_gain | 1 |
| happiness | happiness.park-bonus | playground | - | - | happiness_gain | 1 |
| happiness | happiness.park-bonus | plaza | - | - | happiness_gain | 1 |
| happiness | happiness.park-bonus | sports_field | - | - | happiness_gain | 1 |
| occupancy | occupancy.house | - | - | - | occupancy | 5 |
| electricity | service.electricity.provider | earthday_solar | - | - | capacity | 1 |
| electricity | service.electricity.provider | wind_turbine | - | - | homes_supported | 1 |
| electricity | service.electricity.provider | power_plant | - | - | homes_supported | 1 |
| electricity | service.electricity.provider | deluxe_wind_power | - | - | homes_supported | 1 |
| electricity | service.electricity.provider | solar_farm | - | - | homes_supported | 1 |
| electricity | service.electricity.provider | earthday_solar | - | - | homes_supported | 1 |
| electricity | service.electricity.provider | oil_power_plant | - | - | homes_supported | 1 |
| electricity | service.electricity.provider | nuclear_power_plant | - | - | homes_supported | 1 |
| electricity | service.electricity.provider | fusion_power_plant | - | - | homes_supported | 1 |
| electricity | service.electricity.provider | wind_turbine | - | - | max_served_distance_tiles | 1 |
| electricity | service.electricity.provider | power_plant | - | - | max_served_distance_tiles | 1 |
| electricity | service.electricity.provider | deluxe_wind_power | - | - | max_served_distance_tiles | 1 |
| electricity | service.electricity.provider | solar_farm | - | - | max_served_distance_tiles | 1 |
| electricity | service.electricity.provider | earthday_solar | - | - | max_served_distance_tiles | 1 |
| electricity | service.electricity.provider | oil_power_plant | - | - | max_served_distance_tiles | 1 |
| electricity | service.electricity.provider | nuclear_power_plant | - | - | max_served_distance_tiles | 1 |
| electricity | service.electricity.provider | fusion_power_plant | - | - | max_served_distance_tiles | 1 |
| electricity | service.electricity.provider | wind_turbine | - | - | range | 1 |
| electricity | service.electricity.provider | power_plant | - | - | range | 1 |
| electricity | service.electricity.provider | deluxe_wind_power | - | - | range | 1 |
| electricity | service.electricity.provider | solar_farm | - | - | range | 1 |
| electricity | service.electricity.provider | earthday_solar | - | - | range | 1 |
| electricity | service.electricity.provider | oil_power_plant | - | - | range | 1 |
| electricity | service.electricity.provider | nuclear_power_plant | - | - | range | 1 |
| electricity | service.electricity.provider | fusion_power_plant | - | - | range | 1 |
| electricity | service.electricity.provider-upgrade-capacity | earthday_solar | 1 | - | capacity | 1 |
| electricity | service.electricity.provider-upgrade-capacity | earthday_solar | 1 | - | price_simoleons | 1 |
| electricity | service.electricity.unserved-penalty | - | - | - | happiness_penalty | 1 |
| electricity | service.electricity.unserved-penalty | - | - | - | tax_multiplier | 1 |
| water | service.water.provider | water_tower | - | - | homes_supported | 1 |
| water | service.water.provider | water_pump | - | - | homes_supported | 1 |
| water | service.water.provider | water_tower | - | - | max_served_distance_tiles | 1 |
| water | service.water.provider | water_pump | - | - | max_served_distance_tiles | 1 |
| water | service.water.provider | water_tower | - | - | range | 1 |
| water | service.water.provider | water_pump | - | - | range | 1 |
| water | service.water.unserved-penalty | - | - | - | happiness_penalty | 1 |
| water | service.water.unserved-penalty | - | - | - | tax_multiplier | 1 |
| sewage | service.sewage.provider | septic_tank | - | - | homes_supported | 1 |
| sewage | service.sewage.provider | sewage_outlet | - | - | homes_supported | 1 |
| sewage | service.sewage.provider | sewage_plant | - | - | homes_supported | 1 |
| sewage | service.sewage.provider | septic_tank | - | - | max_served_distance_tiles | 1 |
| sewage | service.sewage.provider | sewage_outlet | - | - | max_served_distance_tiles | 1 |
| sewage | service.sewage.provider | sewage_plant | - | - | max_served_distance_tiles | 1 |
| sewage | service.sewage.provider | septic_tank | - | - | range | 1 |
| sewage | service.sewage.provider | sewage_outlet | - | - | range | 1 |
| sewage | service.sewage.provider | sewage_plant | - | - | range | 1 |
| sewage | service.sewage.unserved-penalty | - | - | - | happiness_penalty | 1 |
| sewage | service.sewage.unserved-penalty | - | - | - | tax_multiplier | 1 |
| garbage | service.garbage.provider | compost_site | - | - | homes_supported | 1 |
| garbage | service.garbage.provider | garbage_dump | - | - | homes_supported | 1 |
| garbage | service.garbage.provider | garbage_incinerator | - | - | homes_supported | 1 |
| garbage | service.garbage.provider | recycling_center | - | - | homes_supported | 1 |
| garbage | service.garbage.provider | compost_site | - | - | max_served_distance_tiles | 1 |
| garbage | service.garbage.provider | garbage_dump | - | - | max_served_distance_tiles | 1 |
| garbage | service.garbage.provider | garbage_incinerator | - | - | max_served_distance_tiles | 1 |
| garbage | service.garbage.provider | recycling_center | - | - | max_served_distance_tiles | 1 |
| garbage | service.garbage.provider | compost_site | - | - | range | 1 |
| garbage | service.garbage.provider | garbage_dump | - | - | range | 1 |
| garbage | service.garbage.provider | garbage_incinerator | - | - | range | 1 |
| garbage | service.garbage.provider | recycling_center | - | - | range | 1 |
| garbage | service.garbage.unserved-penalty | - | - | - | happiness_penalty | 1 |
| garbage | service.garbage.unserved-penalty | - | - | - | tax_multiplier | 1 |
| fire | service.fire.provider | fire_post | - | - | homes_supported | 1 |
| fire | service.fire.provider | fire_station | - | - | homes_supported | 1 |
| fire | service.fire.provider | fire_hq | - | - | homes_supported | 1 |
| fire | service.fire.provider | fire_post | - | - | max_served_distance_tiles | 1 |
| fire | service.fire.provider | fire_station | - | - | max_served_distance_tiles | 1 |
| fire | service.fire.provider | fire_hq | - | - | max_served_distance_tiles | 1 |
| fire | service.fire.provider | fire_post | - | - | range | 1 |
| fire | service.fire.provider | fire_station | - | - | range | 1 |
| fire | service.fire.provider | fire_hq | - | - | range | 1 |
| fire | service.fire.provider-upgrade-capacity | fire_post | 4 | - | capacity | 1 |
| fire | service.fire.provider-upgrade-capacity | fire_post | 5 | - | capacity | 1 |
| fire | service.fire.provider-upgrade-capacity | fire_station | 6 | - | capacity | 1 |
| fire | service.fire.provider-upgrade-capacity | fire_station | 7 | - | capacity | 1 |
| fire | service.fire.provider-upgrade-capacity | fire_station | 8 | - | capacity | 1 |
| fire | service.fire.provider-upgrade-capacity | fire_hq | 9 | - | capacity | 1 |
| fire | service.fire.provider-upgrade-capacity | fire_hq | 10 | - | capacity | 1 |
| fire | service.fire.provider-upgrade-capacity | fire_post | 4 | - | price_simoleons | 1 |
| fire | service.fire.provider-upgrade-capacity | fire_post | 5 | - | price_simoleons | 1 |
| fire | service.fire.provider-upgrade-capacity | fire_station | 6 | - | price_simoleons | 1 |
| fire | service.fire.provider-upgrade-capacity | fire_station | 7 | - | price_simoleons | 1 |
| fire | service.fire.provider-upgrade-capacity | fire_station | 8 | - | price_simoleons | 1 |
| fire | service.fire.provider-upgrade-capacity | fire_hq | 9 | - | price_simoleons | 1 |
| fire | service.fire.provider-upgrade-capacity | fire_hq | 10 | - | price_simoleons | 1 |
| fire | service.fire.unserved-penalty | - | - | - | happiness_penalty | 1 |
| fire | service.fire.unserved-penalty | - | - | - | tax_multiplier | 1 |
| police | service.police.provider | police_kiosk | - | - | homes_supported | 1 |
| police | service.police.provider | police_station | - | - | homes_supported | 1 |
| police | service.police.provider | police_hq | - | - | homes_supported | 1 |
| police | service.police.provider | police_kiosk | - | - | max_served_distance_tiles | 1 |
| police | service.police.provider | police_station | - | - | max_served_distance_tiles | 1 |
| police | service.police.provider | police_hq | - | - | max_served_distance_tiles | 1 |
| police | service.police.provider | police_kiosk | - | - | range | 1 |
| police | service.police.provider | police_station | - | - | range | 1 |
| police | service.police.provider | police_hq | - | - | range | 1 |
| police | service.police.provider-upgrade-capacity | police_kiosk | 4 | - | capacity | 1 |
| police | service.police.provider-upgrade-capacity | police_kiosk | 5 | - | capacity | 1 |
| police | service.police.provider-upgrade-capacity | police_station | 6 | - | capacity | 1 |
| police | service.police.provider-upgrade-capacity | police_station | 7 | - | capacity | 1 |
| police | service.police.provider-upgrade-capacity | police_station | 8 | - | capacity | 1 |
| police | service.police.provider-upgrade-capacity | police_hq | 9 | - | capacity | 1 |
| police | service.police.provider-upgrade-capacity | police_hq | 10 | - | capacity | 1 |
| police | service.police.provider-upgrade-capacity | police_kiosk | 4 | - | price_simoleons | 1 |
| police | service.police.provider-upgrade-capacity | police_kiosk | 5 | - | price_simoleons | 1 |
| police | service.police.provider-upgrade-capacity | police_station | 6 | - | price_simoleons | 1 |
| police | service.police.provider-upgrade-capacity | police_station | 7 | - | price_simoleons | 1 |
| police | service.police.provider-upgrade-capacity | police_station | 8 | - | price_simoleons | 1 |
| police | service.police.provider-upgrade-capacity | police_hq | 9 | - | price_simoleons | 1 |
| police | service.police.provider-upgrade-capacity | police_hq | 10 | - | price_simoleons | 1 |
| police | service.police.unserved-penalty | - | - | - | happiness_penalty | 1 |
| police | service.police.unserved-penalty | - | - | - | tax_multiplier | 1 |
| healthcare | service.healthcare.provider | first_aid_post | - | - | homes_supported | 1 |
| healthcare | service.healthcare.provider | clinic | - | - | homes_supported | 1 |
| healthcare | service.healthcare.provider | hospital | - | - | homes_supported | 1 |
| healthcare | service.healthcare.provider | first_aid_post | - | - | max_served_distance_tiles | 1 |
| healthcare | service.healthcare.provider | clinic | - | - | max_served_distance_tiles | 1 |
| healthcare | service.healthcare.provider | hospital | - | - | max_served_distance_tiles | 1 |
| healthcare | service.healthcare.provider | first_aid_post | - | - | range | 1 |
| healthcare | service.healthcare.provider | clinic | - | - | range | 1 |
| healthcare | service.healthcare.provider | hospital | - | - | range | 1 |
| healthcare | service.healthcare.provider-upgrade-capacity | first_aid_post | 4 | - | capacity | 1 |
| healthcare | service.healthcare.provider-upgrade-capacity | first_aid_post | 5 | - | capacity | 1 |
| healthcare | service.healthcare.provider-upgrade-capacity | clinic | 6 | - | capacity | 1 |
| healthcare | service.healthcare.provider-upgrade-capacity | clinic | 7 | - | capacity | 1 |
| healthcare | service.healthcare.provider-upgrade-capacity | clinic | 8 | - | capacity | 1 |
| healthcare | service.healthcare.provider-upgrade-capacity | hospital | 9 | - | capacity | 1 |
| healthcare | service.healthcare.provider-upgrade-capacity | hospital | 10 | - | capacity | 1 |
| healthcare | service.healthcare.provider-upgrade-capacity | first_aid_post | 4 | - | price_simoleons | 1 |
| healthcare | service.healthcare.provider-upgrade-capacity | first_aid_post | 5 | - | price_simoleons | 1 |
| healthcare | service.healthcare.provider-upgrade-capacity | clinic | 6 | - | price_simoleons | 1 |
| healthcare | service.healthcare.provider-upgrade-capacity | clinic | 7 | - | price_simoleons | 1 |
| healthcare | service.healthcare.provider-upgrade-capacity | clinic | 8 | - | price_simoleons | 1 |
| healthcare | service.healthcare.provider-upgrade-capacity | hospital | 9 | - | price_simoleons | 1 |
| healthcare | service.healthcare.provider-upgrade-capacity | hospital | 10 | - | price_simoleons | 1 |
| healthcare | service.healthcare.unserved-penalty | - | - | - | happiness_penalty | 1 |
| healthcare | service.healthcare.unserved-penalty | - | - | - | tax_multiplier | 1 |
| education | service.education.provider | kindergarten | - | - | capacity | 1 |
| education | service.education.provider | school | - | - | capacity | 1 |
| education | service.education.provider | college | - | - | capacity | 1 |
| education | service.education.provider | kindergarten | - | - | homes_supported | 1 |
| education | service.education.provider | school | - | - | homes_supported | 1 |
| education | service.education.provider | college | - | - | homes_supported | 1 |
| education | service.education.provider | kindergarten | - | - | max_served_distance_tiles | 1 |
| education | service.education.provider | school | - | - | max_served_distance_tiles | 1 |
| education | service.education.provider | college | - | - | max_served_distance_tiles | 1 |
| education | service.education.provider | kindergarten | - | - | range | 1 |
| education | service.education.provider | school | - | - | range | 1 |
| education | service.education.provider | college | - | - | range | 1 |
| education | service.education.provider-upgrade-capacity | kindergarten | 1 | - | capacity | 1 |
| education | service.education.provider-upgrade-capacity | school | 1 | - | capacity | 1 |
| education | service.education.provider-upgrade-capacity | college | 1 | - | capacity | 1 |
| education | service.education.provider-upgrade-capacity | kindergarten | 1 | - | price_simoleons | 1 |
| education | service.education.provider-upgrade-capacity | school | 1 | - | price_simoleons | 1 |
| education | service.education.provider-upgrade-capacity | college | 1 | - | price_simoleons | 1 |
| education | service.education.unserved-penalty | - | - | - | happiness_penalty | 1 |
| education | service.education.unserved-penalty | - | - | - | tax_multiplier | 1 |
| transportation | service.transportation.provider | bus_stop | - | - | capacity | 1 |
| transportation | service.transportation.provider | train_station | - | - | capacity | 1 |
| transportation | service.transportation.provider | bus_stop | - | - | homes_supported | 1 |
| transportation | service.transportation.provider | train_station | - | - | homes_supported | 1 |
| transportation | service.transportation.provider | bus_stop | - | - | max_served_distance_tiles | 1 |
| transportation | service.transportation.provider | train_station | - | - | max_served_distance_tiles | 1 |
| transportation | service.transportation.provider | bus_stop | - | - | range | 1 |
| transportation | service.transportation.provider | train_station | - | - | range | 1 |
| transportation | service.transportation.provider-upgrade-capacity | bus_stop | 1 | - | capacity | 1 |
| transportation | service.transportation.provider-upgrade-capacity | train_station | 1 | - | capacity | 1 |
| transportation | service.transportation.provider-upgrade-capacity | bus_stop | 1 | - | price_simoleons | 1 |
| transportation | service.transportation.provider-upgrade-capacity | train_station | 1 | - | price_simoleons | 1 |
| transportation | service.transportation.unserved-penalty | - | - | - | happiness_penalty | 1 |
| transportation | service.transportation.unserved-penalty | - | - | - | tax_multiplier | 1 |
| traffic | traffic.road-capacity | - | - | - | congestion_onset_residents | 4 |
| traffic | traffic.single-route | - | - | - | congested | 8 |
| pollution | pollution.dirty-area | power_plant | - | - | dirty_area_height_tiles | 1 |
| pollution | pollution.dirty-area | oil_power_plant | - | - | dirty_area_height_tiles | 1 |
| pollution | pollution.dirty-area | nuclear_power_plant | - | - | dirty_area_height_tiles | 1 |
| pollution | pollution.dirty-area | sewage_outlet | - | - | dirty_area_height_tiles | 1 |
| pollution | pollution.dirty-area | garbage_dump | - | - | dirty_area_height_tiles | 1 |
| pollution | pollution.dirty-area | garbage_incinerator | - | - | dirty_area_height_tiles | 1 |
| pollution | pollution.dirty-area | septic_tank | - | - | dirty_area_height_tiles | 1 |
| pollution | pollution.dirty-area | compost_site | - | - | dirty_area_height_tiles | 1 |
| pollution | pollution.dirty-area | power_plant | - | - | dirty_area_width_tiles | 1 |
| pollution | pollution.dirty-area | oil_power_plant | - | - | dirty_area_width_tiles | 1 |
| pollution | pollution.dirty-area | nuclear_power_plant | - | - | dirty_area_width_tiles | 1 |
| pollution | pollution.dirty-area | sewage_outlet | - | - | dirty_area_width_tiles | 1 |
| pollution | pollution.dirty-area | garbage_dump | - | - | dirty_area_width_tiles | 1 |
| pollution | pollution.dirty-area | garbage_incinerator | - | - | dirty_area_width_tiles | 1 |
| pollution | pollution.dirty-area | septic_tank | - | - | dirty_area_width_tiles | 1 |
| pollution | pollution.dirty-area | compost_site | - | - | dirty_area_width_tiles | 1 |
| pollution | pollution.source-effect | power_plant | - | - | happiness_loss_adjacent | 1 |
| pollution | pollution.source-effect | oil_power_plant | - | - | happiness_loss_adjacent | 1 |
| pollution | pollution.source-effect | nuclear_power_plant | - | - | happiness_loss_adjacent | 1 |
| pollution | pollution.source-effect | sewage_outlet | - | - | happiness_loss_adjacent | 1 |
| pollution | pollution.source-effect | garbage_dump | - | - | happiness_loss_adjacent | 1 |
| pollution | pollution.source-effect | garbage_incinerator | - | - | happiness_loss_adjacent | 1 |
| pollution | pollution.source-effect | septic_tank | - | - | happiness_loss_adjacent | 1 |
| pollution | pollution.source-effect | compost_site | - | - | happiness_loss_adjacent | 1 |
| pollution | pollution.source-effect | power_plant | - | - | max_gap_with_effect_tiles | 1 |
| pollution | pollution.source-effect | oil_power_plant | - | - | max_gap_with_effect_tiles | 1 |
| pollution | pollution.source-effect | nuclear_power_plant | - | - | max_gap_with_effect_tiles | 1 |
| pollution | pollution.source-effect | sewage_outlet | - | - | max_gap_with_effect_tiles | 1 |
| pollution | pollution.source-effect | garbage_dump | - | - | max_gap_with_effect_tiles | 1 |
| pollution | pollution.source-effect | garbage_incinerator | - | - | max_gap_with_effect_tiles | 1 |
| pollution | pollution.source-effect | septic_tank | - | - | max_gap_with_effect_tiles | 1 |
| pollution | pollution.source-effect | compost_site | - | - | max_gap_with_effect_tiles | 1 |
| complaints | complaints.abandonment | - | - | - | grace_hours | 1 |
| complaints | complaints.display | - | - | - | display_cap | 1 |
| complaints | complaints.display | - | - | - | happy_tax_multiplier | 1 |
| complaints | complaints.trigger | - | - | - | complaint_types | 10 |
| taxes | tax.daily | - | - | - | engine_daily | 18 |
| taxes | tax.daily | - | - | - | population_base | 1 |
| taxes | tax.daily | - | - | - | rate_percent | 1 |
| specialisations | spec.building-bonus | spec_flower_garden | - | - | bonus_type | 1 |
| specialisations | spec.building-bonus | spec_fountain_park | - | - | bonus_type | 1 |
| specialisations | spec.building-bonus | spec_playground | - | - | bonus_type | 1 |
| specialisations | spec.building-bonus | spec_city_square | - | - | bonus_type | 1 |
| specialisations | spec.building-bonus | spec_botanic_garden | - | - | bonus_type | 1 |
| specialisations | spec.building-bonus | spec_zen_park | - | - | bonus_type | 1 |
| specialisations | spec.building-bonus | spec_library | - | - | bonus_type | 1 |
| specialisations | spec.building-bonus | spec_university | - | - | bonus_type | 1 |
| specialisations | spec.building-bonus | spec_primary_academy | - | - | bonus_type | 1 |
| specialisations | spec.building-bonus | spec_art_school | - | - | bonus_type | 1 |
| specialisations | spec.building-bonus | spec_science_museum | - | - | bonus_type | 1 |
| specialisations | spec.building-bonus | spec_research_lab | - | - | bonus_type | 1 |
| specialisations | spec.building-bonus | spec_cinema | - | - | bonus_type | 1 |
| specialisations | spec.building-bonus | spec_stadium | - | - | bonus_type | 1 |
| specialisations | spec.building-bonus | spec_arcade | - | - | bonus_type | 1 |
| specialisations | spec.building-bonus | spec_theater | - | - | bonus_type | 1 |
| specialisations | spec.building-bonus | spec_amusement_park | - | - | bonus_type | 1 |
| specialisations | spec.building-bonus | spec_concert_hall | - | - | bonus_type | 1 |
| specialisations | spec.building-bonus | spec_casino | - | - | bonus_type | 1 |
| specialisations | spec.building-bonus | spec_lottery_kiosk | - | - | bonus_type | 1 |
| specialisations | spec.building-bonus | spec_card_club | - | - | bonus_type | 1 |
| specialisations | spec.building-bonus | spec_racetrack | - | - | bonus_type | 1 |
| specialisations | spec.building-bonus | spec_slot_hall | - | - | bonus_type | 1 |
| specialisations | spec.building-bonus | spec_grand_casino | - | - | bonus_type | 1 |
| specialisations | spec.building-bonus | spec_statue | - | - | bonus_type | 1 |
| specialisations | spec.building-bonus | spec_monument | - | - | bonus_type | 1 |
| specialisations | spec.building-bonus | spec_clock_tower | - | - | bonus_type | 1 |
| specialisations | spec.building-bonus | spec_obelisk | - | - | bonus_type | 1 |
| specialisations | spec.building-bonus | spec_grand_arch | - | - | bonus_type | 1 |
| specialisations | spec.building-bonus | spec_sky_tower | - | - | bonus_type | 1 |
| specialisations | spec.building-bonus | spec_bus_depot | - | - | bonus_type | 1 |
| specialisations | spec.building-bonus | spec_subway | - | - | bonus_type | 1 |
| specialisations | spec.building-bonus | spec_taxi_stand | - | - | bonus_type | 1 |
| specialisations | spec.building-bonus | spec_tram_stop | - | - | bonus_type | 1 |
| specialisations | spec.building-bonus | spec_rail_station | - | - | bonus_type | 1 |
| specialisations | spec.building-bonus | spec_air_terminal | - | - | bonus_type | 1 |
| specialisations | spec.building-bonus | spec_dawn_shrine | - | - | bonus_type | 1 |
| specialisations | spec.building-bonus | spec_dawn_temple | - | - | bonus_type | 1 |
| specialisations | spec.building-bonus | spec_lotus_shrine | - | - | bonus_type | 1 |
| specialisations | spec.building-bonus | spec_lotus_temple | - | - | bonus_type | 1 |
| specialisations | spec.building-bonus | spec_star_shrine | - | - | bonus_type | 1 |
| specialisations | spec.building-bonus | spec_star_temple | - | - | bonus_type | 1 |
| specialisations | spec.building-bonus | spec_flower_garden | - | - | bonus_value | 1 |
| specialisations | spec.building-bonus | spec_fountain_park | - | - | bonus_value | 1 |
| specialisations | spec.building-bonus | spec_playground | - | - | bonus_value | 1 |
| specialisations | spec.building-bonus | spec_city_square | - | - | bonus_value | 1 |
| specialisations | spec.building-bonus | spec_botanic_garden | - | - | bonus_value | 1 |
| specialisations | spec.building-bonus | spec_zen_park | - | - | bonus_value | 1 |
| specialisations | spec.building-bonus | spec_library | - | - | bonus_value | 1 |
| specialisations | spec.building-bonus | spec_university | - | - | bonus_value | 1 |
| specialisations | spec.building-bonus | spec_primary_academy | - | - | bonus_value | 1 |
| specialisations | spec.building-bonus | spec_art_school | - | - | bonus_value | 1 |
| specialisations | spec.building-bonus | spec_science_museum | - | - | bonus_value | 1 |
| specialisations | spec.building-bonus | spec_research_lab | - | - | bonus_value | 1 |
| specialisations | spec.building-bonus | spec_cinema | - | - | bonus_value | 1 |
| specialisations | spec.building-bonus | spec_stadium | - | - | bonus_value | 1 |
| specialisations | spec.building-bonus | spec_arcade | - | - | bonus_value | 1 |
| specialisations | spec.building-bonus | spec_theater | - | - | bonus_value | 1 |
| specialisations | spec.building-bonus | spec_amusement_park | - | - | bonus_value | 1 |
| specialisations | spec.building-bonus | spec_concert_hall | - | - | bonus_value | 1 |
| specialisations | spec.building-bonus | spec_casino | - | - | bonus_value | 1 |
| specialisations | spec.building-bonus | spec_lottery_kiosk | - | - | bonus_value | 1 |
| specialisations | spec.building-bonus | spec_card_club | - | - | bonus_value | 1 |
| specialisations | spec.building-bonus | spec_racetrack | - | - | bonus_value | 1 |
| specialisations | spec.building-bonus | spec_slot_hall | - | - | bonus_value | 1 |
| specialisations | spec.building-bonus | spec_grand_casino | - | - | bonus_value | 1 |
| specialisations | spec.building-bonus | spec_statue | - | - | bonus_value | 1 |
| specialisations | spec.building-bonus | spec_monument | - | - | bonus_value | 1 |
| specialisations | spec.building-bonus | spec_clock_tower | - | - | bonus_value | 1 |
| specialisations | spec.building-bonus | spec_obelisk | - | - | bonus_value | 1 |
| specialisations | spec.building-bonus | spec_grand_arch | - | - | bonus_value | 1 |
| specialisations | spec.building-bonus | spec_sky_tower | - | - | bonus_value | 1 |
| specialisations | spec.building-bonus | spec_bus_depot | - | - | bonus_value | 1 |
| specialisations | spec.building-bonus | spec_subway | - | - | bonus_value | 1 |
| specialisations | spec.building-bonus | spec_taxi_stand | - | - | bonus_value | 1 |
| specialisations | spec.building-bonus | spec_tram_stop | - | - | bonus_value | 1 |
| specialisations | spec.building-bonus | spec_rail_station | - | - | bonus_value | 1 |
| specialisations | spec.building-bonus | spec_air_terminal | - | - | bonus_value | 1 |
| specialisations | spec.building-bonus | spec_dawn_shrine | - | - | bonus_value | 1 |
| specialisations | spec.building-bonus | spec_dawn_temple | - | - | bonus_value | 1 |
| specialisations | spec.building-bonus | spec_lotus_shrine | - | - | bonus_value | 1 |
| specialisations | spec.building-bonus | spec_lotus_temple | - | - | bonus_value | 1 |
| specialisations | spec.building-bonus | spec_star_shrine | - | - | bonus_value | 1 |
| specialisations | spec.building-bonus | spec_star_temple | - | - | bonus_value | 1 |
| specialisations | spec.building-bonus | spec_flower_garden | - | - | max_reach_tiles | 1 |
| specialisations | spec.building-bonus | spec_fountain_park | - | - | max_reach_tiles | 1 |
| specialisations | spec.building-bonus | spec_playground | - | - | max_reach_tiles | 1 |
| specialisations | spec.building-bonus | spec_city_square | - | - | max_reach_tiles | 1 |
| specialisations | spec.building-bonus | spec_botanic_garden | - | - | max_reach_tiles | 1 |
| specialisations | spec.building-bonus | spec_zen_park | - | - | max_reach_tiles | 1 |
| specialisations | spec.building-bonus | spec_library | - | - | max_reach_tiles | 1 |
| specialisations | spec.building-bonus | spec_university | - | - | max_reach_tiles | 1 |
| specialisations | spec.building-bonus | spec_primary_academy | - | - | max_reach_tiles | 1 |
| specialisations | spec.building-bonus | spec_art_school | - | - | max_reach_tiles | 1 |
| specialisations | spec.building-bonus | spec_science_museum | - | - | max_reach_tiles | 1 |
| specialisations | spec.building-bonus | spec_research_lab | - | - | max_reach_tiles | 1 |
| specialisations | spec.building-bonus | spec_cinema | - | - | max_reach_tiles | 1 |
| specialisations | spec.building-bonus | spec_stadium | - | - | max_reach_tiles | 1 |
| specialisations | spec.building-bonus | spec_arcade | - | - | max_reach_tiles | 1 |
| specialisations | spec.building-bonus | spec_theater | - | - | max_reach_tiles | 1 |
| specialisations | spec.building-bonus | spec_amusement_park | - | - | max_reach_tiles | 1 |
| specialisations | spec.building-bonus | spec_concert_hall | - | - | max_reach_tiles | 1 |
| specialisations | spec.building-bonus | spec_casino | - | - | max_reach_tiles | 1 |
| specialisations | spec.building-bonus | spec_lottery_kiosk | - | - | max_reach_tiles | 1 |
| specialisations | spec.building-bonus | spec_card_club | - | - | max_reach_tiles | 1 |
| specialisations | spec.building-bonus | spec_racetrack | - | - | max_reach_tiles | 1 |
| specialisations | spec.building-bonus | spec_slot_hall | - | - | max_reach_tiles | 1 |
| specialisations | spec.building-bonus | spec_grand_casino | - | - | max_reach_tiles | 1 |
| specialisations | spec.building-bonus | spec_statue | - | - | max_reach_tiles | 1 |
| specialisations | spec.building-bonus | spec_monument | - | - | max_reach_tiles | 1 |
| specialisations | spec.building-bonus | spec_clock_tower | - | - | max_reach_tiles | 1 |
| specialisations | spec.building-bonus | spec_obelisk | - | - | max_reach_tiles | 1 |
| specialisations | spec.building-bonus | spec_grand_arch | - | - | max_reach_tiles | 1 |
| specialisations | spec.building-bonus | spec_sky_tower | - | - | max_reach_tiles | 1 |
| specialisations | spec.building-bonus | spec_bus_depot | - | - | max_reach_tiles | 1 |
| specialisations | spec.building-bonus | spec_subway | - | - | max_reach_tiles | 1 |
| specialisations | spec.building-bonus | spec_taxi_stand | - | - | max_reach_tiles | 1 |
| specialisations | spec.building-bonus | spec_tram_stop | - | - | max_reach_tiles | 1 |
| specialisations | spec.building-bonus | spec_rail_station | - | - | max_reach_tiles | 1 |
| specialisations | spec.building-bonus | spec_air_terminal | - | - | max_reach_tiles | 1 |
| specialisations | spec.building-bonus | spec_dawn_shrine | - | - | max_reach_tiles | 1 |
| specialisations | spec.building-bonus | spec_dawn_temple | - | - | max_reach_tiles | 1 |
| specialisations | spec.building-bonus | spec_lotus_shrine | - | - | max_reach_tiles | 1 |
| specialisations | spec.building-bonus | spec_lotus_temple | - | - | max_reach_tiles | 1 |
| specialisations | spec.building-bonus | spec_star_shrine | - | - | max_reach_tiles | 1 |
| specialisations | spec.building-bonus | spec_star_temple | - | - | max_reach_tiles | 1 |
| specialisations | spec.caps | - | - | - | happiness_cap | 1 |
| specialisations | spec.caps | - | - | - | population_capacity_cap | 1 |
| specialisations | spec.caps | - | - | - | tax_multiplier_cap | 1 |
| specialisations | spec.stacking-cap | spec_fountain_park | - | - | happiness_bonus | 4 |

