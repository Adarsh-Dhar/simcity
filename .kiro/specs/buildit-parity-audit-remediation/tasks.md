# Implementation Plan: BuildIt Parity Audit Remediation

## Overview

The design is written in TypeScript against the existing Next.js app, so all tasks use TypeScript. The plan first tightens the audit tests and adds the shared `CityState` types. It then wires Emergency Drones, moves Contest pick/reroll to the server, and adds the Airport, Epic Projects and Maxis Manor. After that it removes the legacy regions, applies sourced catalogue values with migrations, adds visual baselines, and rewrites the audit documents.

Values with no citable source keep a documented placeholder and go in the Residual_Gap_List. No task invents a value and marks it `sourced`.

Property tests use fast-check, a minimum of 100 runs, and the tag `Feature: buildit-parity-audit-remediation, Property N: <text>`. Each property test lives in its own file so the tests can run in parallel.

## Tasks

- [x] 1. Audit test tightening and shared types
  - [x] 1.1 Tighten `lib/game/parity-sources.test.ts`
    - Add a `hasValidSourceShape` check next to `hasRow`. A `sourced` row must have a valid URL and a `YYYY-MM-DD` retrieval date.
    - Fail with the list of offending row ids (Req 2.6) and the list of exported constants with no row (Req 2.5).
    - _Requirements: 2.1, 2.5, 2.6_

  - [x] 1.2 Extend `lib/game/parity-audit.test.ts` for the 21-row status table
    - Assert the table has exactly 21 rows with columns system, status (`complete`/`partial`/`missing`), evidence path, test names and open items.
    - Fail naming the system and cell when status, evidence or open-items is empty (`none` is allowed).
    - Require previous status and justification when a row's status changed.
    - Require ISO `YYYY-MM-DD` last-updated and retrieval dates, the sourced/unsourced counts before and after, and the Drone_Dispatcher call-site count.
    - _Requirements: 1.1, 1.3, 1.4, 1.5, 1.6, 1.7, 2.9, 6.14_

  - [x] 1.3 Add optional new fields and types to `lib/game/types.ts`
    - Add `ServiceEventState`, `AirportState`, `EpicProjectProgress` and `MaxisManorState`.
    - Add optional `serviceEvents`, `airport`, `epicProjects` and `maxisManor` fields to `CityState`. Absent means default, locked or not built, so no migration is needed.
    - _Requirements: 6.1, 15.14, 15.15, 16.11, 17.9_

- [x] 2. Emergency Drone wiring
  - [x] 2.1 Create `lib/game/serviceEvents.ts` and the OMEGA placeholders
    - Implement `ServiceEventKind` and a deterministic `raiseServiceEvent(city, kind, buildingId, now)` that uses `computeCoverage` to find buildings lacking fire, police or health coverage.
    - Add documented placeholders `DRONE_RESPONSE_SECONDS` and `SKY_BRIDGE_*` to `lib/game/omega.catalogue.ts` if they are missing. They are `unsourced`.
    - _Requirements: 6.1, 6.10, 6.11_

  - [x] 2.2 Wire service events into `settle()` in `lib/game/engine.ts`
    - Call `raiseServiceEvent` where `applyScheduledDisasters` is called. Call `dispatchDroneIfAvailable` once per event in the same tick.
    - Fall back to the existing non-drone handling when no drone is available or the building is uncovered.
    - Mark events handled and free drones when `busyUntil` passes. Let a response finish when its Sky_Bridge is demolished. Use the idempotency convention of `requestSkyBridge`.
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8, 6.9, 6.13_

  - [x] 2.3 Write property test for exclusive idle-only dispatch
    - **Property 1: Service_Event dispatch is exclusive and idle-only**
    - **Validates: Requirements 6.2, 6.4**

  - [x] 2.4 Write property test for drone availability round trip
    - **Property 2: Drone availability round-trips through a response cycle**
    - **Validates: Requirements 6.3, 6.5**

  - [x] 2.5 Write property test for the no-coverage and busy-drone fallback
    - **Property 3: No coverage or no idle drone leaves the event on standard handling**
    - **Validates: Requirements 6.6**

  - [x] 2.6 Write property test for dispatch idempotency
    - **Property 4: Service_Event dispatch is idempotent**
    - **Validates: Requirements 6.13**

  - [x] 2.7 Write unit tests in `lib/game/serviceEvents.test.ts`
    - Cover an uncovered building, a covered building with an idle drone, and a covered building with all drones busy.
    - _Requirements: 6.2, 6.6, 6.7_

  - [x] 2.8 Write end-to-end test `e2e/emergency-drones.spec.ts`
    - Let `settle` raise a Service_Event in a running city and observe the dispatch through the API. Do not call `dispatchDroneIfAvailable` from test code.
    - _Requirements: 6.12_

