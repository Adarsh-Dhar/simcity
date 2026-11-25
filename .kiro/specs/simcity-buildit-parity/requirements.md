# Requirements Document

## Introduction

This spec extends the existing single-player browser city builder (Next.js, React Three Fiber, pure-function engine in `lib/game/engine.ts`, balance data in `lib/game/config.ts`, coverage logic in `lib/game/coverage.ts`, localStorage saves in `lib/accounts.ts`) so that its gameplay mechanics are equivalent to SimCity BuildIt. It covers Phase 1 only: a complete single-player city builder.

EA's proprietary assets, branding, premium currency purchases, and City Wars are not replicated. Those, plus the backend, multiplayer, and the Mayor's Network PRD, are out of scope. "Parity" means equivalent mechanics: residential plans fed by materials, a factory and commercial production chain, city services, resident feedback, road management, land expansion, trading, currencies, and achievements.

### Current state (from codebase review)

- The grid is 48x48 with a 2-cell edge margin (`GRID`, `BUILD_MARGIN`). All tiles are buildable from the start.
- Houses are placed directly and upgrade from level 1 to 3 with coins and timers. There are no building plans and no material delivery to residences.
- Resource buildings (farm, forestry camp, quarry, iron mine) generate buffered output over time. Factories run fixed recipes with `autoRun`. Shops sell warehouse stock to residents.
- Roads are 2x2 pieces: `dirt_road`, `street`, `roundabout`, `avenue`. Buildings can be demolished and moved.
- Coverage exists for power, water, fire, police, clinic and school. There are no sewage, garbage, transport, or specialization buildings.
- Happiness is a single aggregate number. There are no resident opinion bubbles, complaints, abandonment, or traffic.
- Progression uses XP and levels, daily objectives with rerolls, and a ledger. There are no achievements or events.
- `MarketState`, `Region`, and `RankingBoard` types exist, but no trading is implemented.
- Currencies are only coins plus seven resources. There are no Simoleon/SimCash-style split, special items, or keys.
- Saves are per-account JSON in localStorage, with a demo account.

## Glossary

- **Game**: The complete single-player city builder application.
- **Engine**: The pure-function simulation module (`lib/game/engine.ts`) that validates and applies player actions and settles elapsed time.
- **Config**: The balance data module (`lib/game/config.ts`). All numeric balance values live there.
- **City**: The player's persisted game state, including grid, buildings, inventory, currencies, and progression.
- **Player**: The human user playing one City.
- **Simoleons**: The primary soft currency, earned from taxes and sales, and spent on construction.
- **City_Cash**: The secondary currency, earned only in-game (no real-money purchase), spent on speed-ups, keys, and expansion items.
- **Residential_Zone**: A building that houses Residents. It is built through a Building_Plan.
- **Building_Plan**: A multi-stage plan for a Residential_Zone. Each stage has a Material requirement and a build timer.
- **Material**: A raw or crafted item stored in the Inventory. Raw materials include metal, wood, plastic, seeds, and minerals. Crafted items include planks, bricks, cement, glass, and tools.
- **Raw_Factory**: A building that produces raw Materials from a selectable Recipe.
- **Factory_Recipe**: A definition of the output Material, the production time, and the number of production slots.
- **Commercial_Building**: A building that crafts items from Materials, such as a hardware store, a farmers market, or a fashion store.
- **Item_Recipe**: A definition of the inputs, outputs, and craft time of a Commercial_Building.
- **Inventory**: The City storage of Materials, Items, and Special_Items.
- **Storage_Capacity**: The maximum number of units the Inventory can hold, which Warehouse buildings and upgrades raise.
- **Special_Item**: A non-craftable item used for expansion or upgrade, such as a shovel, a plot marker, a blueprint, or a key.
- **Service_Network**: A set of city services: power, water, sewage, garbage, fire, police, health, education, and transport.
- **Specialization**: A themed district category whose buildings unlock by Population and give bonuses. Categories are Parks, Education, Entertainment, Gambling, Landmarks, and Transportation.
- **Population**: The total Residents living in the City.
- **Resident**: A simulated inhabitant who has needs and gives feedback.
- **Opinion_Bubble**: A UI indicator above a Residential_Zone that shows a Resident's need or complaint.
- **Complaint**: A recorded Resident dissatisfaction that has a type and a location and is shown as an Opinion_Bubble.
- **Abandonment**: The state where a Residential_Zone loses its Residents and stops producing taxes until the cause is fixed.
- **Traffic**: Road load computed from Population and Commercial_Building activity, and shown as congestion.
- **Road_Tool**: The UI tool for drawing, upgrading, and bulldozing Road_Segments.
- **Road_Segment**: One placed road piece with a type: dirt, street, avenue, or highway.
- **Plot**: A fixed-size area of land (a 8x8 tile block) that is either locked or unlocked.
- **Expansion**: The act of unlocking a locked Plot.
- **Trade_Depot**: A building where the Player sells Materials and Items to other cities at Player-set prices. In single-player mode, the buyers are simulated.
- **Global_Trade_HQ**: A building that lets the Player buy Special_Items and Materials from simulated traders using Simoleons.
- **Trade_Listing**: One slot in the Trade_Depot with an item, a quantity, and a price.
- **Achievement**: A named long-term goal with tiers and rewards.
- **Event**: A time-limited set of tasks that gives rewards.
- **Save_Store**: The browser localStorage persistence layer.
- **HUD**: The heads-up display showing currencies, level, and Population.
- **Build_Menu**: The UI panel for selecting buildings to place.
- **Demo_Account**: The pre-seeded account in `lib/accounts.ts`.

## Requirements

### Requirement 1: Limited Starting Land and Expansion

**User Story:** As a Player, I want to start with a small area of land and unlock more over time, so that city growth feels gradual and planned.

#### Acceptance Criteria

