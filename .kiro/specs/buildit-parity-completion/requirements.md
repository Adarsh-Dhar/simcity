# Requirements Document

## Introduction

This spec follows `simcity-buildit-parity` (single-player mechanics) and `mayors-network-online` (PostgreSQL-backed accounts, marketplace, contracts, friends, visits, regions, clubs, City Wars). A gap analysis of the current source shows that several backend features have no working client integration, and that several SimCity BuildIt gameplay loops are only partly modelled. This spec closes those gaps so the browser game reproduces the important BuildIt loops while keeping the Mayor's Network multiplayer economy.

Requirements are grouped by priority:

- **P0**: finish integrations whose backend already exists (Marketplace, Contracts, Friends, City visits, City Wars).
- **P1**: gameplay completeness (Satellite regions, Specializations, Services, Cargo ship, Design Challenges, Mayor's Pass, currencies and items).
- **P2**: visual and simulation parity (catalogue and models, route-based traffic, mobile and touch, effects).
- **P3**: verification of the whole system.

### Current state (from the gap analysis)

- The Marketplace tab in `components/game-app.tsx` (around line 1406) shows the text "Player listings and contracts are stored server-side in Release 2" and an empty table, although `app/api/market/*` routes exist.
- `app/api/contracts` and `app/api/contracts/[id]/[action]` implement escrow, accept, decline, cancel and expiry, but `lib/client/api.ts` has no contract methods and no UI uses them.
- `app/api/friends` supports requests, accept and remove. The client exposes only daily gifting.
- City visits (`app/api/visits/[cityId]`) show only owner name, level, population and building count.
- `app/api/city-wars/matchmake` exists, but the client has no matchmaking method. `lib/game/cityWars.ts` awards points for ordinary building actions and has no attack actions.
- `lib/game/satellite.ts` allows one satellite city, with three themes, unlocked at level 10.
- `lib/game/traffic.ts` computes aggregate road load from Population and has no vehicles or routes.
- `lib/game/specializations.ts` has a limited catalogue and no Worship or Hot Spots categories.
- The test run reports 72 test files and 198 tests, while the repository contains 142 `*.test.*` files.

### Out of scope

- Real-money payments. Every "premium" purchase is simulated with in-game currency or a free grant, and no payment provider is integrated.
- EA proprietary art, names, audio, text and icons. All content in this spec is original.

## Glossary

- **Game**: The complete browser application (Next.js front end, API routes, PostgreSQL).
- **Game_Client**: The React front end, mainly `components/game-app.tsx` and `components/city-scene-3d.tsx`.
- **API_Client**: The typed client in `lib/client/api.ts`.
- **Server**: The Next.js API routes and `lib/server/*` modules.
- **Engine**: The pure simulation module `lib/game/engine.ts` and its helpers in `lib/game/*`.
- **Account**: A registered player identity.
- **Player**: A human using an Account.
- **City**: A persisted game state belonging to an Account, either the Capital_City or a Satellite_City.
- **Capital_City**: The main City of an Account.
- **Satellite_City**: A City belonging to an Account that is founded in a Themed_Region and has its own map, inventory and production.
- **Themed_Region**: One of six themed regions in which a Satellite_City can be founded.
- **Regional_Population_Milestone**: A total Population value across an Account's Cities that unlocks the next Themed_Region.
- **Marketplace**: The player-driven exchange backed by `/api/market/*`.
- **Order**: A buy or sell offer in the Marketplace with item, quantity and unit price.
- **Order_Book**: The set of open Orders for one item.
- **Transaction_History**: The list of completed Marketplace trades for an Account.
- **Contract**: A direct trade offer between two Accounts, held in escrow, backed by `/api/contracts`.
- **Escrow**: Items or currency the Server holds from creation of a Contract until it is accepted, declined, cancelled or expired.
- **Friend_Request**: A pending invitation between two Accounts.
- **Friend**: An Account with an accepted Friend_Request to the current Account.
- **Visit_Mode**: A read-only view of another Account's City, rendered in 3D.
- **Trade_Depot**: A building that lists a Player's goods for sale.
- **Club**: A group of Accounts, as defined in `mayors-network-online`.
- **City_Wars**: The Club-versus-Club competition in `lib/game/cityWars.ts`.
- **War_Round**: One scheduled City_Wars match between two Clubs.
- **Attack_Action**: A City_Wars action that a Player directs at a rival Club's member City.
- **Disaster_Card**: A City_Wars card that triggers a disaster effect against a rival City.
- **Monster_Trouble**: A City_Wars mode in which a monster threatens the participating Clubs' Cities.
- **Specialization**: A themed building category (Parks, Education, Entertainment, Gambling, Landmarks, Transportation, Worship, Hot_Spots).
- **Worship_Category**: One of seven categories of Worship buildings.
- **Hot_Spot**: A Specialization building that grants a local bonus to nearby residential zones.
- **Essential_Service**: One of eight services: power, water, sewage, garbage, fire, police, health and education.
- **Service_Coverage**: The share of Residential_Zones within range of a building that provides an Essential_Service.
- **Cargo_Ship**: A port-based shipment in which the Player loads individual crates.
- **Crate**: One requested item and quantity on a Cargo_Ship.
- **Design_Challenge**: A time-limited task set with objectives, Design_Currency and rewards.
- **Design_Currency**: A currency earned only in Design_Challenges.
- **Blueprint**: A reward item that unlocks a building design.
- **League**: A ranked tier of Design_Challenge participants.
- **Mayors_Pass**: A seasonal reward track with Free, Premium and Premium_Plus tracks.
- **Premium_Track**: The Mayors_Pass track that a Player unlocks with a simulated purchase.
- **Premium_Plus_Track**: The Mayors_Pass track above Premium_Track with extra rewards.
- **Platinum_Key**: A key item that opens Platinum-tier rewards.
- **Golden_Key**: A key item that opens Golden-tier rewards.
- **Special_Item**: A non-craftable item such as a key, shovel, blueprint, expansion marker or storage item.
- **Storage_Expansion_Item**: A Special_Item that raises Storage_Capacity.
- **Land_Expansion_Item**: A Special_Item that unlocks a Plot.
- **Premium_Store**: The in-game shop that sells Special_Items and passes for Simulated_Purchases.
- **Simulated_Purchase**: A purchase paid with in-game currency or granted free, with no payment provider.
- **Regional_Currency**: A currency earned and spent only within one Themed_Region.
- **Procedural_Model**: A 3D building model that code generates from parameters, with no imported proprietary mesh.
- **Evolution_Stage**: A visual stage of a Residential_Zone that depends on its upgrade level.
- **Vehicle**: A simulated car, bus or streetcar that travels a Route.
- **Route**: An ordered list of road segments from an origin building to a destination building.
- **Congestion**: The ratio of vehicles on a road segment to its capacity.
- **Streetcar**: A rail Vehicle that follows a Streetcar_Line.
- **Streetcar_Line**: A Player-built track connecting at least two Streetcar_Stops.
- **Intersection**: A tile where two or more road segments meet.
- **Touch_Input**: Pointer events from a touchscreen, including tap, drag and pinch.
- **Compact_Layout**: The responsive layout for viewport widths below 768 CSS pixels.
- **Visual_Effect**: A short animation that signals production, construction, upgrade or trading.
- **Test_Suite**: The automated tests run by the repository's test command.
- **Test_Manifest**: A generated list of every test file in the repository and its run status.

## Requirements

## P0: Fix incomplete integrations

### Requirement 1: Live Marketplace tab

**User Story:** As a Player, I want the Marketplace tab to show live Orders, prices and my trades, so that I can trade with other Players from the main screen.

#### Acceptance Criteria

1. THE Game_Client SHALL NOT render the text "Player listings and contracts are stored server-side in Release 2" or the empty placeholder table in the Marketplace tab.
2. WHEN the Player opens the Marketplace tab, THE Game_Client SHALL fetch the Order_Book for the selected item through the API_Client and SHALL display each open Order with side, quantity, unit price and age in whole seconds, minutes, hours or days, within 2 seconds of the Server response.
3. WHEN the Player selects an item, THE Game_Client SHALL display the best buy price, the best sell price and the price statistics returned by `/api/market/stats/[itemId]`, within 2 seconds of the Server response.
4. IF the Order_Book for the selected item has no open Orders on a side, THEN THE Game_Client SHALL display an empty-state indicator for that side in place of a price.
5. WHEN the Player submits a buy or sell Order with an integer quantity from 1 to 999,999 and an integer unit price from 1 to 999,999,999, THE API_Client SHALL send the Order with a unique idempotency key, and THE Game_Client SHALL display the resulting Order status within 2 seconds of the Server response.
6. IF the Player submits an Order with a quantity or unit price outside the ranges in criterion 5, THEN THE Game_Client SHALL block the submission, SHALL display a validation message next to the invalid field, and SHALL send no request to the Server.
7. IF the Server rejects an Order, THEN THE Game_Client SHALL display an error message stating the Server's rejection reason next to the order form, SHALL keep the entered values, and SHALL leave the Player's currency and inventory unchanged.
8. WHEN the Player cancels an open Order, THE Game_Client SHALL call `/api/market/orders/[id]` and SHALL remove the Order from the list within 2 seconds after the Server confirms the cancellation.
9. IF the Server rejects an Order cancellation, THEN THE Game_Client SHALL keep the Order in the list and SHALL display an error message stating the rejection reason.
10. THE Game_Client SHALL display the Transaction_History of the Account with item, quantity, unit price, counterparty display name and timestamp, ordered newest first, in pages of 25 entries.
11. WHILE the Marketplace tab is visible, THE Game_Client SHALL refresh the Order_Book and the Player's open Orders every 10 seconds or less, and SHALL stop refreshing within 1 second after the tab is hidden.
12. IF a request from the Marketplace tab fails with a network error or a Server timeout of 10 seconds, THEN THE Game_Client SHALL display an error message and a retry control, and SHALL keep the last successfully loaded data visible.
13. WHEN a Player's Order is matched, THE Game_Client SHALL update the displayed currency and inventory from the Server response within 2 seconds, without a page reload.

### Requirement 2: Contracts client methods

**User Story:** As a developer, I want typed contract methods in the API_Client, so that the UI can use the existing contract backend.

#### Acceptance Criteria

1. THE API_Client SHALL provide one method each to list Contracts (with an optional status filter of pending, completed, cancelled, declined or expired), create a Contract, accept a Contract, decline a Contract and cancel a Contract.
2. WHEN the API_Client sends a create, accept, decline or cancel request, THE API_Client SHALL include a unique idempotency key of 1 to 64 characters and SHALL reuse the same key for every automatic retry of that request.
3. WHEN a request succeeds, THE API_Client SHALL return a typed success result containing the updated Contract, the updated City state, the City version and the Server time.
4. IF the Server rejects a request, THEN THE API_Client SHALL return a typed failure result that carries the rejection code defined by `/api/contracts` or `/api/contracts/[id]/[action]`, so that the caller can tell each rejection code apart from success and from the other codes.
5. IF a create, accept, decline or cancel request fails with a network error or a database-unavailable response, THEN THE API_Client SHALL return a typed failure result that is distinct from every Server rejection code, SHALL retry the request at most 2 times with the same idempotency key, and SHALL leave the caller's local City state unchanged.
6. IF the Server receives an idempotency key that it has already processed with an identical request, THEN THE Server SHALL return the result of the first request and SHALL create or apply nothing further.
7. FOR ALL Contract create requests that the API_Client retries with the same idempotency key, THE Server SHALL create exactly one Contract and SHALL escrow the offered items and currency exactly once.

### Requirement 3: Contracts interface

**User Story:** As a Player, I want to propose, review and settle direct trade Contracts, so that I can trade privately with a specific Player.

#### Acceptance Criteria

1. THE Game_Client SHALL provide a Contracts panel with the tabs Incoming, Outgoing and History.
2. WHEN the Player creates a Contract, THE Game_Client SHALL require a recipient Account, at least one offered item or currency amount, at least one requested item or currency amount, and an expiry time chosen from 1 hour, 6 hours, 24 hours and 72 hours.
3. IF the Player's inventory or currency cannot cover the offered side of a Contract, THEN THE Game_Client SHALL disable the submit control and SHALL show which item or amount is short.
4. WHEN the Server accepts a new Contract, THE Game_Client SHALL show the Contract in Outgoing with the label "In escrow" and SHALL show the reduced Player balances.
5. WHEN the Player opens an Incoming Contract, THE Game_Client SHALL show the offered and requested items, the sender's display name and the time remaining.
6. WHEN the Player accepts, declines or cancels a Contract, THE Game_Client SHALL show a confirmation step before it calls the API_Client.
7. WHEN the Server confirms accept, decline or cancel, THE Game_Client SHALL move the Contract to History with its final status and SHALL update the Player's inventory and currency.
8. WHEN a Contract passes its expiry time, THE Server SHALL return the Escrow to the creator and set the Contract status to expired.
9. WHILE a Contract is expired, THE Game_Client SHALL hide the accept, decline and cancel controls for that Contract.
10. IF a Player attempts to accept a Contract after another action has already settled it, THEN THE Server SHALL reject the request and THE Game_Client SHALL show the Contract's current status.
11. FOR ALL Contracts, the sum of each item and currency across both Accounts and Escrow SHALL be equal before creation and after any final status (conservation property).

### Requirement 4: Friends management

**User Story:** As a Player, I want to find other Players and manage friendships, so that I can visit, gift and trade with people I know.

#### Acceptance Criteria

1. THE API_Client SHALL provide methods to search Accounts by display name, send a Friend_Request, accept a Friend_Request, reject a Friend_Request, remove a Friend and list Friends and pending requests.
2. WHEN the Player enters at least 2 characters in the search field, THE Game_Client SHALL show up to 20 matching Accounts with display name and level, with a delay of at most 400 ms after the last keystroke.
3. WHEN the Player sends a Friend_Request, THE Game_Client SHALL show the target as "Request sent" and SHALL disable repeated sending to that target.
4. THE Game_Client SHALL list incoming Friend_Requests with accept and reject controls.
5. THE Game_Client SHALL list Friends with display name, level, Population, last-active time and actions to visit, gift and remove.
6. WHEN the Player chooses remove, THE Game_Client SHALL ask for confirmation before it calls the API_Client.
7. IF the Player sends a Friend_Request to the Player's own Account, to an existing Friend or to an Account with a pending request, THEN THE Server SHALL reject the request and THE Game_Client SHALL show the reason.
8. WHEN a Friend_Request is accepted, THE Server SHALL make both Accounts appear in each other's Friends list.
9. THE Game_Client SHALL keep the existing daily gift action available for each Friend.

### Requirement 5: Visit Mode with a rendered city

**User Story:** As a Player, I want to see another Player's real city in 3D, so that I can admire it and find their Trade Depot.

#### Acceptance Criteria

1. WHEN the Player chooses to visit an Account, THE Game_Client SHALL load that City's buildings and roads through `/api/visits/[cityId]` and render them with the same renderer as the Player's own City.
2. WHILE the Game_Client is in Visit_Mode, THE Game_Client SHALL disable every action that builds, moves, upgrades, collects, demolishes or spends in the visited City.
3. WHILE the Game_Client is in Visit_Mode, THE Game_Client SHALL show a banner with the owner's display name, level and Population, and a control to return to the Player's own City.
4. THE Server SHALL return only the visited City's public fields: layout, building types, building levels, display name, level and Population, and SHALL omit inventory, currency, session data and pending Orders.
5. WHEN the Player selects the visited City's Trade_Depot, THE Game_Client SHALL show that Account's listed goods with quantity and price.
6. WHEN the Player buys from a visited Trade_Depot, THE Game_Client SHALL submit the purchase through the Marketplace API and SHALL show the Server result.
7. IF the visited City does not exist or the Account has restricted visits, THEN THE Game_Client SHALL show an error message and SHALL return to the Player's own City.
8. WHEN the Player leaves Visit_Mode, THE Game_Client SHALL restore the Player's own City and camera position.

### Requirement 6: City Wars matchmaking

**User Story:** As a Club leader, I want to start matchmaking and have matches scheduled automatically, so that my Club always has an opponent.

#### Acceptance Criteria

1. THE API_Client SHALL provide a method that calls `/api/city-wars/matchmake`.
2. WHEN a Club leader selects the matchmaking control, THE Game_Client SHALL call the matchmaking method and SHALL show the status "Searching" until the Server returns a result.
3. WHEN the Server pairs two Clubs, THE Server SHALL create a War_Round with a start time and an end time, and THE Game_Client SHALL show the opponent Club, the start time and a countdown.
4. THE Server SHALL run matchmaking on a schedule at an interval of 15 minutes or less for every Club that has the status "Searching".
5. IF a Club has fewer than the minimum eligible members that `CITY_WARS_CONFIG` defines, THEN THE Server SHALL reject matchmaking for that Club and THE Game_Client SHALL show the required member count.
6. IF a Club is already in an active War_Round, THEN THE Server SHALL reject a second matchmaking request for that Club.
7. WHEN a Club leader cancels matchmaking, THE Server SHALL remove the Club from the matching pool.
8. FOR ALL pairs of Clubs that matchmaking creates, THE Server SHALL ensure that each Club appears in at most one active War_Round (invariant).

### Requirement 7: City Wars attack actions

**User Story:** As a Club member, I want to attack rival members during a war, so that the score reflects combat instead of normal building.

#### Acceptance Criteria

1. WHEN a War_Round is active, THE Game_Client SHALL list the rival Club's member Cities as targets.
2. THE Server SHALL award War_Round points only for Attack_Actions, defence actions and Disaster_Card plays.
3. WHEN a Player builds, upgrades or produces in a normal way, THE Server SHALL award 0 War_Round points for that action.
4. WHEN a Player performs an Attack_Action against a rival member City, THE Server SHALL deduct the action's cost from the Player's inventory or currency, record the action, and add the action's points to the Player's Club score.
5. WHERE an Attack_Action has a cooldown in `CITY_WARS_CONFIG`, THE Server SHALL reject the same Attack_Action by the same Player until the cooldown ends.
6. IF the target City is not a member of the rival Club in the current War_Round, THEN THE Server SHALL reject the Attack_Action.
7. IF the War_Round is not active, THEN THE Server SHALL reject the Attack_Action.
8. WHEN a defence action is active on a target City, THE Server SHALL reduce the points of incoming Attack_Actions by the percentage in `CITY_WARS_CONFIG`.
9. WHEN a Player has taken damage from an Attack_Action, THE Game_Client SHALL show the damage on the affected buildings and SHALL let the Player repair them for a cost.
10. THE Engine SHALL apply Attack_Actions as deterministic functions of the City state, the action and a seed that the Server supplies.

### Requirement 8: Disaster cards and battle interface

**User Story:** As a Club member, I want to play Disaster_Cards and follow the battle live, so that wars feel like a game.

#### Acceptance Criteria

1. THE Game_Client SHALL provide a battle interface with the score of both Clubs, the countdown to the round end, a list of recent actions, and the Player's available Disaster_Cards and Attack_Actions.
2. WHEN a Player plays a Disaster_Card, THE Server SHALL consume the card, apply the disaster effect to the chosen target City for the card's duration, and add the card's points to the Player's Club score.
3. IF the Player does not own the selected Disaster_Card, THEN THE Server SHALL reject the play.
4. WHILE a Disaster_Card effect is active on a City, THE Game_Client SHALL display the effect icon, the remaining time and the affected buildings in that City.
5. WHEN a Disaster_Card effect ends, THE Server SHALL restore the affected City's production and income to their pre-effect rules.
6. THE Game_Client SHALL refresh the battle interface at an interval of 5 seconds or less while a War_Round is active.
7. WHEN a War_Round ends, THE Server SHALL decide the outcome with the existing tie and win rules, and THE Game_Client SHALL show the result with each Player's contribution and rewards.
8. WHEN the Game_Client reloads during an active War_Round, THE Game_Client SHALL restore the battle interface from Server data.

### Requirement 9: Monster Trouble

**User Story:** As a Club member, I want to fight a shared monster threat, so that Club members can cooperate as well as compete.

#### Acceptance Criteria

1. WHERE a Club is in Monster_Trouble mode, THE Server SHALL spawn one monster with a health value from `CITY_WARS_CONFIG` for the War_Round.
2. WHEN a Player performs a defence action against the monster, THE Server SHALL reduce the monster's health by the action's damage and record the Player's contribution.
3. WHILE the monster's health is above 0, THE Server SHALL apply the monster's damage effect to a random participating City at the interval that `CITY_WARS_CONFIG` defines.
4. WHEN the monster's health reaches 0 before the round ends, THE Server SHALL mark the Clubs as victorious and grant the Monster_Trouble rewards in proportion to each Player's contribution.
5. IF the round ends while the monster's health is above 0, THEN THE Server SHALL grant participation rewards only.
6. THE Game_Client SHALL render the monster, its health bar and its attack animation in the battle interface.
7. FOR ALL Monster_Trouble rounds, THE Server SHALL grant each reward key at most once per Account (idempotence).

## P1: Gameplay completeness

### Requirement 10: Six Themed_Regions with playable maps

**User Story:** As a Player, I want several themed regions that I can build in, so that my empire grows beyond the Capital_City.

#### Acceptance Criteria

1. THE Game SHALL provide six Themed_Regions, each with a name, a theme, an original map layout, a set of region-only materials and a Regional_Currency.
2. THE Game SHALL allow one Satellite_City per Themed_Region for each Account.
3. WHEN the Capital_City of an Account reaches level 25, THE Server SHALL unlock founding in the first Themed_Region.
4. WHEN the sum of Population across an Account's Cities reaches the Regional_Population_Milestone of the next Themed_Region, THE Server SHALL unlock founding in that region.
5. THE Game SHALL define the Regional_Population_Milestones in `lib/game/config.ts` in strictly increasing order.
6. IF a Player attempts to found a Satellite_City in a locked Themed_Region, THEN THE Server SHALL reject the request and THE Game_Client SHALL show the unlock condition and current progress.
7. THE Game_Client SHALL render each Satellite_City on its own map with the region's terrain, palette and props through `city-scene-3d.tsx`.
8. WHEN the Player switches between the Capital_City and a Satellite_City, THE Game_Client SHALL load the selected City within 3 seconds on a broadband connection and SHALL keep the other City's state unchanged.
9. THE Game SHALL provide in each Themed_Region residential zones, factories, crafting shops and materials that are specific to that region.
10. WHILE the Player is in a Satellite_City, THE Engine SHALL apply construction, production, collection and upgrade rules to that City independently of the Capital_City.
11. WHEN the Server settles elapsed time for an Account, THE Server SHALL settle each of the Account's Cities with its own last-settled timestamp.
12. WHEN the Player transfers items between Cities, THE Server SHALL apply the existing all-or-nothing transfer rules and SHALL conserve the total quantity of each item across both Cities.
13. THE Server SHALL replace the fixed level-10 unlock and the single-satellite limit in `lib/game/satellite.ts` with the rules in this requirement and SHALL keep existing satellite cities valid.

### Requirement 11: Specialization catalogue, Worship and Hot Spots

**User Story:** As a Player, I want a full catalogue of specializations including Worship and Hot Spots, so that I can theme districts and earn bonuses.

#### Acceptance Criteria

1. THE Game SHALL provide the Specializations Parks, Education, Entertainment, Gambling, Landmarks, Transportation, Worship and Hot_Spots, each with at least 6 buildings.
2. THE Game SHALL provide 7 Worship_Categories, each with at least 2 buildings, and SHALL give each category an original name and an original icon.
3. WHEN a Worship building is operational, THE Engine SHALL grant its bonus to Residential_Zones within its coverage radius.
4. THE Game SHALL provide at least 6 Hot_Spot buildings, each with a coverage radius and a bonus type of income, happiness or population capacity.
5. WHEN two Hot_Spots of the same bonus type overlap on a Residential_Zone, THE Engine SHALL apply the larger bonus only once.
6. THE Game_Client SHALL show each Specialization with its unlock Population, owned count and total bonus in the Build_Menu.
7. IF the Population is below a Specialization's unlock value, THEN THE Engine SHALL reject placement of that Specialization's buildings and THE Game_Client SHALL show the required Population.
8. WHEN a Specialization building is selected, THE Game_Client SHALL draw its coverage radius on the map.

### Requirement 12: Essential service coverage

**User Story:** As a Player, I want eight essential services with coverage and consequences, so that city planning matters.

#### Acceptance Criteria

1. THE Engine SHALL compute Service_Coverage for each Essential_Service: power, water, sewage, garbage, fire, police, health and education.
2. THE Game SHALL provide at least 3 service buildings with increasing coverage radius for each Essential_Service.
3. WHEN the Player opens the service overlay, THE Game_Client SHALL show covered and uncovered Residential_Zones for the selected Essential_Service.
4. WHILE a Residential_Zone lacks coverage from an Essential_Service, THE Engine SHALL apply the happiness penalty that `lib/game/config.ts` defines for that service.
5. WHILE a Residential_Zone lacks coverage from power or water for longer than the abandonment delay in `lib/game/config.ts`, THE Engine SHALL set the zone to the abandoned state.
6. THE Game_Client SHALL show per-service coverage percentage in the HUD with a value from 0 to 100.
7. WHEN a service building is placed, moved or demolished, THE Engine SHALL recompute coverage in the same action.
8. FOR ALL cities, the Service_Coverage of each Essential_Service SHALL be between 0 and 100 inclusive (invariant).

### Requirement 13: Cargo ship and crate loading

**User Story:** As a Player, I want to load a cargo ship crate by crate at a port, so that shipments feel like the original game's port loop.

#### Acceptance Criteria

1. THE Game SHALL provide a Port building that hosts one Cargo_Ship at a time.
2. WHEN a Cargo_Ship arrives, THE Server SHALL generate between 6 and 12 Crates, each with an item, a quantity and a reward.
3. THE Game_Client SHALL render the Cargo_Ship at the Port with each Crate visible and its state shown as pending or loaded.
4. WHEN the Player loads a Crate and the inventory covers the Crate, THE Server SHALL deduct the items, mark the Crate loaded, and animate the Crate moving onto the ship.
5. IF the inventory does not cover a Crate, THEN THE Server SHALL reject the load and THE Game_Client SHALL show the missing quantity.
6. WHEN all Crates of a Cargo_Ship are loaded, THE Server SHALL grant the sum of the Crate rewards and a ship bonus, and THE Cargo_Ship SHALL depart.
7. WHEN a Cargo_Ship's timer ends with unloaded Crates, THE Server SHALL depart the ship and grant the rewards of loaded Crates only.
8. WHEN the Player skips the wait for the next Cargo_Ship with City_Cash, THE Server SHALL deduct the skip cost and generate the next Cargo_Ship.
9. FOR ALL Cargo_Ships, a Crate SHALL be loaded at most once (idempotence under retried requests).

### Requirement 14: Design Challenges

**User Story:** As a Player, I want Design_Challenges with objectives and leagues, so that I have a creative long-term goal.

#### Acceptance Criteria

1. THE Server SHALL schedule Design_Challenges with a start time, an end time and between 3 and 8 objectives each.
2. WHEN the Player completes an objective, THE Server SHALL grant its Design_Currency amount exactly once.
3. THE Game_Client SHALL show each objective with a progress value, a target value and its Design_Currency reward.
4. THE Game SHALL provide a Design_Challenge reward track in which a Player spends Design_Currency to claim Blueprints and decorative buildings.
5. WHEN the Player claims a track reward with enough Design_Currency, THE Server SHALL deduct the cost and grant the reward.
6. IF the Player's Design_Currency is below a reward's cost, THEN THE Server SHALL reject the claim.
7. THE Game SHALL provide at least 5 Leagues, ordered from lowest to highest.
8. WHEN a Design_Challenge ends, THE Server SHALL rank participants within their League, promote the top 20 percent, demote the bottom 20 percent and grant League rewards.
9. WHEN a Blueprint is granted, THE Game_Client SHALL add its building design to the Build_Menu.
10. THE Game SHALL create every Design_Challenge objective, name and reward as original content.

### Requirement 15: Mayor's Pass

**User Story:** As a Player, I want a seasonal pass with several tracks, so that I have a reason to play every day of a season.

#### Acceptance Criteria

1. THE Game SHALL provide a Mayors_Pass per season with Free, Premium and Premium_Plus tracks of at least 30 tiers each.
2. WHEN the Player earns pass points through objectives, THE Server SHALL advance the Player's tier according to the tier thresholds in `lib/game/config.ts`.
3. WHEN the Player claims a tier reward on an unlocked track, THE Server SHALL grant that reward exactly once.
4. THE Game SHALL include in the tracks rewards of at least these types: Simoleons, City_Cash, materials, Special_Items, keys, a seasonal building and an exclusive decoration.
5. WHEN the Player completes a Simulated_Purchase of Premium_Track or Premium_Plus_Track, THE Server SHALL unlock the track and SHALL make previously earned tiers claimable.
6. IF the Player attempts to claim a Premium_Track reward on a locked track, THEN THE Server SHALL reject the claim.
7. WHEN a season ends, THE Server SHALL stop new claims for that Mayors_Pass and SHALL keep seasonal buildings the Player already owns.
8. THE Game_Client SHALL display each track in parallel columns with claimed, claimable and locked states.
9. THE Game SHALL make the Free track completable without any purchase.

### Requirement 16: Keys, special items and storage and land items

**User Story:** As a Player, I want keys and special items with clear uses, so that the item economy is deeper.

#### Acceptance Criteria

1. THE Game SHALL provide Platinum_Keys and Golden_Keys as Special_Items stored in the inventory.
2. WHEN the Player spends a Golden_Key or Platinum_Key on a keyed reward, THE Server SHALL deduct one key and grant a reward drawn from that tier's reward table.
3. IF the Player has no key of the required tier, THEN THE Server SHALL reject the keyed reward request.
4. THE Game SHALL provide a Special_Item catalogue of at least 25 items with an original name, a category, a source and a use.
5. THE Game SHALL provide Storage_Expansion_Items, each of which raises Storage_Capacity by an amount from `lib/game/config.ts`.
6. WHEN the Player uses a Storage_Expansion_Item, THE Server SHALL deduct the item and increase that City's Storage_Capacity by the item's amount.
7. THE Game SHALL provide Land_Expansion_Items, and WHEN the Player uses one on a locked Plot adjacent to an unlocked Plot, THE Server SHALL deduct the item and unlock that Plot.
8. IF the Player uses a Land_Expansion_Item on a Plot that is unlocked or not adjacent to an unlocked Plot, THEN THE Server SHALL reject the request.
9. THE Game_Client SHALL show each Special_Item with its count, its description and a use control where a use exists.

### Requirement 17: Premium store and regional currency economy

**User Story:** As a Player, I want a store and region currencies, so that spending choices span the whole game.

#### Acceptance Criteria

1. THE Game_Client SHALL provide a Premium_Store with sections for keys, storage items, land items, passes and bundles.
2. THE Premium_Store SHALL label every purchase as "Simulated" and SHALL charge only in-game currency or nothing.
3. WHEN the Player buys an item, THE Server SHALL deduct the price and grant the item in one transaction, and SHALL record the transaction in the ledger.
4. IF the Player's balance is below the price, THEN THE Server SHALL reject the purchase and leave balances unchanged.
5. THE Game SHALL NOT call any payment provider, collect card data or store payment tokens.
6. WHEN a Player earns Regional_Currency in a Themed_Region, THE Server SHALL credit it to that region's balance.
7. THE Game SHALL provide at least 5 goods in each Themed_Region that cost the Regional_Currency of that region only.
8. THE Game SHALL provide an exchange of Regional_Currency to Simoleons at a rate from `lib/game/config.ts` with a daily limit per Account.
9. FOR ALL purchases, the ledger entries SHALL sum to the change in balances (conservation property).

## P2: Visual and simulation parity

### Requirement 18: Larger catalogue and residential evolution

**User Story:** As a Player, I want many more buildings and products with visible growth, so that my city looks alive and varied.

#### Acceptance Criteria

1. THE Game SHALL provide at least 40 factory, store and crafting building types and at least 60 materials and products in total, with original names.
2. THE Game SHALL define each new building and product in `lib/game/config.ts` with cost, build time, inputs, outputs and unlock level.
3. THE Game_Client SHALL generate each building model as a Procedural_Model from code parameters.
4. THE Game SHALL provide at least 3 Procedural_Model variants for each residential building type.
5. WHEN a Residential_Zone moves to a higher upgrade level, THE Game_Client SHALL render the next Evolution_Stage, with at least 4 Evolution_Stages per residential type.
6. THE Game SHALL include in the repository no imported EA mesh, texture, icon, sound or text.
7. FOR ALL building types in the catalogue, THE Game_Client SHALL render a Procedural_Model without error (test over the full catalogue).
8. FOR ALL recipes, every input and output item SHALL exist in the item catalogue (invariant).

### Requirement 19: Route-based traffic

**User Story:** As a Player, I want vehicles that follow routes and react to congestion, so that road planning has visible consequences.

#### Acceptance Criteria

1. THE Engine SHALL replace the aggregate road load in `lib/game/traffic.ts` with a simulation of Vehicles that travel a Route from an origin building to a destination building.
2. WHEN a Vehicle is created, THE Engine SHALL choose the Route with the lowest cost, where cost is travel length plus a penalty that grows with Congestion on each road segment.
3. WHEN Congestion on a segment of a Route rises above 1.0, THE Engine SHALL recompute the Route of Vehicles that have not yet entered that segment, and SHALL choose an alternative if its cost is lower.
4. IF no connected road path exists between an origin and a destination, THEN THE Engine SHALL record an unreachable-destination Complaint for the origin building.
5. THE Game_Client SHALL render each Vehicle moving along its Route at a speed that depends on segment Congestion.
6. THE Engine SHALL cap the simulated Vehicle count at the value in `lib/game/config.ts` and SHALL scale trips for larger cities.
7. THE Game_Client SHALL show a Congestion heat overlay with at least three colour levels.
8. THE Engine SHALL compute Vehicle simulation deterministically from the City state, the elapsed time and a seed.
9. FOR ALL Cities, a Route SHALL consist only of connected road segments (invariant).
10. FOR ALL Cities and elapsed times, THE Engine SHALL produce the same Vehicle positions from the same inputs (determinism).

### Requirement 20: Streetcars, intersections and road upgrades

**User Story:** As a Player, I want streetcars and better road pieces, so that I can build efficient transport networks.

#### Acceptance Criteria

1. THE Game SHALL provide Streetcar_Stops and Streetcar_Line track pieces that the Player can place.
2. WHEN a Streetcar_Line connects at least two Streetcar_Stops, THE Engine SHALL run a Streetcar on that line and THE Game_Client SHALL render it moving between stops.
3. WHEN a Streetcar serves a Residential_Zone's nearest stop, THE Engine SHALL reduce the road demand of that zone by the factor in `lib/game/config.ts`.
4. THE Game_Client SHALL render each Intersection with a shape that matches the connected directions: end, corner, T and cross.
5. WHEN the Player upgrades a road segment, THE Engine SHALL raise its capacity to that of the next road type and SHALL charge the upgrade cost.
6. IF the Player upgrades a road segment that is already the highest type, THEN THE Engine SHALL reject the action.
7. WHEN a road segment is upgraded, THE Game_Client SHALL update the road mesh and its adjacent Intersections in the same frame.

### Requirement 21: Mobile and touch gameplay

**User Story:** As a Player on a phone or tablet, I want to play with touch on a layout that fits my screen, so that the game is fully usable without a mouse.

#### Acceptance Criteria

1. WHEN the viewport width is below 768 CSS pixels, THE Game_Client SHALL show the Compact_Layout with a bottom navigation bar and full-screen panels.
2. THE Game_Client SHALL support one-finger drag to pan, two-finger pinch to zoom and tap to select on the city scene.
3. WHEN the Player taps a build tile with a building selected, THE Game_Client SHALL show a placement preview with confirm and cancel controls.
4. THE Game_Client SHALL size every interactive control to at least 44 by 44 CSS pixels in the Compact_Layout.
5. THE Game_Client SHALL not require hover, right-click or keyboard input for any gameplay action.
6. WHILE the Game_Client runs on a viewport of 1024 CSS pixels or wider, THE Game_Client SHALL show the desktop layout with side panels.
7. WHEN the device orientation changes, THE Game_Client SHALL re-layout within 500 ms without losing the current selection.
8. THE Game_Client SHALL contain no horizontal page scroll at widths from 320 to 1920 CSS pixels.

### Requirement 22: Visual effects

**User Story:** As a Player, I want visible feedback for production, construction, upgrades and trades, so that the game feels responsive.

#### Acceptance Criteria

1. WHEN a production job finishes, THE Game_Client SHALL play a Visual_Effect at the building that lasts between 0.5 and 2 seconds.
2. WHILE a building is under construction, THE Game_Client SHALL render scaffolding or a progress animation on the building.
3. WHEN a building upgrade completes, THE Game_Client SHALL play an upgrade Visual_Effect at the building.
4. WHEN a Marketplace trade or a Contract settles, THE Game_Client SHALL play a trade Visual_Effect on the HUD currency or inventory element that changed.
5. WHERE the operating system reports a reduced-motion preference, THE Game_Client SHALL replace the Visual_Effects with static indicators.
6. WHILE more than 30 Visual_Effects are active, THE Game_Client SHALL skip new Visual_Effects of the lowest priority so that the frame rate stays at or above 30 frames per second on the reference mobile device.
7. THE Game_Client SHALL dispose of each Visual_Effect's resources when the effect ends.

## P3: Verification

### Requirement 23: Test suite reconciliation

**User Story:** As a maintainer, I want one trusted count of tests, so that a passing run means the whole project is verified.

#### Acceptance Criteria

1. THE Game SHALL provide a script that generates a Test_Manifest listing every `*.test.ts` and `*.test.tsx` file in the repository.
2. THE Game SHALL provide a test run that executes every file in the Test_Manifest.
3. WHEN the test run completes, THE Game SHALL print the number of files and tests executed, and the number of files and tests skipped.
4. IF the executed file count differs from the Test_Manifest count, THEN THE Game SHALL fail the run and list the missing files.
5. THE Game SHALL document the cause of the difference between 72 reported files with 198 tests and 142 test files, and SHALL record each excluded file with a reason.
6. THE Game SHALL separate tests that need PostgreSQL from pure tests, and SHALL run both groups in the continuous integration pipeline.
7. WHEN all tests run, THE Test_Suite SHALL finish with 0 failing tests.

### Requirement 24: Multi-account workflow tests

**User Story:** As a maintainer, I want end-to-end tests with several Accounts, so that integrations work from the API to the UI.

#### Acceptance Criteria

1. THE Test_Suite SHALL include a browser test in which two Accounts trade through a Marketplace Order, and the test SHALL assert the balances and inventories of both Accounts.
2. THE Test_Suite SHALL include a browser test in which one Account creates a Contract and another Account accepts it, and one in which the recipient declines it, and the test SHALL assert Escrow release.
3. THE Test_Suite SHALL include a browser test of the Friend flow: search, request, accept, visit, gift and remove.
4. THE Test_Suite SHALL include a browser test of Visit_Mode that asserts the visited buildings render and every build action is disabled.
5. THE Test_Suite SHALL include a browser test in which two Clubs match, attack, play a Disaster_Card and settle a War_Round.
6. THE Test_Suite SHALL include a test of each P1 flow: Satellite_City founding and production, Cargo_Ship loading, Design_Challenge claiming, Mayors_Pass claiming and Premium_Store purchase.

### Requirement 25: Concurrency tests

**User Story:** As a maintainer, I want proof that order matching holds under concurrent load, so that the economy never creates or loses items.

#### Acceptance Criteria

1. THE Test_Suite SHALL run at least 50 concurrent Order submissions against one PostgreSQL database for a single item.
2. FOR ALL concurrent runs, the total quantity of each item and each currency across all Accounts and open Orders SHALL equal the starting total (conservation).
3. FOR ALL concurrent runs, no Order SHALL be filled for more than its quantity.
4. FOR ALL matched trades, THE Server SHALL execute the trade at the resting Order's price, and the earlier of two equal-priced Orders SHALL fill first.
5. THE Test_Suite SHALL include a concurrency test in which two Accounts accept, decline or cancel the same Contract at the same time, and exactly one action SHALL succeed.
6. THE Test_Suite SHALL include a concurrency test in which two requests load the same Crate, and exactly one SHALL succeed.

### Requirement 26: Offline progression and cross-device saves

**User Story:** As a Player, I want my city to progress while I am away and to load the same on every device, so that I never lose progress.

#### Acceptance Criteria

1. WHEN an Account logs in after an absence, THE Server SHALL settle elapsed time for every City of that Account up to the offline cap in `lib/game/config.ts`.
2. THE Test_Suite SHALL assert that settling time in one step produces the same City as settling the same time in several steps (confluence property).
3. WHEN the same Account logs in on two devices, THE Server SHALL return the same City state to both.
4. WHEN two devices submit actions based on the same save version, THE Server SHALL accept one and reject the other with a version-conflict response, and THE Game_Client SHALL reload the latest state.
5. THE Test_Suite SHALL include a test in which an action on device A is visible on device B after B refreshes.
6. FOR ALL saves, serialising a City and then deserialising it SHALL produce an equal City (round-trip property).

### Requirement 27: Cross-device browser tests

**User Story:** As a maintainer, I want automated tests on desktop and mobile browsers, so that layout and touch regressions are caught.

#### Acceptance Criteria

1. THE Test_Suite SHALL run the main workflows on a desktop viewport of 1440 by 900 pixels and on a mobile viewport of 390 by 844 pixels.
2. THE Test_Suite SHALL run the mobile workflows with touch events, including tap, drag and pinch.
3. THE Test_Suite SHALL assert that no horizontal page scroll exists at widths 320, 390, 768, 1024 and 1440 pixels.
4. THE Test_Suite SHALL assert that the Marketplace, Contracts, Friends, Visit_Mode and City_Wars panels are usable in both layouts.
5. WHEN a browser test fails, THE Test_Suite SHALL save a screenshot of the failure.

### Requirement 28: Build, deployment and migration verification

**User Story:** As a maintainer, I want the production build, deployment and database migrations tested, so that release is safe.

#### Acceptance Criteria

1. THE Game SHALL complete a production build with 0 type errors and 0 lint errors.
2. THE Game SHALL apply all database migrations to an empty PostgreSQL database and reach the current schema version.
3. THE Game SHALL apply all database migrations to a database that holds data from the previous release without losing rows in existing tables.
4. THE Server SHALL expose the `/api/health` route that returns a success status only when the database is reachable and the schema version is current.
5. THE Test_Suite SHALL start the production build against a fresh database, register an Account, play one action in each major panel and read `/api/health`.
6. IF a migration fails, THEN THE Server SHALL roll back that migration and report the failing step.
7. THE Game SHALL document the environment variables that production deployment requires, and THE Server SHALL refuse to start in production when a required variable is missing.
8. THE Game SHALL keep the production deployment free of demo accounts and demo shortcuts.
