# Requirements Document

## Introduction

A parity audit of the Game against SimCity BuildIt concluded that the Game is not yet at parity. The earlier specs (`simcity-buildit-parity`, `buildit-parity-completion`, `buildit-parity-gap-closure`, `mayors-network-online`) delivered the structure of many systems, but several of them are simplified stand-ins. Examples are auto-generated train passengers, a separate Future District with Neo Credits, three invented Vu disasters, five fixed weekly assignments, a fixed 30-day Mayor's Pass season, and five regions with custom names and goods. Most numeric values are invented.

This feature replaces the simplified mechanics with the real gameplay loops, and then recreates the visuals. It does not add new panels on top of the simplified systems. Where a system from an earlier spec is simplified, that system is rewritten or removed, and the change is recorded.

Decisions that apply to every requirement:
- This spec supersedes the earlier specs where they conflict. Shipped behavior and tests that conflict are updated, and each change is recorded in the Change_Log.
- The existing 186 database tests, the vitest suite and the Playwright suite keep passing, except for tests that assert a superseded behavior. Those tests are rewritten, not deleted without a replacement.
- Passing tests do not prove parity. Every numeric value and every catalogue entry needs a source record in the Parity_Sources_Doc.
- Purchases stay simulated in City Cash. No real-money payment is added. Simulated purchases are an intentional constraint.
- All models, textures, icons, names of Game-original assets and audio are original. No EA asset is copied or traced.
- New CityState fields are optional, and saves made before this feature load through a migration.
- The reference date for event content is 27 November 2026. The Festival of Lights update of 24 November 2026 is the seasonal reference.
- Delivery order is: source audit, mechanics (Requirements 2 to 16), then visual recreation (Requirements 17 to 25). A mechanic is complete only after its Sourced_Value records exist.

## Glossary

- **Game**: The Next.js, React Three Fiber, PostgreSQL and vitest application in this repository.
- **CityState**: The serialized state of one city, defined in `lib/game/types.ts`.
- **Action_Function**: A pure function `(city, ...args, now, idempotencyKey?) => ActionResult` that implements one state-changing operation.
- **Action_Contract**: An Action_Function with an idempotency guard, a zod schema and a dispatch case in `lib/server/cityActions.ts`, plus a test file.
- **Test_Gate**: The run of `pnpm vitest run` and `pnpm tsc --noEmit`, both exiting with code 0.
- **Parity_Sources_Doc**: The file `docs/parity-sources.md`.
- **Change_Log**: The file `docs/parity-changes.md`.
- **Sourced_Value**: A numeric value or catalogue entry whose Parity_Sources_Doc row has status `sourced`, a source URL or document name, and the date it was retrieved.
- **Unsourced_Value**: A value whose Parity_Sources_Doc row has status `unsourced` and a reason that no source was found.
- **Source_Audit_Report**: The file `docs/parity-audit.md`, which lists each audit area A to M with its before state, after state and open items.
- **Train_Shop**: The Game screen where a player buys trains and train cars.
- **Train_Car**: One of the 11 car types that a Train can carry, each either a passenger car or a cargo car.
- **Train_Config**: An ordered list of Train_Cars attached to one Train.
- **Dispatch**: The player action that sends a Train with a Train_Config on a delivery trip.
- **Delivery_Task**: A request for passengers or cargo with requirements, a delivery slot and a reward.
- **Delivery_Slot**: A position in the Delivery_Task list that holds one Delivery_Task and refills after completion or expiry.
- **Mass_Transit_Rank**: The player rank that increases with completed deliveries and unlocks Delivery_Tasks and cars.
- **Rail_Token**: The currency earned from Delivery_Tasks and spent in the Train_Shop.
- **Train_Pass**: The progression track of rewards earned by completing Delivery_Tasks.
- **OMEGA_Building**: A main-city residential building in the OMEGA line, upgraded through OMEGA levels.
- **OMEGA_Lab**: The production building that makes OMEGA components.
- **OMEGA_Research_Center**: The building that produces research items consumed by OMEGA upgrades.
- **NeoMall**: The commercial building that sells goods for NeoSimoleons.
- **NeoSimoleons**: The currency earned in the NeoMall and collected from the NeoBank.
- **ControlNet**: The coverage network of OMEGA control buildings that powers OMEGA services and drones.
- **NeoBank**: The OMEGA building that accrues NeoSimoleons for collection.
- **NeoStorage**: The OMEGA storage extension that raises storage capacity.
- **Emergency_Drone**: A drone that responds to fire, crime and health events within ControlNet coverage.
- **Sky_Bridge**: A link between two qualifying upgraded OMEGA_Buildings.
- **Dr_Vu_Tower**: The building through which a player launches disasters on the player's own city.
- **Vu_Disaster**: An entry in the Disaster_Catalogue.
- **Disaster_Catalogue**: The list of Vu_Disasters, each with item requirements, radius, cooldown, rewards and recovery loop.
- **Recovery_Loop**: The set of actions a player performs after a Vu_Disaster to restore affected buildings and collect rewards.
- **Vu_Points**: Points earned from Vu_Disasters and spent on Dr_Vu_Tower upgrades.
- **Contest_Assignment**: A weekly task that a player selects, tracks and completes during the Contest of Mayors.
- **Assignment_Choice**: One of the options a player picks from for a Contest_Assignment slot.
- **Reroll**: The action that replaces a Contest_Assignment with a new one.
- **League**: A Contest of Mayors ranking tier.
- **Contest_Week**: The weekly window of the Contest of Mayors.
- **Pass_Season**: One Mayor's Pass season defined by the Season_Calendar.
- **Season_Calendar**: The ordered list of Pass_Seasons with official start and end dates.
- **Pass_Track**: One of the Mayor's Pass tracks (free, Premium, Premium+).
- **Pass_Tier**: One reward step on a Pass_Track.
- **Premium_Plus_Boost**: The temporary storage boost granted by the Premium+ track.
- **Festival_Season**: The Festival of Lights season, with its start and end dates.
- **Festival_Token**: The seasonal currency earned during the Festival_Season.
- **Serenity_Shore**: The upgradeable Festival of Lights shoreline building.
- **Small_Canal**: The upgradeable Festival of Lights canal building.
- **VIP_Club**: The Mayor's VIP Club loyalty system.
- **Eligible_Purchase**: A simulated Webstore purchase that the Parity_Sources_Doc marks as earning VIP points.
- **VIP_Month**: A calendar month in UTC during which VIP points accumulate and then reset.
- **Meteorology_Center**: The building that unlocks time-of-day control.
- **Time_Setting**: The persisted time-of-day value for one city or one region.
- **Region**: A founding region of the Game.
- **Official_Regions**: Green Valley, Cactus Canyon, Limestone Cliffs, Frosty Fjords and Sunny Isles.
- **Regional_Good**: A good that only an Official_Region produces or sells.
- **Hot_Spot**: A building of the hot spots specialization with a native region and upgrade levels.
- **Architect_Shop**: The shop with rotating offers for the Game's building plans.
- **Port**: The Port building and its shipment system.
- **Omitted_System**: One of the Airport, cargo planes, city destinations, Epic Projects and Maxis Manor.
- **Visual_Catalogue**: The set of R3F models, materials, effects and UI assets in `components/`.
- **Original_Asset**: A model, texture, icon or sound created for the Game and not copied or traced from an EA asset.
- **Asset_Ledger**: The file `docs/asset-ledger.md`, listing each Visual_Catalogue asset with its author and an originality statement.
- **Reference_Angle**: A named camera pose, defined by position, target and field of view, used for a full-city comparison.
- **City_Fixture**: A seeded CityState that contains buildings of every category and is rendered for screenshot tests.
- **Visual_Baseline**: A committed Playwright baseline screenshot.
- **KNOWN_FALLBACKS**: The list in `components/building-models.test.ts` of building ids that use the `GenericBox` fallback.

## Requirements

### Requirement 1: Source audit and value traceability

**User Story:** As a maintainer, I want every numeric value and catalogue entry traced to a source, so that parity is proven by data and not by passing tests.

#### Acceptance Criteria