1. WHEN a new City is created, THE Engine SHALL unlock exactly the 9 central Plots (a 3x3 block of 8x8-tile Plots, 24x24 tiles) and lock all other Plots.
2. IF the Player places or moves a building so that any tile of its footprint is on a locked Plot, THEN THE Engine SHALL reject the action with the error code `locked`, leave the building at its prior position (or unplaced), and leave the City state unchanged.
3. WHEN the Player selects a locked Plot, THE Game SHALL render it with an overlay that is visually distinct from unlocked Plots and SHALL display the Special_Item types and quantities required for the Expansion, the Player's held quantity of each, and the Expansion cost for that Plot.
4. WHEN the Player requests an Expansion of a locked Plot that shares an edge with at least one unlocked Plot, and the Inventory holds at least the required quantity of every Special_Item defined in the Config for that Expansion, THE Engine SHALL deduct those Special_Items, unlock the Plot, and write a Ledger entry for each deducted item.
5. IF the Player requests an Expansion of a locked Plot that shares an edge with an unlocked Plot, and the Inventory holds less than the required quantity of any Special_Item, THEN THE Engine SHALL reject the Expansion with the error code `unaffordable`, return the list of each missing Special_Item with its missing quantity, and leave the Inventory and the unlocked Plot set unchanged.
6. IF the Player requests an Expansion of a locked Plot that shares no edge with an unlocked Plot (diagonal-only adjacency does not count), THEN THE Engine SHALL reject the Expansion with the error code `invalid_state` and leave the Inventory and the unlocked Plot set unchanged.
7. IF the Player requests an Expansion of a Plot that is already unlocked, THEN THE Engine SHALL reject the request with the error code `invalid_state` and leave the Inventory unchanged.
8. THE Config SHALL define for each Plot an Expansion cost (Special_Item types and positive integer quantities) that is non-decreasing as the number of unlocked Plots increases, and strictly higher for the Plot unlocked as the Nth Expansion than for the first Expansion for every N greater than 1.
9. WHEN a Plot is unlocked, THE Save_Store SHALL write the unlocked Plot set to the City within 2 seconds, and a reload of that save SHALL show the same set of unlocked Plots.

### Requirement 2: Residential Zones with Building Plans

**User Story:** As a Player, I want to build residences through staged plans that need materials, so that population growth depends on my production economy.

#### Acceptance Criteria

1. WHEN the Player places a Residential_Zone on unlocked, unoccupied tiles, THE Engine SHALL create a Building_Plan with the number of stages defined in the Config for that zone type, with a minimum of 1 stage and a maximum of 10 stages, and SHALL set the active stage to stage 1.
2. WHILE a Building_Plan stage is active, THE Game SHALL display, for each required Material, the required quantity and the delivered quantity of that stage.
3. WHEN the Player delivers a quantity of a Material to a Residential_Zone with an active stage, and the Inventory holds at least that quantity, THE Engine SHALL deduct the quantity from the Inventory and add it to the delivered quantity of the stage, without letting the delivered quantity exceed the required quantity.
4. WHEN the delivered quantity equals the required quantity for every Material of the active stage, THE Engine SHALL start the stage build timer using the duration defined in the Config, between 1 second and 604,800 seconds.
5. WHEN the stage build timer ends and further stages exist, THE Engine SHALL advance the Building_Plan to the next stage with all delivered quantities set to zero.
6. WHEN the stage build timer of the final stage ends, THE Engine SHALL mark the Residential_Zone as complete and add its Resident capacity from the Config to the Population capacity.
7. IF the Player delivers a Material quantity greater than the quantity held in the Inventory, or delivers to a stage whose timer is running or to a zone that is complete, THEN THE Engine SHALL reject the delivery with the error code `insufficient_input` for the shortfall or `invalid_state` for the stage condition, and SHALL leave the Inventory and delivered quantities unchanged.
8. WHEN the Player requests an upgrade of a complete, non-abandoned Residential_Zone that is below the maximum tier defined in the Config, and the City level meets the unlock level of the next tier, THE Engine SHALL create a new Building_Plan for the next density tier and SHALL keep the existing Resident capacity and tax output until the new plan completes.
9. IF the Player requests an upgrade of a Residential_Zone that is at the maximum tier, THEN THE Engine SHALL reject the request with the error code `invalid_state`. IF the City level is below the unlock level of the next tier, THEN THE Engine SHALL reject the request with the error code `locked`. In both cases the City SHALL remain unchanged.
10. WHILE a Residential_Zone is complete and not abandoned, THE Engine SHALL add Simoleon taxes at each settle step equal to the tax per Resident per hour from the Config, multiplied by the current Resident count and the tier multiplier from the Config, prorated over the settled elapsed time and rounded down to an integer.
11. THE Config SHALL define for each of the low, medium, and high density tiers the stage count, the Materials and integer quantities per stage, the stage durations in seconds, the Resident capacity, the tax per Resident per hour, the tier tax multiplier, and the unlock level.
12. WHILE a Residential_Zone is not adjacent to a Road_Segment connected to the road network, THE Engine SHALL pause its Building_Plan timer, retain the remaining time, and set `connected: false` on the zone, and THE Game SHALL display a disconnected indicator on the zone.
13. WHEN a Residential_Zone with `connected: false` becomes adjacent to a connected Road_Segment, THE Engine SHALL set `connected: true` and resume the Building_Plan timer from the retained remaining time at the next settle step.

### Requirement 3: Raw Material Factories with Selectable Recipes

**User Story:** As a Player, I want factories that make raw materials from a recipe I choose, so that I decide which materials my city produces.

#### Acceptance Criteria

1. THE Config SHALL define Raw_Factory types for metal, wood, plastic, seeds, minerals, and chemicals, each with at least 2 and at most 10 Factory_Recipe entries.
2. THE Config SHALL define for each Factory_Recipe the output Material, an output quantity of 1 to 99 units, a production time of 1 to 86,400 seconds, an unlock level of 1 or higher, and a number of production slots of 1 to 6 per Raw_Factory.
3. WHEN the Player selects a Factory_Recipe on a complete Raw_Factory whose queued and running jobs number fewer than its slot maximum, and the City level is at or above the recipe's unlock level, THE Engine SHALL start a production job with the recipe's production time and no Material cost.
4. IF the City level is below the unlock level of the selected Factory_Recipe, THEN THE Engine SHALL reject the job with the error code `locked` and leave the Raw_Factory unchanged.
5. IF the Raw_Factory is not complete, THEN THE Engine SHALL reject the job with the error code `invalid_state` and leave the Raw_Factory unchanged.
6. WHEN a production job's production time has elapsed, THE Engine SHALL move the job's output to the Raw_Factory's output queue, where it remains until the Player collects it.
7. WHEN the Player collects a finished job and the Inventory's free Storage_Capacity is at least the job's output quantity, THE Engine SHALL add the full output quantity to the Inventory, remove the job from the output queue, and award the XP amount defined in the Config for job collection.
8. IF the Inventory's free Storage_Capacity is less than a finished job's output quantity, THEN THE Engine SHALL reject the collection with the error code `storage_full`, keep the job in the output queue, and leave the Inventory and XP unchanged.
9. IF the Raw_Factory already holds the maximum number of queued and running jobs defined in the Config, THEN THE Engine SHALL reject a new job with the error code `slots_full` and leave the Raw_Factory unchanged.
10. WHEN the Player cancels a running job, THE Engine SHALL remove the job from the Raw_Factory and leave the Inventory unchanged, because Raw_Factory recipes consume no Materials.
11. WHEN the Game loads after time has passed while it was closed, THE Engine SHALL settle jobs that finished during the elapsed time exactly once, counting at most the offline limit in seconds defined in the Config.
12. WHERE a Raw_Factory has been upgraded, THE Engine SHALL apply the production-time reduction percentage or additional slot count defined in the Config for that upgrade level, to jobs started after the upgrade.

