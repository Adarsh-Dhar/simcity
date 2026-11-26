# Requirements Document

## Introduction

This spec covers the next milestone after `simcity-buildit-parity`: turning the single-player browser city builder into the online "Mayor's Network". The parity spec is fully implemented (107 of 107 tasks) and delivers the single-player mechanics. This spec covers the remaining gap in five phases:

- **A. Validation** of the current implementation (dependency install, tests, production build, manual verification).
- **B. Online foundation**: real accounts, PostgreSQL storage, a server-authoritative simulation, secure sessions, cloud saves and migration of existing local saves.
- **C. Multiplayer trading**: a shared regional marketplace, direct contracts with escrow, and market history.
- **D. Shared world**: regional map, visits, friends, rankings, regional projects and regional events.
- **E. Additional content**: cargo shipments, citizen deals, more buildings and recipes, satellite cities, themed regions, competitions, seasons, landmarks, disasters, clubs, City Wars and visual polish.

### Current state (from codebase review)

- `lib/accounts.ts` stores accounts and city saves in browser `localStorage` under `mayors-network:accounts:v2`. Passwords are hashed with a double FNV-1a digest, which the file itself labels cosmetic. `SAVE_VERSION` is 5. `saveCity` runs in a debounced client saver. `loadCityResult` also applies a one-time dev grant of 10,000,000 Simoleons and 10,000 of each resource.
- `components/account-gate.tsx` hardcodes the user `demo_account` and has no login or registration screen.
- `lib/game/engine.ts` holds the pure-function simulation (`settle`, actions returning `ActionResult`, idempotency keys). It runs in the browser using `Date.now()` supplied by the client.
- `lib/game/trade.ts` implements Trade_Depot listings sold to simulated buyers (`settleTrade`, `MARKET`, `MARKET_REFERENCE_PRICES`, a 5% sell fee, a ±50% price band) and Global_Trade_HQ offers produced by `generateOffers`. `MARKET.contractMaxHours` and `MARKET.regionMinCities` exist in `config.ts` but have no behavior.
- `components/game-app.tsx` renders `region` and `rankings` as placeholders. There are no friends, clubs, chat, visits, shipments, citizen deals, disasters, seasons or competitions.
- The Vitest suite has 72 test files, 66 of them property-test files (`lib/game/__tests__/property-<N>.test.ts`, fast-check, at least 100 runs). The suite runs with `pnpm test`.

### Non-goals

- Individual citizen simulation and full vehicle traffic simulation remain approximations, as in `simcity-buildit-parity`.
- EA proprietary assets and branding, and real-money purchases, are out of scope.
- Native mobile clients are out of scope. Mobile browsers are in scope.

## Glossary

- **Game_Client**: The Next.js and React Three Fiber browser application.
- **Game_Server**: The server-side application that authenticates players, runs the Engine, and exposes the API.
- **Engine**: The pure-function simulation module (`lib/game/engine.ts` and related modules). After this milestone it runs only on the Game_Server for authoritative state.
- **API**: The HTTPS interface between Game_Client and Game_Server.
- **Database**: The PostgreSQL database that stores all persistent online state.
- **Player**: A registered human user.
- **Account**: A Player's credentials and profile record in the Database.
- **City**: A Player's persisted game state (`CityState`).
- **Session**: An authenticated, server-validated period of API access for one Account.
- **Session_Token**: The opaque secret that proves a Session.
- **Server_Time**: The Game_Server clock. It is the only time source for settlement, timers, expiry and ordering.
- **Action**: A Player-initiated state change sent to the API (place building, craft, list item, and so on).
- **Action_Result**: The Game_Server response to an Action, either the new state or a typed error code.
- **Idempotency_Key**: A client-generated unique string that makes repeated submissions of one Action have a single effect.
- **Ledger**: The append-only record of every currency and item change, with the cause and Server_Time.
- **Local_Save**: A City stored in browser `localStorage` by the pre-online game.
- **Save_Migration**: The one-time conversion of a Local_Save into a cloud City.
- **Schema_Version**: The integer version of the City shape.
- **Marketplace**: The shared regional exchange where Players trade Materials and Items.
- **Sell_Listing**: A Player's offer to sell a quantity of one item at a fixed unit price.
- **Buy_Order**: A Player's offer to buy a quantity of one item at a maximum unit price.
- **Order_Book**: The set of open Sell_Listings and Buy_Orders for one item in one Region.
- **Matching_Engine**: The Game_Server component that pairs Buy_Orders with Sell_Listings by price-time priority.
- **Trade_Execution**: One matched transfer of items and currency between two Players.
- **Escrow**: Items or currency held by the Game_Server for a Trade_Contract, a Sell_Listing or a Buy_Order until settlement or return.
- **Trade_Contract**: A direct, named agreement between two Players to exchange specified items and currency, held in Escrow.
- **Price_Statistics**: Aggregated Trade_Execution data per item and Region: last price, daily high, daily low, daily volume and 7-day average.
- **Region**: A shared map holding a group of Cities.
- **Region_Map**: The Game_Client view of a Region's Cities.
- **Visit**: A read-only view of another Player's City.
- **Friend**: A Player linked to another Player by an accepted friend request.
- **Leaderboard**: A ranked list of Players or Clubs by a named metric.
- **Regional_Project**: A shared construction goal that multiple Players in a Region contribute materials to.
- **Regional_Event**: A time-limited competition or task shared by a Region.
- **Cargo_Shipment**: A timed delivery task that exchanges items for Simoleons, City_Cash or Special_Items.
- **Citizen_Deal**: A request from a simulated citizen for specific items in return for a reward.
- **Satellite_City**: An additional City owned by one Player, with its own grid and inventory.
- **Themed_Region**: A Region with a regional specialization that changes its production.
- **Design_Competition**: A time-limited contest in which Players submit a City layout and other Players vote.
- **Season**: A fixed period with a tiered reward track.
- **Landmark**: A special building with a unique bonus.
- **Disaster**: A random or scheduled hazard that damages buildings in a City.
- **Club**: A Player-run group with membership, roles and chat.
- **Club_Chat**: The message channel of one Club.
- **City_Wars**: A scheduled competition between two Clubs.
- **Rate_Limit**: A per-Account or per-address ceiling on requests in a time window.
- **Simoleons**, **City_Cash**, **Special_Item**, **Inventory**, **Plot**, **Building_Plan**: As defined in `simcity-buildit-parity`.

## Requirements

### Requirement 1: Dependency install and test suite validation

**User Story:** As a developer, I want the current codebase to install and pass its full test suite from the lockfile, so that online work starts from a known-good baseline.

#### Acceptance Criteria

1. WHEN `pnpm install --frozen-lockfile` runs in a clean checkout, THE Build_Pipeline SHALL complete with exit code 0 and leave `pnpm-lock.yaml` byte-for-byte unchanged.
2. IF `pnpm install --frozen-lockfile` fails or would modify `pnpm-lock.yaml`, THEN THE Build_Pipeline SHALL exit with a non-zero code, print an error message identifying the lockfile mismatch or the failing package, and leave `pnpm-lock.yaml` unchanged.
3. WHEN `pnpm test` runs, THE Test_Suite SHALL execute all 72 test files, including the 66 property-test files, and report zero failing tests, zero skipped tests, and exit code 0.
4. IF a test in the Test_Suite fails, THEN THE Developer SHALL record the failing test name, the test file path, and the root cause in the Validation_Report, and fix the cause in the code or the test.
5. THE Test_Suite SHALL run each property test with at least 100 generated cases.
6. WHEN a property test fails, THE Test_Suite SHALL print the fast-check seed and the shrunk counterexample.
7. WHEN the Test_Suite passes after fixes, THE Validation_Report SHALL list each fix with its file path, the failing test name it resolves, and the reason for the change.

### Requirement 2: Production build validation

**User Story:** As a developer, I want the production build to compile without errors, so that the application can be deployed.

#### Acceptance Criteria

1. WHEN `pnpm build` runs on a clean checkout with dependencies installed, THE Build_Pipeline SHALL complete with exit code 0 within 300 seconds.
2. IF `pnpm build` exits with a non-zero code or reports a TypeScript or compile error, THEN THE Build_Pipeline SHALL report the failing file path and line number, and THE Developer SHALL fix the error and re-run `pnpm build` until it completes with exit code 0.
3. WHEN `pnpm build` completes, THE Build_Pipeline SHALL report zero TypeScript errors with the `strict` setting enabled in `tsconfig.json`.
4. WHEN `pnpm build` completes, THE Build_Pipeline SHALL produce the production output used by `pnpm start`.
5. WHEN the production server starts through `pnpm start` and the Game_Client page is loaded in a browser, THE Game_Client SHALL render the city view within 10 seconds with zero uncaught errors and zero `console.error` entries in the browser console.
6. IF `pnpm start` is run without a completed production build, THEN THE Build_Pipeline SHALL exit with a non-zero code and an error message indicating that no production build exists.

### Requirement 3: Manual validation of parity mechanics

**User Story:** As a developer, I want a recorded manual verification of every parity mechanic, so that defects that automated tests cannot see are found before the online work builds on them.

#### Acceptance Criteria

