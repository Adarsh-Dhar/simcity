# Design Document

## Overview

This spec closes the gap between what `simcity-buildit-parity` and `mayors-network-online` built and what they promised. The codebase already has a pure Engine (`lib/game/engine.ts` and friends), a server-authoritative action pipeline (`lib/server/pipeline.ts`, `lib/server/idempotency.ts`), and working backends for the Marketplace, Contracts, Friends, Visits, and City Wars. What is missing falls into four kinds of gap:

1. **Client integration gaps (P0, Req 1–9).** `app/api/contracts`, `app/api/city-wars/matchmake`, and parts of `app/api/friends` and `app/api/visits` have no corresponding `lib/client/api.ts` methods or UI. The Marketplace tab in `components/game-app.tsx` is a placeholder. City Wars scores ordinary building actions (`CITY_WARS_POINTS` in `lib/game/cityWars.ts`) instead of combat.
2. **Server gaps hidden behind an existing route (P0, Req 2, 7–9).** `/api/contracts` and `/api/contracts/[id]/[action]` do not call `checkReplay`/`recordApplied` from `lib/server/idempotency.ts`, so a retried create can double-escrow. City Wars has no Attack_Action, Disaster_Card, or Monster_Trouble model at all; `lib/game/cityWars.ts` only has matchmaking and point tables for building actions.
3. **Gameplay breadth gaps (P1, Req 10–17).** `lib/game/satellite.ts` hardcodes a one-satellite limit and a single level gate; `lib/game/themes.ts` defines 3 Themed_Regions, not 6; Worship and Hot_Spots do not exist in `lib/game/specializations.ts`; there is no Design_Challenge, Mayors_Pass, Premium_Store, or Cargo_Ship/Port model (`lib/game/shipments.ts` is a simpler timed-shipment loop, not a crate-loading Port).
4. **Visual/simulation parity and verification gaps (P2–P3, Req 18–28).** `lib/game/traffic.ts` is an aggregate load model, not Vehicles on Routes; there is no Streetcar; the catalogue in `lib/game/config.ts` is smaller than 40 buildings/60 items; `components/city-scene-3d.tsx` does not render Evolution_Stage variants; mobile/touch and effects need audit; and the test count discrepancy (72 files / 198 tests reported vs. 142 `*.test.*` files on disk) needs a documented, enforced reconciliation.

The design keeps the architecture established by `mayors-network-online`: a pure Engine, a thin authenticated HTTP shell around it, and a React client that only renders server state. Every new system (City Wars combat, Design_Challenges, Mayors_Pass, Cargo_Ship, Vehicles/Routes, Streetcars) is added as new pure modules under `lib/game/*` plus a server orchestrator under `lib/server/*`, following the existing pattern (e.g. `lib/game/satellite.ts` + `lib/server/satellite.ts`).

### Phased delivery

The design is organized by the requirements' own priority bands, each an additive layer on the existing system:

- **Phase P0 (Req 1–9):** wire existing backends into the client (Marketplace, Contracts, Friends, Visits), add idempotency to the Contracts routes, and build City Wars combat (Attack_Actions, Disaster_Cards, Monster_Trouble) on top of the existing matchmaking/round model.
- **Phase P1 (Req 10–17):** widen gameplay systems that exist in simplified form (regions, specializations, services) and add systems that do not yet exist (Cargo_Ship, Design_Challenges, Mayors_Pass, keys/special items, Premium_Store, regional currency exchange).
- **Phase P2 (Req 18–22):** grow the content catalogue, replace aggregate traffic with Vehicles/Routes/Streetcars, and audit/complete mobile, touch and visual-effects behavior.
- **Phase P3 (Req 23–28):** reconcile the test manifest, and add the cross-cutting test suites (multi-account E2E, concurrency, offline/cross-device, cross-browser, build/deploy/migration) that prove P0–P2 together.

## Architecture

```mermaid
graph TB
    subgraph Browser["Game_Client"]
        GameApp["game-app.tsx<br/>(tabs/screens)"]
        MarketPanel["marketplace-panel.tsx (new)"]
        ContractsPanel["contracts-panel.tsx (new)"]
        FriendsPanel["friends-panel.tsx (new)"]
        VisitMode["visit-mode (city-scene-3d.tsx, read-only)"]
        CityWarsPanel["city-wars-panel.tsx (extended)"]
        SatellitePanel["satellite-panel.tsx (extended)"]
        PortPanel["port-panel.tsx (new)"]
        ChallengePanel["design-challenge-panel.tsx (new)"]
        PassPanel["mayors-pass-panel.tsx (new)"]
        StorePanel["premium-store-panel.tsx (new)"]
        ApiClient["lib/client/api.ts (extended)"]
        GameApp --> ApiClient
        MarketPanel --> ApiClient
        ContractsPanel --> ApiClient
        FriendsPanel --> ApiClient
        CityWarsPanel --> ApiClient
        PortPanel --> ApiClient
        ChallengePanel --> ApiClient
        PassPanel --> ApiClient
        StorePanel --> ApiClient
    end
    subgraph Server["Game_Server (Next.js Route Handlers)"]
        MarketRoutes["/api/market/* (existing)"]
        ContractRoutes["/api/contracts/* (idempotency added)"]
        FriendRoutes["/api/friends (existing)"]
        VisitRoutes["/api/visits/[cityId] (existing)"]
        WarRoutes["/api/city-wars/* (attack/disaster/monster added)"]
        PortRoutes["/api/port/* (new)"]
        ChallengeRoutes["/api/design-challenges/* (new)"]
        PassRoutes["/api/mayors-pass/* (new)"]
        StoreRoutes["/api/store/* (new)"]
        Pipeline["lib/server/pipeline.ts<br/>(Action pipeline, unchanged contract)"]
        Idem["lib/server/idempotency.ts"]
        MarketRoutes & ContractRoutes & WarRoutes & PortRoutes & ChallengeRoutes & PassRoutes & StoreRoutes --> Pipeline
        Pipeline --> Idem
    end
    subgraph Engine["Engine (lib/game/*, pure)"]
        CityWarsCombat["cityWars.ts (Attack_Action/Disaster/Monster, extended)"]
        Satellite["satellite.ts (region ladder, extended)"]
        Specializations["specializations.ts (Worship/Hot_Spots, extended)"]
        Coverage["coverage.ts (existing, 8 services)"]
        Port["port.ts (new)"]
        Challenges["designChallenges.ts (new)"]
        Pass["mayorsPass.ts (new)"]
        Store["store.ts (new)"]
        Traffic["traffic.ts -> vehicles.ts (replaced)"]
        Streetcars["streetcars.ts (new)"]
    end
    subgraph DB["PostgreSQL"]
        T1[(trade_contracts, idempotency_keys)]
        T2[(city_war_rounds/scores/attacks/disasters/monster)]
        T3[(ports/crates, design_challenges, mayors_pass, store_ledger)]
        T4[(satellite_cities -> satellite region progress)]
    end
    ApiClient -- "HTTPS JSON" --> MarketRoutes
    ApiClient -- "HTTPS JSON" --> ContractRoutes
    ApiClient -- "HTTPS JSON" --> WarRoutes
    Pipeline --> CityWarsCombat
    Pipeline --> Port
    Pipeline --> Challenges
    Pipeline --> Pass
    Pipeline --> Store
    Pipeline --> DB
```