### Requirement 4: Commercial Buildings Crafting Items

**User Story:** As a Player, I want shops that craft consumer and construction items from materials, so that I can supply my residents and my own builds.

#### Acceptance Criteria

1. THE Config SHALL define each Commercial_Building type with an Item_Recipe list. Each Item_Recipe SHALL specify input Materials with integer quantities of 1 or more, one output item with an integer quantity of 1 or more, a craft time of 1 to 86,400 seconds, an unlock level, and a number of production slots of 1 to 10.
2. WHEN the Player starts an Item_Recipe on a complete Commercial_Building that has a free slot, meets the recipe's unlock level, and whose Inventory holds all inputs, THE Engine SHALL deduct all inputs from the Inventory and start a craft job whose remaining time equals the Item_Recipe craft time.
3. IF the Inventory holds less than the required quantity of any Item_Recipe input, THEN THE Engine SHALL reject the job with the error code `insufficient_input`, list the missing Materials with their missing quantities, and leave the Inventory and existing jobs unchanged.
4. IF the Player starts an Item_Recipe on a Commercial_Building whose slots are all occupied by running or uncollected jobs, THEN THE Engine SHALL reject the job with the error code `slots_full` and leave the Inventory unchanged.
5. IF the Player starts an Item_Recipe on a Commercial_Building that is not complete, or whose recipe unlock level is above the City level, THEN THE Engine SHALL reject the job with the error code `locked` or `invalid_state` respectively and leave the Inventory unchanged.
6. WHEN a craft job's remaining time reaches zero, THE Engine SHALL change the job state to finished and make its output available for collection without adding it to the Inventory.
7. WHEN the Player collects a finished craft job and Storage_Capacity can hold the full output quantity, THE Engine SHALL add the output to the Inventory, remove the job from its slot, and award the XP defined in the Config.
8. IF Storage_Capacity cannot hold the full output quantity of a finished craft job, THEN THE Engine SHALL reject the collection with the error code `storage_full`, keep the job finished in its slot, and leave the Inventory and XP unchanged.
9. WHEN the Player cancels a running craft job, THE Engine SHALL remove the job, refund to the Inventory the integer part (rounded down) of each input quantity multiplied by `JOBS.cancelRefundFraction`, and award no XP.
10. THE Config SHALL define Item_Recipe outputs that include every Material required by the Building_Plan stages in Requirement 2.
11. WHILE the Population within a Commercial_Building's customer radius is greater than zero, THE Engine SHALL add Simoleons to the City balance for each sale of its crafted goods to Residents. The amount per sale SHALL equal the sale price defined in the Config, and the Engine SHALL write a Ledger entry for each settled sale batch.
12. WHILE the Population within a Commercial_Building's customer radius is zero, THE Engine SHALL generate no sale income for that building.

### Requirement 5: Inventory and Storage Management

**User Story:** As a Player, I want a storage system with limits and upgrades, so that I must manage what I keep.

#### Acceptance Criteria

1. THE Engine SHALL track every Material, Item, and Special_Item in the Inventory with an integer quantity between 0 and the Storage_Capacity defined in the Config.
2. THE Engine SHALL count each unit of every Material and Item as one unit of Storage_Capacity, and SHALL NOT count Special_Items toward Storage_Capacity.
3. WHEN the Player places a Warehouse or upgrades it, THE Engine SHALL raise Storage_Capacity by the amount defined in the Config for that Warehouse type and upgrade level.
4. WHEN the Player opens the Inventory UI, THE Game SHALL list every held item with its integer quantity and show current Storage_Capacity usage as "used units / total units".
5. WHEN the Player discards a quantity of an item between 1 and the held quantity, THE Engine SHALL reduce the item's quantity by that amount, reduce used Storage_Capacity by the same amount, and write the result to the City.
6. IF the Player discards a quantity that is less than 1, not an integer, or greater than the held quantity, THEN THE Engine SHALL reject the action with the error code `invalid_state` and leave the Inventory unchanged.
7. IF an action would raise the total of Materials and Items above Storage_Capacity, THEN THE Engine SHALL reject the action with the error code `storage_full` and leave the Inventory unchanged.
8. FOR ALL Inventory operations, THE Engine SHALL keep every item quantity greater than or equal to 0 and the total of Materials and Items less than or equal to Storage_Capacity.
9. THE Config SHALL set the starting Storage_Capacity of a new City to a value greater than or equal to the total units of the starting Materials and Items.

### Requirement 6: City Services Networks

**User Story:** As a Player, I want a full set of city services, so that my residents' needs are met by placed infrastructure.

#### Acceptance Criteria