1. THE Validation_Report SHALL contain one checklist item for each of the following mechanics: residential Building_Plans, factory recipes, commercial recipes, production timers, Plot expansion, road drawing, road upgrading, service networks, complaints, abandonment, trading, achievements, events and save migration.
2. WHEN a checklist item is verified, THE Validation_Report SHALL record for that item the browser name and version, the viewport width and height in px, the save used (fresh or migrated from Schema_Version 1, 2, 3 or 4), the date of verification, and a result of pass or fail.
3. THE Validation_Report SHALL record each checklist item as verified on a fresh save and on one save migrated from each Schema_Version 1, 2, 3 and 4, giving 5 save variants per item.
4. THE Validation_Report SHALL record each checklist item as verified on at least one desktop viewport of 1280 px width or more and on at least one mobile viewport of 480 px width or less.
5. THE Validation_Report SHALL record each checklist item as verified on the current stable release of Chrome, Firefox and Safari on desktop, of Safari on iOS, and of Chrome on Android, with the version numbers of those releases recorded.
6. IF a checklist item fails, THEN THE Developer SHALL record a defect containing the checklist item, the environment from criterion 2, the numbered reproduction steps, the expected result and the actual result, and SHALL either fix the defect and re-verify the item with a pass result, or record a deferral stating the reason and the approver, before any Requirement 5 work begins.
7. IF a checklist item is not verified for a required browser, viewport or save variant, THEN THE Validation_Report SHALL mark that item as not verified with a stated reason, and Requirement 5 work SHALL NOT begin until each such item is verified or has a recorded deferral.
8. WHILE the viewport width is 480 px or less, THE Game_Client SHALL display every Build_Menu control and every panel control with a touch target of at least 44 px by 44 px.

### Requirement 4: Remove demo shortcuts from production

**User Story:** As a player, I want no hidden grants or shared demo account in the live game, so that the economy is fair.

#### Acceptance Criteria

1. WHERE the environment is production, THE Game_Server SHALL create each new City with Simoleons and resource quantities equal to the configured new-City values, and SHALL apply no additional grants of Simoleons or resources at City creation, at Account creation, or at sign-in.
2. WHERE the environment is development, THE Game_Server SHALL create the `demo_account` Account at startup if it does not already exist.
3. WHERE the environment is production, THE Game_Server SHALL NOT create the `demo_account` Account and SHALL NOT retain a `demo_account` Account created before production mode was enabled.
4. WHERE the environment is production, THE Game_Client build output SHALL contain zero hardcoded usernames, passwords, or Session_Token values, and zero references to `demo_account`.
5. WHEN a new City is created in production, THE Game_Server SHALL initialize it with exactly the values returned by `createInitialCity` and SHALL add no demo fixtures (pre-placed buildings, pre-filled inventory, pre-completed achievements, or pre-set Simoleon balances beyond the configured new-City values).
6. IF a request in production attempts to sign in as `demo_account`, THEN THE Game_Server SHALL reject the request with an authentication-failure response, SHALL create no Session_Token, and SHALL leave all existing Account and City data unchanged.

### Requirement 5: Registration

**User Story:** As a new player, I want to register an account, so that my city is saved to my identity.

#### Acceptance Criteria

1. WHEN a registration request is received with a username, an email address and a password that all pass validation, THE Game_Server SHALL create an Account and an initial City in one Database transaction and return a success response identifying the new Account within 2000 ms at the 95th percentile.
2. IF the username is not 3 to 16 characters of ASCII letters (A-Z, a-z), digits (0-9) or underscores, THEN THE Game_Server SHALL reject the registration with the error code `invalid_username`, create no Account or City, and leave existing data unchanged.
3. IF the email address is not a syntactically valid address of at most 254 characters, THEN THE Game_Server SHALL reject the registration with the error code `invalid_email`, create no Account or City, and leave existing data unchanged.
4. IF the password is shorter than 10 characters or longer than 128 characters, THEN THE Game_Server SHALL reject the registration with the error code `invalid_password`, create no Account or City, and leave existing data unchanged.
5. IF the username or email address already exists, compared case-insensitively, THEN THE Game_Server SHALL reject the registration with the error code `already_exists`, create no Account or City, and leave the existing Account unchanged.
6. THE Game_Server SHALL store each password only as a salted hash from a memory-hard algorithm (Argon2id, or scrypt where Argon2id is unavailable) with a unique random salt of at least 16 bytes per Account, and SHALL NOT store the plaintext password in any persisted record.
7. IF registration fails after the Account row is written, THEN THE Game_Server SHALL roll back the Database transaction so that no Account exists without an initial City, and SHALL reject the registration with an error response indicating that registration failed.
8. FOR ALL valid registration inputs, registering then logging in with the same credentials SHALL succeed (round-trip property).
9. IF two registration requests with the same username, compared case-insensitively, arrive concurrently, THEN THE Game_Server SHALL create exactly one Account, complete one request successfully, and reject the other with the error code `already_exists`.
10. IF more than one registration input is invalid, THEN THE Game_Server SHALL reject the registration with the error code of the first failing check in this order: `invalid_username`, `invalid_email`, `invalid_password`, `already_exists`.

### Requirement 6: Login, sessions and logout

**User Story:** As a returning player, I want to log in and stay signed in securely, so that I can play across devices without exposing my account.

#### Acceptance Criteria

1. WHEN a login request has a username or email and the matching password, THE Game_Server SHALL create a Session, return the Session_Token in a cookie that is `HttpOnly`, `Secure` and `SameSite=Lax`, and complete the request within 1000 ms at the 95th percentile.
2. IF a login request has a password that does not match, or a username or email that matches no Account, THEN THE Game_Server SHALL create no Session and SHALL return the error code `invalid_credentials` with an identical response shape in both cases, and the response times for the two cases SHALL differ by no more than 100 ms at the median.
3. THE Game_Server SHALL generate each Session_Token from a cryptographically secure random source with at least 128 bits of entropy.
4. THE Game_Server SHALL store only a hash of each Session_Token in the Database, and SHALL NOT store or log the plaintext Session_Token.
5. IF a Session has had no authenticated request for 30 days (2,592,000 seconds), THEN THE Game_Server SHALL treat the Session as expired, reject its requests with the error code `unauthenticated`, and delete the Session.
6. WHEN a Player logs out, THE Game_Server SHALL delete the Session, clear the Session_Token cookie in the response, and reject that Session_Token with the error code `unauthenticated` on every later request.
7. WHEN a Player changes the password, THE Game_Server SHALL delete every Session of that Account other than the Session that made the request.
8. WHEN a login succeeds, THE Game_Server SHALL issue a new Session_Token and invalidate any Session_Token presented with the login request, so that the previous Session_Token is rejected with the error code `unauthenticated` on every later request.
9. IF a request to an authenticated endpoint carries a missing, malformed, unknown or expired Session_Token, THEN THE Game_Server SHALL return HTTP status 401 with the error code `unauthenticated` and SHALL change no state.
10. IF a request that changes state carries neither a valid CSRF token nor an `Origin` header matching the Game_Server origin, THEN THE Game_Server SHALL reject the request with the error code `forbidden_origin` and SHALL change no state.
11. IF 5 consecutive login requests for one username fail within a 15-minute window, THEN THE Game_Server SHALL reject further login requests for that username, including requests with the correct password, with the error code `rate_limited` until 15 minutes (900 seconds) after the most recent failure.
12. WHEN a login succeeds for a username, THE Game_Server SHALL reset the consecutive failure count for that username to 0.

### Requirement 7: Request validation and rate limiting

**User Story:** As an operator, I want every request validated and throttled, so that malformed or abusive input cannot corrupt state or exhaust resources.

#### Acceptance Criteria

1. WHEN the Game_Server receives an API request, THE Game_Server SHALL validate the request body against a declared schema (types, numeric ranges, string lengths, enumerations) before reading any state for the purpose of changing it.
2. IF a request body fails schema validation, THEN THE Game_Server SHALL return the error code `invalid_request` with the names of all failing fields and SHALL leave the Database unchanged.
3. IF a request body is larger than 256 KiB (262,144 bytes), THEN THE Game_Server SHALL reject the request with HTTP status 413 before parsing the body and SHALL leave the Database unchanged.
4. THE Game_Server SHALL access the Database only through parameterized queries, so that player-supplied values are never concatenated into query text.
5. WHEN the Game_Server receives player-supplied text (city names, Club names, chat messages, contract notes), THE Game_Server SHALL either reject the text with the error code `invalid_request` or store it with HTML control characters (`<`, `>`, `&`, `"`, `'`) escaped, so that the Game_Client renders the text as plain text and never as HTML or script.
6. IF an Account sends more than 120 Action requests within a 60-second window, THEN THE Game_Server SHALL reject each further Action request from that Account in that window with HTTP status 429, a `Retry-After` header giving the remaining window time in whole seconds (1 to 60), and no change to the Database.
7. IF a single network address sends more than 20 unauthenticated requests within a 60-second window, THEN THE Game_Server SHALL reject each further unauthenticated request from that address in that window with HTTP status 429, a `Retry-After` header giving the remaining window time in whole seconds (1 to 60), and no change to the Database.
8. THE Game_Server SHALL read secrets (database credentials, signing keys) from environment configuration only.
9. THE Game_Server SHALL write no secret, password or Session_Token to any log.
10. FOR ALL generated request bodies that violate the declared schema, THE Game_Server SHALL return an error response with a 4xx HTTP status and SHALL leave the Database unchanged (error-condition property).