- [x] 3. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 4. Contest of Mayors server persistence
  - [x] 4.1 Add `migrations/0126_contest_slots.sql`
    - Create `contest_slots` as in the design, with a primary key of (account_id, week_index, slot_index). Confirm 0126 is above the highest existing migration number.
    - _Requirements: 8.1, 8.2, 19.1_

  - [x] 4.2 Add pick and reroll to `lib/server/contest.ts`
    - Implement `pickContestSlot` and `rerollContestSlot` through `mutateStore` with `FOR UPDATE` row locking and 24-hour idempotency replay.
    - Reject picks for options not offered, rerolls at the limit, and rerolls with an insufficient balance. Each rejection names its reason field and changes no state.
    - Extend `getContest` to return the persisted pick, timer and reroll count. Clear older-week slot rows in the week-rollover path.
    - Read assignment, count, cap and league values from the Contest_Catalogue.
    - _Requirements: 8.1, 8.2, 8.3, 8.5, 8.6, 8.7, 8.8, 8.9, 8.10, 8.11, 8.12_

  - [x] 4.5 Write property test for offered-only picks
    - **Property 5: Contest pick is accepted only for offered choices**
    - **Validates: Requirements 8.1, 8.5**

  - [x] 4.6 Write property test for reroll limit and cost
    - **Property 6: Reroll obeys the limit and the cost together**
    - **Validates: Requirements 8.2, 8.6, 8.7**

  - [x] 4.7 Write property test for concurrent rerolls
    - **Property 7: Concurrent rerolls serialize without exceeding the limit**
    - **Validates: Requirements 8.10**

  - [x] 4.8 Write property test for pick and reroll idempotency
    - **Property 8: Contest pick/reroll idempotency**
    - **Validates: Requirements 8.8**

  - [x] 4.3 Add `app/api/contest/pick/route.ts` and `app/api/contest/reroll/route.ts`
    - Build both with `storePost` and a Zod schema, following `app/api/contest/claim/route.ts`. Both require a session and return 4xx with the field name on invalid input.
    - _Requirements: 8.1, 8.2, 19.2, 19.3, 19.4_

  - [x] 4.4 Update `components/contest-panel.tsx` and the client migration
    - Remove the `localStorage` pick, timer and reroll storage and read from `getContest`.
    - Add a one-time upload of legacy `localStorage` data to `lib/client/api.ts`, with a deterministic idempotency key per week and slot. Delete the local copy only after a 2xx. Retry up to 3 times on later panel loads and show an error on failure.
    - _Requirements: 8.3, 8.4, 8.11, 8.13, 8.14_

  - [x] 4.9 Write route tests for the contest pick and reroll routes
    - Cover 401 with no session, 400 on a malformed body, and 200 on a valid request.
    - _Requirements: 19.3, 19.4_