1. THE Game SHALL provide a Source_Audit_Report containing exactly 13 sections, one for each audit area A to M, where each section heading names its area letter and each area with no findings states that it has no findings.
2. WHEN a constant is introduced or changed by this feature, THE Parity_Sources_Doc SHALL contain exactly one row for that constant with these five non-empty fields: constant name, value, status (`sourced` or `unsourced`), source, and retrieval date in YYYY-MM-DD format.
3. WHEN a value has a published official or community-wiki source, THE Parity_Sources_Doc SHALL record the row with status `sourced` and a source URL that begins with `http://` or `https://`.
4. IF no published source is found for a value, THEN THE Parity_Sources_Doc SHALL record the row with status `unsourced`, a reason that no source was found, and a placeholder rationale, each non-empty.
5. THE Parity_Sources_Doc SHALL contain a row for each value that the audit lists as invented: train passenger generation, train capacity and train cost, Vu radii, points, cooldowns and costs, Pass thresholds and season length, the Contest assignment count and weekly cap, Hot Spot costs and bonus growth, the Architect_Shop slot count and rotation, the VIP point rate, and Port shipment values.
6. THE Game SHALL provide a test that reads `lib/game/tuning.ts` and `lib/game/config.ts` and fails WHEN an exported numeric constant has no row in the Parity_Sources_Doc, with the failure output naming each constant that has no row.
7. THE Game SHALL provide a test that fails WHEN a Parity_Sources_Doc row with status `sourced` has an empty source, an empty retrieval date, or a retrieval date not in YYYY-MM-DD format, with the failure output naming each offending row.
8. WHEN this feature supersedes a shipped behavior or its test, THE Change_Log SHALL contain one entry that states the old behavior, the new behavior and the affected test file names, each non-empty.
9. THE Source_Audit_Report SHALL list every row of the Parity_Sources_Doc with status `unsourced` at the end of the feature, grouped by audit area, and each area with no such rows SHALL state "none".
10. THE Game SHALL provide a test that fails WHEN a Parity_Sources_Doc row with status `unsourced` has an empty reason or an empty placeholder rationale, with the failure output naming each offending row.

### Requirement 2: Regions and region sourcing

**User Story:** As a player, I want the five official regions with their own buildings, resources and goods, so that regional play matches the original game.

#### Acceptance Criteria

1. THE Game SHALL define exactly five Official_Regions, each with a unique id, a display name, a theme and an ordering index, in this order: Green Valley (1), Cactus Canyon (2), Limestone Cliffs (3), Frosty Fjords (4) and Sunny Isles (5).
2. THE Game SHALL gate the Official_Regions in the order listed in criterion 1, with Capital level 25 for the first gate and total population of 15,000, 250,000, 1,000,000 and 10,000,000 for the remaining four gates, where a gate is met only when the player's value is greater than or equal to the threshold.
3. WHEN a Region is defined, THE Game SHALL define at least one regional building, at least one resource and at least one Regional_Good for that Region, each traceable to a Sourced_Value in the Parity_Sources_Doc.
4. WHEN an existing city belonging to a previous custom region is loaded and the region has a mapped Official_Region, THE Game SHALL migrate the city to the mapped Official_Region exactly once, preserve the city's other data unchanged, and record one Change_Log entry containing the previous region id and the mapped Official_Region id.
5. IF a previous custom region has no mapped Official_Region, THEN THE Game SHALL keep the region resolvable by its previous id as a retired region, exclude the region from the founding ladder, and leave the city's data unchanged.
6. IF a Region definition lacks a source for any of its buildings, resources or Regional_Goods, THEN THE Game SHALL reject the definition, keep the previously valid definitions in effect, and report an error that names the Region and the unsourced item.
7. THE Parity_Sources_Doc SHALL record the Capital level 25 gate and the five population gates as Sourced_Values, each with a source URL, replacing the rows that mark them as placeholders.
8. THE Parity_Sources_Doc SHALL contain no statement that the matching thresholds are unsourced placeholders.
9. WHEN a Region's Regional_Good is purchased or produced, THE Game SHALL debit and credit the Region's currency through the existing regional currency functions, in a single operation that applies both changes or neither.
10. IF the Region's currency balance is lower than the cost of a Regional_Good purchase, THEN THE Game SHALL reject the purchase, leave the currency balance and Regional_Good quantity unchanged, and return an error indicating insufficient currency.

### Requirement 3: Train Shop and Train_Cars

**User Story:** As a player, I want to buy trains and 11 types of train cars in a Train Shop, so that I choose the configuration that I dispatch.

#### Acceptance Criteria

1. WHEN a player opens the Train_Shop screen, THE Game SHALL list each purchasable Train and each of the 11 Train_Cars, and SHALL show for each entry its price, its currency and its unlock condition.
2. THE Game SHALL define exactly 11 Train_Cars, each with a type of either passenger or cargo, a capacity that is an integer from 1 to 9,999, and a price that is an integer from 1 to 999,999,999.
3. WHEN a player purchases a Train or a Train_Car and the player's balance of the item's currency is greater than or equal to the price, THE Game SHALL debit exactly the price from that balance and add exactly one of the item to the player's train inventory within 1 second.
4. IF a player requests a purchase and the player's balance of the item's currency is less than the price, THEN THE Game SHALL reject the purchase, show an error indicating insufficient currency, and leave the currency balance and the train inventory unchanged.
5. IF a player requests a purchase of an item whose unlock condition is not met, THEN THE Game SHALL reject the purchase, show an error indicating the unmet unlock condition, and leave the currency balance and the train inventory unchanged.
6. WHEN a player assembles a Train_Config, THE Game SHALL accept the configuration only if it satisfies every sourced rule for passenger and cargo cars, including the maximum number of cars per Train, and SHALL accept it within 1 second.
7. IF a Train_Config violates a sourced rule, THEN THE Game SHALL reject the configuration, return an error that names the violated rule, and leave the player's existing Train_Config and train inventory unchanged.
8. WHEN a purchase request is repeated with an idempotency key that the Game already processed for that player, THE Game SHALL return the result of the first request and SHALL NOT debit currency or add inventory a second time.
9. THE Game SHALL NOT generate passengers automatically from population, and SHALL NOT accumulate Rail Currency automatically.
10. WHEN the migration runs on a city with existing trains, THE Game SHALL convert each existing train to a Train with a default Train_Config, SHALL refund as a Rail_Token amount the Rail Currency that the removed upgrades consumed, and SHALL record each refund in the Change_Log with the city, the train and the refunded amount.
11. IF the migration fails for a city, THEN THE Game SHALL roll back all train conversions and refunds for that city, leave the city's trains and balances as they were before the migration, and record the failure in the Change_Log.

### Requirement 4: Train dispatch and Delivery_Tasks

**User Story:** As a player, I want to dispatch trains to complete delivery tasks, so that trains are a gameplay loop and not a passive income source.

#### Acceptance Criteria

1. THE Game SHALL present between 1 and 6 Delivery_Slots per city, and each occupied Delivery_Slot SHALL hold exactly one Delivery_Task with a list of 1 to 5 requirements, a time limit between 60 and 86,400 seconds, and a reward that is an integer of at least 1.
2. WHEN a player dispatches an available Train whose Train_Config satisfies all requirements of a Delivery_Task, THE Game SHALL mark the Train as away, record the dispatch time, and keep the Train away until the trip duration, an integer number of seconds between 1 and 86,400, has elapsed.
3. IF a Train_Config does not satisfy one or more requirements of a Delivery_Task, THEN THE Game SHALL reject the Dispatch, return the first unmet requirement, and leave the Train, the Delivery_Slot and the player's resources unchanged.
4. WHEN a Train returns from a Dispatch, THE Game SHALL credit the Delivery_Task reward exactly once to the player and mark the Train as available.
5. WHEN a Train returns from a Dispatch, THE Game SHALL replace the completed Delivery_Task in its Delivery_Slot with a newly generated Delivery_Task within 1 second of the return.
6. WHEN a Delivery_Task's time limit elapses before the Delivery_Task is dispatched, THE Game SHALL replace the Delivery_Task in its Delivery_Slot with a newly generated Delivery_Task within 1 second of expiry.
7. IF a Dispatch request names a Delivery_Task that has already expired or been replaced, THEN THE Game SHALL reject the Dispatch, return an error indicating the task is no longer available, and leave the Train unchanged.
8. IF a Dispatch request names a Train that is away, THEN THE Game SHALL reject the Dispatch, return an error indicating the Train is away, and leave the Delivery_Slot unchanged.
9. IF the city has no connected Rail_Line, THEN THE Game SHALL reject the Dispatch, return a no-rail reason, and leave the Train and the Delivery_Slot unchanged.
10. THE Game SHALL generate each Delivery_Task as a pure function of the Delivery_Slot index, the Mass_Transit_Rank and a seed, so that identical inputs always produce identical requirements, time limit and reward.
11. WHEN a Train is dispatched, THE rail renderer SHALL draw the Train with its Train_Cars along the Rail_Line, and WHILE the Train is away, THE rail renderer SHALL not draw the Train.
12. FOR ALL generated Delivery_Tasks, a Train_Config that holds at least the task's required car types and total capacity SHALL satisfy the task's requirements (invariant).

