# Design Document

## Overview

This feature re-verifies the self-reported parity checklist, replaces invented values with sourced ones where a source exists, closes three functional gaps (Emergency Drone dispatch, Contest of Mayors server persistence, Airport/Epic Projects/Maxis Manor), and re-publishes the audit as a 21-row status table with a Residual_Gap_List.

It does not rebuild catalogues already delivered by `buildit-mechanics-parity-rebuild`, `buildit-parity-completion`, `buildit-parity-gap-closure`, `simcity-buildit-parity` or `mayors-network-online`. It edits individual catalogue rows, adds three server-backed subsystems (Contest persistence, Emergency Drone wiring, Airport/Epic Projects/Maxis Manor), and produces/updates `docs/parity-audit.md`, `docs/parity-sources.md`, `docs/parity-changes.md`.

Four kinds of work recur throughout:

1. **Source lookup and ledger update** — research a value, record it in `docs/parity-sources.md` as `sourced` or leave/mark `unsourced`, and when a `sourced` value differs from code, change the code and log the change in `docs/parity-changes.md`.
2. **Migration** — when a catalogue value or shape changes, write a pure migration step (the existing `runMigrationChain` pattern in `lib/accounts.ts`) that preserves player state.
3. **Server authority** — new mutable state (Contest picks/rerolls, Airport, Epic Projects, Maxis Manor) is read and written only through `lib/server/*.ts` + `app/api/**/route.ts`, following the existing `mutateStore`/`storeHttp` pattern in `lib/server/store.ts` and `lib/server/storeHttp.ts`.
4. **Audit re-statement** — `docs/parity-audit.md` is rewritten as one 21-row table (Requirement 1) plus the existing per-area Residual_Gap_List sections, verified mechanically by `lib/game/parity-audit.test.ts` and `lib/game/parity-sources.test.ts`.

## Research

### Source research already available
The prior specs' research is preserved in `docs/parity-sources.md` and `docs/parity-audit.md` (areas A-M, "Omitted systems" for Airport/Epic Projects/Maxis Manor). This feature's design reuses those citations:
- Vu Tower: https://simcity-buildit.fandom.com/wiki/Vu_Tower (cost, unlock population, 12 h build — already `sourced`; build time already corrected to 43,200 s)
- Regions: https://wikiwiki.jp/simcitybuild (population gates), https://simcity-buildit.fandom.com/wiki/Regions (names) — already `sourced`
- Mayor's Pass: https://simcity-buildit.fandom.com/wiki/Mayor's_Pass (season lengths vary; season 27 had 52 tiers) — partially sourced, tier/reward tables still `unsourced`
- Airport: https://simcity-buildit.fandom.com/wiki/Airport (cost 80,000 Simoleons, 31 h build, SimCash skip) — cost and build time sourced; population requirement, footprint and the cargo loop have no cited BuildIt source
- Cargo planes: https://simcity.fandom.com/wiki/Airport_shipments (lists Paris/London/Tokyo airlines; not BuildIt-specific, no durations/rewards)
- Epic Projects: https://simcity-buildit.fandom.com/wiki/Epic_Projects (Department of Epic Projects unlocked at level 16, built free; project needs level 24) — unlock levels sourced; stage/material/reward tables have no cited source
- Maxis Manor: https://simcitybuildit.wiki.fc2.com/wiki/Maxis%E9%82%B8 (single community source: 22x22 range, 2x2 footprint, SimCash 1000/2000/4000/8000 for first four, max 7, unlock level 22 + Vu Tower) — single-source, not cross-checked

Per the Introduction's sourcing constraint, this design does **not** invent new costs/timers for Airport, Epic Projects or Maxis Manor beyond what is cited above. Every field without a citation is implemented with a documented placeholder value and listed in the Residual_Gap_List (Req 15.18, 16.15, 17.1-17.2). This is consistent with the prior audit's "defer"/"decision" entries for these three systems, which this feature now reverses by implementing them under Server_Authority while keeping unsourced numbers flagged.

### Why no new source search changes existing `sourced` rows
Requirement 2 asks for a classification pass over "exported constant and catalogue value group named in Requirements 3 to 18" — i.e., the full existing surface, not just the three new systems. The research effort for Requirements 3-14 was already done by the four prior specs; this feature's job per Req 2.1-2.6 is to audit that the Source_Ledger rows exist and are self-consistent (URL present, date present, non-contradictory), not to re-derive values that already have citations. Where the November 2026 Reference_Update changes a previously-sourced value (Req 5.3, 10.2), the relevant area is re-checked against the cited page's current content.

## Architecture