1. THE Config SHALL define at least one building for each Service_Network (power, water, sewage, garbage, fire, police, health, education, and transport), and each building SHALL have a cost, an unlock level, a maintenance cost per hour, a capacity, and a provision range in tiles.
2. WHEN the Engine settles the City, THE Engine SHALL compute coverage for each Service_Network from building provision ranges and capacities by extending the existing `computeCoverage` function, and a Residential_Zone SHALL count as in range if any tile of the zone lies within the building's provision range.
3. WHEN a sewage building is complete and operational, THE Engine SHALL provide sewage capacity, as defined in the Config, to Residential_Zones in its range, and SHALL allocate the capacity to zones in ascending order of distance from the building, with ties broken by ascending building id.
4. WHEN a garbage building is complete and operational, THE Engine SHALL provide garbage collection capacity, as defined in the Config, to Residential_Zones in its range, using the same allocation order as in criterion 3.
5. IF the total demand of the Residential_Zones in range of a Service_Network exceeds the total supply of that network, THEN THE Engine SHALL mark the Residential_Zones that receive no allocated capacity as unserved for that network at that settle step, and SHALL mark them as served again at the next settle step in which supply meets demand.
6. WHILE a Residential_Zone is unserved by the sewage or garbage network, THE Engine SHALL reduce its Simoleon tax output and its happiness by the penalty values defined in the Config for that network.
7. WHEN the Player selects a Residential_Zone, THE Game SHALL display a served or unserved state for each of the nine Service_Networks.
8. WHEN the Player selects a service building, THE Game SHALL display its capacity, its current load as used units out of total capacity, and its coverage range highlighted on the grid.
9. WHILE the Player is placing a service building, THE Game SHALL preview its coverage range on the grid and SHALL update the preview within 100 ms of each change in the cursor tile, until the Player confirms or cancels the placement.
10. WHILE the City Simoleon balance is at least the hourly maintenance cost of a service building, THE Engine SHALL deduct that cost from the balance for each full hour of settled time, and SHALL write a Ledger entry for each deduction.
11. IF the Simoleon balance is below the hourly maintenance cost of a service building at a settle step, THEN THE Engine SHALL suspend that building's coverage, SHALL leave the balance unchanged for that building, and SHALL show the building as suspended in the Game.
12. WHEN the Simoleon balance reaches at least the hourly maintenance cost of a suspended service building, THE Engine SHALL resume its coverage at the next settle step.

### Requirement 7: Specializations

**User Story:** As a Player, I want themed building categories that unlock with city growth, so that I can customise my city and gain bonuses.

#### Acceptance Criteria

1. THE Config SHALL define the Specializations Parks, Education, Entertainment, Gambling, Landmarks, and Transportation, each with an unlock Population threshold (integer from 1 to 1,000,000) and a list of 1 to 20 buildings.
2. WHEN the Population reaches or exceeds a Specialization's unlock threshold from the Config, THE Engine SHALL unlock that Specialization and THE Game SHALL show its buildings as available in the Build_Menu at the next settle step.
3. IF the Player places a Specialization building while its Specialization is locked, THEN THE Engine SHALL reject the placement with the error code `locked`, leave the City unchanged, and THE Game SHALL show an error indicating the Population required.
4. IF the Player places a Specialization building while the City level is below the building's unlock level, THEN THE Engine SHALL reject the placement with the error code `locked` and leave the City unchanged.
5. IF the Player cannot pay the Simoleon cost of a Specialization building, THEN THE Engine SHALL reject the placement with the error code `unaffordable` and leave the City unchanged.
6. THE Config SHALL define for each Specialization building its unlock level, Simoleon cost, build time in seconds, bonus type (happiness, tax multiplier, or Population capacity), bonus value, and coverage radius in tiles (0 to 24).
7. WHILE a Specialization building is complete and operational, THE Engine SHALL apply its bonus from the Config. A building is operational when it is connected to a road and is not suspended for unpaid maintenance.
8. WHERE a Specialization building has a coverage radius greater than 0, THE Engine SHALL apply its happiness or tax multiplier bonus only to complete Residential_Zones whose tiles lie within that radius, measured in tiles from the building.
9. WHERE a Specialization building has a Population capacity bonus, THE Engine SHALL add that bonus to the Population capacity once per building, whether or not a Residential_Zone is in range.
10. WHEN multiple Specialization buildings of the same bonus type cover one Residential_Zone, THE Engine SHALL apply each bonus additively, capped at the maximum total bonus per type defined in the Config.
11. WHERE the Transportation Specialization has been unlocked, THE Engine SHALL reduce the Traffic load of each Road_Segment inside a Transportation building's radius by the reduction fraction in the Config (0.0 to 1.0), and the Traffic load SHALL NOT fall below zero.
12. THE Build_Menu SHALL group Specialization buildings by Specialization and show, for each group, its lock status and, while locked, the unlock threshold and the current Population.

### Requirement 8: Resident Opinion Bubbles and Complaints

**User Story:** As a Player, I want residents to tell me what they need, so that I can respond to problems in my city.

#### Acceptance Criteria

1. WHILE a Residential_Zone is complete and not abandoned, THE Engine SHALL evaluate each of its Resident needs once per settle step.
2. WHEN a need is unmet and the Residential_Zone has no active Complaint of that type, THE Engine SHALL create one Complaint holding the Complaint type, the Residential_Zone id, and the creation timestamp.
3. THE Config SHALL define the Complaint types no power, no water, no sewage, no garbage service, no fire coverage, no police coverage, no health coverage, no education coverage, no park nearby, high traffic, and pollution, and each type SHALL map to one fixing building category and one icon.
4. WHEN a Complaint is active, THE Game SHALL render one Opinion_Bubble above the Residential_Zone showing the icon for the Complaint type.
5. WHEN the Player taps an Opinion_Bubble, THE Game SHALL display a message that names the unmet need and the building category that fixes it.
6. WHEN the Player taps an Opinion_Bubble, THE Game SHALL highlight the Build_Menu category that fixes the need.
7. WHEN the cause of a Complaint is resolved, THE Engine SHALL remove that Complaint and its Opinion_Bubble at the next settle step.
8. WHILE a complete Residential_Zone that is not abandoned has zero active Complaints, THE Engine SHALL apply the happy-resident tax bonus multiplier defined in the Config to that zone's Simoleon taxes.
9. IF a Residential_Zone has more active Complaints than the per-zone Opinion_Bubble cap defined in the Config, THEN THE Game SHALL render only the cap's number of Opinion_Bubbles, ordered by oldest Complaint timestamp first, and THE Engine SHALL keep all Complaints active and recorded.
10. IF a Residential_Zone is abandoned, THEN THE Game SHALL render no Opinion_Bubble above it, and THE Engine SHALL retain its active Complaints.

### Requirement 9: Abandonment

**User Story:** As a Player, I want neglected residences to be abandoned, so that ignoring the city has consequences.

#### Acceptance Criteria

1. IF a complete Residential_Zone has had at least one Complaint continuously unresolved for longer than the grace period defined in the Config, THEN THE Engine SHALL mark the Residential_Zone as abandoned at the next settle step.
2. WHILE a Residential_Zone is abandoned, THE Engine SHALL hold its Resident count at 0 and its Simoleon tax output at 0.
3. WHEN every Complaint of an abandoned Residential_Zone has been resolved, THE Engine SHALL restore the zone to active at the next settle step, clear its abandoned mark, and restore its Resident count to the Resident capacity of its current tier.
4. WHEN the Player taps an abandoned Residential_Zone, THE Game SHALL display each active Complaint type of the zone and, for each type, the building category that resolves it.
5. WHILE a Residential_Zone is abandoned, THE Game SHALL render it with a visual state that differs from the active state in the 3D scene.
6. IF the Game loads after the Game was closed while a Residential_Zone had an unresolved Complaint, THEN THE Engine SHALL count at most the offline limit defined in the Config toward the grace period of that zone, so that a zone is abandoned on load only if the grace period is exceeded within that capped time.
7. THE Engine SHALL exclude the Residents of abandoned Residential_Zones from the Population total.
8. WHEN a Residential_Zone becomes abandoned or is restored to active, THE Engine SHALL recompute the Population total at the same settle step.

