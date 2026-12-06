# SimCity BuildIt parity report

Generated 2026-12-06T15:47:24.209Z - 542 checks: **45 PASS**, **0 FAIL**, **7 CONFLICT**, **490 UNVERIFIED**.

PASS/FAIL compare the app with a recorded reference; UNVERIFIED means no reference exists yet; CONFLICT means the references disagree with each other. A PASS against a *community* reference is weaker than one against an *ea_capture* reference (see the evidence column).

| Feature | Status | PASS | FAIL | CONFLICT | UNVERIFIED | Best evidence |
|---|---|---:|---:|---:|---:|---|
| population | UNVERIFIED | 0 | 0 | 0 | 116 | none |
| happiness | UNVERIFIED | 0 | 0 | 0 | 15 | none |
| occupancy | UNVERIFIED | 0 | 0 | 0 | 5 | none |
| electricity | UNVERIFIED | 0 | 0 | 0 | 35 | none |
| water | UNVERIFIED | 0 | 0 | 0 | 11 | none |
| sewage | UNVERIFIED | 0 | 0 | 0 | 14 | none |
| garbage | UNVERIFIED | 0 | 0 | 0 | 18 | none |
| fire | UNVERIFIED | 0 | 0 | 0 | 14 | none |
| police | UNVERIFIED | 0 | 0 | 0 | 14 | none |
| healthcare | UNVERIFIED | 0 | 0 | 0 | 14 | none |
| education | UNVERIFIED | 0 | 0 | 0 | 14 | none |
| transportation | UNVERIFIED | 0 | 0 | 0 | 10 | none |
| traffic | UNVERIFIED | 0 | 0 | 0 | 12 | none |
| pollution | UNVERIFIED | 0 | 0 | 0 | 32 | none |
| complaints | UNVERIFIED | 0 | 0 | 0 | 13 | none |
| taxes | CONFLICT | 45 | 0 | 7 | 20 | community |
| specialisations | UNVERIFIED | 0 | 0 | 0 | 133 | none |

## Conflicting references

| Feature | Scenario | Inputs | Metric | App | Reference | Difference | Evidence | Why |
|---|---|---|---|---:|---:|---:|---|---|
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

- **population.stage-capacity** - Residential population capacity by evolution stage (84 unverified rows; metrics: capacity)
  1. Place the residential building (or use an existing one) in the capital city.
  2. Open its info panel and note the population capacity at the current stage.
  3. Start the upgrade (hard hat) flow; note the capacity of the next stage before and after completing it.
  4. Repeat until the final stage. Record game version and screenshot for every stage.
- **population.stage-count** - Number of evolution stages per residential building (32 unverified rows; metrics: stages, max_capacity)
  1. For each residential building, count the stages from the placed building to the final upgrade.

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

- **service.electricity.provider** - Power: provider capacity, range and homes supported (32 unverified rows; metrics: capacity, range, homes_supported, max_served_distance_tiles)
  1. Start in an empty, road-connected area so no other provider overlaps.
  2. Place one provider and open its info panel: record displayed capacity and level.
  3. Place residential buildings of the lowest service demand around it until it stops covering new ones: record homes supported.
  4. Move a single residential building away one tile at a time: record the farthest tile where the service still reaches it.
  5. Repeat for every provider type and every upgrade level.
- **service.electricity.unserved-penalty** - Power: penalty for an unserved residential zone (2 unverified rows; metrics: happiness_penalty, tax_multiplier)
  1. Take a happy, fully served residential building and record its happiness and the city tax per hour.
  2. Demolish (or move out of range) only this service's provider.
  3. Record the happiness and tax change once the service is lost.