### Requirement 8: PostgreSQL schema and persistence

**User Story:** As a player, I want my city and records stored durably, so that I never lose progress.

#### Acceptance Criteria

1. THE Database SHALL contain tables for Accounts, Sessions, Cities, the Ledger, Marketplace orders, Trade_Executions, Trade_Contracts, Friends, Clubs and Region membership.
2. THE Database SHALL enforce uniqueness of Account username and of Account email, each compared case-insensitively, with unique indexes.
3. IF a write would create an Account whose username or email matches an existing Account case-insensitively, THEN THE Database SHALL reject the write, and THE Game_Server SHALL return an error indicating a duplicate username or email and leave the existing Account unchanged.
4. THE Database SHALL store each City with a non-negative integer Schema_Version and a non-negative integer version counter used for optimistic concurrency control.
5. WHEN the Game_Server commits a write to a City, THE Game_Server SHALL increment that City's version counter by exactly 1.
6. IF a City write specifies a version counter that differs from the stored version counter, THEN THE Game_Server SHALL reject the write, leave the City and Ledger unchanged, and return an error indicating a version conflict.
7. THE Game_Server SHALL apply schema changes through ordered, versioned migration scripts, each executed exactly once, in ascending version order.
8. IF a migration script fails, THEN THE Game_Server SHALL roll back that migration, leave previously applied migrations in place, not accept any requests, and exit with an error indicating the failed migration version.
9. IF the Game_Server loads a City whose Schema_Version is greater than the highest Schema_Version the Game_Server supports, THEN THE Game_Server SHALL leave the City unmodified and return the error code `newer_version`.
10. FOR ALL valid Cities, deserializing the result of serializing a City to its Database form SHALL produce a City equal to the original in every field (round-trip property).
11. WHEN the Game_Server processes an Action that changes a City, THE Game_Server SHALL commit the City update and all of that Action's Ledger entries in a single Database transaction.
12. IF any part of the transaction for an Action fails, THEN THE Game_Server SHALL roll back the City update and all Ledger entries of that Action, and return an error indicating the Action was not applied.

### Requirement 9: Server-authoritative simulation and time

**User Story:** As a player, I want the server to run the simulation, so that nobody can cheat by changing the client or the device clock.

#### Acceptance Criteria

1. THE Game_Server SHALL run the Engine for every Action and every settlement.
2. THE Game_Client SHALL NOT write City state to the Database.
3. THE Game_Server SHALL use Server_Time for every timer, expiry, production completion and settlement, and SHALL ignore any client-supplied timestamp.
4. WHEN an Action request arrives with a valid Session, THE Game_Server SHALL settle the City from its last settlement time to Server_Time before validating and applying the Action.
5. WHEN the Game_Client loads a City, THE Game_Server SHALL return the City settled to Server_Time together with Server_Time itself, within 2 seconds for 95% of requests.
6. WHILE a timer countdown is displayed, THE Game_Client SHALL compute the displayed remaining time from its clock offset to the most recently returned Server_Time, SHALL update the display at least once per second, and SHALL replace displayed values with the server-returned values on every server response.
7. IF an Action fails validation in the Engine, THEN THE Game_Server SHALL return an Action_Result containing an error code identifying the failed rule, SHALL leave the City unchanged, and SHALL NOT consume the Action's Idempotency_Key as applied.
8. THE Game_Server SHALL cap offline settlement at `SIMULATION.settleCapHours` hours of elapsed time, so that any elapsed time beyond that cap produces no additional production, income or timer progress.
9. FOR ALL Cities and Server_Time values T, settling to T through the Game_Server SHALL produce a City equal to the City produced by calling the Engine directly with T (model-based property).
10. IF the Game_Client sends a request while its Session is valid and the City version it supplies differs from the stored City version, THEN THE Game_Server SHALL return the error code `version_conflict` with the current City and Server_Time, apply no Action, and leave the City unchanged.
11. WHEN an Action carries an Idempotency_Key that the Game_Server has already applied for that Account, THE Game_Server SHALL return the stored Action_Result unchanged and SHALL apply no second change to the City.
12. THE Game_Server SHALL retain each Idempotency_Key for at least 24 hours after the Action it identifies was applied.
13. IF an Action request arrives without a valid Session, THEN THE Game_Server SHALL reject it with an authentication error code, apply no Action, and leave the City unchanged.

### Requirement 10: Server-authoritative currency and inventory transactions

**User Story:** As a player, I want my balances and items to change only through validated transactions, so that duplication and negative balances are impossible.

#### Acceptance Criteria

1. WHEN an Action changes Simoleons, City_Cash, Special_Items or Inventory quantities, THE Game_Server SHALL write one Ledger entry per changed currency or item in the same transaction as the change, with Account, currency or item, signed amount, cause and Server_Time.
2. THE Game_Server SHALL keep every currency balance and item quantity at or above 0 and at or below its configured cap after every transaction.
3. IF an Action would make a balance negative or exceed its configured cap or Storage_Capacity, THEN THE Game_Server SHALL reject the whole Action with an error code identifying the violated limit, change no balance or quantity, and write no Ledger entry.
4. IF two or more Actions for one City arrive concurrently, THEN THE Game_Server SHALL apply them one at a time, so that the final balances equal those of some serial order of the Actions, and SHALL write each Action's Ledger entries contiguously.
5. FOR ALL sequences of Actions on a City, THE Game_Server SHALL ensure that, for each currency and item, the sum of Ledger entry signed amounts equals the final balance minus the initial balance (conservation property).
6. IF a request contains a field that sets a balance, quantity, or price of a system-priced item directly, THEN THE Game_Server SHALL reject the request with an error code, change no balance, quantity or price, and write no Ledger entry.
7. WHEN a request is replayed with the same Idempotency_Key and the same Account, THE Game_Server SHALL write no additional Ledger entries, change no balance or quantity, and return the same result as the original request.
8. IF a request is received with an Idempotency_Key already used by the same Account for a request with different content, THEN THE Game_Server SHALL reject it with an error code, change no balance or quantity, and write no Ledger entry.

### Requirement 11: Cloud saves and client synchronization

**User Story:** As a player, I want to resume on any device, so that my city is the same everywhere.

#### Acceptance Criteria

1. WHEN the Player logs in on a device, THE Game_Client SHALL load the City from the Game_Server and SHALL NOT read City data from `localStorage`.
2. WHEN an Action succeeds, THE Game_Server SHALL commit the new City to the Database before it returns the Action_Result.
3. IF the Database commit for an Action fails, THEN THE Game_Server SHALL return an Action_Result indicating failure, SHALL leave the stored City unchanged, and SHALL NOT return a success Action_Result.
4. WHILE the Game_Client has no connection to the Game_Server, THE Game_Client SHALL display a connection-lost notice within 2 seconds of detecting the loss and SHALL reject each new Action without sending it, showing a message that the Action was rejected because the connection is lost.
5. WHEN the connection to the Game_Server is restored, THE Game_Client SHALL reload the City from the Game_Server within 5 seconds and SHALL remove the connection-lost notice once the City is loaded.
6. IF an Action request fails with a network error, THEN THE Game_Client SHALL retry the request once, within 3 seconds of the failure, using the same Idempotency_Key.
7. IF the retry of an Action request also fails, THEN THE Game_Client SHALL display an error message indicating the Action failed, and SHALL keep its current City unchanged.
8. WHEN a Player is logged in on two devices, THE Game_Server SHALL serve the same City version to both devices.
9. IF the Game_Server receives an Action based on a City version that differs from the stored City version, THEN THE Game_Server SHALL reject the Action without changing the stored City and SHALL return `version_conflict` together with the current City.
10. WHEN the Game_Client receives `version_conflict`, THE Game_Client SHALL replace its City with the City returned in the response within 1 second of receipt.

### Requirement 12: Migration of existing local saves

**User Story:** As an existing player, I want my current browser city moved to my new account, so that I keep my progress.

#### Acceptance Criteria

1. WHEN a Player logs in for the first time and a Local_Save exists in the browser, THE Game_Client SHALL display a prompt offering to upload the Local_Save to the Account, with an accept action and a decline action.
2. WHEN the Player declines the upload prompt, THE Game_Client SHALL keep the Local_Save unchanged, SHALL NOT send it to the Game_Server, and SHALL offer the upload again at the next login until a Save_Migration succeeds.
3. WHEN the Player accepts, THE Game_Client SHALL send the Local_Save to the Game_Server, and THE Game_Server SHALL migrate it with `migrateCity` and replace the Account's initial City only if the Account City is unmodified, returning the migrated City to the Game_Client within 5 seconds.
4. IF the Account City has progress beyond its initial state, THEN THE Game_Server SHALL reject the upload with the error code `city_exists`, keep the Account City unchanged and return it.
5. THE Game_Server SHALL validate every uploaded Local_Save with the strict v5 shape check, SHALL cap every balance, quantity and level at the configured maximum values, and SHALL reject a Local_Save that fails validation with the error code `invalid_save` and no change to the Account City.
6. THE Game_Server SHALL remove the one-time dev grant from uploaded saves and SHALL ignore any grant flags sent by the client.
7. IF the Local_Save was created by a Schema_Version greater than the current Schema_Version, THEN THE Game_Server SHALL reject it with the error code `newer_version` and change no state.
8. IF Save_Migration fails for any reason, THEN THE Game_Server SHALL leave the Account City unchanged and return an error response, and THE Game_Client SHALL keep the Local_Save intact and display an error message indicating that the migration failed.
9. WHEN Save_Migration succeeds, THE Game_Client SHALL keep the Local_Save under a backup key for at least 30 days and SHALL NOT load it as the active City again.
10. IF an Account already has one successful Save_Migration, THEN THE Game_Server SHALL reject any further Save_Migration for that Account with an error response and keep the Account City unchanged.
11. FOR ALL valid Local_Saves of Schema_Version 1 to 5, the migrated cloud City SHALL preserve all buildings, inventory quantities and progression within the configured caps (invariant property).
12. FOR ALL valid Local_Saves, migrating a Local_Save that is already at the current Schema_Version then migrating again SHALL produce an equivalent City (idempotence property).