### Requirement 5: Mass Transit ranks, Rail Tokens and Train Pass

**User Story:** As a player, I want rank, tokens and a pass track for trains, so that deliveries lead to progression.

#### Acceptance Criteria

1. WHEN a Delivery_Task is completed, THE Game SHALL add the experience amount listed for that Delivery_Task in the Parity_Sources_Doc to the Mass_Transit_Rank progress, as a non-negative integer, within 1 second.
2. WHEN the Mass_Transit_Rank progress reaches or exceeds a rank threshold listed in the Parity_Sources_Doc, THE Game SHALL raise the rank by one level for each threshold reached, up to the highest rank listed in the Parity_Sources_Doc, and unlock the Delivery_Tasks and Train_Cars of each new rank.
3. WHEN a Delivery_Task is completed, THE Game SHALL credit the Rail_Token amount listed for that Delivery_Task in the Parity_Sources_Doc to the Rail_Token balance, as a non-negative integer.
4. WHEN a player spends Rail_Tokens in the Train_Shop and the balance is at least the item price, THE Game SHALL debit the price from the Rail_Token balance and grant the purchased item in a single atomic operation.
5. IF a player attempts a Train_Shop purchase and the Rail_Token balance is lower than the item price, THEN THE Game SHALL reject the purchase, show an error indicating insufficient Rail_Tokens, and leave the balance and owned items unchanged.
6. IF a Train_Shop purchase fails for any reason after validation, THEN THE Game SHALL leave the Rail_Token balance and owned items unchanged and show an error indicating the purchase failed.
7. WHEN a Delivery_Task is completed, THE Game SHALL add the Train_Pass progress amount listed for that Delivery_Task in the Parity_Sources_Doc to the Train_Pass progress, and WHEN progress reaches or exceeds a Train_Pass tier threshold, THE Game SHALL mark that tier reward as claimable.
8. WHEN a player claims a claimable Train_Pass reward, THE Game SHALL credit the reward exactly once and mark the tier as claimed.
9. IF a player claims a Train_Pass reward that is already claimed or not yet claimable, THEN THE Game SHALL return the unchanged state, credit nothing, and show a message indicating the reward is unavailable.
10. WHILE the train panel is open, THE Game SHALL show the current Mass_Transit_Rank, the Rail_Token balance and the Train_Pass progress, and SHALL update each displayed value within 1 second of a change.
11. THE Parity_Sources_Doc SHALL contain a row for each rank threshold, Delivery_Task experience amount, Rail_Token amount, Train_Pass progress amount and Train_Pass tier reward, each with a numeric value and a source reference.

### Requirement 6: OMEGA residential line in the main city

**User Story:** As a player, I want OMEGA buildings in my main city with their own production loop, so that OMEGA is part of the city and not a separate district.

#### Acceptance Criteria

1. WHEN a player places an OMEGA_Building on an unoccupied, unlocked main-city tile, THE Game SHALL add the building to the main city at level 1 and deduct its placement cost in Simoleons.
2. IF a player places an OMEGA_Building on an occupied or locked tile, or with fewer Simoleons than the placement cost, THEN THE Game SHALL reject the placement, state the reason (tile unavailable or insufficient Simoleons), and leave the city and balances unchanged.
3. THE Game SHALL define, for each OMEGA residential upgrade level, the Simoleon cost, the OMEGA component types and quantities, and the research item types and quantities required, each taken from sourced data, and SHALL list any level without sourced data in the Change_Log.
4. WHEN a player upgrades an OMEGA_Building and holds all required OMEGA components, research items and Simoleons, THE Game SHALL deduct them in full and raise the building's level by exactly 1.
5. THE Game SHALL provide the OMEGA_Lab, which produces OMEGA components in timed production slots, with each slot running one component at a time for the sourced production duration.
6. THE Game SHALL provide the OMEGA_Research_Center, which produces the research items that OMEGA upgrades consume, in timed production slots with the sourced production duration.
7. IF an OMEGA upgrade lacks a required component, research item or Simoleons, THEN THE Game SHALL reject the upgrade, return every missing item with its required and held quantity, and leave the building level and the player's inventory and balance unchanged.
8. THE Game SHALL remove the separate Future District flow, Neo Credits and Neo Exchange, and the two generic OMEGA products, so that none of them is reachable from any player-facing screen or API request.
9. WHEN the migration runs on a city that holds Future District data or Neo Credits, THE Game SHALL convert the data to the OMEGA model and record in the Change_Log each conversion (source item, quantity, result) and each unconvertible item (source item, quantity, reason).
10. IF the migration fails part-way for a city, THEN THE Game SHALL roll back that city to its pre-migration state, record the failure in the Change_Log, and allow the migration to be re-run.
11. WHEN an OMEGA component production completes and the inventory has free storage capacity for it, THE Game SHALL add the component to the city's inventory.
12. IF an OMEGA component or research item production completes and the inventory has no free storage capacity, THEN THE Game SHALL keep the finished item in its production slot, mark the slot as blocked, and add the item to the inventory when capacity becomes available.

### Requirement 7: NeoMall, NeoBank, ControlNet and NeoStorage

**User Story:** As a player, I want the OMEGA commerce, coverage and storage buildings, so that OMEGA has an economy.

#### Acceptance Criteria

1. WHEN a player places the NeoMall in a city, THE Game SHALL add the NeoMall to the city and make it available to sell goods for NeoSimoleons.
2. WHEN the NeoMall sells a good, THE Game SHALL credit the sale price in NeoSimoleons to the NeoBank accrual as one atomic update, in whole units of NeoSimoleons.
3. WHEN a player collects from the NeoBank with a new idempotency key, THE Game SHALL add the full accrued NeoSimoleons to the player's balance, set the accrual to zero, and return the collected amount within 2 seconds.
4. IF the NeoBank accrual is 0 when a player collects, THEN THE Game SHALL reject the request with an error indicating nothing to collect, and leave the player's balance and the accrual unchanged.
5. IF a credit would raise the NeoBank accrual above the sourced NeoBank capacity, THEN THE Game SHALL set the accrual to exactly the capacity, discard the excess, and keep the NeoBank accrual at or below that capacity at all times.
6. WHILE an OMEGA_Building lies within ControlNet coverage, THE Game SHALL apply the OMEGA service effects of ControlNet to the building.
7. IF an OMEGA_Building lies outside ControlNet coverage, THEN THE Game SHALL mark the building as uncovered, withhold the ControlNet effects, and apply the effects again within 1 second of the building entering coverage.
8. WHEN a player builds the NeoStorage, THE Game SHALL raise the city's storage capacity by the sourced amount and show the new capacity in the storage display.
9. IF a player collects from the NeoBank with an idempotency key already used for a successful collection, THEN THE Game SHALL treat the request as a no-op, return the original collected amount, and leave the player's balance and the accrual unchanged.
10. WHEN the player owns at least one OMEGA_Building, THE Game SHALL show the NeoSimoleons balance in the currency bar, as a whole number, within 1 second of the building being placed.