- [x] 5. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 6. Airport and cargo planes
  - [x] 6.1 Create `lib/game/airport.catalogue.ts`
    - Define the building id, cost (80,000, sourced) and build seconds (111,600, sourced).
    - Define `AIRPORT_SKIP_PRICE_SIMCASH`, `AIRPORT_UNLOCK_POPULATION`, footprint, jobs and `AIRLINE_DESTINATIONS` (Paris, London, Tokyo) as documented `unsourced` placeholders.
    - _Requirements: 15.1, 15.17, 15.18_

  - [x] 6.2 Create pure `lib/game/airport.ts`
    - Implement `canBuildAirport`, `startAirportBuild`, `skipAirportBuild`, `dispatchCargoPlane` and `claimCargoPlaneReward`. Each returns an `ActionResult` and is idempotency-aware.
    - Enforce all-or-nothing purchase, rejection during construction, busy-plane and missing-item errors, and a single reward grant.
    - _Requirements: 15.1, 15.2, 15.3, 15.4, 15.5, 15.6, 15.7, 15.8, 15.9, 15.10, 15.11, 15.12, 15.13_

  - [x] 6.3 Create `lib/server/airport.ts` and the `app/api/airport/*` routes
    - Add `getAirport`, `buildAirport`, `skipAirportTimer`, `dispatchPlane` and `claimPlaneReward` through `mutateStore`. Add routes `route.ts`, `build`, `skip`, `dispatch` and `claim`, all authenticated and validated.
    - Persist `buildEndsAt` and `busyUntil` so timers survive logout.
    - _Requirements: 15.14, 15.15, 19.2, 19.3, 19.4_

  - [x] 6.4 Create `components/airport-panel.tsx` and add it to the build menu
    - List each destination with its requirements, remaining timer in seconds and reward. List or omit the Airport in the build menu by unlock condition.
    - _Requirements: 15.1, 15.2, 15.16_

  - [x] 6.5 Write property test for all-or-nothing Airport purchase
    - **Property 9: Airport purchase is all-or-nothing**
    - **Validates: Requirements 15.3, 15.5**

  - [x] 6.6 Write property test for cargo plane dispatch preconditions
    - **Property 10: Cargo plane dispatch requires an idle plane, met requirements and a complete Airport**
    - **Validates: Requirements 15.6, 15.7, 15.8, 15.12**

  - [x] 6.7 Write property test for single-grant reward claims
    - **Property 11: Cargo plane reward claim is single-grant and idempotent**
    - **Validates: Requirements 15.10, 15.11, 15.13**

  - [x] 6.8 Write property test for Airport state round trip
    - **Property 12: Airport state round-trips through serialization**
    - **Validates: Requirements 15.19**

  - [x] 6.9 Write unit and route tests for the Airport
    - Cover exact sourced catalogue values, loading a pre-Airport save, and the 401 and 400 route cases.
    - _Requirements: 15.15, 15.17, 19.3, 19.4_

- [x] 7. Epic Projects
  - [x] 7.1 Create `lib/game/epicProjects.catalogue.ts`
    - Define `EPIC_PROJECTS` with the sourced unlock levels (Department at level 16, project at level 24). Stages, material quantities (1 to 999,999) and rewards are documented `unsourced` placeholders.
    - _Requirements: 16.1, 16.14, 16.15_

  - [x] 7.2 Create pure `lib/game/epicProjects.ts`
    - Implement `startEpicProject`, `contributeToEpicProject` and `claimEpicProjectReward`.
    - A contribution deducts and credits `min(requested, remaining)` in one step, rejects fully on a shortfall, advances stages, makes the reward claimable once, and is idempotency-aware.
    - _Requirements: 16.2, 16.3, 16.4, 16.5, 16.6, 16.7, 16.8, 16.9, 16.10_

  - [x] 7.3 Create `lib/server/epicProjects.ts` and the `app/api/epic-projects/*` routes
    - Add start, contribute and claim through `mutateStore`, so the row lock serializes concurrent contributions. Routes are authenticated and validated.
    - _Requirements: 16.11, 16.12, 19.2, 19.3, 19.4_

  - [x] 7.4 Create `components/epic-projects-panel.tsx`
    - Show each stage's status (locked, active or complete), current and required quantity per material, and the reward.
    - _Requirements: 16.13_

  - [x] 7.5 Write property test for the remaining-requirement cap
    - **Property 13: Epic Project contribution never exceeds a stage's remaining requirement**
    - **Validates: Requirements 16.4, 16.8**

  - [x] 7.6 Write property test for stage completion
    - **Property 14: Epic Project stage completion activates exactly the next stage**
    - **Validates: Requirements 16.5, 16.6**

  - [x] 7.7 Write property test for full rejection on a shortfall
    - **Property 15: Epic Project contribution is rejected in full when materials are insufficient**
    - **Validates: Requirements 16.9**

  - [x] 7.8 Write property test for material conservation
    - **Property 16: Epic Project material conservation**
    - **Validates: Requirements 16.16**

  - [x] 7.9 Write property test for contribution idempotency
    - **Property 17: Epic Project contribution idempotency**
    - **Validates: Requirements 16.10**

