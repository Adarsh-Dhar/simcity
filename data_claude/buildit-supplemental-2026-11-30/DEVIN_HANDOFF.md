# Devin handoff — integrate supplemental BuildIt data

This pack targets `simcity-main (10).zip`. It is a data/reference supplement, not a full patch.

## Mandatory integration rules

1. Inspect the current runtime schemas and existing `data/buildit/*.json` before import. The pack deliberately uses standalone reference formats.
2. Never overwrite an existing value merely because a community table has a number. Preserve `documented_official`, `official_community_manager`, `community_reference`, `community_reference_user_observations`, `conflict`, and `unknown_capture_required` separately.
3. Use `null` for missing data. Never use zero as a placeholder for unknown costs, times, capacities, rewards or probabilities.
4. Maintain a reviewed mapping from display names in this pack to runtime IDs. Do not derive IDs mechanically if the existing saves or project use different IDs.
5. Add sequential migrations for any active ID changes. Preserve player inventories, buildings, regional currencies and task state.
6. Update `docs/parity-sources.md`, `docs/parity-audit.md`, generated snapshots and the provenance validator.
7. Keep user-observation templates available in a developer-only capture workflow, not in the normal game UI.

## High-confidence data that can be wired as behavioral constraints

- Region unlock gates from EA Help: Capital level 25 for region 1; total regional population 15,000 / 250,000 / 1,000,000 / 10,000,000 for regions 2-5.
- Hot Spots can be placed in any region or Capital; their purchase/upgrade currency and eligibility are tied to native region; surfaced in Education, Transportation, Entertainment and Gambling menus; general availability at 1,000 population in any region. Use the detailed per-building table as community reference, not official.
- Train cars: 11 new unlockable cars, passenger ranks 3/10/20/30/40 and cargo ranks 2/5/15/25/35/45; multiple same-type cars allowed; car count depends on locomotive and train level.
- Train Deliveries drive Mass Transit rank and Train Pass progress; dispatches grant RailSimoleons/Train Pass progress but not Mass Transit rank. Delivery requirements can be specific car/item/passenger/train type.
- OMEGA: up to six Labs per city; Research Center returns a random OMEGA item plus other rewards; ten named items; OMEGA items only sell to neighboring Mayors via advisor bubbles, not Trade Depot or NeoMall.
- OMEGA Network Unification (Update 83): all-region OMEGA residential zones count toward total Neo-Simoleon generation and increase Capital Canister probability. Formula is not published.
- Epic Projects: only one active at a time, limited timer, Bronze/Turtle, Silver/Llama and Gold/Cheetah, completed Epic Building generates speed-up token parts daily.
- Mayor's VIP: eligible official Webstore purchases only, claim milestones in any order, next-login in-game delivery, month-end point reset, unclaimed unlocked rewards automatically delivered.
- Update 84: Architect Shop is a rotating unique-building offer system; offer pool/slots/timing are not published in patch notes.
- Festival of Lights (Nov 24 2026): Small Canal belongs to Landscape and is a connected-waterway/bridge system, not a park tile; Serenity Shore has floating red/orange/gold candle lanterns. Weekly assignments include storage expansions, service upgrades and train dispatches; exact choices/rerolls not included in announcement.
- Area Services 2026: Small Fire/Police/Clinics +2 upgrade levels; Basic Fire/Police/Health Clinics +3; Deluxe Fire/Police/Hospital +2; Compact and Central Fire/Police/Health building names added. Numeric capacity/range/cost are not public in announcement.

## Community tables to integrate only as community-reference

- Regional goods and regional service characteristics in `regions/regions_reference.json`.
- Regional factories, regional shops and all 15 regional commercial product recipes in their CSV files. `regional_commercial_recipes.csv` includes ingredients, level gates, shop star times, and separate default/max Trade Depot listing prices. These are community-reference data, not Citizen Deal rewards.
- Export HQ cycle and piggy-bank observations.
- Twenty regional Hot Spots, both footprint upgrade tables and population requirements.
- 45-rank Mass Transit ladder. **Rank 3 reward conflict must remain unresolved**: EA says unlock at rank 3; community list labels the reward differently.
- Community locomotive reference values.
- OMEGA Lab / Research Center numeric observations. The EA maximum-six-Labs rule takes precedence over a community page reporting more.
- Vu Tower costs and 18-disaster table. Vu item identities are unknown; data gives required item count only.
- 24 City Wars card names/classes/target descriptions. Do not invent energy, War Supply, damage or War Point values.
- Epic Project numeric observations: 24h project/cooldown, 1-5 item tasks, 1-6 task points, 40/100/200 tier thresholds. Community source only.
- Airport unlock/cost/build and London/Tokyo population gates. Cargo details remain null.
- Mayor's Pass 48-tier/three-track community summary is legacy/version-sensitive. Do not import old reward ladder as current 2026 data.