### Requirement 8: Emergency drones and Sky Bridges

**User Story:** As a player, I want drones to serve emergencies and Sky Bridges to link upgraded OMEGA homes, so that OMEGA feels distinct.

#### Acceptance Criteria

1. WHEN a fire, crime or health event starts on a tile within ControlNet coverage and at least one Emergency_Drone is available, THE Game SHALL dispatch one Emergency_Drone to the event within 1 game tick and resolve the event using the response duration and success rule recorded as Sourced_Values.
2. IF a fire, crime or health event starts within ControlNet coverage and no Emergency_Drone is available, THEN THE Game SHALL leave the event to the standard service response and SHALL NOT change the event's duration or outcome.
3. WHEN a player requests a Sky_Bridge between two distinct OMEGA_Buildings that both meet the Sourced_Value qualifying upgrade level and lie within the Sourced_Value maximum span, and the player has at least the Sourced_Value cost, THE Game SHALL create the Sky_Bridge and debit the cost in the same operation.
4. IF either OMEGA_Building is below the Sourced_Value qualifying upgrade level, THEN THE Game SHALL reject the Sky_Bridge request, leave the currency and city unchanged, and return the identity of each building that fails and the required level.
5. IF the distance between the two OMEGA_Buildings exceeds the Sourced_Value maximum span, THEN THE Game SHALL reject the Sky_Bridge request, leave the currency and city unchanged, and return the measured distance and the maximum span.
6. WHEN an OMEGA_Building that anchors a Sky_Bridge is demolished, THE Game SHALL remove the Sky_Bridge in the same operation and refund exactly the Sourced_Value refund amount, which is 0 if the refund rule records none.
7. THE Game SHALL render each Sky_Bridge in the R3F scene as a span between its two anchors, and SHALL render each dispatched Emergency_Drone in the R3F scene from dispatch until the event resolves.
8. IF a Sky_Bridge request names the same OMEGA_Building as both anchors, or names a pair that already has a Sky_Bridge, or the player has less than the Sourced_Value cost, THEN THE Game SHALL reject the request, leave the currency and city unchanged, and return the reason.
9. WHEN a Sky_Bridge request is repeated with the same idempotency key, THE Game SHALL create the Sky_Bridge and debit the cost once.

### Requirement 9: Dr. Vu disaster catalogue and progression

**User Story:** As a player, I want the real Dr. Vu disasters with their item requirements and rewards, so that the tower is a real gameplay loop.

#### Acceptance Criteria

1. THE Game SHALL define the Disaster_Catalogue from sourced data, and SHALL remove `vu_blackout`, `vu_tremor` and `vu_meltdown`.
2. THE Game SHALL define for each Vu_Disaster the required special items (item identifier and integer quantity from 1 to 99 per item), the required tower level (integer from 1 to the maximum Dr_Vu_Tower level), the radius (positive number of tiles), the cooldown (positive whole number of seconds), the rewards (item identifiers with integer quantities, and Vu_Points as a non-negative integer) and the Recovery_Loop.
3. WHEN a player launches a Vu_Disaster at a launch point on the city grid, and the player owns every required special item in the required quantity, and the Dr_Vu_Tower level is at least the required tower level, THE Game SHALL, in one atomic operation, consume the required items, apply the disaster to every building within the radius of the launch point, and start the cooldown for that Vu_Disaster.
4. IF a Vu_Disaster is launched without every required special item in the required quantity, THEN THE Game SHALL reject the launch, return each missing item with its identifier and missing quantity, and leave the player's items, buildings and cooldown unchanged.
5. IF a Vu_Disaster is launched while the Dr_Vu_Tower level is below the required tower level, THEN THE Game SHALL reject the launch, return the required and current tower levels, and leave the player's items, buildings and cooldown unchanged.
6. IF a Vu_Disaster is launched while its cooldown is active, THEN THE Game SHALL reject the launch, return the remaining cooldown in whole seconds (rounded up), and leave the player's items, buildings and cooldown unchanged.
7. WHEN a Vu_Disaster ends, THE Game SHALL credit the Vu_Points and rewards defined for that disaster exactly once.
8. WHEN a player upgrades the Dr_Vu_Tower and holds at least the sourced Vu_Points cost for the next level, THE Game SHALL deduct that cost, raise the tower level by 1, and unlock the Vu_Disasters of the new level.
9. IF a player upgrades the Dr_Vu_Tower with fewer Vu_Points than the sourced cost, or while the tower is at its maximum level, THEN THE Game SHALL reject the upgrade, return the reason (insufficient points with the shortfall, or maximum level reached), and leave the Vu_Points and tower level unchanged.
10. WHEN a Vu_Disaster damages buildings, THE Game SHALL list the Recovery_Loop actions for each damaged building.
11. WHEN a player completes every action of the Recovery_Loop for a damaged building, THE Game SHALL restore that building to its pre-disaster state and credit the recovery reward defined for that disaster.
12. WHEN a launch request carries an idempotency key already used for a successful launch by the same player, THE Game SHALL return the original launch result and SHALL NOT consume items, apply damage, restart the cooldown or credit rewards a second time.
13. THE Parity_Sources_Doc SHALL contain a row for each Vu_Disaster field and each tower upgrade cost, each citing its source, and SHALL replace the placeholder radius, point, cooldown and cost rows so that no placeholder row remains.
14. FOR ALL launched Vu_Disasters, the set of affected buildings SHALL lie within the disaster radius of the launch point (invariant).

### Requirement 10: Contest of Mayors assignments, leagues and rewards

**User Story:** As a player, I want to choose, time and reroll weekly assignments, so that the Contest of Mayors matches the original loop.

#### Acceptance Criteria

1. THE Game SHALL provide an assignment catalogue loaded from the sourced data recorded in the Parity_Sources_Doc, and SHALL contain no assignment from the five fixed assignments or the eight templates that the catalogue replaces.
2. WHEN a Contest_Week starts, THE Game SHALL offer each assignment slot a set of Assignment_Choices, and the player SHALL pick one choice per slot.
3. WHEN a player picks an Assignment_Choice, THE Game SHALL start the assignment timer with the sourced duration, set progress to 0, and update progress after each qualifying player action within 1 second of that action.
4. IF a player picks an Assignment_Choice for a slot that already has a picked choice, or picks a choice that is not in that slot's offered set, THEN THE Game SHALL reject the pick, return an error indicating the reason, and leave the slot state unchanged.
5. IF the assignment timer ends before the target is reached, THEN THE Game SHALL mark the assignment failed, award no Contest points or rewards for it, keep the progress value recorded at timer end, and free its slot according to the sourced rule.
6. WHEN a player uses a Reroll on an assignment slot that is not completed and has a remaining Reroll count of 1 or more, THE Game SHALL replace that slot's assignment with a new Assignment_Choice set that differs from the previous set, and SHALL decrement the remaining Reroll count by exactly 1.
7. IF the remaining Reroll count is 0, THEN THE Game SHALL reject the Reroll, return an error indicating no Rerolls remain together with a remaining count of 0, and leave the current assignment, its timer and the Reroll count unchanged.
8. WHEN an assignment's progress reaches its target before its timer ends, THE Game SHALL mark the assignment completed and credit its Contest points and rewards exactly once, and SHALL NOT credit Contest points beyond the sourced weekly point cap.
9. WHEN a Contest_Week ends, THE Game SHALL rank players within their League by Contest points in descending order, apply promotion and demotion by the sourced rule, and make the weekly League reward claimable for each player once, according to the sourced reward table.
10. THE Game SHALL generate the Assignment_Choices as a pure function of the week index, the League and the slot index, so that identical inputs always produce identical choices.
11. THE Parity_Sources_Doc SHALL record the assignment count, the weekly point cap, the League count, the promotion rule and the reward table, and SHALL replace the placeholder CONTEST rows, leaving 0 placeholder CONTEST rows.
12. WHEN a reward claim request is repeated for a reward that has already been claimed, THE Game SHALL reject the repeat with a response indicating the reward is already claimed, credit 0 additional rewards, and leave the player's balances unchanged.

### Requirement 11: Festival of Lights assignments and rerolls in the weekly generator