### Requirement 13: Marketplace listings and orders

**User Story:** As a trader, I want to post sell listings and buy orders on a shared market, so that I trade with real players.

#### Acceptance Criteria

1. WHEN a Player submits a Sell_Listing or Buy_Order, IF the City has a placed Trade_Depot, THEN THE Game_Server SHALL accept the submission for validation.
2. IF a Player submits a Sell_Listing or Buy_Order and the City has no placed Trade_Depot, THEN THE Game_Server SHALL reject the submission with an error indicating a Trade_Depot is required, and THE Game_Server SHALL leave the Inventory, Simoleons, and Escrow unchanged.
3. WHEN a valid Sell_Listing is created, THE Game_Server SHALL move the listed quantity from the Inventory into Escrow in the same transaction.
4. WHEN a valid Buy_Order is created, THE Game_Server SHALL move the maximum payment, quantity times unit price, from the Player's Simoleons into Escrow in the same transaction.
5. IF the unit price is outside the price band of `MARKET.priceBandFraction` around the item reference price, THEN THE Game_Server SHALL reject the order with the error code `price_out_of_band`, and THE Game_Server SHALL leave the Inventory, Simoleons, and Escrow unchanged.
6. IF the quantity is not an integer from 1 to the per-order maximum inclusive, or the Inventory holds less than the listed quantity for a Sell_Listing, or the Player's Simoleons are less than the maximum payment for a Buy_Order, THEN THE Game_Server SHALL reject the order with the error code `invalid_request`, and THE Game_Server SHALL leave the Inventory, Simoleons, and Escrow unchanged.
7. IF the Player has no free listing slot, THEN THE Game_Server SHALL reject the order with the error code `slots_full`, and THE Game_Server SHALL leave the Inventory, Simoleons, and Escrow unchanged.
8. IF the Player owns a Sell_Listing and a Buy_Order for the same item in one Region, and the Buy_Order unit price is greater than or equal to the Sell_Listing unit price, THEN THE Game_Server SHALL reject the second order with the error code `self_trade`, and THE Game_Server SHALL leave the Inventory, Simoleons, and Escrow unchanged.
9. WHEN the Player cancels an open order, THE Game_Server SHALL return the remaining Escrow to the Player in the same transaction and set the order status to cancelled.
10. WHEN an order reaches its expiry time on Server_Time, THE Game_Server SHALL return the remaining Escrow to the Player in the same transaction and set the order status to expired, and items that do not fit in the Inventory SHALL go to the return queue.
11. WHEN the Order_Book for an item is displayed, THE Game_Client SHALL show up to 10 price levels on the buy side and up to 10 price levels on the sell side, ordered from the best price outward.
12. WHEN a Trade_Execution occurs, THE Game_Server SHALL deduct the `MARKET.sellFeeFraction` fee from the seller's proceeds of that Trade_Execution, rounded down to a whole Simoleon, before crediting the seller.

### Requirement 14: Order matching

**User Story:** As a trader, I want fair, deterministic matching, so that the best prices fill first and ties go to the earliest order.

#### Acceptance Criteria

1. WHEN a new order is accepted, THE Matching_Engine SHALL match it against the opposite side of the Order_Book for the same item and Region before the Database transaction that accepts the order commits.
2. WHERE a Buy_Order unit price is greater than or equal to a Sell_Listing unit price and both orders have the same item and Region, THE Matching_Engine SHALL match the Buy_Order and the Sell_Listing.
3. WHEN several orders can match, THE Matching_Engine SHALL select the best price first (the lowest price for a buyer and the highest price for a seller), SHALL break price ties by the earliest creation time, and SHALL break remaining ties by the lowest order id.
4. WHEN two orders match, THE Matching_Engine SHALL execute at the unit price of the order that was resting in the Order_Book.
5. WHEN a Trade_Execution occurs, THE Matching_Engine SHALL, in one Database transaction, transfer the executed quantity of items to the buyer, transfer the sale proceeds minus fees to the seller, and refund the buyer (Escrow unit price minus execution unit price) multiplied by the executed quantity.
6. WHEN an order matches in part, THE Matching_Engine SHALL keep the unmatched remainder in the Order_Book with its original creation time and original order id, and SHALL reduce its remaining quantity by the executed quantity.
7. IF any step of a Trade_Execution fails, THEN THE Matching_Engine SHALL roll back the whole Trade_Execution so that no item or Simoleons move, SHALL leave both orders unchanged in the Order_Book, and SHALL return an error indication to the submitter.
8. IF two requests that match the same resting order arrive concurrently, THEN THE Game_Server SHALL process them one at a time, and THE total executed quantity against that order SHALL NOT exceed its remaining quantity at the start of processing.
9. WHEN a new order is submitted with a quantity of 0 or a unit price of 0 or less, THE Matching_Engine SHALL reject the order without matching and SHALL return an error indication identifying the invalid field.
10. FOR ALL sets of orders, THE total quantity of each item across Inventories, Escrow and return queues SHALL be the same before and after matching (conservation property).
11. FOR ALL sets of orders, THE total Simoleons across balances, Escrow and fees SHALL be the same before and after matching (conservation property).
12. FOR ALL sets of orders, THE Matching_Engine SHALL leave no resting Buy_Order and Sell_Listing pair with the same item and Region where the buy price is greater than or equal to the sell price (invariant property).
13. FOR ALL sequences of orders submitted in the same order, THE Matching_Engine SHALL produce the same Trade_Executions (determinism property).
14. THE Matching_Engine SHALL expose a pure matching function that takes an Order_Book and a new order and returns the executions and the resulting Order_Book, so that the function can be tested without a Database.
15. FOR ALL Order_Books, THE Database-backed Matching_Engine SHALL produce the same executions as the pure matching function (model-based property).

### Requirement 15: Trade_Depot and Global_Trade_HQ become player-driven

**User Story:** As a trader, I want the Trade_Depot and Global_Trade_HQ to use real players' orders instead of simulated buyers, so that prices come from the market.

#### Acceptance Criteria

1. WHILE the online Marketplace is enabled, THE Game_Server SHALL NOT execute `settleTrade` simulated purchases for any Sell_Listing, and SHALL leave the quantity and price of every Sell_Listing unchanged by simulated purchases.
2. WHEN a Player submits a sell or buy form in the Trade_Depot panel with an item, an integer quantity of 1 to 999 and a price of 1 to 999,999 coins per unit, THE Trade_Depot panel SHALL create a Sell_Listing or Buy_Order on the Marketplace and display it in the Player's open orders within 2 seconds.
3. IF a Player submits a Trade_Depot order with a quantity or price outside the allowed range, a missing item, or insufficient goods or coins to cover it, THEN THE Trade_Depot panel SHALL reject the order, display an error message indicating the reason, and leave the Player's inventory, coins and open orders unchanged.
4. WHEN a Player opens the Global_Trade_HQ panel, THE Global_Trade_HQ panel SHALL display the open Sell_Listings from other Players in the Player's Region, and SHALL NOT display offers produced by `generateOffers`.
5. WHEN a Player buys a quantity from a Global_Trade_HQ listing, THE Game_Server SHALL create a Buy_Order for that quantity at the listing price and submit it to the Matching_Engine for execution.
6. IF a Global_Trade_HQ listing is sold out or removed before the Player's Buy_Order is matched, THEN THE Game_Server SHALL reject the purchase, display an error message indicating the listing is no longer available, and leave the Player's coins unchanged.
7. WHERE the Marketplace has no open Sell_Listing for a Special_Item in the Player's Region, THE Global_Trade_HQ SHALL offer that Special_Item from the municipal exchange at the reference price adjusted by `municipalExchangeSpread`.
8. WHEN the Game_Server migrates an existing City with open simulated Trade_Listings, THE Game_Server SHALL convert each into a Sell_Listing with the same item, remaining quantity and price, and SHALL keep its accumulated proceeds collectable by the owning Player with no loss of coins.
9. WHEN the Game_Server migrates an existing City with open simulated `globalOffers`, THE Game_Server SHALL mark each as expired and SHALL return no goods or coins to the Player for them.
10. THE Trade_Depot SHALL keep the unlock level `depotUnlockLevel`, and THE Global_Trade_HQ SHALL keep its `unlockLevel`.