## Exact code work recommended

1. `lib/game/regions.catalogue.ts`: replace `REGIONAL_GOOD_PRICE = 10`; model each region's resource + goods + service/zone compatibility separately. Add all regional item IDs and complete shop output lists.
2. `lib/game/regions.ts` / `lib/game/satellite.ts`: implement region unlock thresholds and regional population totals from the EA gate table; ensure currency and inventory are city-local.
3. Create `lib/game/exportHQ.catalogue.ts`, `exportHQ.ts`, `lib/server/exportHQ.ts`, `app/api/export-hq/route.ts`, and `components/export-hq-panel.tsx`; use the community cycle fields but keep `confidence: community_reference`; null the unknown row reward table and cargo draw weights.
4. `lib/game/hotspots.catalogue.ts`: replace fake `spec_hot_*` records with the 20 roster rows, native currencies, footprints, 2x2/2x3 level tables and population table. Preserve the Hoverboard Terminal exception. Add migration aliases for all previous fake Hot Spots.
5. `lib/game/trains.catalogue.ts`: replace fictional `passenger_basic`/`cargo_boxcar` definitions with the exact car-type names and unlock ranks; keep car capacities/prices null. Add starter Economy Car separately. Add train delivery/dispatch rule distinctions. Do not use the rank ladder reward at rank 3 until conflict resolved.
6. `lib/game/massTransit.catalogue.ts`: optionally seed the 45 rank points/reward observations as community reference; do not mark exact and keep rank 3 conflict.
7. `lib/game/omega.catalogue.ts`: replace generic research item names with the ten names; enforce six OMEGA Labs per city; implement random research outputs + other rewards; prohibit OMEGA item sale in Trade Depot/NeoMall; implement account-level cross-region aggregate per Update 83. Keep numeric probabilities/timers null until measured.
8. `lib/game/vu.catalogue.ts`: add 18 disaster rows and tower upgrade cost observations; leave identities of Vu item types, damage selection distribution and repair materials unknown.
9. `lib/game/cityWars.ts`: seed the 24 card names/classes/target-count descriptions; leave energy, War Supplies and damage fields null. Add missing seven arenas only as catalog entries if verified; current file only has a partial first arena.
10. `lib/game/epicProjects.catalogue.ts`: implement official lifecycle and keep community numeric thresholds separately sourced. No invented item points.
11. Services: add the 2026 new Compact/Central building IDs and additional upgrade counts; leave capacities, ranges and costs null; capture them through supplied template.
12. `lib/game/airport.catalogue.ts`: fix the Airport/airline progression based on the community reference, but leave shipment requirements/rewards blank until captures.
13. VIP/Festival/Architect: implement official behavior constraints from JSON; do not fabricate point ladders, rewards, offer slots, prices or rotation intervals.
14. Add capture templates into a dev-only tool route/CSV export; save screenshots and data with game version/platform/time.

## Do not claim solved

- Citizen Deal generation/reward probability.
- Exact tax rounding/collection behavior; prior formula discrepancy persists.
- Residential stage costs/materials/timers not directly observed.
- Complete service capacities/ranges.
- OMEGA probability function and complete research reward table.
- City Wars full Arena mechanics/energy/supply/damage.
- Current Mayor's Pass 2026 reward table.
- Architect Shop exact offer slots/rotation/pool/prices.
- Full visual parity; this pack contains no genuine reference screenshots or EA assets.

## Suggested validations

- Every field with number has `sourceId`, `sourceClass`, `confidence`, `retrievedAt`.
- Every null field is reported as unresolved, never silently defaulted to 0.
- Conflicting rows cause a warning and cannot enter authoritative runtime config.
- Region unlocks test 25 / 15k / 250k / 1m / 10m.
- Hot Spot levels 1-10 have exactly 10 entries in both footprint classes.
- Train roster has 11 new cars plus Economy Car starter row.
- Mass Transit ladder has 45 rows and rank-3 conflict test.
- Vu table has 18 rows and tower upgrades levels 2-18.
- War card catalogue has 24 rows with numeric damage fields null.
- OMEGA research catalogue has ten named items and max six Labs.
- Area-service update includes nine upgrade group rows and six new service building rows.