- [x] 8. Maxis Manor
  - [x] 8.1 Create `lib/game/maxisManor.catalogue.ts`
    - Record unlock level 22 plus Vu Tower, SimCash costs 1,000/2,000/4,000/8,000, max count 7, range 22x22 and footprint 2x2. Record every value as `unsourced` with its single community source noted.
    - _Requirements: 17.1, 17.2_

  - [x] 8.2 Create pure `lib/game/maxisManor.ts`
    - Implement `maxisManorAvailable` and `performMaxisManorAction`. Reject locked, invalid or unaffordable actions with the named input and no state change. Apply valid actions once per idempotency key.
    - _Requirements: 17.3, 17.4, 17.5, 17.6, 17.7_

  - [x] 8.3 Create `lib/server/maxisManor.ts` and the `app/api/maxis-manor/*` routes
    - Persist under Server_Authority with `mutateStore`. Absent state loads as the default locked state. Routes are authenticated and validated.
    - _Requirements: 17.5, 17.9, 19.2, 19.3, 19.4_

  - [x] 8.4 Create `components/maxis-manor-panel.tsx`
    - Show the current state and the available actions. Mark actions whose inputs cannot be met as unavailable.
    - _Requirements: 17.8_

  - [x] 8.5 Write property test for locked actions
    - **Property 18: Maxis Manor actions are locked until the unlock condition is met**
    - **Validates: Requirements 17.3, 17.4**

  - [x] 8.6 Write property test for all-or-nothing validation
    - **Property 19: Maxis Manor action validation is all-or-nothing**
    - **Validates: Requirements 17.6**

  - [x] 8.7 Write property test for action idempotency
    - **Property 20: Maxis Manor action idempotency**
    - **Validates: Requirements 17.7**

  - [x] 8.8 Write property test for state round trip
    - **Property 21: Maxis Manor state round-trips through serialization**
    - **Validates: Requirements 17.10**

- [x] 9. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 10. Legacy region removal
  - [x] 10.1 Move the Region_Ladder to the Official_Regions_Catalogue and remove `THEMED_REGIONS`
    - Update `lib/game/satellite.ts`, `lib/server/satellite.ts`, `components/satellite-panel.tsx` and `app/api/city/satellite/route.ts` to use `OFFICIAL_REGIONS` and `RETIRED_REGION_MAP`. Then remove `THEMED_REGIONS` from `lib/game/config.ts`.
    - On load, map legacy ids to official ids. For an unmapped id, load without the region, leave stored data unmodified and report the id.
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5_

  - [x] 10.2 Write property test for legacy region round trip
    - **Property 22: Region ladder migration round-trips legacy identifiers**
    - **Validates: Requirements 3.9**