### Requirement 16: Direct trading contracts with escrow

**User Story:** As a trader, I want to make a private deal with another player, so that we can exchange goods at agreed terms safely.

#### Acceptance Criteria

1. WHEN a Player proposes a Trade_Contract to another Player, THE Game_Server SHALL record the offered items, the requested items or Simoleons, the recipient, and an expiry between 1 minute and `MARKET.contractMaxHours` hours after Server_Time, with each side containing 1 to 10 distinct item types, each with a quantity of 1 to 999, and Simoleons from 0 to 999,999,999.
2. IF the proposed expiry is earlier than 1 minute or later than `MARKET.contractMaxHours` hours after Server_Time, or a quantity or Simoleon amount is outside the bounds in criterion 1, or both the offered side and the requested side are empty, THEN THE Game_Server SHALL reject the proposal with an error indicating the invalid field and SHALL leave Inventories, Escrow and Trade_Contracts unchanged.
3. WHEN a Trade_Contract is proposed and accepted for validation, THE Game_Server SHALL move the proposer's offered items and Simoleons into Escrow and create the Trade_Contract with status `pending` in the same Database transaction.
4. IF the proposer has insufficient Simoleons, THEN THE Game_Server SHALL reject the proposal with the error code `insufficient_funds`. IF the proposer has insufficient items, THEN THE Game_Server SHALL reject the proposal with the error code `insufficient_input`. In both cases THE Game_Server SHALL leave the proposer's Inventory and Simoleons unchanged and create no Trade_Contract.
5. WHEN the recipient accepts a pending Trade_Contract before its expiry on Server_Time, THE Game_Server SHALL move the recipient's requested items and Simoleons into Escrow, deliver the proposer's escrowed goods to the recipient and the recipient's escrowed goods to the proposer, and mark the Trade_Contract `completed`, all in one Database transaction.
6. IF the recipient lacks the requested items or Simoleons, or either Player lacks Inventory space for the incoming items, THEN THE Game_Server SHALL reject the acceptance with an error indicating which condition failed, keep the Trade_Contract `pending`, and leave all Inventories and Escrow unchanged.
7. WHEN the proposer cancels a pending Trade_Contract, or the recipient declines it, THE Game_Server SHALL return the Escrow to the proposer in the same Database transaction and mark the Trade_Contract `cancelled` or `declined` respectively.
8. WHEN a pending Trade_Contract reaches its expiry on Server_Time, THE Game_Server SHALL return the Escrow to the proposer and mark the Trade_Contract `expired` within 60 seconds of the expiry.
9. IF an accept, cancel, decline or expiry for one Trade_Contract arrive concurrently, THEN THE Game_Server SHALL apply exactly one of them, and SHALL reject each other action with an error indicating the Trade_Contract is no longer pending.
10. IF a Player attempts to act on a Trade_Contract that is not `pending`, or a Player other than the recipient attempts to accept or decline, or a Player other than the proposer attempts to cancel, THEN THE Game_Server SHALL reject the action with an error indicating the reason and leave the Trade_Contract unchanged.
11. IF a Player proposes a Trade_Contract to themselves, to an Account that is neither a Friend nor a member of the same Region, or to an Account that does not exist, THEN THE Game_Server SHALL reject the proposal with an error indicating the reason and leave Inventories and Escrow unchanged.
12. IF a Player already has 10 pending Trade_Contracts as proposer, THEN THE Game_Server SHALL reject a further proposal with an error indicating the limit of 10 has been reached and leave Inventories and Escrow unchanged.
13. THE Game_Server SHALL allow a Trade_Contract status to change only from `pending` to one of `completed`, `cancelled`, `declined` or `expired`, and SHALL NOT change a status once it is `completed`, `cancelled`, `declined` or `expired` (state-machine invariant).
14. FOR ALL Trade_Contract lifecycles, the total quantity of each item and each currency across Inventories and Escrow SHALL be equal before and after the lifecycle, except for the sell fee (conservation property).

### Requirement 17: Market history and price statistics

**User Story:** As a trader, I want price history and statistics, so that I can set sensible prices.

#### Acceptance Criteria