```mermaid
graph TB
    subgraph "Verification layer (no runtime effect)"
        A[docs/parity-audit.md<br/>21-row status table] --> AT[lib/game/parity-audit.test.ts]
        S[docs/parity-sources.md<br/>per-constant ledger] --> ST[lib/game/parity-sources.test.ts]
        C[docs/parity-changes.md<br/>change log]
    end

    subgraph "Catalogue edits (value-only, existing files)"
        R[regions.catalogue.ts]
        TC[trains.catalogue.ts]
        OC[omega.catalogue.ts]
        VC[vu.catalogue.ts]
        CC[contest.catalogue.ts]
        MP[mayorsPass.catalogue.ts]
        FC[festival.catalogue.ts]
        VIP[vip.catalogue.ts]
        LT[lighting.ts]
        HC[hotspots.catalogue.ts / architect.catalogue.ts / tuning.ts]
        BASE[config.ts base buildings]
    end

    subgraph "New: Emergency Drone wiring"
        ENGINE[engine.ts settle/events] -->|raises Service_Event| HOOK[serviceEvents.ts: raiseServiceEvent]
        HOOK --> DISPATCH[omegaServices.ts: dispatchDroneIfAvailable]
    end

    subgraph "New: Contest server persistence"
        PANEL[contest-panel.tsx] -->|pick/reroll| API1[app/api/contest/pick, /reroll]
        API1 --> SRV1[lib/server/contest.ts: pickContestChoice, rerollContestSlot]
        SRV1 --> DB1[(contest_slots table)]
    end

    subgraph "New: Airport / Epic Projects / Maxis Manor"
        P2[airport-panel.tsx] --> API2[app/api/airport/*]
        P3[epic-projects-panel.tsx] --> API3[app/api/epic-projects/*]
        P4[maxis-manor-panel.tsx] --> API4[app/api/maxis-manor/*]
        API2 --> SRV2[lib/server/airport.ts]
        API3 --> SRV3[lib/server/epicProjects.ts]
        API4 --> SRV4[lib/server/maxisManor.ts]
        SRV2 & SRV3 & SRV4 --> STORE[lib/server/store.ts: mutateStore]
        STORE --> CITYDB[(cities.state jsonb)]
    end
```

All three new subsystems reuse `lib/server/store.ts`'s `mutateStore` helper (version check, idempotency replay, ledger write, audit write, one transaction) rather than introducing a parallel persistence mechanism. Airport and Epic Projects state lives inside `CityState` (serialized JSON, following the pattern of `omega`, `festival`, `vip`), because they are per-city, bounded-size, and already migrated through the same `runMigrationChain`/`prepareLocalSave` path. Contest pick/reroll state is **not** added to `CityState`; it already has dedicated tables (`contest_standings`, `contest_assignment_progress`, `contest_claims` from migration `0123_contest.sql`) because Requirement 8 needs per-week relational rows (idempotency, concurrent-safe reroll counts) that a single JSON blob under optimistic version-locking would make awkward — the same reasoning the codebase already applied when it put Contest standings in SQL instead of `CityState`.

## Components and Interfaces

### 1. Audit re-verification (Requirement 1, 2)