- [x] 11. Sourced value passes and migrations
  - [x] 11.1 Apply sourced values for regions, Train Shop, deliveries and Mass Transit
    - Update `regions.catalogue.ts`, `trains.catalogue.ts`, `massTransit.catalogue.ts` and `railDispatch.ts` only where a citable page states the value. Check that generated Delivery_Tasks fit train capacity and rank, and that train purchases reject insufficient funds and the car limit without state change.
    - Add the Source_Ledger rows and `docs/parity-changes.md` entries (previous value, new value, row id, reason up to 500 characters). Add unsourced values to the Residual_Gap_List notes.
    - _Requirements: 2.2, 2.3, 2.4, 3.6, 3.7, 3.8, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8_

  - [x] 11.2 Apply sourced values for OMEGA, Dr. Vu and the Contest catalogue
    - Update `omega.catalogue.ts`, `vu.catalogue.ts`, `contest.catalogue.ts` and the `CONTEST` constants in `tuning.ts` only where a source states the value. Replace values the Reference_Update changes and keep no active copy of the old value.
    - Keep the current value and list the gap when a value has no source or two sources conflict. Update the ledger and change log.
    - _Requirements: 5.1, 5.2, 5.3, 5.6, 5.7, 7.1, 7.2, 7.3, 7.5, 7.7, 8.12, 8.15_

  - [x] 11.3 Apply sourced values for Mayor's Pass, Festival of Lights and VIP
    - Update `mayorsPass.catalogue.ts`, `festival.catalogue.ts` and `vip.catalogue.ts` only where a source states the value. Reject invalid values and keep the prior one.
    - Cover the festival expiry rules, token balance rules and the insufficient-token rejection. Update the ledger and change log.
    - _Requirements: 9.1, 9.2, 9.3, 9.6, 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.7, 11.1, 11.3_

  - [x] 11.4 Apply sourced values for Meteorology, Hot Spots, Architect, City Wars and Port
    - Update `lighting.ts`, `hotspots.catalogue.ts`, `architect.catalogue.ts` and the `CITY_WARS_CONFIG`, `ATTACK_ACTIONS` and `PORT` constants in `tuning.ts` only where a source states the value.
    - Keep the stored value and list the gap or conflict otherwise. Update the ledger and change log.
    - _Requirements: 12.1, 12.2, 12.5, 12.6, 13.1, 13.2, 13.3, 13.4, 13.7_

  - [x] 11.5 Record the base catalogue per building and attribute
    - Replace the grouped rows in `docs/parity-sources.md` with one row per building and attribute (cost, build time, footprint, unlock level, capacity).
    - Update `lib/game/config.ts` values where a source states them. Record a `matched`, `changed` or `not_sourced` status per building and list unsourced attributes as gaps.
    - _Requirements: 14.1, 14.2, 14.5, 14.6_

  - [x] 11.6 Add migration steps to `runMigrationChain` in `lib/accounts.ts`
    - Add one guarded, idempotent step per changed value group, each with its own marker field. Cover the OMEGA, Vu, Pass, VIP, time-of-day, Hot Spot/Architect/City Wars/Port and base catalogue changes.
    - Preserve all player progress, levels, items and buildings. Per-item OMEGA migration failures leave that building untouched and continue. Over-capacity OMEGA stock stays, with additions blocked. Failed steps leave the save unmodified and report an error.
    - Clamp an invalid time-of-day setting to the nearest preset hour.
    - _Requirements: 2.7, 2.8, 5.4, 5.5, 5.6, 7.4, 7.6, 9.4, 9.5, 11.2, 11.4, 12.3, 12.4, 13.5, 13.6, 14.3, 14.4_

  - [x] 11.7 Write unit tests for the migration steps
    - Verify each step preserves progress fields, is idempotent, and leaves the save unchanged on failure.
    - _Requirements: 2.7, 2.8, 5.5, 7.6, 11.4, 14.4_

- [x] 12. Visual baselines and final audit
  - [x] 12.1 Extend `e2e/visual-fullcity.spec.ts` with new baselines
    - Add scenes for the Airport, each Epic_Project and Maxis Manor, with committed baselines (at least three new). Report scene name, measured difference and threshold on failure. Record the pixel threshold in the Source_Ledger.
    - Record an area as `not_demonstrated` if a baseline cannot be captured.
    - _Requirements: 18.1, 18.2, 18.3, 18.4, 18.6_

  - [x] 12.2 Rewrite `docs/parity-audit.md`, `docs/parity-sources.md` and `docs/parity-changes.md`
    - Replace the 12-item checklist with the 21-row status table, with evidence paths, passing test names, previous status where changed, and open items. Add dates, sourced and unsourced counts before and after, and the Drone_Dispatcher call-site count and location.
    - Add Source_Ledger rows for all new exported constants. Add Maxis Manor's description with source URLs. Add visual areas as `demonstrated` or `not_demonstrated` with baseline paths. Add the final Residual_Gap_List.
    - Make the table match the state of the code.
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 2.1, 2.9, 6.14, 17.1, 17.2, 18.5, 19.7_

- [x] 13. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise. Confirm no tests were newly skipped or removed and that the production build reports no type errors (Req 19.5, 19.6).