**User Story:** As a player, I want the Festival of Lights assignment choices and doubled rerolls during the festival, so that seasonal assignments appear in my weekly list.

#### Acceptance Criteria

1. THE Game SHALL define at least one Festival of Lights assignment definition in the assignment catalogue, each with a unique identifier, a festival flag, and the same required fields as a standard assignment definition.
2. WHILE the Festival_Season is active, THE weekly assignment generator SHALL include at least one Festival of Lights assignment definition in the Assignment_Choices of each slot for every generated Contest_Week.
3. WHILE the Festival_Season is active, THE Game SHALL offer the number of Assignment_Choices per slot that the 24 November 2026 update defines, as recorded in the Parity_Sources_Doc, and that number SHALL be greater than the standard number of Assignment_Choices per slot.
4. WHILE the Festival_Season is active, THE Game SHALL set the number of Rerolls per Contest_Week to exactly 2 times the standard number of Rerolls.
5. WHEN the Festival_Season ends, THE Game SHALL apply the standard number of Assignment_Choices and the standard number of Rerolls starting at the next Contest_Week start, and SHALL exclude Festival of Lights assignment definitions from Assignment_Choices generated for that week.
6. WHEN the Festival_Season ends during a Contest_Week, THE Game SHALL keep each already-picked festival assignment completable, with its progress and reward claim unchanged, until the Contest_Week ends.
7. IF the Festival_Season ends during a Contest_Week, THEN THE Game SHALL set the number of remaining Rerolls for that Contest_Week to the lesser of the remaining Rerolls and the standard number of Rerolls minus the Rerolls already used, with a minimum of 0.
8. THE Game SHALL provide an automated test that fails WHEN any Festival of Lights assignment definition is absent from the Assignment_Choices produced by the weekly generator across a full Festival_Season of Contest_Weeks.
9. THE Parity_Sources_Doc SHALL record the festival Assignment_Choices count, the festival Reroll count and the update date of 24 November 2026, each with a source URL.

### Requirement 12: Mayor's Pass seasons, tracks and rewards

**User Story:** As a player, I want the official season calendar, tracks and reward catalogue, so that the pass matches the original progression.

#### Acceptance Criteria

1. THE Game SHALL determine the current Pass_Season from the Season_Calendar in sourced data and SHALL NOT use the fixed 30-day epoch season.
2. WHEN the current time falls inside a Pass_Season (start instant inclusive, end instant exclusive, both in UTC), THE Game SHALL use that season's tiers, thresholds and reward catalogue.
3. IF the current time falls outside every season in the Season_Calendar, THEN THE Game SHALL show the next season's start date and disable point accrual, leaving the player's stored points unchanged. IF the Season_Calendar contains no later season, THEN THE Game SHALL show an indication that no upcoming season is scheduled.
4. WHEN a Pass_Season ends, THE Game SHALL make the unclaimed rewards of the ended season non-claimable according to the sourced rule. IF a player attempts to claim a reward of an ended season, THEN THE Game SHALL reject the claim, show an error indicating the season has ended, and grant nothing.
5. WHEN a Pass_Season ends, THE Game SHALL start the player's progress in the next season at zero points and with zero claimed Pass_Tiers.
6. THE Game SHALL define the free, Premium and Premium+ Pass_Tracks, each with the reward of every Pass_Tier from the sourced reward catalogue.
7. THE Game SHALL apply the sourced weekly point rules, including the weekly point cap and the point value of each point source.
8. IF a point award would raise the player's weekly points above the weekly point cap, THEN THE Game SHALL credit only the points up to the cap and discard the remainder.
9. WHEN a player's points reach or exceed a Pass_Tier threshold, THE Game SHALL make that tier's reward claimable on each Pass_Track the player has unlocked, and SHALL keep rewards on locked Pass_Tracks non-claimable.
10. WHEN a player claims a claimable reward, THE Game SHALL grant the reward exactly once and mark it as claimed. IF the player claims a reward that is already claimed or not yet claimable, THEN THE Game SHALL reject the claim, show an error indicating the reason, and leave the player's inventory and balances unchanged.
11. WHEN the player activates Premium+ through the simulated purchase, THE Game SHALL deduct the City Cash price and grant the Premium_Plus_Boost for the sourced amount and duration.
12. IF the player activates Premium+ with less City Cash than the price, or while Premium+ is already active for the current season, THEN THE Game SHALL reject the purchase, show an error indicating the reason, and leave the City Cash balance and boost state unchanged.
13. WHILE the Premium_Plus_Boost is active, THE Game SHALL add the boost amount to the city's storage capacity.
14. WHEN the Premium_Plus_Boost expires, THE Game SHALL remove the added storage capacity no later than the next city state evaluation after the expiry instant. IF stored items then exceed the reduced capacity, THEN THE Game SHALL keep the stored amounts unchanged and block further additions until storage falls below capacity.
15. THE Game SHALL keep the purchase simulated in City Cash and SHALL display a "simulated" label on both the Premium+ purchase control and its confirmation.
16. THE Parity_Sources_Doc SHALL record each season's start and end dates, each tier's threshold and each reward as either sourced (with its source reference) or unsourced.

### Requirement 13: Festival of Lights seasonal content

**User Story:** As a player, I want the Festival of Lights buildings, tokens and rewards in the build menu, so that the seasonal content is playable end to end.

#### Acceptance Criteria

1. WHILE the Festival_Season is active, THE Game SHALL register every seasonal building defined in `lib/game/festival.ts`, including Serenity_Shore and Small_Canal, in `BUILDINGS` and list each one in the Build Menu.
2. THE Game SHALL contain no building definition named Lantern Pier or Glimmer Canal that is absent from `BUILDINGS`, and SHALL record each removed or renamed definition in the Change_Log with its old name and, if renamed, its new name.
3. WHEN a player upgrades Serenity_Shore or Small_Canal and owns at least the required Festival_Tokens and sourced materials, THE Game SHALL deduct the full cost in a single operation, raise the building's level by exactly 1, and display the appearance defined for the new level.
4. WHEN a player completes a festival Contest_Assignment, THE Game SHALL credit the Festival_Tokens amount defined for that assignment exactly once, and SHALL show the updated Festival_Tokens balance.
5. WHEN a player claims a reward tier whose Festival_Tokens threshold is at or below the player's cumulative Festival_Tokens earned and that has not been claimed, THE Game SHALL grant that tier's reward exactly once and mark the tier as claimed.
6. THE Game SHALL define the Festival_Season start and end as UTC timestamps with start earlier than end, and WHILE the Festival_Season is active SHALL display the remaining time as end minus current time, refreshed at least once every 1 second.
7. WHEN the Festival_Season ends, THE Game SHALL keep every placed seasonal building in the city with its level unchanged and SHALL remove seasonal buildings from the placement options of the Build Menu.
8. IF a player owns Festival_Tokens when the Festival_Season ends, THEN THE Game SHALL apply the sourced token-expiry rule, set the balance to the result of that rule, and show the player the amount expired.
9. THE Game SHALL provide an automated test that fails WHEN a seasonal building defined in `lib/game/festival.ts` is absent from `BUILDINGS` or from the Build Menu data, and that names each missing building in its failure output.
10. IF a player upgrades Serenity_Shore or Small_Canal with fewer Festival_Tokens or sourced materials than required, or when the building is already at its maximum level, THEN THE Game SHALL reject the upgrade, leave the balances and the building level unchanged, and show an error indicating the shortfall or the maximum level.
11. IF a player claims a reward tier whose threshold exceeds their cumulative Festival_Tokens earned, or that has already been claimed, THEN THE Game SHALL reject the claim, grant no reward, leave the tier state unchanged, and show an error indicating the reason.
12. IF a player attempts to place a seasonal building after the Festival_Season has ended, THEN THE Game SHALL reject the placement, leave the city and the player's resources unchanged, and show an error indicating that the season has ended.

### Requirement 14: VIP Club monthly points

**User Story:** As a player, I want VIP points from eligible purchases that reset each month, so that the VIP Club matches the original rules.

#### Acceptance Criteria