**Why no new architectural layer.** `mayors-network-online` already established the Engine/Server/Client split and the single Action pipeline (`lib/server/pipeline.ts`) that locks a city row, replays idempotency keys, settles time, calls the Engine, checks limits, and writes the city plus a ledger row in one transaction. Every new system in this spec (City Wars combat, Port, Design_Challenges, Mayor's Pass, Store) is data that hangs off an `accountId` and, where it touches a `CityState`, goes through that same pipeline. Introducing a second orchestration path would risk the double-escrow class of bug this spec is explicitly fixing in Contracts (see below), so new server modules are written to call `withTransaction` + `checkReplay`/`recordApplied` directly, matching `lib/server/contracts.ts`'s existing shape but adding the idempotency step it is missing.

**Why Contracts needs a fix, not a rewrite.** `lib/server/contracts.ts` already does the hard part correctly: it locks city rows in a deterministic (sorted-id) order, computes Escrow with `debit`/`creditStrict`/`creditWithOverflow`, and returns a typed `ContractResult`. It does not call `checkReplay` or `recordApplied` at all — `proposeContract` and `actOnContract` have no `idempotencyKey` parameter. A client retry after a dropped response therefore creates a second Contract and escrows twice. Requirement 2.5–2.7 and 3.11 require this to be fixed. The fix threads an `idempotencyKey` through both functions and wraps the existing transaction body with the same replay check `lib/server/pipeline.ts` uses, so the fix is additive to the current file rather than a redesign.

## Components and Interfaces

### API_Client (`lib/client/api.ts`)

The existing `ApiClient` interface (line ~344) is extended with methods for Contracts, Friends search/list, City Wars attack/disaster/monster, Cargo_Ship, Design_Challenges, Mayor's Pass and the Premium_Store. All mutating methods follow the existing pattern seen in `transferItems`: accept an optional `idempotencyKey`, default it via `defaultIdempotencyKey()`, and retry at most twice on network/`database_unavailable` failures with the same key (Req 2.2, 2.5).

```ts
// lib/client/api.ts — additions to the ApiClient interface
listContracts(status?: ContractView["status"]): Promise<{ ok: true; contracts: ContractView[] } | ApiFailure>
createContract(input: ContractProposalInput, idempotencyKey?: string): Promise<ContractMutationResult | ApiFailure>
acceptContract(contractId: string, idempotencyKey?: string): Promise<ContractMutationResult | ApiFailure>
declineContract(contractId: string, idempotencyKey?: string): Promise<ContractMutationResult | ApiFailure>
cancelContract(contractId: string, idempotencyKey?: string): Promise<ContractMutationResult | ApiFailure>

searchAccounts(query: string): Promise<{ ok: true; results: AccountSearchResult[] } | ApiFailure>
listFriends(): Promise<{ ok: true } & FriendListView | ApiFailure>          // wraps existing GET /api/friends
sendFriendRequest(target: { accountId?: string; username?: string }): Promise<OkResponse | ApiFailure>
acceptFriendRequest(accountId: string): Promise<OkResponse | ApiFailure>
rejectFriendRequest(accountId: string): Promise<OkResponse | ApiFailure>
removeFriend(accountId: string): Promise<OkResponse | ApiFailure>

matchmakeCityWar(): Promise<{ ok: true; war: CityWarData | null; serverTime: number } | ApiFailure>   // wraps existing POST
cancelCityWarMatchmaking(): Promise<OkResponse | ApiFailure>
listAttackActions(): Promise<{ ok: true; actions: AttackActionView[] } | ApiFailure>
performAttack(targetCityId: string, actionId: string, idempotencyKey?: string): Promise<AttackResult | ApiFailure>
playDisasterCard(cardId: string, targetCityId: string, idempotencyKey?: string): Promise<DisasterPlayResult | ApiFailure>
repairDamage(buildingId: string, idempotencyKey?: string): Promise<ActionSuccess | ApiFailure>

getPort(): Promise<{ ok: true; port: PortView; serverTime: number } | ApiFailure>
loadCrate(crateId: string, idempotencyKey?: string): Promise<PortMutationResult | ApiFailure>
skipCargoShipWait(idempotencyKey?: string): Promise<PortMutationResult | ApiFailure>

getDesignChallenge(): Promise<{ ok: true; challenge: DesignChallengeView | null } | ApiFailure>
claimChallengeReward(rewardId: string, idempotencyKey?: string): Promise<ActionSuccess | ApiFailure>

getMayorsPass(): Promise<{ ok: true; pass: MayorsPassView } | ApiFailure>
claimPassTier(tier: number, track: "free" | "premium" | "premium_plus", idempotencyKey?: string): Promise<ActionSuccess | ApiFailure>
purchasePassTrack(track: "premium" | "premium_plus", idempotencyKey?: string): Promise<ActionSuccess | ApiFailure>

getStoreCatalogue(): Promise<{ ok: true; catalogue: StoreCatalogueView } | ApiFailure>
purchaseStoreItem(itemId: string, idempotencyKey?: string): Promise<ActionSuccess | ApiFailure>
exchangeRegionalCurrency(themeId: string, amount: number, idempotencyKey?: string): Promise<ActionSuccess | ApiFailure>
```

### Server routes

| Route | Status | Change |
|---|---|---|
| `/api/market/*` | exists | no server change; Req 1 is client-only |
| `/api/contracts`, `/api/contracts/[id]/[action]` | exists | **add idempotency key** (body field + header), thread through `proposeContract`/`actOnContract` |
| `/api/friends` | exists | add `GET /api/friends/search?q=` route; existing actions unchanged |
| `/api/visits/[cityId]` | exists | no server change; Req 5 is mostly client-side rendering, trade-depot purchase reuses `/api/market` |
| `/api/city-wars/matchmake` | exists | add `DELETE` (cancel matchmaking) |
| `/api/city-wars/attack` | new | `POST`, performs an `Attack_Action` |
| `/api/city-wars/disaster` | new | `POST`, plays a `Disaster_Card` |
| `/api/city-wars/repair` | new | `POST`, repairs a damaged building |
| `/api/port` | new | `GET` current `Cargo_Ship`/Port state |
| `/api/port/load` | new | `POST`, loads one Crate |
| `/api/port/skip` | new | `POST`, pays to skip the wait |
| `/api/design-challenges` | new | `GET` current challenge + objectives |
| `/api/design-challenges/claim` | new | `POST` |
| `/api/mayors-pass` | new | `GET` |
| `/api/mayors-pass/claim`, `/api/mayors-pass/purchase` | new | `POST` |
| `/api/store` | new | `GET` catalogue |
| `/api/store/purchase` | new | `POST` |
| `/api/store/exchange` | new | `POST` (Regional_Currency to Simoleons) |

All new `POST` routes follow the existing shape in `app/api/contracts/route.ts`: `withDatabaseGuard(withAuth(... checkCsrf ... withValidation(ZodSchema, handler)))`, and all mutating ones call `pipeline.ts`'s `runAction` (or the Contract-style direct `withTransaction` + idempotency pair) rather than inventing a new request lifecycle.

### Game_Client components

| Component | Status | Covers |
|---|---|---|
| `components/game-app.tsx` `renderMarketplace` | replace placeholder | Req 1 |
| `components/marketplace-panel.tsx` | new, extracted from `game-app.tsx` | Req 1 |
| `components/contracts-panel.tsx` | new | Req 3 |
| `components/friends-panel.tsx` | new (daily-gift UI already in `game-app.tsx` moves here) | Req 4 |
| `components/city-scene-3d.tsx` Visit_Mode | extend | Req 5 (disable build/collect/demolish while `visitedCityId` is set) |
| `components/city-wars-panel.tsx` | extend | Req 6, 7, 8, 9 |
| `components/satellite-panel.tsx` | extend | Req 10 |
| `components/port-panel.tsx` | new | Req 13 |
| `components/design-challenge-panel.tsx` | new | Req 14 |
| `components/mayors-pass-panel.tsx` | new | Req 15 |
| `components/premium-store-panel.tsx` | new | Req 16, 17 |
| `components/city-scene-3d.tsx` traffic/streetcar layers | extend | Req 19, 20 |
| `components/city-scene-overlays.tsx` | extend | Req 11 (coverage radius), Req 12 (service overlay), Req 19 (congestion heat) |

### Engine modules (`lib/game/*`)

| Module | Status | Covers |
|---|---|---|
| `lib/game/cityWars.ts` | extend | Req 7, 8, 9 — add `ATTACK_ACTIONS`, `DISASTER_CARDS`, `applyAttackAction`, `applyDisasterCard`, Monster_Trouble reducer, keep existing `matchClubs`/`CITY_WARS_POINTS` for the non-combat reject path (Req 7.3) |
| `lib/game/satellite.ts` | extend | Req 10 — replace `SATELLITE_UNLOCK_LEVEL`/limit-1 with a region ladder keyed by `THEMED_REGIONS` order and `Regional_Population_Milestone`s |
| `lib/game/themes.ts`, `config.ts` `THEMED_REGIONS` | extend | Req 10.1 — grow from 3 to 6 regions |
| `lib/game/specializations.ts`, `config.ts` `SPECIALIZATIONS` | extend | Req 11 — add `worship` and `hot_spots` categories, `Hot_Spot` overlap rule |
| `lib/game/coverage.ts` | extend | Req 12 — already computes per-network coverage for `power, water, sewage, garbage, fire, police, clinic(health), school(education)`; add `transport`→`education` naming alignment and the 0–100 HUD percentage helper |
| `lib/game/port.ts` | new | Req 13 — Port/Cargo_Ship/Crate pure rules, parallel to `lib/game/shipments.ts` but crate-based |
| `lib/game/designChallenges.ts` | new | Req 14 |
| `lib/game/mayorsPass.ts` | new | Req 15 |
| `lib/game/specialItems.ts` (extend `config.ts` `SPECIAL_ITEMS`) | extend | Req 16 |
| `lib/game/store.ts` | new | Req 17 |
| `lib/game/vehicles.ts` | new, replaces `lib/game/traffic.ts`'s role | Req 19 |
| `lib/game/streetcars.ts` | new | Req 20 |
| `lib/game/config.ts` | extend | Req 18 — add buildings/materials to reach 40/60; Req 19/20 config knobs |

### Server modules (`lib/server/*`)

| Module | Status | Covers |
|---|---|---|
| `lib/server/contracts.ts` | fix | Req 2.2, 2.5–2.7, 3.11 — add `idempotencyKey` param, wrap with `checkReplay`/`recordApplied` inside the existing `withTransaction` |
| `lib/server/friends.ts` | extend | Req 4.1, 4.2 — add `searchAccounts(query, limit)` |
| `lib/server/cityWars.ts` | extend | Req 7, 8, 9 — attack/disaster/monster orchestration reusing `lockCity`-style row locking already used by `contracts.ts`/`satellite.ts` |
| `lib/server/port.ts` | new | Req 13 |
| `lib/server/designChallenges.ts` | new | Req 14 |
| `lib/server/mayorsPass.ts` | new | Req 15 |
| `lib/server/store.ts` | new | Req 16, 17 |
| `lib/server/satellite.ts` | extend | Req 10 — region-ladder unlock check, keep existing transfer logic |

## Data Models

### Idempotency fix for Contracts (Req 2)

`trade_contracts` (existing, `migrations` — table name inferred from `lib/server/contracts.ts` queries) gains no new column; the fix is purely in `lib/server/contracts.ts` and `idempotency_keys` (existing table from `migrations/0003_ledger_idempotency.sql`), which already scopes keys by `(account_id, key)` with a `request_hash` to detect key reuse with different content (Req 2.6). `proposeContract`/`actOnContract` will call `checkReplay` before the transaction's mutating work and `recordApplied` with the same `client` right before `COMMIT`, exactly as `lib/server/pipeline.ts`'s `runAction` already does for city actions — see `lib/server/pipeline.ts` lines ~1–40 for the pattern being replicated.

### New migration: `0110_city_wars_combat.sql`

```sql
CREATE TABLE city_war_attack_cooldowns (
  round_id uuid NOT NULL REFERENCES city_war_rounds (id) ON DELETE CASCADE,
  account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  action_id text NOT NULL,
  available_at timestamptz NOT NULL,
  PRIMARY KEY (round_id, account_id, action_id)
);
CREATE TABLE city_war_damage (
  round_id uuid NOT NULL REFERENCES city_war_rounds (id) ON DELETE CASCADE,
  city_id uuid NOT NULL REFERENCES cities (id) ON DELETE CASCADE,
  building_id text NOT NULL,
  damage integer NOT NULL CHECK (damage >= 0),
  applied_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (round_id, city_id, building_id)
);
CREATE TABLE city_war_disaster_effects (
  round_id uuid NOT NULL REFERENCES city_war_rounds (id) ON DELETE CASCADE,
  city_id uuid NOT NULL REFERENCES cities (id) ON DELETE CASCADE,
  card_id text NOT NULL,
  started_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  PRIMARY KEY (round_id, city_id, card_id, started_at)
);
CREATE TABLE city_war_monster (
  round_id uuid PRIMARY KEY REFERENCES city_war_rounds (id) ON DELETE CASCADE,
  max_health integer NOT NULL CHECK (max_health > 0),
  health integer NOT NULL CHECK (health >= 0),
  last_attack_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE city_war_monster_contributions (
  round_id uuid NOT NULL REFERENCES city_war_rounds (id) ON DELETE CASCADE,
  account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  damage_dealt integer NOT NULL DEFAULT 0 CHECK (damage_dealt >= 0),
  PRIMARY KEY (round_id, account_id)
);
```

### New migration: `0120_port_crates.sql`

```sql
CREATE TABLE cargo_ships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  city_id uuid NOT NULL REFERENCES cities (id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'loading' CHECK (status IN ('loading', 'departed')),
  arrived_at timestamptz NOT NULL DEFAULT now(),
  departs_at timestamptz NOT NULL,
  bonus_simoleons integer NOT NULL DEFAULT 0
);
CREATE INDEX cargo_ships_account_idx ON cargo_ships (account_id) WHERE status = 'loading';
CREATE TABLE cargo_crates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ship_id uuid NOT NULL REFERENCES cargo_ships (id) ON DELETE CASCADE,
  item_id text NOT NULL,
  quantity integer NOT NULL CHECK (quantity > 0),
  reward_simoleons integer NOT NULL CHECK (reward_simoleons >= 0),
  loaded boolean NOT NULL DEFAULT false,
  loaded_at timestamptz
);
```

### New migration: `0130_design_challenges.sql`

```sql
CREATE TABLE design_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  CONSTRAINT design_challenges_window_chk CHECK (ends_at > starts_at)
);
CREATE TABLE design_challenge_objectives (
  challenge_id uuid NOT NULL REFERENCES design_challenges (id) ON DELETE CASCADE,
  objective_id text NOT NULL,
  target integer NOT NULL CHECK (target > 0),
  design_currency_reward integer NOT NULL CHECK (design_currency_reward > 0),
  PRIMARY KEY (challenge_id, objective_id)
);
CREATE TABLE design_challenge_progress (
  challenge_id uuid NOT NULL REFERENCES design_challenges (id) ON DELETE CASCADE,
  account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  objective_id text NOT NULL,
  progress integer NOT NULL DEFAULT 0 CHECK (progress >= 0),
  completed_at timestamptz,
  league text NOT NULL DEFAULT 'bronze',
  design_currency integer NOT NULL DEFAULT 0 CHECK (design_currency >= 0),
  PRIMARY KEY (challenge_id, account_id, objective_id)
);
CREATE TABLE design_challenge_track_claims (
  account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  reward_id text NOT NULL,
  claimed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, reward_id)
);
```

### New migration: `0140_mayors_pass_store.sql`

```sql
CREATE TABLE mayors_pass_seasons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  CONSTRAINT mayors_pass_seasons_window_chk CHECK (ends_at > starts_at)
);
CREATE TABLE mayors_pass_progress (
  season_id uuid NOT NULL REFERENCES mayors_pass_seasons (id) ON DELETE CASCADE,
  account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  points integer NOT NULL DEFAULT 0 CHECK (points >= 0),
  premium_unlocked boolean NOT NULL DEFAULT false,
  premium_plus_unlocked boolean NOT NULL DEFAULT false,
  PRIMARY KEY (season_id, account_id)
);
CREATE TABLE mayors_pass_claims (
  season_id uuid NOT NULL REFERENCES mayors_pass_seasons (id) ON DELETE CASCADE,
  account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  track text NOT NULL CHECK (track IN ('free', 'premium', 'premium_plus')),
  tier integer NOT NULL CHECK (tier > 0),
  claimed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (season_id, account_id, track, tier)
);
CREATE TABLE store_ledger (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  item_id text NOT NULL,
  price_currency text NOT NULL,
  price_amount integer NOT NULL CHECK (price_amount >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE regional_currency_exchanges (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  theme_id text NOT NULL,
  amount_exchanged integer NOT NULL CHECK (amount_exchanged > 0),
  simoleons_granted integer NOT NULL CHECK (simoleons_granted >= 0),
  exchanged_on date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX regional_currency_exchanges_daily_idx ON regional_currency_exchanges (account_id, theme_id, exchanged_on);
```

### `CityState` extensions (`lib/game/types.ts`)

```ts
interface CityState {
  // ...existing fields
  regionalCurrency?: Record<string, number>           // Req 17.6, keyed by Themed_Region id
  specialItems: Record<SpecialItemId, number>          // existing field, catalogue grows (Req 16.4)
  storageExpansionsUsed?: number                       // Req 16.5-16.6, drives storageCapacity()
  vehicles?: VehicleState[]                             // Req 19, transient — recomputed each settle, not persisted long-term
  streetcarLines?: StreetcarLine[]                      // Req 20
  damagedBuildings?: Record<string, number>             // buildingId -> damage, Req 7.9 (City Wars repair)
}
```

`Vehicle`/`Route` state is deterministic from `(buildings, roads, population, now, seed)` (Req 19.8), so it is **not** stored in the database; the server recomputes it on read, the same way `computeTraffic` is recomputed today rather than persisted. `streetcarLines` (player-placed track) is persisted like any other building.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system—essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

This feature spans UI wiring (mostly example-based), new pure game logic (property-based), and server orchestration (property-based with mocked or `@testcontainers/postgresql`-backed DB access, matching the existing `*.db.test.ts` pattern). The prework above classified every acceptance criterion; the properties below cover every criterion classified `yes - property`, after removing redundancy:

- Req 1.5 and 1.6 are the same validation-range function tested from both sides — merged into **Property 1**.
- Req 2.6 and 2.7 both state "retried create produces exactly one Contract/escrow" — merged into **Property 3**.
- Req 3.8 is the time-vs-status transition that Req 3.11's conservation property already exercises as a special case, but 3.8 is kept separate (**Property 5**) because it asserts a specific status value, not a quantity sum.
- Req 7.2 and 7.3 are the same "only attack/defence/disaster award points" statement from the inclusion and exclusion sides — merged into **Property 10**.
- Req 10.3, 10.4 and 10.6 are one monotonic threshold rule (unlock iff level/population crosses the milestone) — merged into **Property 17**.
- Req 10.8 and 10.10 both state satellite/capital isolation — merged into **Property 19**.
- Req 13.4 and 13.5 are the two branches of one "load crate" transition — merged into **Property 24**.
- Req 14.5 and 14.6 are the two branches of one "claim reward track tier" transition — merged into **Property 28**.
- Req 15.2 and 15.9 (tier-from-points is monotonic; the free track's thresholds are reachable without purchase) are merged into **Property 31**, since 15.9 is the free-track instance of the same threshold function.
- Req 15.3, 15.5 and 15.6 (claim idempotence, retroactive unlock, locked-track rejection) describe one claim-gating state machine — merged into **Property 32**.
- Req 16.2 and 16.3 are the two branches of one "spend a key" transition — merged into **Property 34**.
- Req 16.7 and 16.8 are the two branches of one "use a land item" transition — merged into **Property 35**.
- Req 17.3 and 17.4 are the two branches of one "purchase" transition — merged into **Property 37**.
- Req 19.8 and 19.10 state determinism twice — merged into **Property 43**.
- Req 20.5 and 20.6 are the two branches of one "upgrade road" transition — merged into **Property 46**.
- Req 9.2's contribution tracking and 9.4's proportional-reward property are kept separate (**Property 15**, **Property 16**) because one is an accumulator invariant and the other is a distribution/division property with its own rounding edge cases.

### Property 1: Order quantity and price validation is a hard range gate

For all integer quantity and unit-price values, the Marketplace order form accepts the order for submission if and only if quantity is in [1, 999999] and unit price is in [1, 999999999]; values outside either range are blocked client-side with no request sent.

**Validates: Requirements 1.5, 1.6**

### Property 2: Idempotency key is generated once and reused across retries

For all mutating API_Client calls that fail transiently and are retried, every retry attempt (up to the maximum of 2) carries the identical idempotency key as the original attempt.

**Validates: Requirements 2.2, 2.5**

### Property 3: Contract creation is idempotent under retry

For all sequences of `createContract` requests that repeat the same idempotency key with identical content, exactly one Contract is created and its offered side is escrowed exactly once, regardless of how many times the request is sent.

**Validates: Requirements 2.6, 2.7**

### Property 4: Contract validation rejects malformed or unaffordable proposals

For all contract proposals, submission is blocked when any of these hold: no recipient is set, both offered and requested sides are empty, the expiry is not one of {1h, 6h, 24h, 72h}, or the proposer's balance/inventory does not cover the offered side — and the UI reports which condition failed.

**Validates: Requirements 3.2, 3.3**

### Property 5: Expiry wins over settlement

For all pending Contracts whose `expiresAt` has passed, any action attempted on them (accept, decline, or a scheduled sweep) returns the Escrow to the proposer and sets the status to `expired`, never `completed`, `cancelled`, or `declined`.

**Validates: Requirements 3.8**

### Property 6: A settled Contract accepts no further action

For all Contracts that have reached a terminal status (`completed`, `cancelled`, `declined`, `expired`), any later action request against that Contract is rejected and the Contract's status is unchanged.

**Validates: Requirements 3.10**

### Property 7: Contract conservation

For all Contracts and all terminal outcomes, the sum of each item quantity and each currency amount held by the proposer, the recipient, and Escrow is equal immediately before the Contract is created and immediately after it reaches its terminal status.

**Validates: Requirements 3.11**

### Property 8: Friend search result count is bounded

For all search query strings of 2 or more characters and all account populations, the number of returned matches is at most 20.

**Validates: Requirements 4.2**

### Property 9: Friend request target validation

For all (accountId, targetId) pairs, `sendFriendRequest` is rejected when targetId equals accountId, targetId is already a Friend of accountId, or a pending request already exists between them; it succeeds otherwise.

**Validates: Requirements 4.7**

### Property 10: Friend acceptance is symmetric

For all pending Friend_Requests, accepting the request makes each account appear in the other account's Friends list.

**Validates: Requirements 4.8**

### Property 11: Visit_Mode disables every mutating action

For all action kinds that build, move, upgrade, collect, demolish, or spend, invoking that action while in Visit_Mode has no effect on the visited City's or the Player's own City's state.

**Validates: Requirements 5.2**

### Property 12: Visit snapshots expose only public fields

For all CityState values, the object returned by `toVisitSnapshot` contains only layout, building types, building levels, display name, level, and Population, and never contains inventory, currency, session data, or pending Orders.

**Validates: Requirements 5.4**

### Property 13: Matchmaking eligibility gate

For all Clubs, a matchmaking request is rejected when the Club's member count is below the minimum in `CITY_WARS_CONFIG`, or when the Club already has an active War_Round; it is accepted otherwise.

**Validates: Requirements 6.5, 6.6**

### Property 14: Cancelling matchmaking removes a Club from the pool

For all Clubs that join the matching pool and then cancel before being paired, the Club is absent from the pool for every subsequent matchmaking run until it rejoins.

**Validates: Requirements 6.7**

### Property 15: Each Club is in at most one active War_Round

For all sequences of matchmaking runs, no Club ID appears as a member of two different War_Rounds that are both active at the same time.

**Validates: Requirements 6.8**

### Property 16: Only combat actions score War_Round points

For all action kinds, the War_Round points awarded for performing that action are nonzero if and only if the action is an Attack_Action, a defence action, or a Disaster_Card play; every normal build, upgrade, or production action awards exactly 0 points.

**Validates: Requirements 7.2, 7.3**

### Property 17: Attack_Action state transition

For all valid Attack_Actions performed against a rival member City during an active War_Round, the actor's inventory or currency is reduced by exactly the action's cost, an action record is created, and the actor's Club score increases by exactly the action's point value (reduced by the target's active defence percentage, if any).

**Validates: Requirements 7.4, 7.8**

### Property 18: Attack cooldown enforcement

For all Attack_Actions with a configured cooldown, repeating the same action by the same Player before the cooldown elapses is rejected; after the cooldown elapses, it is accepted.

**Validates: Requirements 7.5**

### Property 19: Attack target and round-state validation

For all Attack_Action requests, the request is rejected when the target City is not a member of the rival Club in the current War_Round, or when no War_Round is currently active.

**Validates: Requirements 7.6, 7.7**

### Property 20: Repair clears damage for a cost

For all damaged buildings, repairing deducts the configured repair cost and reduces the building's recorded damage to zero; repairing is rejected when the Player cannot afford the cost.

**Validates: Requirements 7.9**

### Property 21: Attack_Action determinism

For all (City state, Attack_Action, seed) triples, applying the action through the Engine twice with the same inputs produces identical resulting City states.

**Validates: Requirements 7.10**

### Property 22: Disaster_Card play state transition

For all Disaster_Card plays where the Player owns at least one copy of the card, playing it decrements the owned count by exactly 1, creates an effect record lasting the card's configured duration on the chosen target City, and increases the Player's Club score by the card's point value; playing a card the Player does not own is rejected.

**Validates: Requirements 8.2, 8.3**

### Property 23: Disaster effect expiry restores pre-effect rules

For all Disaster_Card effects, computing a City's production and income after the effect's `endsAt` has passed yields the same result as computing them for a City that never had the effect applied.

**Validates: Requirements 8.5**

### Property 24: Monster damage accumulates contribution

For all sequences of defence actions against an active Monster_Trouble monster, the monster's health decreases by exactly the sum of the actions' damage (floored at 0), and each Player's recorded contribution equals the sum of damage they personally dealt.

**Validates: Requirements 9.2**

### Property 25: Monster Trouble rewards are proportional and exclusive

For all Monster_Trouble rounds that end with the monster defeated before the round's end, each participant's victory reward is proportional to their share of total damage dealt; for all rounds that end with the monster still alive, no victory reward is granted to any participant, only the fixed participation reward.

**Validates: Requirements 9.4, 9.5**

### Property 26: Reward grants are idempotent per account

For all repeated or retried reward-grant attempts for the same (round, account, reward type) key, the reward is granted at most once; subsequent attempts for an already-granted key have no further effect on balances.

**Validates: Requirements 9.7**

### Property 27: Satellite_City count is capped at one per Themed_Region

For all accounts and all sequences of Satellite_City creation attempts, the number of Satellite_Cities belonging to any one Themed_Region never exceeds 1 for a given account.

**Validates: Requirements 10.2**

### Property 28: Region unlock is a monotonic threshold function

For all (Capital_City level, total Population, Themed_Region) combinations, founding in the first Themed_Region is allowed if and only if Capital_City level is at least 25, and founding in any later Themed_Region is allowed if and only if total Population across the account's Cities is at least that region's Regional_Population_Milestone; below the threshold, the request is rejected and the unlock condition and current progress are reported.

**Validates: Requirements 10.3, 10.4, 10.6**

### Property 29: Capital and Satellite settlement are isolated

For all accounts with a Capital_City and at least one Satellite_City, applying an Engine action or a time-settlement step to one City never changes the stored state of any other City belonging to the same account, and each City advances using only its own `lastSettledAt`.

**Validates: Requirements 10.8, 10.10, 10.11**

### Property 30: Inter-city transfer conserves item quantity

For all valid transfer requests between two Cities, the sum of each transferred item's quantity across the source and destination Inventories after the transfer equals the sum before the transfer.

**Validates: Requirements 10.12**

### Property 31: Pre-existing Satellite_Cities remain valid under the new rule

For all Satellite_City rows created under the old single-satellite, level-10 rule, the new region-ladder validity check does not reclassify them as invalid; it only governs new creation attempts.

**Validates: Requirements 10.13**

### Property 32: Worship bonus applies only within radius to operational buildings

For all placements of a Worship building and all Residential_Zone positions, the zone receives the building's bonus if and only if the building is operational and the zone is within the building's coverage radius.

**Validates: Requirements 11.3**

### Property 33: Overlapping Hot_Spots of the same type do not stack

For all sets of Hot_Spot buildings of the same bonus type whose radii cover a given Residential_Zone, the effective bonus applied to that zone equals the maximum of the individual bonuses, not their sum.

**Validates: Requirements 11.5**

### Property 34: Specialization placement is population-gated

For all (Population, Specialization) pairs, placement of that Specialization's buildings is rejected when Population is below the Specialization's unlock threshold, and the rejection reports the required Population; it is allowed otherwise (subject to level and cost checks).

**Validates: Requirements 11.7**

### Property 35: Uncovered zones receive the configured happiness penalty

For all Residential_Zones lacking coverage from a given Essential_Service, the happiness penalty applied equals the value `lib/game/config.ts` defines for that service; a covered zone receives no such penalty.

**Validates: Requirements 12.4**

### Property 36: Sustained loss of power or water abandons a zone

For all Residential_Zones, if the zone lacks power or water coverage for longer than the configured abandonment delay, the zone transitions to the abandoned state; below that delay, it does not.

**Validates: Requirements 12.5**

### Property 37: Coverage recomputes in the same action and stays in range

For all Cities and all Essential_Services, Service_Coverage is always between 0 and 100 inclusive, and placing, moving, or demolishing a service building yields coverage computed from the post-change building set, never the pre-change set.

**Validates: Requirements 12.6, 12.7, 12.8**

### Property 38: At most one active Cargo_Ship per Port

For all sequences of Cargo_Ship arrival and departure events at one Port, at most one Cargo_Ship with status other than `departed` exists at any time.

**Validates: Requirements 13.1**

### Property 39: Generated Cargo_Ships have well-formed Crates

For all newly arrived Cargo_Ships, the number of generated Crates is between 6 and 12 inclusive, and every Crate has a valid item id, a positive integer quantity, and a non-negative reward.

**Validates: Requirements 13.2**

### Property 40: Loading a Crate is an all-or-nothing inventory transition

For all Crates and all Inventories, loading the Crate deducts exactly the Crate's required items and marks it loaded when the Inventory covers the requirement; when it does not, the load is rejected, the Inventory is unchanged, and the shortfall is reported.

**Validates: Requirements 13.4, 13.5**

### Property 41: Full and partial Cargo_Ship departure rewards

For all Cargo_Ships where every Crate is loaded, the granted reward equals the sum of all Crate rewards plus the ship bonus; for all Cargo_Ships that depart by timeout with some Crates unloaded, the granted reward equals the sum of only the loaded Crates' rewards.

**Validates: Requirements 13.6, 13.7**

### Property 42: Crate loading is idempotent under retry

For all repeated load requests carrying the same idempotency key for the same Crate, the Inventory is deducted exactly once regardless of how many times the request is sent or retried.

**Validates: Requirements 13.9**

### Property 43: Scheduled Design_Challenges have well-formed objective sets

For all scheduled Design_Challenges, the objective count is between 3 and 8 inclusive and the start time precedes the end time.

**Validates: Requirements 14.1**

### Property 44: Objective completion grants Design_Currency exactly once

For all objectives, repeated completion checks after the objective is already marked complete grant no additional Design_Currency; the reward is granted on the transition from incomplete to complete only.

**Validates: Requirements 14.2**

### Property 45: Reward-track claim is an all-or-nothing currency transition

For all reward-track claim requests, the claim succeeds and deducts exactly the reward's cost when the Player's Design_Currency is at least that cost; it is rejected and the balance is unchanged otherwise.

**Validates: Requirements 14.5, 14.6**

### Property 46: League promotion and demotion is an exact top/bottom 20% partition

For all sets of League participants ranked by score at a Design_Challenge's end, the promoted set is exactly the top 20% by rank and the demoted set is exactly the bottom 20% by rank, with no participant in both sets.

**Validates: Requirements 14.8**

### Property 47: Pass tier is a monotonic function of points, and the Free track needs no purchase

For all point totals, the resulting Mayors_Pass tier equals the highest tier whose cumulative threshold is at or below the total; every Free-track reward at or below that tier is claimable without any purchase flag set.

**Validates: Requirements 15.2, 15.9**

### Property 48: Pass claim gating is purchase- and idempotence-correct

For all (track, tier) claim requests: a claim on the Free track or on a track the Player has purchased succeeds exactly once per (account, track, tier) and deducts nothing further on repeat; a claim on Premium_Track or Premium_Plus_Track before purchase is rejected; purchasing a track immediately makes every tier at or below the Player's current points claimable.

**Validates: Requirements 15.3, 15.5, 15.6**

### Property 49: Season end preserves granted content but blocks new claims

For all accounts after a Mayors_Pass season ends, claim requests against that season are rejected, while Special_Items and buildings already granted before the season ended remain in the Player's inventory or City.

**Validates: Requirements 15.7**

### Property 50: Keyed reward spend is an all-or-nothing key transition

For all keyed-reward requests of a given tier, spending succeeds and deducts exactly one key of that tier, granting a reward drawn from that tier's table, when the Player holds at least one such key; it is rejected and balances are unchanged when the Player holds none.

**Validates: Requirements 16.2, 16.3**

### Property 51: Storage expansion is additive and item-consuming

For all uses of a Storage_Expansion_Item, the item's count decreases by exactly 1 and the City's Storage_Capacity increases by exactly the item's configured amount.

**Validates: Requirements 16.6**

### Property 52: Land expansion requires adjacency to an unlocked Plot

For all Land_Expansion_Item uses, the item is deducted and the target Plot unlocked when the target Plot is currently locked and adjacent to at least one unlocked Plot; the request is rejected and nothing is deducted when the target Plot is already unlocked or not adjacent to any unlocked Plot.

**Validates: Requirements 16.7, 16.8**

### Property 53: Store purchase is an atomic, ledgered balance transition

For all Premium_Store purchases, the Player's balance decreases by exactly the item's price and the item is granted in the same transaction, with a matching ledger entry, when the balance covers the price; the purchase is rejected and balances are unchanged when it does not.

**Validates: Requirements 17.3, 17.4**

### Property 54: Regional currency credit is isolated per region

For all Regional_Currency-earning events in a Themed_Region, that region's currency balance increases by exactly the earned amount, and every other region's balance for the same account is unchanged.

**Validates: Requirements 17.6**

### Property 55: Regional currency exchange respects rate and daily limit

For all exchange requests, the Simoleons granted equal the exchanged amount times the configured rate for that region, and the cumulative amount exchanged by one account for one region on one calendar day never exceeds the configured daily limit.

**Validates: Requirements 17.8**

### Property 56: Ledger entries conserve balance changes

For all purchases and exchanges, the sum of the ledger deltas recorded for the transaction equals the net change in the Player's balances.

**Validates: Requirements 17.9**

### Property 57: Every catalogue entry is fully specified

For all building and product definitions added to `lib/game/config.ts`, each entry defines cost, build time, inputs, outputs, and unlock level.

**Validates: Requirements 18.2**

### Property 58: Residential evolution stage is a monotonic function of level

For all residential types and all upgrade levels, the rendered Evolution_Stage index is a non-decreasing function of level, and every type exposes at least 4 distinct stages across its level range.

**Validates: Requirements 18.5**

### Property 59: Every catalogue building type renders without error

For all building type ids in the catalogue, generating that building's Procedural_Model completes without throwing and returns a valid renderable object.

**Validates: Requirements 18.7**

### Property 60: Recipe referential integrity

For all recipes defined in the catalogue, every input item id and every output item id resolves to an entry in the item catalogue.

**Validates: Requirements 18.8**

### Property 61: Vehicle routing is cost-minimal

For all road graphs and all (origin, destination) building pairs with a connected path, the Route chosen for a new Vehicle has a total cost (length plus congestion penalty) less than or equal to that of every other candidate Route between the same origin and destination.

**Validates: Requirements 19.2**

### Property 62: Rerouting only happens when strictly cheaper

For all Vehicles that have not yet entered a segment whose Congestion rises above 1.0, the Engine replaces their Route with an alternative only when the alternative's cost is strictly lower than the current Route's remaining cost.

**Validates: Requirements 19.3**

### Property 63: Disconnected destinations record a Complaint

For all road graphs where no connected path exists between an origin building and a destination, an unreachable-destination Complaint is recorded for the origin, and no Route is created.

**Validates: Requirements 19.4**

### Property 64: Vehicle count never exceeds the configured cap

For all City sizes and Populations, the number of simultaneously simulated Vehicles never exceeds the value in `lib/game/config.ts`.

**Validates: Requirements 19.6**

### Property 65: Vehicle simulation is deterministic

For all (City state, elapsed time, seed) triples, running the Vehicle simulation twice with identical inputs produces identical Vehicle positions.

**Validates: Requirements 19.8, 19.10**

### Property 66: Routes use only connected road segments

For all generated Routes, every consecutive pair of segments in the Route is adjacent and connected on the City's road graph.

**Validates: Requirements 19.9**

### Property 67: An active Streetcar_Line runs a Streetcar between its stops

For all Streetcar_Lines connecting 2 or more Streetcar_Stops, the Engine simulates a Streetcar whose position stays on the line between its endpoints at all simulated times.

**Validates: Requirements 20.2**

### Property 68: Streetcar service reduces served zones' road demand

For all Residential_Zones whose nearest Streetcar_Stop is served by an active line, the zone's contribution to road demand is the unserved contribution multiplied by the configured reduction factor.

**Validates: Requirements 20.3**

### Property 69: Intersection shape matches connected direction count

For all road tiles, the rendered Intersection shape category (end, corner, T, cross) matches the number and arrangement of connected road directions at that tile.

**Validates: Requirements 20.4**

### Property 70: Road upgrade is a capacity-and-cost transition bounded by the top tier

For all road segments below the highest road type, upgrading sets the segment's capacity to the next type's capacity and deducts the configured upgrade cost; upgrading a segment already at the highest type is rejected.

**Validates: Requirements 20.5, 20.6**

### Property 71: No horizontal overflow across the supported viewport range

For all viewport widths sampled across [320, 1920] CSS pixels, the page's scrollable width does not exceed its visible client width.

**Validates: Requirements 21.8**

### Property 72: Reduced motion replaces animated effects with static indicators

For all Visual_Effect types, when the reduced-motion preference is active, the Game_Client renders the type's static indicator instead of its animation.

**Validates: Requirements 22.5**

### Property 73: Effect queue enforces its cap by priority

For all sequences of Visual_Effect requests, once 30 effects are active, newly requested effects of the lowest priority are dropped while the active count stays at the cap; higher-priority requests still display.

**Validates: Requirements 22.6**

### Property 74: Every completed effect disposes its resources exactly once

For all Visual_Effects that run to completion, the effect's allocated rendering resources are disposed exactly once when the effect ends.

**Validates: Requirements 22.7**

### Property 75: Test_Manifest mismatches are detected and reported

For all synthetic manifest/executed-file-set pairs that differ, the reconciliation check fails the run and lists exactly the files present in one set but not the other.

**Validates: Requirements 23.4**

### Property 76: Concurrent order conservation

For all interleavings of 50 or more concurrent Order submissions against one item's Order_Book, the total quantity of every item and every currency across all Accounts and open Orders after the run equals the total before the run, and no Order is filled beyond its original quantity.

**Validates: Requirements 25.1, 25.2, 25.3**

### Property 77: Matching price and time priority hold under concurrency

For all concurrently submitted Orders that match, the resulting trade executes at the resting Order's price, and when two resting Orders share a price, the one submitted earlier fills first.

**Validates: Requirements 25.4**

### Property 78: Exactly one concurrent terminal Contract action succeeds

For all pairs of concurrent accept/decline/cancel requests against the same pending Contract, exactly one request succeeds and the other is rejected with the Contract's post-settlement status.

**Validates: Requirements 25.5**

### Property 79: Exactly one concurrent Crate load succeeds

For all pairs of concurrent load requests against the same Crate, exactly one succeeds and the other is rejected, and the Crate's backing items are deducted exactly once.

**Validates: Requirements 25.6**

### Property 80: Offline settlement respects the per-city cap

For all accounts with multiple Cities and varying absence durations, each City is settled by `min(elapsed since its own lastSettledAt, offline cap)`, independent of the other Cities' absence durations.

**Validates: Requirements 26.1**

### Property 81: Settlement is confluent

For all Cities and elapsed durations split into two parts t1 and t2, settling by t1 then by t2 produces the same resulting City as settling by t1+t2 in one step.

**Validates: Requirements 26.2**

### Property 82: Repeated reads without an intervening write are consistent

For all accounts, two city-state reads with no mutating action between them return identical City data, regardless of which device issues the read.

**Validates: Requirements 26.3**

### Property 83: Optimistic concurrency rejects the losing concurrent write

For all pairs of concurrent action submissions against the same City version, exactly one is accepted and advances the version; the other receives a version-conflict response and the City is unchanged by it.

**Validates: Requirements 26.4**

### Property 84: Save round-trip is lossless

For all valid CityState values, deserializing a City immediately after serializing it produces a City equal to the original.

**Validates: Requirements 26.6**

## Testing Strategy

### Unit and property-based tests (pure Engine logic, `lib/game/*`)

Property-based tests use **fast-check** (already a dev dependency; see `lib/game/__tests__/property-*.test.ts` and `mn-property-*.test.ts` for the established pattern of one property per file, tagged with its design property number). Every property in this document that targets pure `lib/game/*` logic (Properties 1, 4, 8–38, 40–74, 76–77, 80–81, 84, and the deterministic subset of 21, 25, 65) is implemented as exactly one `fast-check` test, configured for a minimum of 100 runs, tagged:

```ts
// Feature: buildit-parity-completion, Property 7: Contract conservation
test("contract conservation", () => {
  fc.assert(fc.property(arbContract(), arbOutcome(), (contract, outcome) => { /* ... */ }), { numRuns: 100 })
})
```

Unit tests (not property tests) cover specific examples and edge cases per the prework classification above: UI placeholder removal (1.1), specific error-message copy (1.7, 1.9, 1.12, 3.4–3.7, 4.3–4.6, 5.1, 5.3, 5.5–5.8, 6.2–6.3, 8.1, 8.4, 8.6–8.8, 9.1, 9.6, 10.1, 10.5, 10.7, 10.9, 11.1–11.2, 11.4, 11.6, 11.8, 12.1–12.3, 13.3, 14.3, 14.4, 14.7, 14.9, 15.1, 15.4, 15.8, 16.1, 16.4–16.5, 16.9, 17.1–17.2 (label/currency-type audit), 17.5 (static dependency audit), 17.7, 18.1, 18.3–18.4, 18.6, 19.1, 19.5, 19.7, 20.1, 20.7, 21.1–21.7, 22.1–22.4, 23.1–23.3), content/config completeness checks run once against the real catalogue, and integration points between modules.

### Server tests (`lib/server/*`, `*.db.test.ts` against `@testcontainers/postgresql`)

Properties 3, 6, 7 (Contracts), 10 (friends symmetry), 13–15, 17–20, 22–23, 26 (City Wars), 27–31 (satellite region ladder), 38–42 (Port), 44–45, 48–49 (Challenges/Pass), 50–56 (keys/store/regional currency), 76–79 (concurrency), 80, 82–83 (offline/multi-device) run against a real PostgreSQL instance via `@testcontainers/postgresql`, following the existing `lib/server/__tests__/setup.ts` global setup and the `db` project in `vitest.config.mjs`. Concurrency properties (76–79) use `Promise.all` to fire genuinely concurrent requests against the same row, exercising the `SELECT ... FOR UPDATE` locks in `lib/server/contracts.ts`, `lib/server/market.ts`, and the new `lib/server/port.ts`; because each run is DB-bound, these use 10–50 iterations rather than 100, documented inline as an accepted reduction from the default minimum.

### Multi-account, cross-device and cross-browser E2E tests (Req 24, 26.5, 27)

These are scripted, not property-based (see prework: every Req 24 and Req 27 criterion, plus 26.5, was classified non-testable-as-property because each is a fixed multi-step scenario, not a universal statement over a generated input space). They are implemented with Playwright against a running dev build and a disposable database:

- Two-account Marketplace trade, Contract propose/accept/decline, Friend flow (search → request → accept → visit → gift → remove), Visit_Mode render-and-disable-check, City Wars match/attack/disaster/settle, and one scripted flow per P1 system (satellite founding, Cargo_Ship loading, Design_Challenge claim, Mayors_Pass claim, Premium_Store purchase) — Req 24.1–24.6.
- Desktop (1440×900) and mobile (390×844) viewport runs of the main workflows, touch-event simulation (tap/drag/pinch), a horizontal-scroll assertion swept at 320/390/768/1024/1440px, panel usability in both layouts, and failure screenshots — Req 27.1–27.5.
- The two-device same-save scenario (26.5) runs as one Playwright test using two browser contexts sharing one account.

### Build, deployment and migration verification (Req 28)

Not property-based (infrastructure/process checks against fixed configurations, per prework). Verified by: `pnpm build` in CI with zero type/lint errors; `runMigrations` applied to an empty database and to a snapshot of pre-release data (fixture-based, using `lib/server/migrate.ts`); a scripted post-build smoke test that registers an account, exercises one action per major panel, and polls `/api/health`; a deliberately-failing migration fixture asserting rollback; and a documented `.env.example` plus a `lib/server/config.ts` startup check that exits when a required production variable is missing.

### Test manifest reconciliation (Req 23)

A new script (`scripts/test-manifest.mjs`) walks the repository for `**/*.test.ts` and `**/*.test.tsx`, writes the list to a manifest file, and the CI test command is wrapped so that after `vitest run` completes, the reporter's executed-file list is diffed against the manifest (Property 75 covers the diff logic itself). The discrepancy between the previously reported "72 files / 198 tests" and the 142 files on disk is root-caused and documented as part of this task (Req 23.5) — the likely causes (a stale CI cache, a narrower `include` glob than `**/*.test.ts`, or `.db.test.ts` files silently skipped when no database is available) are confirmed against `vitest.config.mjs`'s `projects` configuration and fixed rather than merely documented if the fix is a one-line config change.

## Error Handling

- **Idempotency key reuse with different content.** `lib/server/idempotency.ts`'s `IdempotencyMismatchError` is already thrown by `checkReplay`/`recordApplied`; the Contracts fix (Req 2.6, 2.7) and every new route (Port, Challenges, Pass, Store, City Wars combat) catch it and return `400 invalid_request` with `{ idempotencyKey: "reused_with_different_content" }`, matching the existing convention in `lib/server/pipeline.ts`.
- **Database unavailability.** New routes wrap their handlers in `withDatabaseGuard` (existing `lib/server/availability.ts`), returning `503 database_unavailable`; the API_Client's retry logic (Property 2) treats this the same as a network error — retry at most twice with the same key, then surface a distinct failure code to the caller so the UI can show "try again" rather than a hard error.
- **Version conflicts.** New systems that mutate `CityState` (attacks, repairs, port loading, pass/store purchases that touch inventory) go through the same `cityVersion` optimistic-concurrency check as `lib/server/pipeline.ts`'s `runAction`; a stale version returns `409`-equivalent `version_conflict` with the current City attached, and the client reloads before retrying (Property 83).
- **Row-lock ordering to prevent deadlocks.** Any new transaction that locks more than one row (e.g., an attack that touches both the attacker's and the target's City, mirroring `lib/server/contracts.ts`'s `actOnContract`) locks rows in a fixed deterministic order (ascending account/city id), exactly as `lockCity` calls are already ordered for Contract acceptance.
- **Partial-escrow and partial-grant prevention.** Every new multi-step mutation (Cargo_Ship full-reward grant, Design_Challenge league settlement, Mayor's Pass track unlock) runs inside one `withTransaction` block so a failure partway through rolls back the whole step; nothing is written outside the transaction boundary.
- **Client-side network/timeout errors.** The Marketplace, Contracts, Friends, Port, Challenge, Pass, and Store panels all follow the existing pattern from `components/trade-depot-panel.tsx`/`region-panel.tsx`: on failure, keep the last successfully loaded data visible, show an inline error with a retry control, and never clear the form's entered values (Req 1.7, 1.12, 3.3).
- **Validation errors.** All new Zod schemas follow the existing `.strict()` convention (`app/api/contracts/route.ts`) so unexpected fields are rejected rather than silently ignored, and every `400` response includes a `fields` map naming the invalid field, matching `ContractFailure`'s existing `fields?: Record<string, string>` shape.
