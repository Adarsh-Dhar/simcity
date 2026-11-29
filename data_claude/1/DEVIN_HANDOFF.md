# Devin handoff — ZIP 8 supply-data integration

## Do not mark this dataset as measured
This pack was assembled from public community references on 2026-11-29. It contains no screenshots supplied from the live app. Keep values as `community_reference`/`corroborated_community_reference`; only the user or a developer inspecting a live build can promote them to `measured`.

## First integration tasks

### 1. Replace the current factory architecture
Current `config.ts` has `NEW_FACTORY_ROWS` and `rawFactory()` creating pseudo-factories for materials and batches of 1/3/8. That is not the factory model in the sources. Implement:
- `FACTORY_BUILDINGS`: Small, Basic, Mass Production, High-tech, Nano-tech plus regional factories.
- `RAW_MATERIAL_JOBS`: 11 standard and five regional materials, with duration/unlock/price.
- A production slot belongs to a factory building. Player may select any unlocked standard material job in any standard factory.
- Standard raw material jobs consume no input materials and produce one unit per order.
- Regional factories produce their region's raw material.
- Ad Factory is a separate ad-charge mechanic; do not treat it as an ordinary factory.

Recommended new types:
```ts
interface FactoryBuildingDefinition {
  id: string; name: string; priceSimoleons: number;
  unlock: UnlockCondition; productionSlots: number;
  pollutionArea: { width: number; height: number } | null;
  allowedProduction: 'all-standard-raw-materials' | { materialId: string };
}
interface RawMaterialProductionJob {
  materialId: string; unlockLevel: number; durationSeconds: number;
  outputQuantity: 1; inputs: Record<string, never>;
  tradeDepotMaxPricePerUnit: number;
}
```

### 2. Remove fake raw-material factories and materials from new placement
Current `NEW_FACTORY_ROWS` entries clay/sand/cotton/copper/rubber/grain/sugar/salt/resin/silica/fiber/dye should not be offered as base BuildIt factory buildings. Keep IDs in a legacy migration namespace. Use `project_reconciliation.json` as the review list.

### 3. Replace fake commercial shops/recipes
Current `NEW_SHOP_ROWS` and synthetic products should not remain as the normal BuildIt commercial catalogue. Read `commercial_buildings.json` and `commercial_recipes.json`. Some late-game rows have source unknowns; represent them as blocked/unverified until captured. Do not fabricate defaults.

### 4. Separate three price concepts
- `maxTradeDepotPricePerUnit`: seller's maximum Trade Depot listing price.
- `defaultTradeDepotPricePerUnit`: not supplied completely here; do not invent.
- `residentSalePricePerUnit`: current project concept in `ITEM_SALE_PRICES`; not the same metric.
- `TRADE_REFERENCE_PRICES` currently claims to be a price-band midpoint. This data pack found no reliable fixed GTHQ midpoint. Mark it custom/disabled until an actual use case is documented.

### 5. Correct tax architecture after validating formula
The source maps happiness percent to a stepped tax-rate bracket, then applies a piecewise function of total population. The current project has per-resident hourly rates attached to residential demand categories. Those models are conceptually incompatible. Create a separate `CityHallTaxModel` and test with observed screenshots from multiple total-population and happiness states. Do not treat the community formula as officially verified; its accumulation window must be checked.

### 6. Add validation tests
- All 11 standard and 5 regional material IDs unique.
- Factory buildings do not hardcode one standard material output.
- Raw material production requires no inputs.
- Every commercial recipe references an existing material/item.
- Each recipe has either a known duration or an explicit `unverified` status.
- Trade Depot maximum price is not copied into resident price automatically.
- Conflicts/anomalies are excluded from runtime authoritative data until resolved.
- Legacy factory/shop/item IDs still load old saves.

### 7. In-game capture queue still required
Capture: factory selection/slot UI, each raw material's timer and max price, each commercial shop recipe/material quantities/timer/level, trade depot price slider min/default/max, trade depot slot count, GTHQ price display, City Hall happiness/tax/pending balance at known population points. Record app version, player level, city and region, shop star upgrade and timestamp.