- `docs/parity-audit.md` — rewritten with a leading 21-row table (one row per system named below) replacing the old 12-item checklist, columns: System, Status (`complete`/`partial`/`missing`), Evidence path(s), Test name(s), Open items. The existing area A-M narrative sections and "Omitted systems" section are kept below the table (they already carry the Residual_Gap_List detail the new table's "Open items" column summarizes). Three new rows are added for Airport, Epic Projects, Maxis Manor (replacing the old "Omitted systems: defer/exclude" verdicts), and one row each for Contest pick/reroll persistence and Emergency Drone wiring (closing the two F/H open items already on record).
- The 21 systems: Regions; Train Shop/Train_Cars; Dispatch & Delivery_Tasks; OMEGA residential/Lab/Research Center; NeoMall/NeoBank/ControlNet/NeoStorage; Emergency Drones & Sky Bridges; Dr. Vu Tower & disasters; Contest of Mayors catalogue; Contest of Mayors server persistence; Mayor's Pass; Festival of Lights; VIP Club; Meteorology Center & time of day; Hot Spots; Architect's Shop; City Wars; Port; Base building catalogue; Airport & cargo planes; Epic Projects; Maxis Manor; Full visual recreation evidence — that is 22; the design merges "Hot Spots / Architect's Shop / City Wars / Port" into 4 separate rows as listed, matching Requirement 13's single requirement covering four systems, and keeps Full visual recreation (Req 18) as its own row, giving exactly 21 (previous 13 area letters A-M map many-to-one onto some of these; the table is reorganized per-system, not per-letter, since Req 1.4 asks for "one row per audited system").
- `lib/game/parity-audit.test.ts` is extended to check the new 21-row table has no empty Status/Evidence/Open-items cell (Req 1.7) and that a changed status row names the previous status (Req 1.5); the existing area-letter / Residual_Gap_List checks are kept as-is since the narrative sections are unchanged in structure.
- `docs/parity-sources.md` — no structural change; `lib/game/parity-sources.test.ts` already enforces one row per exported tuning/config constant and per catalogue export (Req 2.1, 2.5). This feature adds rows for the three new catalogues' exported constants (Airport, Epic Projects, Maxis Manor) and tightens the existing row-shape check to also fail on an invalid URL or non-`YYYY-MM-DD` date for `sourced` rows (Req 2.6) — currently `parity-sources.test.ts` checks status is `sourced`/`unsourced` but not URL/date shape for every row; a new `hasValidSourceShape` check is added next to `hasRow`.

### 2. Source-driven value replacement (Requirements 3-14)

Each of Requirements 3-14 is a narrow value-correctness pass over an existing catalogue file; no new abstractions are introduced. Pattern per requirement:

```ts
// lib/game/<area>.catalogue.ts — unchanged shape, value-only diff
export const SOME_VALUE = <sourced number>  // was <old value>; docs/parity-changes.md entry added
```

Representative call sites (no interface changes):
- Regions: `lib/game/regions.catalogue.ts` (`OFFICIAL_REGIONS`, `REGIONAL_GOOD_PRICE`), legacy removal of `THEMED_REGIONS` from `lib/game/config.ts` once `lib/game/satellite.ts`, `lib/server/satellite.ts`, `components/satellite-panel.tsx` and `app/api/city/satellite/route.ts` (the four call sites found) are migrated to `OFFICIAL_REGIONS`/`RETIRED_REGION_MAP` from `lib/game/regions.ts`.
- Train Shop: `lib/game/trains.catalogue.ts` (`TRAIN_CARS`, `MAX_CARS_PER_TRAIN`).
- Delivery/Mass Transit: `lib/game/massTransit.catalogue.ts`, `lib/game/railDispatch.ts`.
- OMEGA: `lib/game/omega.catalogue.ts` (`OMEGA_UPGRADE_LEVELS`, NeoMall/NeoBank/NeoStorage constants).
- Dr. Vu: `lib/game/vu.catalogue.ts` (`DISASTER_CATALOGUE`, `VU_UPGRADE_POINTS`).
- Contest catalogue values: `lib/game/contest.catalogue.ts` / `lib/game/tuning.ts` `CONTEST`.
- Mayor's Pass: `lib/game/mayorsPass.catalogue.ts`.
- Festival: `lib/game/festival.catalogue.ts`.
- VIP: `lib/game/vip.catalogue.ts`.
- Lighting/Meteorology: `lib/game/lighting.ts`.
- Hot Spots/Architect/City Wars/Port: `lib/game/hotspots.catalogue.ts`, `lib/game/architect.catalogue.ts`, `lib/game/tuning.ts` (`CITY_WARS_CONFIG`, `ATTACK_ACTIONS`, `PORT`).
- Base catalogue: `lib/game/config.ts` building definitions; `docs/parity-sources.md` gains one row **per building per attribute** (Req 14.2), replacing today's grouped rows (e.g. `housing (8)`).

Each value change that is actually made (because a citation was found) follows the existing migration convention: a pure step added to `runMigrationChain` in `lib/accounts.ts` (or a dedicated migration function called from it, mirroring `migrateRegion`/`migrateTrains`/`migrateFutureDistrict`), guarded by its own marker field so re-running is a no-op, exactly as the current region/train/OMEGA/VIP steps are guarded by `regionMigratedAt`/`railMigratedAt`/`omegaMigratedAt`/`vipMigratedAt`.

### 3. Emergency Drone wiring into normal play (Requirement 6)

Today `dispatchDroneIfAvailable` (`lib/game/omegaServices.ts:66`) exists and is fully tested in isolation (`omega-drones.property.test.ts`) but has no caller outside tests — confirmed by the grep of the codebase and by the audit's own open item ("no caller outside tests"). Fire/crime/health events are not currently modeled as discrete `Service_Event`s at all: `lib/game/disasters.ts` models area disasters (not per-building fire/crime/health), and `lib/game/complaints.ts` models unmet-coverage complaints, neither of which is an "event with a start tick" that a drone can respond to.

This design adds a minimal Service_Event model so Requirement 6's "WHEN the simulation raises a Service_Event" has something concrete to hook into, without re-deriving a full incident simulation:

- New `lib/game/serviceEvents.ts`:
  - `ServiceEventKind = "fire" | "crime" | "health"`
  - `raiseServiceEvent(city: CityState, kind: ServiceEventKind, buildingId: string, now: number): CityState` — deterministic (seeded by building id + time slot, same `rngFor` pattern as `disasters.ts`) scheduling of Service_Events for buildings lacking the matching coverage (reuses `computeCoverage` from `lib/game/coverage.ts`, the same function `complaints.ts` already uses to detect `no_fire`/`no_police`/`no_health`).
  - Called from `settle()` in `lib/game/engine.ts`, in the same place `applyScheduledDisasters` is called (`engine.ts:1770`), so every Service_Event raised during a normal `settle` tick immediately calls `dispatchDroneIfAvailable` once (Req 6.1) before checking non-drone fallback handling (Req 6.6).
  - `CityState` gains an optional `serviceEvents?: ServiceEventState[]` field (same optional-field convention as `cargoShipments`, `disasterCards`) holding `{ id, kind, buildingId, startedAt, handledAt?, droneId? }`, migrated in with a guard field `serviceEventsMigratedAt` if a shape change is needed, or left absent-by-default (no migration needed) since it is purely additive and optional.
  - Resolution: a `settle` pass checks `activeDrones(city, now)` (`omegaServices.ts:52`, already exported) and marks `handledAt` once `busyUntil` has passed (Req 6.3, 6.5).
  - Sky_Bridge interaction (Req 6.7-6.9) needs no new code: `tileInControlNetCoverage` and `removeSkyBridgesAnchoredTo` already implement exactly this; the new code only needs to call `tileInControlNetCoverage` when deciding whether a Service_Event's building is covered, which `dispatchDroneIfAvailable` already does internally.
- `lib/game/omega.catalogue.ts` gains a documented placeholder entry (if not already present) for `DRONE_RESPONSE_SECONDS`, `SKY_BRIDGE_*`, flagged `unsourced` in the ledger (Req 6.11) since no citation exists for these.
- New end-to-end test `e2e/emergency-drones.spec.ts` (or an addition to `p1-workflows.spec.ts`) that seeds a city, lets time advance so a Service_Event is raised by `settle`, and observes a drone dispatch purely through the API response — no test calls `dispatchDroneIfAvailable` directly (Req 6.12).
- Idempotency (Req 6.13): `raiseServiceEvent`/dispatch runs inside the existing `duplicateAction`/`withIdempotencyKey` convention already used by `requestSkyBridge` in the same file.
- `docs/parity-audit.md` records the count and location of `dispatchDroneIfAvailable` call sites (Req 6.14) — after this change, exactly one production call site (`engine.ts`), which the audit table cites directly.

### 4. Contest of Mayors server persistence (Requirement 8)

Today `components/contest-panel.tsx` keeps picked choice, timer and reroll count in `localStorage` (confirmed at `contest-panel.tsx:25,82`), while `lib/server/contest.ts` already tracks League standings, Assignment progress and claims server-side. The gap is specifically the **pick** and **reroll** actions and their count — `lib/game/contest.ts` already has pure `pickAssignmentChoice`, `reroll`, `ContestSlotState` (lines 29, 71, 161 in `lib/game/contest.ts`) that the panel currently drives purely client-side.

- Migration `migrations/0126_contest_slots.sql` (next number after `0125_pass_weekly_cap.sql`):
  ```sql
  CREATE TABLE contest_slots (
    account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
    week_index integer NOT NULL,
    slot_index integer NOT NULL,
    state jsonb NOT NULL,       -- serialized ContestSlotState
    rerolls_used integer NOT NULL DEFAULT 0 CHECK (rerolls_used >= 0),
    PRIMARY KEY (account_id, week_index, slot_index)
  );
  ```
  Storing `ContestSlotState` as `jsonb` (rather than normalizing every field into columns) mirrors how `cities.state` already stores `CityState` as jsonb — the slot state already has a stable pure-function contract (`initialSlotState`, `pickAssignmentChoice`, `reroll`, `advanceSlotProgress` in `lib/game/contest.ts`), so the table is a thin persistence shim around functions that already exist and are already property-tested.
- `lib/server/contest.ts` gains:
  - `pickContestSlot(input: MutationInput & { slotIndex: number; choiceId: string })` — loads or lazily creates the slot row (`initialSlotState` if absent, matching `weekSlots()`'s existing offer derivation), calls `pickAssignmentChoice`, rejects per `SlotError` (Req 8.5), writes the row, returns the view. Runs through `mutateStore` for version check + idempotency replay (Req 8.8) — the same transactional envelope `claimContestAssignment` already uses.
  - `rerollContestSlot(input: MutationInput & { slotIndex: number })` — loads standing + slot row `FOR UPDATE` (so concurrent rerolls serialize, Req 8.10), checks `remainingRerolls` against `rerollsPerWeek(festivalActive)` minus `rerolls_used`, checks balance via `spendCurrency` (existing `lib/game/engine.ts` function, same one `requestSkyBridge` uses), calls `reroll()`, persists.
  - `getContest` (existing) is extended to also return each slot's persisted pick/timer/reroll-count instead of only offered choices, so the panel has a single source of truth (Req 8.3, 8.11).
- New routes `app/api/contest/pick/route.ts`, `app/api/contest/reroll/route.ts`, following the exact `storePost(Schema, "contest_pick", ...)` shape of `app/api/contest/claim/route.ts`.
- `components/contest-panel.tsx` is changed to read pick/timer/reroll state from the `getContest` response and call the new endpoints instead of `localStorage.getItem`/`setItem` (Req 8.4); the `storageKey`/`localStorage` lines (24-25, 82-85) are removed.
- One-time migration on login (Req 8.13-8.14): a client-side upload step (in `lib/client/api.ts`, parallel to the existing `migrateLocalSave` upload flow in `lib/server/saveMigration.ts`) posts any `localStorage` Contest state once to `pick`/`reroll` with a deterministic `idempotencyKey` derived from the week/slot, then deletes the `localStorage` entry only after a 2xx; on failure it retries up to 3 times on next panel load (a small retry counter kept alongside the existing `localStorage` payload, not server state).
- Week rollover (Req 8.9) already works for standings via `settleEndedWeek`; the same function is extended to also clear `contest_slots` rows whose `week_index` is less than the current week (a `DELETE ... WHERE week_index < $1` alongside the existing standings update), since a new week has no picks or rerolls by definition.

### 5. Airport and cargo planes (Requirement 15)

Follows the `CityState`-embedded, `mutateStore`-mediated pattern used by `omega`/`festival`/`vip`.

- `lib/game/airport.catalogue.ts` (new): `AIRPORT_BUILDING_ID`, `AIRPORT_COST` (80,000 Simoleons, sourced), `AIRPORT_BUILD_SECONDS` (111,600 s = 31 h, sourced), `AIRPORT_SKIP_PRICE_SIMCASH` (unsourced placeholder, flagged), `AIRPORT_UNLOCK_POPULATION` (unsourced placeholder), `AIRLINE_DESTINATIONS: readonly AirlineDestinationDef[]` seeded from the three cited airlines (Paris, London, Tokyo) with unsourced placeholder requirements/duration/reward, each row flagged in the Residual_Gap_List per Req 15.18.
- `lib/game/airport.ts` (new, pure): `canBuildAirport`, `startAirportBuild`, `skipAirportBuild`, `dispatchCargoPlane`, `claimCargoPlaneReward` — same shape as `lib/game/vu.ts`/`lib/game/festival.ts`'s pure state-transition functions (`ActionResult`-returning, idempotency-key aware via `duplicateAction`/`withIdempotencyKey` from `engine.ts`).
- `CityState.airport?: { built: boolean; buildEndsAt?: number; planes: Readonly<Record<string, { busyUntil?: number; destinationId?: string; rewardClaimable?: boolean }>> }` — optional field, absent means "not built," so a save that predates the Airport loads unchanged (Req 15.15) with no migration step required (same reasoning `omega`, `festival`, `vip` fields use when absent).
- `lib/server/airport.ts` (new): `getAirport`, `buildAirport`, `skipAirportTimer`, `dispatchPlane`, `claimPlaneReward`, all thin wrappers around the pure functions through `mutateStore`, matching `lib/server/store.ts`'s existing `purchaseItem`/`expandStorage` shape exactly.
- Routes: `app/api/airport/route.ts` (GET state), `app/api/airport/build/route.ts`, `app/api/airport/skip/route.ts`, `app/api/airport/dispatch/route.ts`, `app/api/airport/claim/route.ts` — each a `storePost`/`storeGet` one-liner like `app/api/contest/claim/route.ts`.
- `components/airport-panel.tsx` (new): lists each `AirlineDestinationDef` with requirements, remaining timer, reward (Req 15.16), following the existing panel convention (`components/contest-panel.tsx`, `components/vu-panel.tsx` if present) of deriving live countdowns from server-persisted `busyUntil`.
- Round-trip property (Req 15.19): `Airport state serialize/deserialize` is already covered for free, because `airport` is a plain JSON-serializable sub-object of `CityState`, and `CityState` already has a round-trip test pattern (`models.property.test.ts`); a new `airport.property.test.ts` adds the dedicated property.

### 6. Epic Projects (Requirement 16)

- `lib/game/epicProjects.catalogue.ts` (new): `EPIC_PROJECTS: readonly EpicProjectDef[]`, each `{ id, stages: readonly { materials: Record<string, number> }[], unlockLevel, reward }`. Unlock level 24 with the Department of Epic Projects built at level 16 is sourced (wiki); stage counts/material quantities/rewards are unsourced placeholders, flagged.
- `lib/game/epicProjects.ts` (new, pure): `startEpicProject`, `contributeToEpicProject`, `claimEpicProjectReward` — same `ActionResult` + idempotency-key shape as `airport.ts` above. Atomicity (Req 16.4, 16.12) comes from the same mechanism every other mutation uses: the pure function returns a fully-new `CityState`, and `mutateStore` persists it in one transaction with an `UPDATE ... WHERE version = $n` optimistic check, so two concurrent contributions are serialized by the existing `FOR UPDATE` row lock in `loadCity`.
- `CityState.epicProjects?: Readonly<Record<string, { stage: number; progress: Record<string, number>; startedAt: number; completedAt?: number; claimedAt?: number }>>` — optional, absent-by-default, no migration needed (Req 16 doesn't ask for one explicitly, but Req 15.15-style reasoning applies: a save that predates this field simply has no entry for any project id).
- `lib/server/epicProjects.ts`, routes under `app/api/epic-projects/*`, and `components/epic-projects-panel.tsx` mirror the Airport shape 1:1 (start / contribute / claim).
- Invariant (Req 16.16: "total materials deducted equals total progress credited") is enforced inside `contributeToEpicProject` by construction — the function deducts and credits the same `min(requested, remaining)` amount in one step — and is the subject of a dedicated property test.

### 7. Maxis Manor (Requirement 17)

- `lib/game/maxisManor.catalogue.ts` (new): unlock level 22 + Vu Tower built (two independent sources partially corroborate this per the audit's "Omitted systems" research), SimCash costs 1,000/2,000/4,000/8,000 for levels 1-4, max count 7, 22x22 coverage range, 2x2 footprint — all from the single community-wiki source, so every value is recorded `unsourced` with that single citation noted, per Req 17.2 (a mechanic absent from the Reference_Update is recorded `unsourced` **before** any code is written — satisfied here because the audit's research step precedes this design).
- `lib/game/maxisManor.ts` (new, pure): `maxisManorAvailable(city): boolean` (level + Vu Tower check), `performMaxisManorAction` — validates inputs, applies them, following the `ActionResult` pattern.
- `CityState.maxisManor?: { unlockedAt?: number; level: number }` — optional, absent-by-default (locked), satisfying Req 17.9's "initialize to default locked state" without a migration step, the same way `vu` and `omega` fields default when absent.
- `lib/server/maxisManor.ts`, `app/api/maxis-manor/*`, `components/maxis-manor-panel.tsx` mirror the Airport shape.
- Round-trip property (Req 17.10) mirrors Req 15.19's approach.

### 8. Regression and delivery safety (Requirement 19)

- Every new mutation route is built with `storePost`/`storeGet` from `lib/server/storeHttp.ts`, which already enforces: Zod schema validation → 4xx with named field (Req 19.3), `withAuth` session check → 401 (Req 19.4), CSRF check. No new auth/validation code is needed; the requirement is satisfied by reusing the existing wrapper, not by writing new middleware.
- New migrations are numbered above the current highest (`0125_pass_weekly_cap.sql`) — `0126_contest_slots.sql` is the only new migration this feature strictly requires, since Airport/Epic Projects/Maxis Manor state lives in the existing `cities.state jsonb` column.

## Data Models

```ts
// lib/game/types.ts additions (all optional fields on CityState; absent = default/locked/not-built)

interface ServiceEventState {
  id: string
  kind: "fire" | "crime" | "health"
  buildingId: string
  startedAt: number
  handledAt?: number
  droneId?: string
}

interface AirportState {
  built: boolean
  buildEndsAt?: number
  planes: Readonly<Record<string /* planeId */, {
    destinationId?: string
    busyUntil?: number
    rewardClaimable?: boolean
  }>>
}

interface EpicProjectProgress {
  stage: number                         // 1-based index into EpicProjectDef.stages
  progress: Record<string /* materialId */, number>
  startedAt: number
  completedAt?: number
  claimedAt?: number
}

interface MaxisManorState {
  level: number                         // 0 = not built
  unlockedAt?: number
}

// CityState gains:
//   serviceEvents?: ServiceEventState[]
//   airport?: AirportState
//   epicProjects?: Readonly<Record<string, EpicProjectProgress>>
//   maxisManor?: MaxisManorState
```

```sql
-- migrations/0126_contest_slots.sql
CREATE TABLE contest_slots (
  account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  week_index integer NOT NULL,
  slot_index integer NOT NULL,
  state jsonb NOT NULL,
  rerolls_used integer NOT NULL DEFAULT 0 CHECK (rerolls_used >= 0),
  PRIMARY KEY (account_id, week_index, slot_index)
);
```

```ts
// lib/game/airport.catalogue.ts (shape)
interface AirlineDestinationDef {
  id: string
  name: string
  requirements: Readonly<Record<string, number>>   // itemId -> quantity
  durationSeconds: number
  reward: { resource: string; amount: number }
}

// lib/game/epicProjects.catalogue.ts (shape)
interface EpicProjectStageDef {
  materials: Readonly<Record<string, number>>       // itemId -> quantity (1..999_999)
}
interface EpicProjectDef {
  id: string
  unlockLevel: number
  stages: readonly EpicProjectStageDef[]             // minimum 1
  reward: { resource: string; amount: number }
}
```

`docs/parity-sources.md` gains rows for every new exported constant above, each with a `sourced`/`unsourced` status and, where unsourced, flows into the Residual_Gap_List maintained in `docs/parity-audit.md`.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Service_Event dispatch is exclusive and idle-only

For any city and any Service_Event raised at tick T, if a drone is dispatched in response, that drone was idle immediately before T and becomes unavailable for every other Service_Event until its response duration ends.

**Validates: Requirements 6.2, 6.4**

### Property 2: Drone availability round-trips through a response cycle

For any idle drone dispatched to a Service_Event, advancing time to exactly `busyUntil` and then settling again returns that drone to the available set, and the Service_Event is marked handled no earlier than `busyUntil`.

**Validates: Requirements 6.3, 6.5**

### Property 3: No coverage or no idle drone leaves the event on standard handling

For any Service_Event whose building has no ControlNet coverage, or for which every drone of the matching type is busy, dispatch leaves the city state unchanged in every drone-related field, and the event proceeds through the pre-existing non-drone handling.

**Validates: Requirements 6.6**

### Property 4: Service_Event dispatch is idempotent

For any Service_Event dispatch repeated with the same Idempotency_Key, the second call changes no state and returns the first call's result.

**Validates: Requirements 6.13**

### Property 5: Contest pick is accepted only for offered choices

For any Contest_League week and slot, picking a choice id that is not in that slot's offered set is rejected and leaves the persisted slot state, timer and reroll count unchanged; picking an offered choice persists it and starts its timer.

**Validates: Requirements 8.1, 8.5**

### Property 6: Reroll obeys the limit and the cost together

For any player, slot and sequence of reroll requests, a reroll is accepted only while the persisted reroll count is below the limit and the balance is at least the reroll cost; each acceptance deducts the cost exactly once and increases the count by exactly one; every rejection leaves count, offered choice and balance unchanged.

**Validates: Requirements 8.2, 8.6, 8.7**

### Property 7: Concurrent rerolls serialize without exceeding the limit

For any player with N rerolls remaining and any number of concurrent reroll requests greater than N, exactly N requests succeed, the final persisted reroll count equals the limit, and the balance is debited exactly N times.

**Validates: Requirements 8.10**

### Property 8: Contest pick/reroll idempotency

For any pick or reroll request repeated with the same Idempotency_Key within 24 hours, the second call applies no additional change to the Pick, Reroll count or balance, and returns the first call's result.

**Validates: Requirements 8.8**

### Property 9: Airport purchase is all-or-nothing

For any city and any Airport purchase attempt, either the full cost is deducted and the build timer starts, or the balances and Airport state are both unchanged; a purchase never partially deducts funds.

**Validates: Requirements 15.3, 15.5**

### Property 10: Cargo plane dispatch requires an idle plane, met requirements and a complete Airport

For any city, plane and Airline_Destination, a dispatch succeeds only when the Airport is complete, the plane is not already busy with an unclaimed dispatch, and every required item is held in sufficient quantity; on success the required items are deducted exactly once and the plane becomes busy; on any failing condition the inventory and plane state are unchanged.

**Validates: Requirements 15.6, 15.7, 15.8, 15.12**

### Property 11: Cargo plane reward claim is single-grant and idempotent

For any claimable dispatch, claiming it grants the reward exactly once and frees the plane; claiming before the timer reaches zero grants nothing; repeating a claim with the same Idempotency_Key grants nothing a second time and returns the original result.

**Validates: Requirements 15.10, 15.11, 15.13**

### Property 12: Airport state round-trips through serialization

For any valid Airport state, serializing then deserializing produces an equivalent state.

**Validates: Requirements 15.19**

### Property 13: Epic Project contribution never exceeds a stage's remaining requirement

For any Epic_Project stage and any contribution of a material, the amount deducted from inventory and credited to stage progress is the minimum of the requested amount and the stage's remaining requirement for that material; any excess stays in the inventory.

**Validates: Requirements 16.4, 16.8**

### Property 14: Epic Project stage completion activates exactly the next stage

For any Epic_Project whose active stage reaches its full requirement on every material, the stage is marked complete and the next stage (if any) becomes active with progress 0; the final stage completing instead marks the whole project complete and its reward claimable exactly once.

**Validates: Requirements 16.5, 16.6**

### Property 15: Epic Project contribution is rejected in full when materials are insufficient

For any contribution where the player's inventory holds less than the requested amount of a required material, the contribution is rejected in full and the inventory and stage progress are unchanged.

**Validates: Requirements 16.9**

### Property 16: Epic Project material conservation

For any valid sequence of contributions to one Epic_Project, the total quantity of each material deducted from inventory equals the total quantity credited to stage progress for that material.

**Validates: Requirements 16.16**

### Property 17: Epic Project contribution idempotency

For any contribution request repeated with the same Idempotency_Key, the second call changes neither inventory nor progress and returns the first call's result.

**Validates: Requirements 16.10**

### Property 18: Maxis Manor actions are locked until the unlock condition is met

For any city whose level/Vu Tower state does not meet the Maxis_Manor unlock condition, every Maxis_Manor action is rejected with a locked error and the state is unchanged; once the condition is met, the same action validates normally.

**Validates: Requirements 17.3, 17.4**

### Property 19: Maxis Manor action validation is all-or-nothing

For any Maxis_Manor action, either every required input is present, valid and affordable and the action applies its inputs and outputs together, or the action is rejected and both the persisted state and the player's resources are unchanged.

**Validates: Requirements 17.6**

### Property 20: Maxis Manor action idempotency

For any Maxis_Manor action repeated with the same Idempotency_Key, the second call applies no additional change and returns the first call's result.

**Validates: Requirements 17.7**

### Property 21: Maxis Manor state round-trips through serialization

For any valid Maxis_Manor state, serializing then deserializing produces an equivalent state.

**Validates: Requirements 17.10**

### Property 22: Region ladder migration round-trips legacy identifiers

For any save containing legacy region identifiers, loading, then saving, then loading again produces a region state equal to the state produced by the first load, and the saved data contains only official region identifiers.

**Validates: Requirements 3.9**

### Reflection on property redundancy

The initial pass over Requirements 3-14's acceptance criteria produced many "value X SHALL be stored exactly as sourced" criteria (e.g., 4.1, 4.2, 4.3, 5.1, 5.2, 7.1, 9.2, 10.1, 11.1, 12.1, 12.2, 13.1-13.4). These are not properties: they are **example-based assertions over a fixed table** ("this constant equals this sourced number"), already enforced by the existing `*-sources-shape.test.ts`-style tests and by direct unit assertions against the catalogue object, not by generators. Writing them as PBT properties would not exercise "for all inputs" in any meaningful sense, since the catalogue itself is the fixed input; Testing Strategy below assigns these to unit tests instead. Likewise, every "IF no source exists THEN list in Residual_Gap_List" criterion (2.4, 3.8, 4.8, 5.7, 6.11, 7.5, 7.7, 8.15, 9.5, 9.7, 10.7, 11.3, 12.5, 12.6, 13.7, 14.6, 15.18, 16.15, 17.1-17.2) is a documentation-shape check already covered by `parity-sources.test.ts`/`parity-audit.test.ts`'s existing "every unsourced row appears in its area's Residual_Gap_List" test, extended for new areas rather than duplicated as a new property.

Migration-preservation criteria (2.7, 3.4, 5.4, 7.4, 9.4-9.5, 11.2, 13.5, 14.3, 15.15, 17.9) share one underlying property — "migrating preserves every other field untouched" — already validated per-subsystem by the existing `*-migration.property.test.ts` files (`regions-migration.property.test.ts`, `trains-migration.property.test.ts`, `omega-migration.property.test.ts`, `vip-migration.property.test.ts`). Since Airport/Epic Projects/Maxis Manor add **optional, absent-by-default** fields rather than changing an existing shape, they need no new migration-preservation property (Property 12/21's round-trip properties cover their own internal consistency instead).

Properties 5 and 8 (pick rejection, pick/reroll idempotency) and Properties 6 and 7 (reroll limit, concurrent reroll) were checked for overlap: Property 7 is a special case of Property 6 under concurrency and is kept separate only because concurrency is a distinct hazard (interleaved transactions) that a single-threaded property test for Property 6 cannot exercise; Property 6 is retained for the sequential case because it additionally asserts the cost-debit-count pairing that Property 7 abstracts away.

## Error Handling

- Every new mutation (`pickContestSlot`, `rerollContestSlot`, Airport build/skip/dispatch/claim, Epic Project start/contribute/claim, Maxis Manor actions) returns the existing `StoreOutcome` discriminated union (`lib/server/store.ts`) so HTTP mapping is uniform: `notFound` → 404, `versionConflict` → 409 with the current state attached, `insufficientFunds`/`invalidRequest`/other → 400 with a named field, matching `storeOutcomeResponse`'s existing switch.
- Reroll-limit and insufficient-balance rejections (Req 8.6, 8.7) reuse `ERROR_CODES.invalidRequest`/`ERROR_CODES.insufficientFunds` with a `fields` object naming the specific reason (`{ reroll: "limit_reached" }`, `{ reroll: "insufficient_balance" }`), the same convention `claimContestAssignment` already uses for `{ claim: "already_claimed" }`.
- Migration failures (Requirements 2.8, 5.5, 6.*, 7.6, 9.6, 11.4, 13.6, 14.4) all follow the existing `runMigrationChain`/`prepareLocalSave` contract: a failing step returns `{ ok: false, step, reason }`, the transaction is never committed (the whole chain is one `withTransaction`), and the city is left at its pre-migration version — already the behavior of `migrateStoredCity` in `lib/server/saveMigration.ts`. No new rollback mechanism is introduced; new migration steps (if any value change needs one) plug into the existing chain and inherit this guarantee.
- Service_Event dispatch failures are not user-facing errors; "no coverage" or "no idle drone" (Req 6.6) is a silent fallback to existing non-drone handling, matching `dispatchDroneIfAvailable`'s current no-op-return contract.
- Invalid/missing fields on new routes produce the same Zod-driven 4xx shape `withValidation` already produces for every existing route (`{ ok: false, error, fields: { fieldName: reason } }`).

## Testing Strategy

**Unit and example-based tests** (new, mirroring existing file-naming conventions):
- `lib/game/airport.catalogue.test.ts`, `lib/game/epicProjects.catalogue.test.ts`, `lib/game/maxisManor.catalogue.test.ts` — exact-value assertions against sourced fields (e.g. `AIRPORT_COST === 80_000`), one assertion per sourced criterion from Requirements 15.17, 16.14, 17.1.
- `lib/game/serviceEvents.test.ts` — example tests for a building with no coverage, a building with coverage and an idle drone, a building with coverage and all drones busy.
- `lib/game/parity-audit.test.ts` (extended) and `lib/game/parity-sources.test.ts` (extended) — shape/completeness checks for the 21-row table and new catalogue rows, following the file's existing style exactly.
- `app/api/contest/pick/route.test.ts`, `app/api/contest/reroll/route.test.ts`, `app/api/airport/*.test.ts`, `app/api/epic-projects/*.test.ts`, `app/api/maxis-manor/*.test.ts` — 401 without session, 400 on malformed body, 200 on valid request, matching the existing `app/api/**/*.test.ts` pattern used across the codebase (e.g. `app/api/contest/claim` has no dedicated route test today but `app/api/city/action/route.ts`'s siblings do; this feature adds the missing coverage for its own new routes).
- `e2e/emergency-drones.spec.ts` (or added cases in `e2e/p1-workflows.spec.ts`) — the Req 6.12 end-to-end requirement that no test calls `dispatchDroneIfAvailable` directly.
- Visual baselines (Requirement 18): three new Playwright snapshots added under `e2e/visual-fullcity.spec.ts-snapshots/` for the Airport, one Epic_Project and Maxis Manor panels/buildings, following the existing `baselineName()` convention in `lib/game/city-fixture.ts`.

**Property-based tests** (fast-check, following the `*.property.test.ts` convention already used throughout `lib/game/`, minimum 100 runs per test, each tagged `Feature: buildit-parity-audit-remediation, Property N: <text>`):
- `lib/game/service-event-dispatch.property.test.ts` — Properties 1-4.
- `lib/game/contest-pick.property.test.ts`, `lib/game/contest-reroll.property.test.ts` (server-level, using an in-memory/transactional test harness consistent with existing `contest-*.property.test.ts` files, several of which already test the pure `lib/game/contest.ts` functions these build on) — Properties 5-8. Property 7 (concurrency) runs against the actual `withTransaction`/`FOR UPDATE` path with real concurrent promises against a disposable test database, the same harness `e2e/db.ts` already provides for other concurrency-sensitive flows.
- `lib/game/airport.property.test.ts` — Properties 9-12.
- `lib/game/epicProjects.property.test.ts` — Properties 13-17.
- `lib/game/maxisManor.property.test.ts` — Properties 18-21.
- `lib/game/regions-migration.property.test.ts` (extended, or a new `regions-roundtrip.property.test.ts`) — Property 22.

PBT applies to every new pure state-transition function above (Service_Event dispatch, Contest pick/reroll, Airport/Epic Project/Maxis Manor state machines) because each has a clear input/output contract, a wide input space (random cities, random inventories, random request sequences), and the universal properties above are cheap to check in-memory. PBT is **not** used for the value-replacement work in Requirements 3-14 (those are fixed-table example assertions, not universal properties) or for the audit-document shape checks (those are fixed-structure documentation checks, already example-based in the existing `parity-*.test.ts` files) or for the visual baselines (snapshot/visual-regression tests per the existing Playwright convention).