1. WHEN a player completes an Eligible_Purchase, THE Game SHALL add to the player's VIP points the point value recorded for that purchase in the Parity_Sources_Doc, within the same transaction that completes the purchase.
2. WHEN a player spends City Cash on an item that is not an Eligible_Purchase, THE Game SHALL leave the player's VIP points unchanged.
3. WHEN a VIP_Month ends, THE Game SHALL reset the player's VIP points to 0 and start the new VIP_Month with 0 points.
4. WHEN a VIP_Month ends, THE Game SHALL deliver each reward the player reached but did not claim in the ended month to the player automatically, and record each delivery with the player, the reward, and the VIP_Month.
5. THE Game SHALL award VIP points using only the monthly tiers and point values in the Parity_Sources_Doc, and SHALL NOT use the permanent milestones or the rate of 10 points per City Cash.
6. WHEN a player claims a VIP reward whose tier the player has reached in the current VIP_Month, THE Game SHALL credit the reward once and mark it as claimed.
7. IF a player claims a VIP reward that is already claimed, or whose tier the player has not reached in the current VIP_Month, THEN THE Game SHALL reject the claim with an error indicating the reason and leave the player's balances and VIP points unchanged.
8. IF a month rollover is processed more than once for the same VIP_Month, THEN THE Game SHALL deliver each reward only once and leave the player's balances unchanged by the repeat.
9. THE VIP_Club panel SHALL show the player's current monthly points, the next unreached tier with the points still needed, and the time remaining until the VIP_Month ends in days, hours, and minutes. IF the player has reached the highest tier, THEN THE VIP_Club panel SHALL show that no next tier exists.
10. WHEN the migration runs on a city with permanent VIP points, THE Game SHALL set the city's points for the current VIP_Month to the converted value using the conversion rule in the Parity_Sources_Doc, keep the city's pre-migration permanent points unchanged in the Change_Log, and record the conversion in the Change_Log. IF the migration runs again on the same city, THEN THE Game SHALL NOT convert the points a second time.
11. THE Parity_Sources_Doc SHALL record each Eligible_Purchase point value, each monthly tier threshold, each monthly tier reward, and the permanent-to-monthly conversion rule.

### Requirement 15: Meteorology Center time control

**User Story:** As a player, I want precise time adjustment per region that persists, so that my lighting choice stays after unlocking.

#### Acceptance Criteria

1. WHEN a player submits a Time_Setting value for a Region and time control is unlocked, THE Game SHALL accept values from 0.00 to 23.99 hours in steps of the sourced step, and SHALL store the value rounded to the nearest step.
2. THE Game SHALL store exactly one Time_Setting for each Region the player owns, including the Capital, with a maximum of one value per Region.
3. WHEN a player places a Meteorology_Center that is connected to the road network, THE Game SHALL unlock time control for the player's account within 1 second of placement.
4. WHEN a player changes the Time_Setting of a Region, THE Game SHALL persist the setting in the CityState and SHALL apply the persisted setting when that Region next loads.
5. WHEN the Meteorology_Center is demolished or moved after unlocking, THE Game SHALL keep the persisted Time_Settings of all Regions and SHALL keep time control unlocked.
6. IF time control is not unlocked, THEN THE Game SHALL reject a Time_Setting change, SHALL leave the stored Time_Setting unchanged, and SHALL return an error stating that a road-connected Meteorology_Center must be placed first.
7. IF a submitted Time_Setting is outside 0.00 to 23.99 hours, is not numeric, or targets a Region the player does not own, THEN THE Game SHALL reject the change, SHALL leave the stored Time_Setting unchanged, and SHALL return an error identifying the invalid value or Region.
8. THE Game SHALL provide the five existing lighting modes as presets, and WHEN a player selects a preset, THE Game SHALL set the Region's Time_Setting to that preset's fixed time value, subject to the unlock check in criterion 6.
9. WHEN a Time_Setting is applied, THE R3F scene SHALL update the sun position, the sky colour and the window-light state from the Time_Setting within 1 second.
10. FOR ALL valid Time_Settings, saving and loading a CityState SHALL return a Time_Setting equal to the saved value (round-trip property).

### Requirement 16: Hot Spots, Architect Shop, City Wars and Port audit

**User Story:** As a player, I want hot spots, the Architect Shop, City Wars and the Port to follow the real rules, so that these systems stop using invented numbers.

#### Acceptance Criteria

1. THE Game SHALL list each official Hot_Spot in the Parity_Sources_Doc with its native region, upgrade rules, upgrade currency, bonus, maximum upgrade level and source reference.
2. WHEN a Hot_Spot is placed in a Region other than its native region, THE Game SHALL apply the sourced rule for that placement, either rejecting the placement or applying the sourced reduced bonus.
3. IF a Hot_Spot placement is rejected under the sourced rule, THEN THE Game SHALL leave the city state and the player's currency balances unchanged and SHALL show an error message that states the placement is not allowed in that Region.
4. WHEN a player upgrades a Hot_Spot, THE Game SHALL debit the sourced currency cost for the new level, apply the sourced bonus for the new level and increase the Hot_Spot level by exactly 1 in a single atomic operation.
5. IF a player upgrades a Hot_Spot and either the balance is below the sourced cost or the Hot_Spot is at its maximum upgrade level, THEN THE Game SHALL reject the upgrade, leave the balance and the Hot_Spot level unchanged, and show an error message that states whether the cause is insufficient currency or maximum level reached.
6. THE Game SHALL replace `HOT_SPOT_UPGRADE_COSTS` and the 15% bonus growth with sourced values, and SHALL leave no reference to the replaced values in the Game code.
7. THE Game SHALL rebuild the Architect_Shop with rotating offers, the sourced slot count and the sourced rotation interval, where each offer has a sourced item, quantity, currency and price.
8. WHEN the rotation interval elapses, THE Game SHALL replace the Architect_Shop offers with the offers derived only from the rotation index, so that the same rotation index always produces the same offers for every player.
9. WHEN a player buys an Architect_Shop offer and the balance is at least the price, THE Game SHALL debit the price and grant the item exactly once, and SHALL mark that offer as purchased for that player until the next rotation.
10. IF a player buys an Architect_Shop offer and the balance is below the price, or the offer is already purchased, or the offer is no longer in the current rotation, THEN THE Game SHALL reject the purchase, leave the balance and inventory unchanged, and show an error message that states the cause.
11. THE Game SHALL compare the City Wars rules, costs and rewards with sourced data, and SHALL record each difference in the Parity_Sources_Doc as either a sourced change or a documented intentional deviation that includes a reason.
12. THE Game SHALL replace the Port shipment values (item, quantity, duration, reward) with sourced values, or SHALL record each remaining value as an Unsourced_Value.
13. IF a Hot_Spot, Architect_Shop, City Wars or Port value has no source, THEN THE Parity_Sources_Doc SHALL list the value as an Unsourced_Value with the reason no source was found.

### Requirement 17: Base building catalogue, services and progression

**User Story:** As a player, I want the building catalogue, services, specializations and progression to match the original, so that city planning decisions are the same.

#### Acceptance Criteria

1. THE Game SHALL provide a catalogue diff in the Source_Audit_Report that lists each original building, service, specialization and production item with exactly one status of present, changed or missing, and that names each differing field for every entry with the status changed.
2. WHEN the catalogue diff lists an entry as missing, THE Game SHALL either add the entry with all fields required by criterion 3, or THE Source_Audit_Report SHALL record the entry name and a non-empty reason for the exclusion.
3. THE Game SHALL set each building's footprint (width and height in tiles), unlock level (whole number), cost, production time (seconds), output (item and quantity) and service range (tiles) from sourced data, or SHALL record each field without sourced data as an Unsourced_Value that names the building and the field.
4. THE Game SHALL set each residential upgrade requirement, service coverage rule and specialization bonus from sourced data, or SHALL record each one without sourced data as an Unsourced_Value that names the building or service and the rule.
5. THE Game SHALL set each row of the level progression table (level number and the requirement for that level) from sourced data, or SHALL record each row without sourced data as an Unsourced_Value that names the level.
6. WHEN a catalogue change alters an existing building's cost or output, THE Game SHALL apply the new cost and output to placements created after the change, and SHALL keep the previous cost and output on placements created before the change until that placement completes its next upgrade.
7. IF a `BUILDINGS` entry has no Parity_Sources_Doc catalogue row, THEN THE Game SHALL provide a test that fails and reports the key of each such entry.