- [x] 14. Visual baselines and performance follow-ups
  - [x] 14.1 Diagnose and fix the two performance tests in `e2e/visual-fullcity.spec.ts`
    - Run the two performance tests, read their error output and find the cause (frame-time budget, harness or environment). Fix the cause without raising the budget unless a documented reason supports it. Report the measured numbers.
    - _Requirements: 18.1, 18.2_
  - [x] 14.2 Capture the 16 city-fixture baselines for `e2e/visual-fullcity.spec.ts`
    - Capture `fullcity-{top-down,isometric,street-level,skyline}-{day,night}` for desktop and mobile with `--update-snapshots`, restricted to those scenes. Open each image to check it is non-blank and shows the expected view, and list the files for the user's review. Do not alter the other baselines.
    - _Requirements: 18.1, 18.2_
  - [x] 14.3 Add a Linux baseline capture path for all full-city baselines
    - Add an npm script and a short note in `docs/parity-audit.md` that regenerates the `-linux` baselines in the Playwright Docker image (`mcr.microsoft.com/playwright`) using the repo's Playwright version. Run it if Docker is available and commit the 8 new-screen `-linux` images, or report that it could not run.
    - _Requirements: 18.1, 18.2_

- [x] 15. Mayor's Pass 48 tiers
  - [x] 15.1 Apply the sourced 48-tier thresholds to the Pass catalogue
    - Use the 48 per-tier point thresholds from the Mayor's Pass wiki page (read from the Wayback snapshot as in task 11.3). Scale the unsourced inputs (assignment Pass points and `PASS_WEEKLY_POINT_CAP`) so tier 1 and the last tier are reachable, mark each scaled value `unsourced` with the rationale in `docs/parity-sources.md`, and add 48 reward entries only where a placeholder is needed, marked `unsourced`.
    - _Requirements: 2.1, 2.5, 2.6_
  - [x] 15.2 Add a Pass tier migration step and update tests
    - Add an idempotent, marker-guarded step to `runMigrationChain` that maps saved tier progress and claimed-tier state from 30 to 48 tiers without losing earned points or claimed rewards. Update `lib/game/tuning.test.ts` and `lib/game/__tests__/gap-property-33-pass-tiers.test.ts`, add unit tests for the step, and update `docs/parity-sources.md`, `docs/parity-audit.md` and `docs/parity-changes.md`.
    - _Requirements: 2.9, 12.3_

- [x] 16. Final checkpoint
  - Run `npx tsc --noEmit`, the full unit suite and `npx vitest run --project db`. Report results and fix failures caused by tasks 14 and 15.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP.
- Each task references specific requirements for traceability.
- Property tests validate the universal properties in the design. Unit tests cover fixed-value and document-shape checks.
- Sourced value passes in task 11 change code only where a citable page states the value.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2", "1.3"] },
    { "id": 1, "tasks": ["2.1", "4.1", "6.1", "7.1", "8.1"] },
    { "id": 2, "tasks": ["2.2", "4.2", "6.2", "7.2", "8.2"] },
    { "id": 3, "tasks": ["2.3", "2.4", "2.5", "2.6", "2.7", "4.3", "4.5", "4.6", "4.7", "4.8", "6.3", "6.5", "6.6", "6.7", "6.8", "7.3", "7.5", "7.6", "7.7", "7.8", "7.9", "8.3", "8.5", "8.6", "8.7", "8.8"] },
    { "id": 4, "tasks": ["2.8", "4.4", "4.9", "6.4", "6.9", "7.4", "8.4", "10.1"] },
    { "id": 5, "tasks": ["10.2", "11.1"] },
    { "id": 6, "tasks": ["11.2"] },
    { "id": 7, "tasks": ["11.3"] },
    { "id": 8, "tasks": ["11.4"] },
    { "id": 9, "tasks": ["11.5"] },
    { "id": 10, "tasks": ["11.6"] },
    { "id": 11, "tasks": ["11.7", "12.1"] },
    { "id": 12, "tasks": ["12.2"] },
    { "id": 13, "tasks": ["14.1", "14.3", "15.1"] },
    { "id": 14, "tasks": ["14.2", "15.2"] },
    { "id": 15, "tasks": ["16"] }
  ]
}
```