### Requirement 10: Traffic

**User Story:** As a Player, I want traffic to respond to my road layout and population, so that road planning matters.

#### Acceptance Criteria

1. WHEN the Engine settles the City, THE Engine SHALL compute for each Road_Segment a Traffic load as a non-negative number, from the Population and the Commercial_Building activity of the buildings connected to that Road_Segment, using the per-Resident and per-Commercial_Building load factors defined in the Config.
2. THE Config SHALL define a Traffic capacity for each Road_Segment type, where the capacity of avenue is greater than that of street, the capacity of street is greater than that of dirt, and the capacity of highway is greater than or equal to that of avenue.
3. WHEN the Traffic load on a Road_Segment is greater than its capacity, THE Engine SHALL mark the Road_Segment as congested.
4. WHEN the Traffic load on a Road_Segment is less than or equal to its capacity, THE Engine SHALL mark the Road_Segment as not congested.
5. WHILE a Road_Segment is congested, THE Engine SHALL create a high-traffic Complaint for each complete Residential_Zone whose footprint is edge-adjacent to that Road_Segment, if the zone has no active high-traffic Complaint.
6. WHEN a Road_Segment stops being congested, THE Engine SHALL clear the high-traffic Complaints that it caused at the next settle step, unless another adjacent Road_Segment remains congested.
7. WHEN the Player upgrades a congested Road_Segment to a road type with a higher capacity, THE Engine SHALL recompute the Traffic load and the congestion state of that Road_Segment at the next settle step.
8. THE Game SHALL display Traffic as moving vehicles on Road_Segments, and SHALL render congested Road_Segments in a color that differs from the color of non-congested Road_Segments of the same type.
9. WHEN the Player toggles the Traffic overlay from the HUD, THE Game SHALL show or hide the Traffic overlay within 200 milliseconds, and the Traffic overlay SHALL show the congested state of each Road_Segment.
10. IF the City has no Road_Segments, THEN THE Engine SHALL compute no Traffic load, SHALL mark no Road_Segment as congested, and SHALL create no high-traffic Complaint.
11. FOR ALL Road_Segments, THE Engine SHALL produce a Traffic load greater than or equal to zero and a congestion state that is a pure function of the Traffic load and the capacity.

### Requirement 11: Road Drawing, Upgrading and Bulldozing

**User Story:** As a Player, I want to draw, upgrade and remove roads by dragging, so that building layouts are quick and flexible.

#### Acceptance Criteria

1. WHILE the Player drags the Road_Tool from a start tile to an end tile, THE Game SHALL preview a continuous path of Road_Segments between the two tiles and display the total Simoleon cost of the path, updated within 100 ms of each pointer move onto a new tile.
2. WHEN the Player releases the drag and the Simoleon balance is at least the total cost of the path, THE Engine SHALL place all Road_Segments in the path in a single action, deduct the total cost, and write one Ledger entry for the deduction.
3. IF the Simoleon balance is below the total cost of a drawn path, THEN THE Engine SHALL reject the action with the error code `unaffordable`, place no Road_Segments, leave the balance unchanged, and THE Game SHALL show an error indicating the missing Simoleon amount.
4. IF any tile of a drawn path is occupied by a non-road building, THEN THE Engine SHALL reject the placement with the error code `occupied`, place no Road_Segments, and leave the balance unchanged.
5. IF any tile of a drawn path lies on a locked Plot, THEN THE Engine SHALL reject the placement with the error code `locked`, place no Road_Segments, and leave the balance unchanged.
6. IF a drawn path contains occupied or locked tiles, THEN THE Game SHALL mark each blocked tile in the preview with a color distinct from the valid-path color before the Player releases the drag.
7. WHEN the Player selects an existing Road_Segment with the upgrade tool, the Road_Segment's type is below highway, the City level is at least the unlock level of the next road type, and the Simoleon balance is at least the upgrade cost defined in the Config, THE Engine SHALL replace the Road_Segment with the next road type in the order dirt, street, avenue, highway and deduct the cost.
8. IF the Player selects a highway Road_Segment with the upgrade tool, THEN THE Engine SHALL reject the action with the error code `invalid_state` and leave the Road_Segment and balance unchanged.
9. IF the Player selects a Road_Segment with the upgrade tool and the City level is below the unlock level of the next road type, THEN THE Engine SHALL reject the action with the error code `locked`. IF the level requirement is met and the Simoleon balance is below the upgrade cost, THEN THE Engine SHALL reject the action with the error code `unaffordable`. In both cases THE Engine SHALL leave the Road_Segment and balance unchanged.
10. WHEN the Player drags the bulldoze tool over Road_Segments and releases, THE Engine SHALL remove every Road_Segment under the drag path and add to the Simoleon balance the refund of each segment, equal to the refund fraction defined in the Config multiplied by that segment's cost, rounded down to an integer.
11. WHEN a Road_Segment is removed, THE Engine SHALL recompute building connectivity at the next settle step and set `connected: false` on every building that no longer has a path of Road_Segments to the road network.
12. THE Config SHALL define the road types dirt, street, avenue, and highway, each with a Simoleon cost, a Traffic capacity, an unlock level, and a bulldoze refund fraction between 0 and 1.
13. WHEN the Player selects bulldoze for a non-road building, THE Game SHALL display a confirmation prompt that names the building and the refund amount, and THE Engine SHALL change no state until the Player confirms.
14. WHEN the Player confirms the bulldoze of a non-road building, THE Engine SHALL remove the building and add to the Simoleon balance the refund fraction defined in the Config multiplied by the building's cost, rounded down to an integer.
15. IF the Player cancels the bulldoze confirmation prompt, THEN THE Game SHALL close the prompt and THE Engine SHALL leave the building and the balance unchanged.
16. FOR ALL drawn paths, THE Engine SHALL place Road_Segments that form a single connected sequence from the start tile to the end tile, with every pair of consecutive segments sharing an edge and no tile used twice.

