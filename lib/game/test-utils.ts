/**
 * Shared fast-check arbitraries and city fixtures for engine property tests.
 * Cities are built by folding random (valid-or-skipped) actions over
 * `createInitialCity`, so every generated city is reachable through the engine.
 */
import fc from "fast-check"
import {
  BUILDINGS,
  BUILD_MARGIN,
  GRID,
  HOUR_MS,
  ITEM_IDS,
  MATERIAL_IDS,
  PLOTS,
  RESOURCES,
  SPECIAL_ITEM_IDS,
  SIMULATED_SIMULATED_RESOURCE_REFERENCE_PRICES,
} from "./config"
import type { PlotDef } from "./config"
import {
  collectBuildingOutput,
  collectTaxes,
  createInitialCity,
  demolishBuilding,
  placeBuilding,
  settle,
  upgradeBuilding,
} from "./engine"
import type { PlaceRequest } from "./engine"
import type { ActionResult, CityState, Inventory, MarketOrder, Rotation, StorableId, TradeListing } from "./types"
import { compareBuys, compareSells } from "./matching"
import type { OrderBook } from "./matching"

/** Fixed epoch used as the base time for generated cities (2024-01-01 UTC). */
export const BASE_TIME = Date.UTC(2024, 0, 1)

// ---- primitives ----

/** Epoch-millisecond timestamps within about a year of BASE_TIME. */
export const arbTimestamp: fc.Arbitrary<number> = fc.integer({ min: BASE_TIME, max: BASE_TIME + 365 * 24 * HOUR_MS })

/** Non-negative durations up to 72 hours, in milliseconds. */
export const arbDurationMs: fc.Arbitrary<number> = fc.integer({ min: 0, max: 72 * HOUR_MS })

export const arbRotation: fc.Arbitrary<Rotation> = fc.constantFrom<Rotation>(0, 1, 2, 3)

// ---- inventories ----

/** Legacy resource inventory (the `CityState.inventory` shape). */
export function arbInventory(maxPerResource = 100): fc.Arbitrary<Inventory> {
  return fc
    .tuple(...RESOURCES.map(() => fc.integer({ min: 0, max: maxPerResource })))
    .map((vals) => Object.fromEntries(RESOURCES.map((r, i) => [r, vals[i]])) as Inventory)
}

export const arbStorableId: fc.Arbitrary<StorableId> = fc.constantFrom<StorableId>(...MATERIAL_IDS, ...ITEM_IDS)

/** Materials/items quantity map (Storage_Capacity-counted stock). */
export function arbStorableStock(maxPerEntry = 50): fc.Arbitrary<Partial<Record<StorableId, number>>> {
  return fc
    .array(fc.tuple(arbStorableId, fc.integer({ min: 1, max: maxPerEntry })), { maxLength: 8 })
    .map((pairs) => Object.fromEntries(pairs) as Partial<Record<StorableId, number>>)
}

export function arbSpecialItems(maxPerItem = 20): fc.Arbitrary<Record<(typeof SPECIAL_ITEM_IDS)[number], number>> {
  return fc
    .tuple(...SPECIAL_ITEM_IDS.map(() => fc.integer({ min: 0, max: maxPerItem })))
    .map((vals) => Object.fromEntries(SPECIAL_ITEM_IDS.map((id, i) => [id, vals[i]])) as Record<(typeof SPECIAL_ITEM_IDS)[number], number>)
}

// ---- plots ----

export const arbPlot: fc.Arbitrary<PlotDef> = fc.constantFrom(...PLOTS)

/** A plot that starts locked (needs expansion). */
export const arbLockedPlot: fc.Arbitrary<PlotDef> = fc.constantFrom(...PLOTS.filter((p) => !p.startsUnlocked))

// ---- placements ----

/** Placeable building types: anything with a definition (roads, housing, ...). */
const PLACEABLE_TYPES = BUILDINGS.filter((b) => !b.fixed).map((b) => b.id)

export const arbPlaceRequest: fc.Arbitrary<PlaceRequest> = fc.record({
  type: fc.constantFrom(...PLACEABLE_TYPES),
  x: fc.integer({ min: BUILD_MARGIN, max: GRID.width - BUILD_MARGIN - 1 }),
  y: fc.integer({ min: BUILD_MARGIN, max: GRID.height - BUILD_MARGIN - 1 }),
  rotation: arbRotation,
})

// ---- trade listings ----

export const arbTradeListing: fc.Arbitrary<TradeListing> = fc
  .record({
    id: fc.uuid(),
    buildingId: fc.uuid(),
    itemId: arbStorableId,
    qty: fc.integer({ min: 1, max: 50 }),
    expiresAt: arbTimestamp,
    proceeds: fc.integer({ min: 0, max: 5000 }),
    priceFactor: fc.double({ min: 0.5, max: 1.5, noNaN: true }),
  })
  .map(({ priceFactor, ...l }) => ({
    ...l,
    price: Math.max(1, Math.round(SIMULATED_SIMULATED_RESOURCE_REFERENCE_PRICES[l.itemId] * priceFactor)),
  }))

// ---- cities ----

/** An action over a city, resolved against the current state when applied. */
export type CityAction =
  | { kind: "place"; req: PlaceRequest }
  | { kind: "demolish"; pick: number }
  | { kind: "upgrade"; pick: number }
  | { kind: "collectOutput"; pick: number }
  | { kind: "collectTaxes" }
  | { kind: "advance"; ms: number }