1. WHEN a Trade_Execution commits, THE Game_Server SHALL record the item, Region, quantity (integer, 1 to 999,999), unit price (0.01 to 999,999,999.99) and Server_Time (millisecond precision) in the same transaction as the Trade_Execution.
2. IF recording the trade history entry fails, THEN THE Game_Server SHALL roll back the Trade_Execution, leave all Player balances and inventories unchanged, and return an error indicating the trade was not completed.
3. WHEN a Player or the Game_Client requests Price_Statistics for an item and Region, THE Game_Server SHALL return within 500 ms the last price, the daily high, the daily low, the daily volume and the volume-weighted 7-day average price, where "daily" means the 24-hour period ending at the current Server_Time and "7-day" means the 168-hour period ending at the current Server_Time.
4. WHEN no Trade_Execution exists for an item and Region within the last 7 days, THE Game_Server SHALL report the item reference price as the last price, report zero as the daily volume, and report the item reference price as the daily high, daily low and 7-day average price.
5. IF no Trade_Execution exists for an item and Region within the last 24 hours but at least one exists within the last 7 days, THEN THE Game_Server SHALL report the most recent Trade_Execution unit price as the last price, report zero as the daily volume, and report the last price as the daily high and daily low.
6. WHEN a Player selects an item in the Game_Client, THE Game_Client SHALL display the Price_Statistics and a price history covering the last 7 days, with one data point per day (7 data points, each showing that day's volume-weighted average price, or no value if the day has no Trade_Execution), within 2 seconds of selection.
7. IF the Price_Statistics request fails or does not complete within 5 seconds, THEN THE Game_Client SHALL display an error indicating that statistics are unavailable and SHALL offer a retry action.
8. WHEN a Player requests their trade history, THE Game_Server SHALL return that Player's Trade_Executions and Trade_Contracts in descending Server_Time order, in pages of at most 50 entries, together with an indicator of whether a further page exists.
9. WHEN a Player requests their trade history and the Player has no Trade_Executions or Trade_Contracts, THE Game_Server SHALL return an empty page with no further-page indicator.
10. FOR ALL sets of Trade_Executions within the 7-day window, the 7-day average price SHALL be greater than or equal to the lowest unit price and less than or equal to the highest unit price in that window, and the daily low SHALL be less than or equal to the daily high (invariant property).
11. FOR ALL sets of Trade_Executions, the reported daily volume SHALL equal the sum of the executed quantities of Trade_Executions in the 24-hour period ending at the current Server_Time (invariant property).

### Requirement 18: Marketplace abuse resistance

**User Story:** As a trader, I want the market protected against manipulation, so that prices stay trustworthy.

#### Acceptance Criteria

1. WHEN an Account submits a Sell_Listing or Buy_Order, THE Game_Server SHALL accept the order only if the Account has fewer than 20 open orders across the Marketplace, counting Sell_Listings and Buy_Orders together.
2. IF an Account that already has 20 open orders submits a Sell_Listing or Buy_Order, THEN THE Game_Server SHALL reject the order with an error indicating the open-order limit is reached, and THE Game_Server SHALL leave the Account's existing orders and inventory unchanged.
3. IF a Player's own Sell_Listing and Buy_Order would execute against each other, THEN THE Game_Server SHALL reject the second order with an error indicating self-trade, and THE Game_Server SHALL leave the first order open and unchanged, as specified in Requirement 13.8.
4. WHEN a Trade_Execution occurs between two Accounts, THE Game_Server SHALL record the buyer Account id and the seller Account id in the execution record.
5. IF a marketplace Action contains an item id that is not a storable item in the Config, THEN THE Game_Server SHALL reject the Action with an error indicating the item is not tradable, and THE Game_Server SHALL leave all orders, inventory and currency balances unchanged.
6. WHEN an Account's combined count of order creations and order cancellations reaches 31 within any rolling 10-minute window, THE Game_Server SHALL start a 10-minute rate-limit period for that Account.
7. WHILE an Account's 10-minute rate-limit period is active, THE Game_Server SHALL reject each order creation by that Account with the error code `rate_limited`, and THE Game_Server SHALL leave the Account's existing orders unchanged.
8. WHILE an Account's 10-minute rate-limit period is active, THE Game_Server SHALL continue to accept cancellations of that Account's existing open orders.

### Requirement 19: Regions and the Region_Map

**User Story:** As a player, I want to see other cities near mine, so that the game feels like a shared network.

#### Acceptance Criteria

1. WHEN a new Account is created, THE Game_Server SHALL assign its City to an existing Region that holds fewer than `MARKET.regionMaxCities` Cities, and SHALL persist the assignment before the account-creation response is returned.
2. IF a new Account is created and every existing Region holds `MARKET.regionMaxCities` Cities, THEN THE Game_Server SHALL create a new Region and assign the new City to it.
3. WHEN the Player opens the Region panel, THE Game_Client SHALL show the Region_Map within 2 seconds, listing every City in the Player's Region (1 to `MARKET.regionMaxCities` entries), with each entry showing the owner name, the City level and the Population as an integer.
4. IF the Game_Client cannot load the Region data, THEN THE Game_Client SHALL show an error indication in the Region panel and a retry control, and SHALL NOT show partial or stale City entries.
5. THE Game_Client SHALL replace the Region placeholder in `components/game-app.tsx` with the Region_Map.
6. WHEN the Player submits an explicit change-Region Action and the Player's City last changed Region 30 or more days earlier (or has never changed Region), THE Game_Server SHALL move the City to the target Region only if that Region holds fewer than `MARKET.regionMaxCities` Cities.
7. IF a Region change is requested less than 30 days after the City's last Region change, or the target Region holds `MARKET.regionMaxCities` Cities, THEN THE Game_Server SHALL reject the request with an error indicating the reason (cooldown or full Region) and SHALL leave the City's Region and the last-change time unchanged.
8. FOR ALL sequences of registrations and Region changes, no Region SHALL hold more than `MARKET.regionMaxCities` Cities (invariant property).

### Requirement 20: City visits and friends

**User Story:** As a player, I want to visit friends' cities and manage friends, so that I can see and help other cities.

#### Acceptance Criteria

1. WHEN the Player selects a City on the Region_Map, THE Game_Server SHALL return a read-only snapshot of that City containing buildings, level and Population, and no inventory, balances or Session data.
2. IF the selected City does not exist or is no longer available, THEN THE Game_Server SHALL reject the request with the error code `not_found` and SHALL return no snapshot.
3. WHILE the Game_Client shows a Visit, THE Game_Client SHALL disable every Action control and SHALL keep them disabled until the Visit is closed.
4. IF a Visit request names an Action other than the gift action defined in criterion 10, THEN THE Game_Server SHALL reject it with the error code `read_only` and SHALL leave the visited City's state unchanged.
5. WHEN a Player sends a friend request to an existing Player, THE Game_Server SHALL record it as `pending` and notify the recipient within 5 seconds.
6. WHEN the recipient accepts the request, THE Game_Server SHALL link the two Accounts as Friends in both directions and SHALL remove the `pending` status of the request.
7. WHEN either Friend removes the link, THE Game_Server SHALL remove it in both directions.
8. IF a Player already has 100 Friends or 50 pending requests sent, THEN THE Game_Server SHALL reject a new friend request from that Player with the error code `limit_exceeded` and SHALL leave existing Friends and pending requests unchanged.
9. IF a Player sends a friend request to themselves, to a Player who does not exist, or a duplicate of an existing request or link, THEN THE Game_Server SHALL reject it with the error code `invalid_request` and SHALL NOT record a request.
10. WHEN a Player performs the gift action while visiting a Friend's City and has not performed a gift action for that Friend since the start of the current day (00:00:00 UTC), THE Game_Server SHALL credit the configured reward to both the visitor and the host.
11. IF a Player performs the gift action for a Friend who has already received a gift from that Player since the start of the current day (00:00:00 UTC), or for a Player who is not a Friend, THEN THE Game_Server SHALL reject it with the error code `gift_unavailable` and SHALL credit no reward to either Player.
12. FOR ALL sequences of friend operations, Friend links SHALL be symmetric (invariant property): Player A is a Friend of Player B if and only if Player B is a Friend of Player A.

### Requirement 21: Rankings and leaderboards

**User Story:** As a competitive player, I want rankings, so that I can compare my city with others.

#### Acceptance Criteria

1. THE Game_Server SHALL maintain one Leaderboard for each combination of metric (Population, level, achievement count, trade volume) and scope (each Region, and all Regions combined).
2. WHEN the Player opens the Rankings panel, THE Game_Client SHALL show the top 100 Players of the selected Leaderboard, ordered by rank, together with the Player's own rank and metric value.
3. IF the Player is not among the top 100 of the selected Leaderboard, THEN THE Game_Client SHALL show the top 100 entries and the Player's own rank and metric value as a separate entry.
4. IF the selected Leaderboard has fewer than 100 Players, THEN THE Game_Client SHALL show all Players of that Leaderboard.
5. THE Game_Server SHALL rank Players by metric value descending, break ties by the earliest time the metric reached its current value, and break remaining ties by the lowest Account id.
6. WHEN a Player's metric changes, THE Game_Server SHALL reflect the change in every affected Leaderboard within 60 seconds.
7. IF the Game_Client cannot retrieve the selected Leaderboard, THEN THE Game_Client SHALL show an error indication in the Rankings panel, keep the previously displayed Leaderboard data if any, and allow the Player to retry.
8. THE Game_Client SHALL replace the Rankings placeholder in `components/game-app.tsx` with the Leaderboards.
9. FOR ALL sets of metric values, Leaderboard ranks SHALL be a strict total order, with each distinct Player holding a unique rank from 1 to the number of Players in that Leaderboard (invariant property).
10. FOR ALL metric changes, a Player whose metric increases SHALL have a rank no worse than before, once the change is reflected in the Leaderboard (metamorphic property).

### Requirement 22: Shared infrastructure and Regional_Projects

**User Story:** As a regional player, I want to contribute to shared projects, so that the Region benefits from cooperation.

#### Acceptance Criteria

1. THE Game_Server SHALL maintain between 0 and 3 active Regional_Projects per Region, each with between 1 and 10 required item types, a required quantity of 1 to 999,999 per item type, a reward, and a deadline on Server_Time.
2. WHEN a Player contributes a quantity of 1 or more of an item to an active Regional_Project, THE Game_Server SHALL remove the items from the Player's Inventory, add them to the project, and record the contribution under the Player's Account in one atomic transaction.
3. IF a contribution exceeds the remaining required quantity of an item, THEN THE Game_Server SHALL accept only the remaining quantity, deduct only that quantity from the Inventory, and return to the Game_Client the accepted quantity.
4. IF a contribution cannot be completed because the Player's Inventory holds less than the requested quantity, the quantity is 0 or negative, the item is not required by the project, or the project is no longer active, THEN THE Game_Server SHALL reject the contribution, leave the Inventory and project unchanged, and return an error indicating the reason.
5. WHEN a Regional_Project reaches its required quantities for all item types, THE Game_Server SHALL mark it complete within 1 second and grant the reward to each contributor in proportion to the Player's share of the total contributed quantity, with every contributor receiving at least the minimum reward.
6. WHEN the Server_Time reaches the deadline of a Regional_Project that is not complete, THE Game_Server SHALL mark it failed within 1 second and add each contributor's contributed items to that contributor's return queue.
7. THE Game_Client SHALL list each active Regional_Project in the Region panel with per-item progress (contributed and required quantities), the contributors with their contributed quantities, and the time remaining in seconds, and SHALL refresh this list within 5 seconds of a change to the project.
8. FOR ALL contribution sequences, the contributed quantity of an item SHALL NOT exceed its required quantity (invariant property).
9. FOR ALL contribution sequences, the sum of per-Player contributions SHALL equal the total contributed quantity (invariant property).

### Requirement 23: Regional events and competitions

**User Story:** As a regional player, I want time-limited competitions, so that there is always something to compete for.

#### Acceptance Criteria

1. THE Game_Server SHALL compute the start time and end time of each Regional_Event deterministically from its template and Server_Time, so that the same template and Server_Time input always produce the same start time and end time, accurate to 1 second.
2. WHILE a Regional_Event is active, THE Game_Server SHALL add the points defined by the event template for each qualifying Action of each participant to that participant's event score within 2 seconds of the Action being accepted.
3. WHEN a Regional_Event ends, THE Game_Server SHALL rank participants by score using the rule of Requirement 21.5 and grant rewards by rank tier exactly once per Player within 60 seconds of the end time.
4. IF a participant has a score of zero when a Regional_Event ends, THEN THE Game_Server SHALL grant no reward to that participant and SHALL exclude that participant from the ranked list.
5. WHILE a Regional_Event is active, THE Game_Client SHALL show the event name, the countdown to the end time in whole seconds, the Player's own score and the 10 highest scores with their ranks, and SHALL refresh these values at least every 5 seconds.
6. FOR ALL event runs, each Player SHALL receive a reward at most once (idempotence property), including when the Game_Server processes the same event end more than once or restarts during reward granting.
7. IF an Action is received after the end time of a Regional_Event, THEN THE Game_Server SHALL NOT count that Action toward the event score and SHALL leave all event scores unchanged.
8. IF fewer than 10 participants have a score greater than zero, THEN THE Game_Client SHALL show only the participants that have a score greater than zero in the top 10 list.

### Requirement 24: Cargo shipments and Citizen_Deals

**User Story:** As a player, I want shipments and citizen requests to fulfill, so that I get extra goals and rewards.

#### Acceptance Criteria

1. WHILE the Player has a built Cargo dock, THE Game_Server SHALL maintain between 1 and 6 active Cargo_Shipments, each with 1 to 5 required items, a reward and a Server_Time expiry.
2. WHEN the Player fulfills a Cargo_Shipment whose Server_Time expiry has not been reached and whose required items are all in the Inventory, THE Game_Server SHALL remove the required items from the Inventory, grant the reward, and replace the shipment after the replacement interval defined in the Config.
3. IF the Inventory holds fewer than the required quantity of any item for a Cargo_Shipment, THEN THE Game_Server SHALL reject the fulfillment with the error code `insufficient_input` and leave the Inventory, the Player's rewards and the shipment unchanged.
4. IF the Player attempts to fulfill a Cargo_Shipment whose Server_Time expiry has been reached, THEN THE Game_Server SHALL reject the fulfillment with an error indicating the shipment has expired and leave the Inventory and the Player's rewards unchanged.
5. WHEN a Cargo_Shipment reaches its Server_Time expiry unfulfilled, THE Game_Server SHALL replace it with a newly generated Cargo_Shipment after the replacement interval defined in the Config.
6. THE Game_Server SHALL generate Cargo_Shipments and Citizen_Deals deterministically from the Account id, the Account level and the generation time slot, so that identical inputs produce identical output, using only items and rewards defined in the Config.
7. WHEN the Player completes a Citizen_Deal, THE Game_Server SHALL record the completion once and increment by 1 the progress count of each Achievement and objective that counts Citizen_Deal completions.
8. FOR ALL generated Cargo_Shipments, THE Game_Server SHALL ensure each required item quantity is a positive integer and the reward amount is greater than 0 (invariant property).

### Requirement 25: Additional buildings, items and recipes

**User Story:** As a player, I want more buildings and recipes at higher levels, so that the long game stays interesting.

#### Acceptance Criteria

1. THE Config SHALL define each added building with an unlock level (integer, 1 to the maximum player level defined in Config), a cost (integer greater than 0), a footprint (width and height in tiles, each an integer from 1 to 6), and exactly one owning Build_Menu category.
2. THE Config SHALL define each added item with a unique identifier, an unlock level (integer, 1 to the maximum player level defined in Config), and a storable flag, and SHALL define each added recipe with a producing building, one to 5 distinct input items, one to 3 distinct output items, a positive integer quantity for each input and output, and a production duration of 1 to 86,400 seconds.
3. IF any item named as an input or an output of a recipe is not a storable item, THEN THE Config SHALL fail validation, identify the recipe and the offending item, and prevent the Config from being loaded.
4. IF an added recipe's output cannot be produced from raw materials through a chain of at most 10 recipe steps, THEN THE Config SHALL fail validation, identify the recipe whose output is unreachable, and prevent the Config from being loaded.
5. WHEN a player requests placement of an added building, THE Engine SHALL apply the same validation as for existing buildings, checking player level, Plot availability, funds and connectivity.
6. IF any placement validation check fails for an added building, THEN THE Engine SHALL reject the placement, report which check failed, and leave the city layout and the player's funds unchanged.
7. WHEN an added recipe is run, THE Engine SHALL remove exactly the configured input quantities from storage and add exactly the configured output quantities to storage, with no other item quantity changed (invariant property for all added recipes).
8. IF the player's storage lacks any configured input quantity or lacks capacity for the configured outputs when an added recipe is started, THEN THE Engine SHALL reject the run, report the reason, and leave all storage quantities unchanged.

### Requirement 26: Satellite cities and themed regions

**User Story:** As an advanced player, I want a second city in a themed region, so that I can access different production.

#### Acceptance Criteria

1. WHEN the Player reaches the configured unlock level, THE Game_Server SHALL allow creation of one Satellite_City per Account in a Themed_Region.
2. IF the Player requests creation of a Satellite_City before reaching the configured unlock level, THEN THE Game_Server SHALL reject the request with an error indicating the level requirement is not met and SHALL NOT create a Satellite_City.
3. IF the Account already owns one Satellite_City and the Player requests creation of another, THEN THE Game_Server SHALL reject the request with an error indicating the limit is reached and SHALL leave the existing Satellite_City unchanged.
4. THE Game_Server SHALL give each Satellite_City its own grid, buildings, Inventory and settlement state, linked to the owning Account.
5. WHERE a Themed_Region has a regional specialization, THE Engine SHALL apply the configured production changes (for example a different recipe set or output multiplier) to every production run of that Satellite_City, and SHALL NOT apply them to the Account's main City.
6. WHEN the Player moves items between a City and a Satellite_City, THE Game_Server SHALL debit the source Inventory and credit the destination Inventory in one atomic transaction, with each item quantity a positive integer not exceeding the source Inventory's available quantity and the destination holding no more than its Storage_Capacity afterward.
7. IF the destination Storage_Capacity is insufficient for the full transferred quantity, THEN THE Game_Server SHALL reject the transfer with the error code `storage_full`, transfer no partial quantity, and change neither Inventory.
8. IF the source Inventory holds less than the requested quantity of any item, or a requested quantity is zero, negative or non-integer, THEN THE Game_Server SHALL reject the transfer with an error indicating invalid or insufficient quantity and change neither Inventory.
9. THE Game_Server SHALL settle each Satellite_City independently from its own last settlement time, so that settling one city neither reads nor changes the other city's last settlement time.
10. FOR ALL successful transfers, the total quantity of each item across the two Inventories SHALL be the same before and after (conservation property).

### Requirement 27: Design competitions and seasons

**User Story:** As a creative player, I want design contests and seasonal rewards, so that I have long-term goals.

#### Acceptance Criteria

1. WHEN a Player submits an entry while a Design_Competition is open, THE Game_Server SHALL store a snapshot of the Player's City taken at submission time, if the Player has no earlier submission in that Design_Competition.
2. IF a Player who already has a submission in a Design_Competition submits again, THEN THE Game_Server SHALL reject the submission with an error indicating a duplicate submission and SHALL keep the existing submission unchanged.
3. IF a Player submits an entry when the Design_Competition is not open, THEN THE Game_Server SHALL reject the submission with an error indicating the competition is closed and SHALL store no snapshot.
4. WHEN a Player votes on a submission while a Design_Competition is in the voting phase, THE Game_Server SHALL record exactly one vote for that Player on that submission, if the Player has not already voted on that submission and the submission belongs to another Player.
5. IF a Player votes on their own submission, or votes a second time on a submission they already voted on, THEN THE Game_Server SHALL reject the vote with an error indicating the reason and SHALL leave the vote counts unchanged.
6. IF a Player votes when the Design_Competition is not in the voting phase, THEN THE Game_Server SHALL reject the vote with an error indicating voting is closed and SHALL leave the vote counts unchanged.
7. WHEN voting ends, THE Game_Server SHALL rank submissions by vote count in descending order, break ties by earliest submission time, and grant each Player the reward for their final rank exactly once, with reward amounts and the number of rewarded ranks defined in the Config.
8. IF a Design_Competition ends with zero submissions, THEN THE Game_Server SHALL close it without granting any rewards.
9. WHEN a Player performs an Action that qualifies for Season progress, THE Game_Server SHALL add the Season progress value defined in the Config for that Action to the Player's progress in the current Season, using tier thresholds defined in the Config.
10. WHEN a Player's Season progress reaches or exceeds a tier threshold, THE Game_Server SHALL make that tier's reward claimable exactly once, including every tier crossed by a single Action.
11. IF a Player attempts to claim a tier reward that is not yet reached or has already been claimed, THEN THE Game_Server SHALL reject the claim with an error indicating the reason and SHALL grant no reward.
12. WHEN a Season ends, THE Game_Server SHALL forfeit all unclaimed rewards of the ended Season, make them non-claimable, and start the next Season with every Player's progress at zero.
13. FOR ALL vote sequences, a Player's votes SHALL NOT exceed one per submission (invariant property).
14. FOR ALL Season progress sequences, a tier reward SHALL be claimable at most once (idempotence property).

### Requirement 28: Landmarks and Disasters

**User Story:** As a player, I want special landmarks and occasional disasters, so that the city has memorable highs and risks.

#### Acceptance Criteria

1. THE Config SHALL define each Landmark with an unlock requirement, a cost in simoleons (integer, 1 to 999,999,999) and a bonus (a numeric value with a bonus type), and SHALL define at least 1 Landmark.
2. WHEN a Landmark becomes operational, THE Engine SHALL apply its bonus under the same stacking and cap rules as Specializations, and SHALL apply the bonus on the same Engine tick in which the Landmark becomes operational.
3. IF a Landmark is not operational, THEN THE Engine SHALL NOT apply its bonus.
4. WHERE Disasters are enabled in the City settings, THE Game_Server SHALL schedule Disasters from a deterministic seed derived from the Account id and the time slot, so that the same Account id and time slot always produce the same Disaster schedule (same occurrence, location, radius and time).
5. WHERE Disasters are disabled in the City settings, THE Game_Server SHALL NOT schedule or trigger any Disaster.
6. WHEN a Disaster occurs, THE Engine SHALL damage only buildings whose position lies within the Disaster radius (inclusive of the boundary) and SHALL set each damaged building to a repair state with the repair cost defined in Config for that building.
7. WHEN a Disaster occurs and no building lies within its radius, THE Engine SHALL leave all buildings unchanged.
8. WHEN the Player pays the repair cost of a damaged building, THE Engine SHALL deduct the repair cost from the Player's balance and SHALL restore the building to its state before the Disaster, including its level, Specialization and production queue.
9. IF the Player's balance is lower than the repair cost, THEN THE Engine SHALL reject the repair with an error indicating insufficient funds, SHALL leave the building in the repair state and SHALL leave the balance unchanged.
10. WHILE a building is damaged, THE Engine SHALL exclude it from coverage, production and tax, so that it contributes 0 to each of them.
11. WHERE a fire or police Service_Network covers a damaged building, THE Engine SHALL reduce its repair cost by the fraction defined in Config (a value from 0 to 1, rounded down to a whole simoleon).
12. THE Game_Server SHALL NOT remove a building or any Inventory item as a result of a Disaster.
13. FOR ALL Disaster events, repairing every damaged building SHALL return the City to a state equal to the state before the Disaster, apart from the spent repair costs (round-trip property).

### Requirement 29: Clubs and Club_Chat

**User Story:** As a social player, I want to join a club and chat, so that I can play with a group.

#### Acceptance Criteria

1. WHEN a Player who belongs to no Club creates a Club with a name of 3 to 24 characters, THE Game_Server SHALL create the Club with the Player as owner and as its only member.
2. IF a Player creates a Club with a name shorter than 3 or longer than 24 characters, THEN THE Game_Server SHALL reject the request with the error code `invalid_name` and SHALL NOT create a Club.
3. IF a Player who already belongs to a Club attempts to create or join another Club, THEN THE Game_Server SHALL reject the request with the error code `already_in_club` and SHALL leave the Player's current membership unchanged.
4. THE Game_Server SHALL allow each Club at most 30 members and assign each member exactly one role from owner, officer and member.
5. WHEN a Player who belongs to no Club joins a Club that is open or for which the Player holds an invitation, and the Club has fewer than 30 members, THE Game_Server SHALL add the Player with the role member.
6. IF a Player attempts to join a Club that already has 30 members, or a Club that is not open and for which the Player holds no invitation, THEN THE Game_Server SHALL reject the request with the error code `club_full` or `forbidden` respectively and SHALL NOT change the Club's membership.
7. WHEN a Club member sends a message of 1 to 280 characters, THE Game_Server SHALL store the message and deliver it to every member of that Club who is online within 2 seconds.
8. IF a Club member sends a message that is empty or longer than 280 characters, THEN THE Game_Server SHALL reject it with the error code `invalid_message` and SHALL NOT store or deliver it.
9. IF a Player who is not a member of a Club sends a message to that Club, THEN THE Game_Server SHALL reject it with the error code `forbidden` and SHALL NOT store or deliver it.
10. IF an Account sends more than 10 chat messages within any 10-second window, THEN THE Game_Server SHALL reject each further message in that window with the error code `rate_limited` and SHALL NOT store or deliver it.
11. WHEN an officer or owner removes a member whose role is lower than the remover's role, THE Game_Server SHALL remove that member from the Club.
12. IF a Player attempts to remove a member whose role is equal to or higher than the Player's own role, or a member of the role member attempts to remove anyone, THEN THE Game_Server SHALL reject the request with the error code `forbidden` and SHALL leave the Club's membership unchanged.
13. WHEN the owner transfers ownership to another member of the Club, THE Game_Server SHALL make that member the owner and change the previous owner's role to officer. IF a non-owner requests an ownership transfer, THEN THE Game_Server SHALL reject it with the error code `forbidden`.
14. WHEN the owner leaves the Club and other members remain, THE Game_Server SHALL transfer ownership to the longest-serving officer, or to the longest-serving member if there is no officer, where service length is the time since the member joined the Club.
15. WHEN the last remaining member leaves the Club, THE Game_Server SHALL delete the Club.
16. WHEN a Player who belongs to a Club requests the chat history, THE Game_Server SHALL return up to the latest 100 messages of the Player's own Club only, ordered from oldest to newest. IF the Player belongs to no Club, THEN THE Game_Server SHALL reject the request with the error code `forbidden`.
17. THE Game_Server SHALL escape player text in chat as specified in Requirement 7.5.
18. FOR ALL sequences of Club operations, every Player SHALL belong to at most one Club and every Club SHALL have exactly one owner (invariant property).

### Requirement 30: City_Wars

**User Story:** As a club member, I want scheduled club-versus-club competitions, so that clubs can compete for prizes.

#### Acceptance Criteria

1. WHEN a City_Wars matchmaking run starts on Server_Time, THE Game_Server SHALL pair each eligible Club with exactly one other eligible Club whose member count differs by at most 5 members, and SHALL place each Club in at most one active City_Wars round at a time.
2. IF no other eligible Club has a member count within 5 members of a Club at the end of a matchmaking run, THEN THE Game_Server SHALL leave that Club unmatched for that run, create no round for it, and make the Club eligible for the next matchmaking run.
3. WHILE a City_Wars round is active, THE Game_Server SHALL add the points of each qualifying Action performed by a member to that member's score and to the score of the member's Club within 5 seconds of the Action completing.
4. WHILE a City_Wars round is not active, THE Game_Server SHALL leave all member scores and Club scores unchanged by Actions.
5. WHEN a City_Wars round ends on Server_Time, THE Game_Server SHALL name the Club with the higher score the winner, and SHALL declare a tie if the two Club scores are equal.
6. WHEN a City_Wars round ends, THE Game_Server SHALL grant each member with a score above zero one participation reward, and SHALL grant each member of the winning Club with a score above zero one additional winner reward.
7. IF a City_Wars round ends in a tie, THEN THE Game_Server SHALL grant only the participation reward to each member with a score above zero, and SHALL grant no winner reward.
8. IF a reward grant fails for a member, THEN THE Game_Server SHALL leave that member's reward ungranted, retry the grant at most 3 times at 10-second intervals, and record the failure if all retries fail.
9. FOR ALL City_Wars rounds, each member SHALL receive each reward type (participation, winner) at most once, including across retries and repeated round-end processing (idempotence property).
10. FOR ALL City_Wars rounds, the Club score SHALL equal the sum of its member scores at all times (invariant property).

### Requirement 31: Visual and animation polish

**User Story:** As a player, I want a more varied and lively city, so that the game feels polished.

#### Acceptance Criteria

1. THE Game_Client SHALL render at least 3 distinct visual variants for each residential tier and for each commercial building type, where two variants are distinct if they differ in at least one of model geometry, color palette, or roof style.
2. THE Game_Client SHALL select a building's variant index as a pure function of the building id, so that the same building id renders the same variant across page reloads, sessions, and devices.
3. WHEN a Building_Plan stage starts, THE Game_Client SHALL display a construction visual (scaffolding or a crane) on the building's plot within 500 milliseconds and keep it displayed until the stage completes.
4. WHEN a Building_Plan stage completes, THE Game_Client SHALL remove the construction visual and play a completion animation with a duration greater than 0 and at most 2 seconds.
5. WHEN a road segment connects two points, THE Game_Client SHALL move vehicles along the segment between those points, with the vehicle count on the segment equal to the traffic load for that segment, limited to the range 0 to the configured maximum vehicle count.
6. WHILE the frame rate of the Game_Client stays below 30 frames per second for 5 consecutive seconds, THE Game_Client SHALL reduce the animated vehicle count and visual effects in steps, evaluating the frame rate every 1 second, until the frame rate is at least 30 frames per second.
7. WHERE the Player's operating system requests reduced motion, THE Game_Client SHALL disable non-essential animations (vehicle movement, completion animations, and ambient effects) and keep construction visuals displayed as static images.
8. FOR ALL building ids, the variant index SHALL be an integer in the range 0 to (number of defined variants for that building's tier or type − 1), inclusive (invariant property).

### Requirement 32: Testing, observability and deployment readiness

**User Story:** As a developer, I want the online features covered by tests and observable in operation, so that regressions and abuse are detected.

#### Acceptance Criteria

1. THE Test_Suite SHALL include one fast-check property test for every property named in the acceptance criteria of this document, each configured with at least 100 runs and each carrying the tag comment `// Feature: mayors-network-online, Property N: <title>`.
2. WHEN the Test_Suite starts a run that includes Database-backed tests, THE Test_Suite SHALL create a new PostgreSQL instance before the first Database-backed test and remove that instance after the last Database-backed test completes, whether the tests pass or fail.
3. THE Test_Suite SHALL include concurrency tests for each of three scenarios (matching, Trade_Contract acceptance and Inventory changes). Each test SHALL submit at least 50 simultaneous conflicting requests and, after all requests complete, verify that the total quantity of each item and the total coin amount across all affected Accounts equal their values before the requests.
4. IF the Game_Server rejects an Action or an authentication attempt fails, THEN THE Game_Server SHALL write one structured log entry containing the request id, the Account id (or an empty value when the Account is unknown) and the result code of the rejection, within 1 second of the rejection.
5. WHEN a Trade_Execution occurs, a Trade_Contract changes status, or a Save_Migration completes or fails, THE Game_Server SHALL write one audit entry containing the event type, the Account id of each party, the previous and new status (where a status applies), and a timestamp, within 1 second of the event.
6. WHEN a client requests the health endpoint, THE Game_Server SHALL respond with a success status within 2 seconds if the Database connection check succeeds within that time, and SHALL otherwise respond with a failure status.
7. IF the Database is unavailable, THEN THE Game_Server SHALL respond to each Action request with HTTP status 503 within 5 seconds, apply no change to Account, Inventory, Trade_Contract or city state, and write a structured log entry for the failed request.
8. WHEN the pure Engine tests of `simcity-buildit-parity` run after this milestone, THE Test_Suite SHALL report zero failing and zero skipped tests among them, with the same number of tests as before this milestone or more.