### Requirement 12: Currencies and Special Items

**User Story:** As a Player, I want a soft and a secondary currency plus special items, so that economy choices carry weight.

#### Acceptance Criteria

1. THE Engine SHALL track Simoleons and City_Cash as separate non-negative integer balances in the City, each with a maximum of 999,999,999.
2. WHEN the Player levels up, completes an objective, claims an Achievement tier, or claims an Event reward, THE Engine SHALL add the City_Cash amount defined in the Config for that source to the City_Cash balance.
3. IF an award would raise a balance above 999,999,999, THEN THE Engine SHALL set the balance to 999,999,999 and write a Ledger entry for the amount actually credited.
4. THE Game SHALL provide no real-money purchase path for City_Cash.
5. WHEN the Player spends City_Cash to speed up a timer and holds at least the cost defined in the Config, THE Engine SHALL deduct that cost, finish the timer, and write a Ledger entry.
6. IF the Player's balance of Simoleons or City_Cash is below the cost of an action, THEN THE Engine SHALL reject the action with the error code `unaffordable`, leave all balances and the Inventory unchanged, and write no Ledger entry.
7. THE Config SHALL define the Special_Item types expansion items (shovel, plot marker), keys, and blueprints. For each type, the Config SHALL define its award sources and its maximum held quantity.
8. WHEN an action awards a Special_Item, THE Engine SHALL add the quantity to the Inventory as an integer, and THE Engine SHALL cap the held quantity at the maximum defined in the Config for that type.
9. THE HUD SHALL display Simoleons, City_Cash, level, XP progress as a value out of the XP needed for the next level, and Population. THE HUD SHALL update each value within 1 second after the underlying value changes.
10. WHEN an action changes a currency balance, THE Engine SHALL write one Ledger entry with the signed delta, the resulting balance, the currency, the reason, and the timestamp.
11. WHEN the Game loads a save that has `coins` and no separate Simoleon balance, THE Engine SHALL set Simoleons to the `coins` value, set City_Cash to the starting value defined in the Config, and preserve all other City state.
12. IF a `coins` value in a save is negative, non-integer, or missing, THEN THE Engine SHALL migrate it as Simoleons equal to the Config starting value, and THE Game SHALL tell the Player that the balance was reset.

### Requirement 13: Trade Depot and Global Trade HQ

**User Story:** As a Player, I want to trade goods with other cities, so that I can sell surplus and acquire items I cannot make.

#### Acceptance Criteria

1. WHEN the Player places a Trade_Depot, THE Engine SHALL give it the number of Trade_Listing slots defined in the Config, with a minimum of 1 and a maximum of 10 slots.
2. WHEN the Player creates a Trade_Listing in a free slot with an item, an integer quantity from 1 to the Inventory quantity of that item, and a price within the price band in `MARKET`, THE Engine SHALL move the quantity from the Inventory into the listing and set the listing expiry time to the listing duration defined in the Config.
3. IF the Player creates a Trade_Listing with a price outside the price band in `MARKET`, THEN THE Engine SHALL reject the listing with the error code `invalid_state` and leave the Inventory and the Trade_Depot unchanged.
4. IF the Player creates a Trade_Listing with a quantity greater than the Inventory quantity of the item, or with a quantity below 1, THEN THE Engine SHALL reject the listing with the error code `insufficient_input` and leave the Inventory and the Trade_Depot unchanged.
5. IF the Player creates a Trade_Listing while every slot of the Trade_Depot holds an active listing, THEN THE Engine SHALL reject the listing with the error code `slots_full` and leave the Inventory unchanged.
6. WHILE a Trade_Listing is active, THE Engine SHALL simulate buyer purchases at a rate that decreases as the listing price rises above the reference price in `MARKET_REFERENCE_PRICES`, and THE Engine SHALL simulate no purchases for any listing whose price is above the upper limit of the price band.
7. WHEN a simulated purchase occurs, THE Engine SHALL reduce the listing's unsold quantity by the purchased quantity and hold the Simoleon proceeds, equal to the sale price minus the fee set by `MARKET.sellFeeFraction` and rounded down to an integer, for collection.
8. WHEN the Player collects proceeds, THE Engine SHALL add the held Simoleons to the balance, reset the held proceeds to zero, and write a Ledger entry of kind `market_trade` with the signed delta.
9. WHEN the Player cancels an active Trade_Listing and Storage_Capacity can hold the unsold quantity, THE Engine SHALL return the unsold quantity to the Inventory and free the slot, and the Engine SHALL keep any held proceeds available for collection.
10. IF the Player cancels an active Trade_Listing and Storage_Capacity cannot hold the unsold quantity, THEN THE Engine SHALL reject the cancellation with the error code `storage_full` and keep the listing active.
11. WHEN a Trade_Listing passes its expiry time and Storage_Capacity can hold the unsold quantity, THE Engine SHALL return the unsold quantity to the Inventory at the next settle step and free the slot.
12. IF a Trade_Listing passes its expiry time and Storage_Capacity cannot hold the unsold quantity, THEN THE Engine SHALL move the unsold quantity into a return queue at the next settle step, and WHEN the Player has freed enough Storage_Capacity and collects the return queue, THE Engine SHALL move the quantity to the Inventory.
13. WHEN the Player places a Global_Trade_HQ, THE Engine SHALL generate a list of offers of Special_Items and Materials, with a number of offers, a Simoleon price per offer, and a refresh interval in minutes as defined in the Config.
14. WHEN the Global_Trade_HQ refresh interval elapses, THE Engine SHALL replace the offer list with a new list, with the replacement applied once per elapsed interval during settle.
15. WHEN the Player buys an offer in the Global_Trade_HQ, holds at least the offer price in Simoleons, and Storage_Capacity can hold the item, THE Engine SHALL deduct the price, add the item to the Inventory, mark the offer as sold, and write a Ledger entry with the signed delta.
16. IF the Player buys an offer while holding fewer Simoleons than its price, THEN THE Engine SHALL reject the purchase with the error code `unaffordable` and leave balances and the Inventory unchanged.
17. IF Storage_Capacity cannot hold the item of an offer the Player buys, THEN THE Engine SHALL reject the purchase with the error code `storage_full` and leave balances and the Inventory unchanged.
18. IF the Player buys an offer that is already sold or no longer in the current offer list, THEN THE Engine SHALL reject the purchase with the error code `already_settled` and leave balances and the Inventory unchanged.
19. FOR ALL trade operations, THE Engine SHALL conserve item quantity, so that the sum of items in listings, in the return queue, in the Inventory, and sold, after the operation, equals the sum before the operation, and every Simoleon change SHALL match a Ledger entry.