export const arbCityAction: fc.Arbitrary<CityAction> = fc.oneof(
  { weight: 5, arbitrary: arbPlaceRequest.map((req): CityAction => ({ kind: "place", req })) },
  { weight: 1, arbitrary: fc.nat(1000).map((pick): CityAction => ({ kind: "demolish", pick })) },
  { weight: 1, arbitrary: fc.nat(1000).map((pick): CityAction => ({ kind: "upgrade", pick })) },
  { weight: 1, arbitrary: fc.nat(1000).map((pick): CityAction => ({ kind: "collectOutput", pick })) },
  { weight: 1, arbitrary: fc.constant<CityAction>({ kind: "collectTaxes" }) },
  { weight: 3, arbitrary: arbDurationMs.map((ms): CityAction => ({ kind: "advance", ms })) },
)

/** Applies one action at `now`. Rejected actions leave the city unchanged. */
export function applyCityAction(city: CityState, action: CityAction, now: number): CityState {
  const pickId = (pick: number) => (city.buildings.length ? city.buildings[pick % city.buildings.length].id : "")
  let result: ActionResult
  switch (action.kind) {
    case "place":
      result = placeBuilding(city, action.req, now)
      break
    case "demolish":
      result = demolishBuilding(city, pickId(action.pick), now)
      break
    case "upgrade":
      result = upgradeBuilding(city, pickId(action.pick), now)
      break
    case "collectOutput":
      result = collectBuildingOutput(city, pickId(action.pick), now)
      break
    case "collectTaxes":
      result = collectTaxes(city, now)
      break
    case "advance":
      return settle(city, now).state
  }
  return result.ok ? result.state : city
}

/**
 * Folds actions over `createInitialCity`, advancing time by a small step per
 * action (plus any explicit "advance" action) so timers can complete.
 */
export function buildCity(actions: readonly CityAction[], id = "test-city", start = BASE_TIME): { city: CityState; now: number } {
  let now = start
  let city = createInitialCity(id, now)
  for (const action of actions) {
    now += action.kind === "advance" ? action.ms : 1000
    city = applyCityAction(city, action, now)
  }
  return { city, now }
}

/** A city (and the time it was last advanced to) reachable via random valid actions. */
export function arbCityAt(maxActions = 30): fc.Arbitrary<{ city: CityState; now: number }> {
  return fc.array(arbCityAction, { maxLength: maxActions }).map((actions) => buildCity(actions))
}

export function arbCity(maxActions = 30): fc.Arbitrary<CityState> {
  return arbCityAt(maxActions).map(({ city }) => city)
}

// ---- fixtures ----

/** A fresh city at BASE_TIME. */
export function freshCity(id = "fixture-city", now = BASE_TIME): CityState {
  return createInitialCity(id, now)
}

// ==== BEGIN matching arbitraries (mayors-network-online) ====

/** A valid resting/incoming order for the fixed test book (itemId/regionId must match the book). */
export function arbMarketOrder(
  side: "buy" | "sell",
  idPrefix: string,
  index: number,
  itemId: StorableId,
  regionId: string,
  opts: { maxQty?: number; maxPrice?: number; allowPartial?: boolean } = {},
): fc.Arbitrary<MarketOrder> {
  const { maxQty = 12, maxPrice = 20, allowPartial = true } = opts
  return fc
    .record({
      accountId: fc.constantFrom("acc-a", "acc-b", "acc-c", "acc-d"),
      quantity: fc.integer({ min: 1, max: maxQty }),
      fillFrac: fc.double({ min: 0, max: 0.99, noNaN: true }),
      unitPrice: fc.integer({ min: 1, max: maxPrice }),
      createdAt: fc.integer({ min: BASE_TIME, max: BASE_TIME + 1000 }),
    })
    .map(
      (r): MarketOrder => ({
        id: `${idPrefix}-${index}`,
        accountId: r.accountId,
        cityId: `city-${r.accountId}`,
        regionId,
        itemId,
        side,
        quantity: r.quantity,
        filledQuantity: allowPartial ? Math.floor(r.quantity * r.fillFrac) : 0,
        unitPrice: r.unitPrice,
        status: "open",
        createdAt: r.createdAt,
        expiresAt: BASE_TIME + 365 * 24 * HOUR_MS,
      }),
    )
}

/** An Order_Book with unique-id resting orders, sorted by priority. */
export function arbOrderBook(
  itemId: StorableId = "wood" as StorableId,
  regionId = "region-1",
  maxPerSide = 8,
): fc.Arbitrary<OrderBook> {
  const side = (s: "buy" | "sell", prefix: string) =>
    fc
      .integer({ min: 0, max: maxPerSide })
      .chain((n) =>
        n === 0
          ? fc.constant<MarketOrder[]>([])
          : fc.tuple(...Array.from({ length: n }, (_, i) => arbMarketOrder(s, prefix, i, itemId, regionId))),
      )
  return fc.tuple(side("buy", "rb"), side("sell", "rs")).map(([buys, sells]) => ({
    itemId,
    regionId,
    buys: [...buys].sort(compareBuys),
    sells: [...sells].sort(compareSells),
  }))
}

/** A sequence of fresh incoming orders (unique ids, never partially filled) for the given book. */
export function arbIncomingOrders(
  itemId: StorableId = "wood" as StorableId,
  regionId = "region-1",
  maxOrders = 10,
): fc.Arbitrary<MarketOrder[]> {
  return fc.integer({ min: 0, max: maxOrders }).chain((n) =>
    n === 0
      ? fc.constant<MarketOrder[]>([])
      : fc.tuple(
          ...Array.from({ length: n }, (_, i) =>
            fc
              .constantFrom<"buy" | "sell">("buy", "sell")
              .chain((s) => arbMarketOrder(s, "in", i, itemId, regionId, { allowPartial: false })),
          ),
        ),
  )
}

// ==== END matching arbitraries ====