### Requirement 18: Airport, cargo planes, city destinations, Epic Projects and Maxis Manor audit

**User Story:** As a maintainer, I want each omitted system audited, so that the decision to build or exclude each one is recorded.

#### Acceptance Criteria

1. THE Source_Audit_Report SHALL contain exactly one section for each Omitted_System, and each section SHALL contain a description of the real mechanic with at least one cited source.
2. THE Source_Audit_Report SHALL state for each Omitted_System exactly one decision from the set {implement, defer, exclude}, together with a reason of 1 to 500 characters.
3. WHERE an Omitted_System has the decision implement, THE Game SHALL implement the system's loop using values that each cite a source in the Source_Audit_Report, and SHALL define one Action_Contract for each state-changing operation of that system.
4. WHERE an Omitted_System has the decision defer, THE Source_Audit_Report SHALL list the system as an open item that names each missing source or dependency, with at least one entry per open item.
5. WHERE an Omitted_System has the decision exclude, THE Game SHALL NOT expose any user-facing operation of that system.
6. WHERE the Airport is implemented, WHEN a player dispatches a cargo plane, THE Game SHALL start a timer with the sourced duration, and WHEN the timer reaches zero, THE Game SHALL make the sourced reward claimable exactly once.
7. IF a player dispatches a cargo plane that is already dispatched, or whose sourced dispatch requirements are not met, THEN THE Game SHALL reject the dispatch, SHALL return an error indicating the reason, and SHALL leave the player's inventory, currencies and timer unchanged.
8. WHERE city destinations are implemented, THE Game SHALL provide the sourced destination list, the sourced visit requirements and the sourced reward for each destination.
9. IF a player attempts to visit a city destination whose visit requirements are not met, THEN THE Game SHALL reject the visit, SHALL return an error indicating the unmet requirement, and SHALL leave the player's state unchanged.
10. WHERE Epic Projects are implemented, THE Game SHALL provide the sourced project stages, the sourced contribution requirements per stage and the sourced reward for each stage.
11. IF a player submits a contribution that does not meet the sourced contribution requirements of the current Epic Project stage, THEN THE Game SHALL reject the contribution, SHALL return an error indicating the unmet requirement, and SHALL leave the player's inventory and project progress unchanged.
12. WHERE Maxis Manor is implemented, THE Game SHALL provide the building, a sourced unlock condition and a sourced function, and SHALL keep the building unavailable to players for whom the unlock condition is not met.

### Requirement 19: Building architectural variety and residential upgrades

**User Story:** As a player, I want each building to look distinct and each residential upgrade to look different, so that the city reads as varied.

#### Acceptance Criteria

1. THE Visual_Catalogue SHALL provide one dedicated model for each building id in the building catalogue, and THE KNOWN_FALLBACKS list SHALL contain 0 entries when the feature is complete.
2. THE Visual_Catalogue SHALL provide, for each residential line including the OMEGA line, a model for each upgrade level whose geometry hash differs from the geometry hash of every other level in the same line.
3. WHEN a building upgrades to a new level, THE R3F scene SHALL replace the rendered model with the model of the new level within 1 second of the upgrade being confirmed, and THE R3F scene SHALL NOT display the previous level's model after the replacement.
4. THE Visual_Catalogue SHALL provide a regional style for each Official_Region, applied to every building of that region through at least one region-specific material and at least one region-specific architectural part.
5. THE Visual_Catalogue SHALL provide a model for each seasonal building, including each level of Serenity_Shore and Small_Canal, whose geometry hash differs from the geometry hash of every other seasonal building level.
6. THE Game SHALL provide an automated test that fails WHEN two building ids with the same footprint render with the same model geometry hash, except for ids listed in the test's intentional-variant list.
7. IF a building id has no model registered in the Visual_Catalogue, THEN THE R3F scene SHALL render a visible placeholder model for that building, and THE automated test from criterion 6 SHALL fail and name the missing building id.
8. THE Asset_Ledger SHALL list each new model with its author name and an originality statement of at most 500 characters, and the Asset_Ledger SHALL contain exactly one entry for each new model.

### Requirement 20: Roads, vehicles and trains

**User Story:** As a player, I want proper road, intersection, vehicle and train models, so that transport looks right.

#### Acceptance Criteria

1. THE Visual_Catalogue SHALL provide exactly one model for each of the following road pieces: straight road, curve, T-junction, four-way intersection, road end, and each road upgrade level defined in the game's road upgrade list.
2. WHEN a road tile is placed, removed, or upgraded, THE R3F scene SHALL, within 100 ms, select the road model that matches the tile's connection pattern across its 4 orthogonal neighbours. The scene SHALL also set the model's rotation to a multiple of 90 degrees so that every open edge aligns with a connected neighbour.
3. THE Visual_Catalogue SHALL provide at least 1 original model for each of 4 vehicle categories: cars, buses, trucks and service vehicles. Each model SHALL be created for this project and SHALL NOT reuse third-party game assets.
4. THE Visual_Catalogue SHALL provide exactly one original model for each Train and exactly one original model for each of the 11 Train_Cars. Each model SHALL be distinguishable from the other Train_Car models by silhouette or color.
5. WHEN a Train_Config changes, THE R3F scene SHALL, within 100 ms, re-render the Train with its cars in the order listed in the Train_Config, from front to rear. The scene SHALL include one car model per entry, and the rendered car count SHALL equal the entry count.
6. WHILE a vehicle is moving, THE R3F scene SHALL keep the vehicle's position within 0.5 tile-widths of the centerline of a road lane. WHILE a train is moving, THE R3F scene SHALL keep the train's position within 0.5 tile-widths of its rail path centerline.
7. WHILE the frame rate stays at or above the performance budget in Requirement 25, THE R3F scene SHALL render every vehicle whose bounds intersect the camera frustum.
8. IF the frame rate falls below the performance budget in Requirement 25 for more than 1 second, THEN THE R3F scene SHALL reduce the number of rendered vehicles outside the camera's central 50% of screen area until the frame rate returns to the budget. The scene SHALL NOT remove any vehicle inside that area and SHALL NOT remove any train.
9. IF a Train_Config references a Train_Car that has no model in the Visual_Catalogue, THEN THE R3F scene SHALL render a placeholder car model in its place. The scene SHALL keep the remaining cars in order and SHALL show an error indication that names the missing car type.

### Requirement 21: Landscaping, water and environment

**User Story:** As a player, I want trees, parks, water and landscaping with natural variety, so that the city looks alive.

#### Acceptance Criteria

1. THE Visual_Catalogue SHALL provide at least 3 distinct tree species per Official_Region, each with at least 3 size variants whose heights differ by at least 20% between the smallest and largest variant.
2. THE Visual_Catalogue SHALL provide at least 2 park models and at least 2 plaza models, each including at least 1 path element, at least 1 planting element and at least 1 furniture element.
3. THE R3F scene SHALL render each water tile with a shoreline blend zone of at least 1 tile edge where adjacent land tiles transition to water, a surface animation that completes a visible movement cycle within 10 seconds, and reflections or equivalent shading that differs between the water surface and the adjacent land.
4. THE R3F scene SHALL render each Official_Region with a terrain material set that differs from every other Official_Region in at least 1 base ground material.
5. THE Visual_Catalogue SHALL provide at least 1 model for each Festival of Lights landscaping element, including the canal and the shore.
6. WHERE a device reports a low-power graphics profile, THE R3F scene SHALL reduce environment detail (tree count per view, water effects and terrain material complexity) and keep the positions of all placed tiles, trees, water and buildings identical to the standard profile.
7. IF a requested tree species, park model, plaza model, water effect, regional terrain material or Festival of Lights landscaping model is unavailable at render time, THEN THE R3F scene SHALL render a default placeholder for that element, keep the layout unchanged, and keep rendering the remaining scene.