### Requirement 14: Progression, Levels and Unlocks

**User Story:** As a Player, I want leveling to unlock new buildings and features, so that I have a steady sequence of goals.

#### Acceptance Criteria

1. WHEN the Player's XP reaches or exceeds the value returned by `xpNeededForLevel` for the next level, THE Engine SHALL raise the City level by 1, deduct no XP beyond the threshold, carry any surplus XP toward the following level, and grant the level reward defined in the Config exactly once per level gained.
2. WHEN a single XP award crosses the thresholds of more than one level, THE Engine SHALL raise the City level once per crossed threshold in ascending order and grant each level's reward.
3. WHILE the City level equals the maximum level defined in the Config, THE Engine SHALL continue to record XP awards and SHALL NOT raise the City level.
4. THE Config SHALL define an unlock level for every building, Factory_Recipe, Item_Recipe, Plot, and road type, and a Population threshold for every Specialization, each as an integer of at least 1 for levels and at least 0 for Population.
5. THE Config SHALL define XP awards, as non-negative integers, for building completion, job collection, and objective claims.
6. WHEN the City level rises, THE Game SHALL display an unlock notice within 1 second that lists the name of every building, recipe, Plot, and Specialization whose unlock level equals a newly reached level.
7. IF the Player attempts an action that requires a City level higher than the current City level, THEN THE Engine SHALL reject the action with the error code `locked`, leave all balances, Inventory, and buildings unchanged, and THE Game SHALL show the required level to the Player.
8. WHEN a new day starts in the Player's local time, THE Engine SHALL provide the number of daily objectives defined in the Config, each with a target count and a reward.
9. WHEN the Player rerolls a daily objective and has not reached the daily reroll limit defined in the Config, THE Engine SHALL replace that objective with a different objective and reset its progress to zero.
10. IF the Player rerolls a daily objective after reaching the daily reroll limit defined in the Config, THEN THE Engine SHALL reject the reroll with the error code `invalid_state` and leave the objective unchanged.
11. THE Config SHALL define at least one daily objective type for each of these actions: delivering Materials, crafting items, completing Trade_Listing sales, and unlocking Plots.
12. WHEN the Player claims a completed objective, THE Engine SHALL grant its reward and its XP award and mark it claimed, and IF the Player claims the same objective again, THEN THE Engine SHALL reject the claim with the error code `already_settled` and leave balances unchanged.

### Requirement 15: Achievements

**User Story:** As a Player, I want achievements with tiers and rewards, so that I have long-term goals.

#### Acceptance Criteria

1. THE Config SHALL define each Achievement with a name, a metric, between 1 and 5 tier thresholds in strictly increasing integer order, and a reward per tier consisting of Simoleons, City_Cash, XP, or Special_Items, each as a non-negative integer.
2. THE Config SHALL define Achievements for Population, buildings placed, items crafted, trades completed, roads built, and Plots unlocked.
3. WHEN the Player completes an action that counts toward an Achievement metric, THE Engine SHALL increase that metric by the amount the Config defines for the action, and THE Engine SHALL never decrease a metric.
4. WHEN a metric reaches or exceeds a tier threshold, THE Engine SHALL mark that tier as ready to claim in the same action or settle step. If one update crosses several thresholds, THE Engine SHALL mark every crossed tier as ready to claim.
5. WHEN the Player claims a tier that is ready to claim, THE Engine SHALL add the tier reward to the City balances or Inventory, write a Ledger entry for each currency reward, and mark the tier as claimed.
6. IF the Player claims a tier that is already claimed, THEN THE Engine SHALL reject the claim with the error code `already_settled` and leave balances, Inventory, and Ledger unchanged.
7. IF the Player claims a tier whose threshold the metric has not reached, THEN THE Engine SHALL reject the claim with the error code `invalid_state` and leave balances, Inventory, and Ledger unchanged.
8. IF a tier reward includes Special_Items and Storage_Capacity cannot hold them, THEN THE Engine SHALL reject the claim with the error code `storage_full`, leave the tier ready to claim, and leave balances, Inventory, and Ledger unchanged.
9. WHEN the Player opens the Achievements panel, THE Game SHALL list every Achievement with its current metric value, the next unreached tier threshold, and the state of each tier (locked, ready to claim, or claimed).
10. THE Save_Store SHALL persist every Achievement metric value and tier state, so that a save and reload yields the same values and states.

### Requirement 16: Events

**User Story:** As a Player, I want limited-time events with tasks and rewards, so that the game has recurring variety.

#### Acceptance Criteria

1. THE Config SHALL define each Event template with a duration in hours (1 to 336), a task list of 1 to 10 tasks, a target count per task (integer 1 to 100,000), and rewards in Simoleons, City_Cash, or Special_Items.
2. WHEN an Event window opens, THE Engine SHALL start one Event instance in the City with progress at zero for every task, and SHALL allow at most one active Event instance at a time.
3. WHILE an Event is active, THE Engine SHALL add 1 to a task's progress for each Player action that matches that task, up to the task's target count, and SHALL ignore actions that occurred before the Event window opened.
4. WHEN all tasks of an Event reach their target counts before the Event window closes, THE Engine SHALL mark the Event reward as claimable.
5. WHEN the Player claims a claimable Event reward, THE Engine SHALL grant the reward, write a Ledger entry for each currency change, and mark the reward as claimed.
6. IF the Player claims an Event reward that is already claimed or not claimable, THEN THE Engine SHALL reject the claim with the error code `already_settled` or `invalid_state` respectively, and SHALL leave balances and Inventory unchanged.
7. IF the Inventory lacks Storage_Capacity for a Special_Item in an Event reward, THEN THE Engine SHALL reject the claim with the error code `storage_full` and keep the reward claimable.
8. WHEN an Event window closes, THE Engine SHALL mark tasks that have not reached their target as expired, SHALL discard that unfinished progress, and SHALL keep rewards already claimable available for claiming until the next Event starts.
9. WHEN the next Event starts, THE Engine SHALL forfeit any reward that is still unclaimed from the previous Event.
10. WHILE an Event is active, THE Game SHALL display in a panel the Event name, the time left (updated every 1 second), each task's progress as current and target counts, and the reward.
11. WHILE no Event is active, THE Game SHALL display in the Event panel the start time of the next Event.
12. THE Engine SHALL derive Event windows from the real-time clock in UTC, so that two Players with the same Event template and timestamp see the same Event instance and window.