- **service.electricity.city-hall** - City Hall: does it provide power coverage to an adjacent house? (UNSOURCED fixture) (1 unverified rows; metrics: provides_coverage)
  1. In an empty area place only the City Hall and one residential building directly beside it, road-connected.
  2. Open the service coverage display (or the house's complaints) and record whether power/water coverage reaches the house.
  3. Screenshot the coverage view.

### water

- **service.water.provider** - Water: provider capacity, range and homes supported (8 unverified rows; metrics: capacity, range, homes_supported, max_served_distance_tiles)
  1. Start in an empty, road-connected area so no other provider overlaps.
  2. Place one provider and open its info panel: record displayed capacity and level.
  3. Place residential buildings of the lowest service demand around it until it stops covering new ones: record homes supported.
  4. Move a single residential building away one tile at a time: record the farthest tile where the service still reaches it.
  5. Repeat for every provider type and every upgrade level.
- **service.water.unserved-penalty** - Water: penalty for an unserved residential zone (2 unverified rows; metrics: happiness_penalty, tax_multiplier)
  1. Take a happy, fully served residential building and record its happiness and the city tax per hour.
  2. Demolish (or move out of range) only this service's provider.
  3. Record the happiness and tax change once the service is lost.
- **service.water.city-hall** - City Hall: does it provide water coverage to an adjacent house? (UNSOURCED fixture) (1 unverified rows; metrics: provides_coverage)
  1. In an empty area place only the City Hall and one residential building directly beside it, road-connected.
  2. Open the service coverage display (or the house's complaints) and record whether power/water coverage reaches the house.
  3. Screenshot the coverage view.

### sewage

- **service.sewage.provider** - Sewage: provider capacity, range and homes supported (12 unverified rows; metrics: capacity, range, homes_supported, max_served_distance_tiles)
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

- **service.garbage.provider** - Garbage: provider capacity, range and homes supported (16 unverified rows; metrics: capacity, range, homes_supported, max_served_distance_tiles)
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

- **service.fire.provider** - Fire: provider capacity, range and homes supported (12 unverified rows; metrics: capacity, range, homes_supported, max_served_distance_tiles)
  1. Start in an empty, road-connected area so no other provider overlaps.
  2. Place one provider and open its info panel: record displayed capacity and level.
  3. Place residential buildings of the lowest service demand around it until it stops covering new ones: record homes supported.
  4. Move a single residential building away one tile at a time: record the farthest tile where the service still reaches it.
  5. Repeat for every provider type and every upgrade level.
- **service.fire.unserved-penalty** - Fire: penalty for an unserved residential zone (2 unverified rows; metrics: happiness_penalty, tax_multiplier)
  1. Take a happy, fully served residential building and record its happiness and the city tax per hour.
  2. Demolish (or move out of range) only this service's provider.
  3. Record the happiness and tax change once the service is lost.

### police

- **service.police.provider** - Police: provider capacity, range and homes supported (12 unverified rows; metrics: capacity, range, homes_supported, max_served_distance_tiles)
  1. Start in an empty, road-connected area so no other provider overlaps.
  2. Place one provider and open its info panel: record displayed capacity and level.
  3. Place residential buildings of the lowest service demand around it until it stops covering new ones: record homes supported.
  4. Move a single residential building away one tile at a time: record the farthest tile where the service still reaches it.
  5. Repeat for every provider type and every upgrade level.
- **service.police.unserved-penalty** - Police: penalty for an unserved residential zone (2 unverified rows; metrics: happiness_penalty, tax_multiplier)
  1. Take a happy, fully served residential building and record its happiness and the city tax per hour.
  2. Demolish (or move out of range) only this service's provider.
  3. Record the happiness and tax change once the service is lost.

### healthcare

- **service.healthcare.provider** - Health: provider capacity, range and homes supported (12 unverified rows; metrics: capacity, range, homes_supported, max_served_distance_tiles)
  1. Start in an empty, road-connected area so no other provider overlaps.
  2. Place one provider and open its info panel: record displayed capacity and level.
  3. Place residential buildings of the lowest service demand around it until it stops covering new ones: record homes supported.
  4. Move a single residential building away one tile at a time: record the farthest tile where the service still reaches it.
  5. Repeat for every provider type and every upgrade level.
- **service.healthcare.unserved-penalty** - Health: penalty for an unserved residential zone (2 unverified rows; metrics: happiness_penalty, tax_multiplier)
  1. Take a happy, fully served residential building and record its happiness and the city tax per hour.
  2. Demolish (or move out of range) only this service's provider.
  3. Record the happiness and tax change once the service is lost.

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
- **pollution.dirty-area** - Configured pollution dirty area per source (16 unverified rows; metrics: dirty_area_width_tiles, dirty_area_height_tiles)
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