### Requirement 22: Animation, effects, construction and night lighting

**User Story:** As a player, I want animated buildings, construction sequences and a lit night city, so that the city feels active.

#### Acceptance Criteria

1. WHILE a building with a sourced active function (including factories, power plants and the OMEGA buildings) is rendered and reduced motion is disabled, THE R3F scene SHALL play a looping animation on that building at a minimum of 30 frames per second.
2. WHEN a building is under construction, THE R3F scene SHALL render scaffolding and at least 3 staged geometry steps, advancing progressively from start to completion so that the final step displays when the build duration elapses.
3. WHEN a building finishes upgrading, THE R3F scene SHALL play an upgrade animation lasting between 1 and 3 seconds, and SHALL display the building at its new level when the animation ends.
4. WHILE the Time_Setting is a night time, THE R3F scene SHALL light between 30% and 70% of the windows in each building, with the lit set derived deterministically from the building id so that the same building shows the same lit windows on every render.
5. WHILE the Time_Setting is a night time, THE R3F scene SHALL light every street lamp and every rendered vehicle's headlights.
6. WHEN a Vu_Disaster is active, THE R3F scene SHALL render the effect matching the disaster's type, confined to the disaster's radius, and SHALL remove the effect within 2 seconds after the disaster ends.
7. WHEN a Festival_Season is active, THE R3F scene SHALL render the festival lighting effects on every seasonal building, and SHALL remove them within 2 seconds after the season ends.
8. WHERE the user enables reduced motion, THE R3F scene SHALL replace the animations in 22.1 to 22.3 and 22.6 with static state changes that complete in 0 seconds and contain no looping or interpolated movement.
9. IF a construction or upgrade animation cannot be rendered, THEN THE R3F scene SHALL display the building in its final state and SHALL keep the building's game state unchanged.

### Requirement 23: UI, icons and panel layout

**User Story:** As a player, I want the UI, icons and panel layout to match the original's structure, so that navigation is familiar.

#### Acceptance Criteria

1. THE Game SHALL provide an original icon set that contains one icon for each currency, item, building, service and event token defined in the Game, including Rail_Token, NeoSimoleons and Festival_Token, with each icon available at 32x32 px and 64x64 px.
2. THE Game SHALL arrange the HUD with a currency bar at the top edge of the viewport, a build bar at the bottom edge, an event area along one side edge and a notification area, with no two of these four areas overlapping at viewport widths from 360 px to 3840 px.
3. WHEN a player opens the Train_Shop, Delivery_Tasks, Dr_Vu_Tower, Contest of Mayors, Mayor's Pass, VIP_Club, Architect_Shop or Meteorology_Center panel, THE Game SHALL render that panel using the shared panel layout within 300 ms. The shared panel layout has a title bar, a close control and a content area.
4. WHEN the viewport width is below 768 px, THE Game SHALL present each panel as a sheet that spans 100% of the viewport width.
5. WHEN a player activates the close control of an open panel, THE Game SHALL close that panel within 300 ms and keep the HUD areas visible.
6. THE Asset_Ledger SHALL list every icon in the icon set with exactly one entry per icon. Each entry SHALL contain the icon id, the author name and an originality statement of 1 to 500 characters.
7. IF an icon in the icon set has no Asset_Ledger entry, or an Asset_Ledger entry references an icon id that is not in the icon set, THEN THE Game's automated test suite SHALL fail and report each offending icon id.
8. IF a panel renders an icon id that is missing from the icon set, THEN THE Game's automated test suite SHALL fail and report the panel name and the missing icon id.

### Requirement 24: Camera, zoom and touch behavior

**User Story:** As a player, I want camera, zoom and touch controls that feel like the original, so that I navigate the city easily.

#### Acceptance Criteria

1. THE Game SHALL constrain the camera zoom to a minimum of 0.5x and a maximum of 2.0x, the tilt to a minimum of 30 degrees and a maximum of 60 degrees, and the rotation to 0 to 360 degrees in increments of 90 degrees. These limits SHALL be defined in one configuration source that records the origin of each value.
2. WHEN a user pinches with two fingers on a touch device, THE Game SHALL set the zoom proportionally to the ratio of the current finger distance to the starting finger distance, clamped to the zoom range from criterion 1, and SHALL update the camera within 100 ms of each touch move event.
3. WHEN a user drags with one finger on empty ground for more than 8 pixels, THE Game SHALL pan the camera so that the world point under the finger at touch start stays under the finger, within 2 pixels.
4. WHILE move mode is active, WHEN a user drags with one finger on a building, THE Game SHALL move the building to follow the finger and SHALL keep the camera position unchanged.
5. WHEN a user double-taps a building (two taps within 300 ms, each within 24 pixels of the other, both on the same building), THE Game SHALL centre the camera on the building's centre within 1 pixel and SHALL complete the camera movement within 500 ms.
6. WHEN a pinch gesture or zoom input would take the zoom beyond the minimum or maximum, THE Game SHALL hold the zoom at the limit value and SHALL keep the camera centre inside the city bounds, so that no camera position outside the map bounds is ever reached.
7. WHEN a pan or double-tap centring would place the camera view beyond the city bounds, THE Game SHALL clamp the camera position to the nearest position inside the bounds.
8. THE Game SHALL provide Playwright tests that run on a touch-enabled viewport of 390 by 844 pixels, perform pan, pinch and double-tap gestures, and assert the resulting camera zoom, position, tilt and rotation against the expected values, including a pinch beyond each zoom limit and a pan beyond the city bounds.

### Requirement 25: Full-city screenshot comparison and quality gates

**User Story:** As a maintainer, I want full-city screenshots at fixed camera angles, so that visual regression covers buildings and not only terrain.

#### Acceptance Criteria

1. THE Game SHALL provide a City_Fixture that contains at least one building of every category, every Official_Region style, at least 1 road intersection, at least 1 train, at least 1 vehicle, at least 1 tree, at least 1 park and at least 1 water tile.
2. THE Game SHALL define at least 4 Reference_Angles, including a top-down angle, an isometric angle, a close street-level angle and a wide skyline angle, each with a unique name.
3. WHEN the visual test runs, THE Game SHALL render the City_Fixture at each Reference_Angle in day lighting and in night lighting, and compare each screenshot to its Visual_Baseline, so that at least 8 comparisons are made (4 Reference_Angles × 2 lighting modes).
4. THE Game SHALL set a pixel difference threshold for each comparison, expressed as a maximum percentage of differing pixels in the range 0% to 5%, and SHALL record each threshold in the Parity_Sources_Doc.
5. IF a screenshot differs from its Visual_Baseline by more than the recorded threshold, THEN THE visual test SHALL fail and report the Reference_Angle name, the lighting mode and the measured difference percentage.
6. THE Game SHALL provide a reference sheet in `docs/` that lists, for each Reference_Angle, its name, position (x, y, z), target (x, y, z) and field of view in degrees, so that a reviewer compares the Game against the original at the same camera angle.
7. IF a Visual_Baseline is missing for a Reference_Angle and lighting mode, THEN THE visual test SHALL fail and report the missing baseline name, and SHALL NOT create or overwrite a baseline automatically.
8. THE Asset_Ledger SHALL state that no EA asset is used.
9. IF a file in the Visual_Catalogue is not listed in the Asset_Ledger, THEN THE asset test SHALL fail and report the path of each unlisted file.
10. WHILE the City_Fixture renders on the reference test machine, THE R3F scene SHALL keep an average frame time of at most 33 ms over 300 consecutive frames, measured after a warm-up of 60 frames.
11. IF the average frame time over the 300 measured frames exceeds 33 ms, THEN THE performance test SHALL fail and report the measured average in milliseconds.
12. THE Game SHALL pass the Test_Gate and the Playwright suite at the end of the feature.
13. THE Source_Audit_Report SHALL end with a table of the 12 acceptance checklist items (Train system, OMEGA, Dr. Vu, Contest of Mayors, Mayor's Pass, Hot Spots, Meteorology Center, Architect's Shop and VIP, Seasonal events, Base game catalogue, Other major systems audit, Visual recreation), each with a status of done, partial or open and links to its evidence.