### Requirement 17: Persistence and Save Migration

**User Story:** As a Player, I want my city to save reliably across sessions and versions, so that I never lose progress.

#### Acceptance Criteria

1. WHEN the City changes, THE Save_Store SHALL write the City to localStorage under the account key within 2 seconds of the change.
2. IF a localStorage write fails (for example, the quota is exceeded), THEN THE Save_Store SHALL keep the in-memory City unchanged, retry the write once within 5 seconds, and, if the retry fails, THE Game SHALL show the Player a message that the save failed.
3. WHEN the Game loads a save whose schema version is lower than the current schema version, THE Save_Store SHALL migrate it to the current schema version and preserve every building, every Inventory quantity, the City level, and the XP value.
4. IF a save has a schema version higher than the current schema version, THEN THE Save_Store SHALL leave the stored save unchanged, SHALL NOT load it, and THE Game SHALL show the Player a message that the save comes from a newer version.
5. IF a save fails to parse or fails validation against its schema version, THEN THE Save_Store SHALL copy the original data to a backup key, start a new City, and THE Game SHALL show the Player a message that the save was corrupt and backed up.
6. IF a migration throws an error, THEN THE Save_Store SHALL leave the original save unchanged under the account key, SHALL NOT load a partially migrated City, and THE Game SHALL show the Player a message that the migration failed.
7. THE Save_Store SHALL include an integer schema version number in every saved City.
8. THE Save_Store SHALL serialize every state added by this spec: unlocked Plots, Building_Plans, production and craft jobs, Complaints, Trade_Listings, Achievements, and Event progress.
9. FOR ALL valid City objects, serializing, then deserializing, then serializing SHALL produce output equal to the first serialization (round-trip property).
10. WHEN the Demo_Account is loaded, THE Save_Store SHALL provide a City that contains at least one example of each of the following: an unlocked and a locked Plot, a Building_Plan in progress, a Raw_Factory job, a Commercial_Building job, an active Complaint, an abandoned Residential_Zone, an active Trade_Listing, a claimable Achievement tier, and an active Event.
11. WHEN the Game loads after offline time, THE Engine SHALL settle the elapsed time exactly once, using the idempotency keys of the existing Engine, and a second load at the same timestamp SHALL leave the City unchanged.

### Requirement 18: Engine Determinism and Testability

**User Story:** As a developer, I want the simulation to be deterministic and tested, so that balance changes do not cause regressions.

#### Acceptance Criteria

1. THE Engine SHALL expose every action added by this spec as a pure function that takes a City, a request, and a timestamp in milliseconds, and returns an `ActionResult` without reading the system clock, generating random values, or mutating its input City.
2. FOR ALL City states and timestamps t, `settle(settle(city, t), t)` SHALL produce a City equal to `settle(city, t)`, where equality compares every persisted field of the City.
3. FOR ALL City states and timestamps t1 < t2 < t3, settling to t3 directly SHALL produce a City equal to settling to t2 and then to t3, where equality compares every persisted field of the City.
4. THE Engine SHALL read every balance number (costs, durations, capacities, rates, fractions, thresholds, and limits) from the Config and contain no literal balance values in action or settle logic.
5. THE test suite SHALL include at least one unit test and at least one property-based test of at least 100 generated cases for each new Engine action and for `settle`, and SHALL run through `vitest run`.
6. IF an action request carries an idempotency key that the City has already recorded, THEN THE Engine SHALL return the previously stored `ActionResult` and leave the City unchanged, without applying the action again.
7. IF an action is rejected, THEN THE Engine SHALL return an `ActionResult` carrying one error code and leave every City field, including balances, Inventory, and the Ledger, unchanged.
8. WHEN the Engine is called twice with an equal City, an equal request, and an equal timestamp, THE Engine SHALL return equal `ActionResult` values.
9. IF `vitest run` reports a failing test, THEN THE test suite SHALL exit with a non-zero exit code.

### Requirement 19: User Interface for New Mechanics

**User Story:** As a Player, I want clear panels and tools for the new mechanics, so that I can use them without guessing.

#### Acceptance Criteria

1. THE Build_Menu SHALL group buildings into exactly seven categories: Residential, Roads, Factories, Commercial, Services, Specializations, and Storage, and SHALL list each building under exactly one category.
2. WHEN the Player opens the Build_Menu, THE Game SHALL display each building with its Simoleon cost and, for a building the Player cannot yet place, its lock state and the level or Population threshold from the Config that unlocks it.
3. WHEN the Player activates the control for the Inventory, Trade_Depot, Global_Trade_HQ, Achievements, or Events panel, THE Game SHALL open that panel within 300 ms and SHALL close any other open panel of those five.
4. IF the Player activates the control for the Trade_Depot or Global_Trade_HQ panel and the City has no placed building of that type, THEN THE Game SHALL keep the panel closed and show a message that names the building the Player must place first.
5. WHEN the Player selects a building, THE Game SHALL open an info panel within 300 ms that shows the building name, its state (under construction, complete, abandoned, or `connected: false`), its active jobs or Building_Plan stages with the Materials required and delivered, and the actions available in that state.
6. WHILE a timer is active on a selected building, THE Game SHALL show the time left, updated at least once per second, and a City_Cash speed-up button that displays the City_Cash cost from the Config.
7. IF the Player's City_Cash balance is below the speed-up cost, THEN THE Game SHALL show the speed-up button as disabled with the cost displayed, and SHALL leave all balances and timers unchanged.
8. WHEN the Player activates an enabled speed-up button, THE Game SHALL submit the speed-up action to the Engine and SHALL update the displayed City_Cash balance and timer within 300 ms of the Engine returning its `ActionResult`.
9. IF the Engine returns an error code for a Player action, THEN THE Game SHALL show a message within 300 ms that names the failure reason and the missing requirement, and SHALL leave the displayed City state unchanged.
10. THE Game SHALL render in the 3D scene each of the following with original models: every building type defined in the Config, locked Plots, Opinion_Bubbles, the abandoned state of a Residential_Zone, and Traffic vehicles.
11. WHEN the Game window width is under 768 pixels, THE Game SHALL render all panels within the window width with no horizontal scrollbar, and SHALL render every interactive control with a touch target of at least 44 by 44 CSS pixels.
12. THE Game SHALL use original names, icons, and models, and SHALL contain no EA trademarks, logos, or assets.
