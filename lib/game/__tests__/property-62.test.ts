// Feature: simcity-buildit-parity, Property 62: Action functions do not mutate their input City
// **Validates: Requirements 18.1, 18.7**
import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { BUILD_MARGIN, FACTORY_RECIPES, GRID, ITEM_RECIPES, PLOTS, SPECIAL_ITEM_IDS } from "../config"
import * as engine from "../engine"
import * as trade from "../trade"
import { BASE_TIME, arbDurationMs, arbRotation, arbStorableId } from "../test-utils"
import type { ActionResult, CityState, StorableId } from "../types"

/** Recursively freezes a value so any in-place write throws (modules run in strict mode). */
function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const v of Object.values(value as object)) deepFreeze(v)
  }
  return value
}

const PLACE_TYPES = [
  "road_dirt",
  "road",
  "house",
  "power_plant",
  "trade_depot",
  "warehouse",
  ...Object.keys(FACTORY_RECIPES),
  ...Object.keys(ITEM_RECIPES),
]

type Op =
  | { k: "place"; type: string; x: number; y: number; rotation: 0 | 1 | 2 | 3 }
  | { k: "simple"; name: "upgrade" | "demolish" | "bulldoze" | "collectOutput" | "speedup" | "collectProceeds" | "cancelListing"; pick: number }
  | { k: "move"; pick: number; x: number; y: number }
  | { k: "expand"; plot: number }
  | { k: "deliver"; pick: number; material: StorableId; qty: number }
  | { k: "factory"; pick: number; recipe: number }
  | { k: "craft"; pick: number; recipe: number }
  | { k: "job"; name: "collectFactory" | "collectCraft" | "cancelCraft"; pick: number }
  | { k: "list"; pick: number; item: StorableId; qty: number; price: number }
  | { k: "discard"; item: StorableId; qty: number }
  | { k: "taxes" }
  | { k: "settle"; ms: number }

const coord = (axis: "width" | "height") => fc.integer({ min: BUILD_MARGIN, max: GRID[axis] - BUILD_MARGIN - 1 })
const pick = fc.nat(1000)

const arbOp: fc.Arbitrary<Op> = fc.oneof(
  { weight: 8, arbitrary: fc.record({ k: fc.constant("place" as const), type: fc.constantFrom(...PLACE_TYPES), x: coord("width"), y: coord("height"), rotation: arbRotation }) },
  {
    weight: 4,
    arbitrary: fc.record({
      k: fc.constant("simple" as const),
      name: fc.constantFrom("upgrade", "demolish", "bulldoze", "collectOutput", "speedup", "collectProceeds", "cancelListing" as const),
      pick,
    }),
  },
  { weight: 1, arbitrary: fc.record({ k: fc.constant("move" as const), pick, x: coord("width"), y: coord("height") }) },
  { weight: 2, arbitrary: fc.record({ k: fc.constant("expand" as const), plot: fc.nat(PLOTS.length - 1) }) },
  { weight: 2, arbitrary: fc.record({ k: fc.constant("deliver" as const), pick, material: arbStorableId, qty: fc.integer({ min: 1, max: 20 }) }) },
  { weight: 3, arbitrary: fc.record({ k: fc.constant("factory" as const), pick, recipe: fc.nat(2) }) },
  { weight: 3, arbitrary: fc.record({ k: fc.constant("craft" as const), pick, recipe: fc.nat(4) }) },
  { weight: 2, arbitrary: fc.record({ k: fc.constant("job" as const), name: fc.constantFrom("collectFactory", "collectCraft", "cancelCraft" as const), pick }) },
  { weight: 2, arbitrary: fc.record({ k: fc.constant("list" as const), pick, item: arbStorableId, qty: fc.integer({ min: 1, max: 10 }), price: fc.integer({ min: 1, max: 30 }) }) },
  { weight: 1, arbitrary: fc.record({ k: fc.constant("discard" as const), item: arbStorableId, qty: fc.integer({ min: 1, max: 10 }) }) },
  { weight: 1, arbitrary: fc.constant<Op>({ k: "taxes" }) },
  { weight: 4, arbitrary: fc.record({ k: fc.constant("settle" as const), ms: arbDurationMs }) },
)

/** Applies one op and returns the resulting city (the input city when the action is rejected). */
function apply(city: CityState, op: Op, now: number): CityState {
  const key = `key-${now}`
  const building = (p: number) => (city.buildings.length ? city.buildings[p % city.buildings.length] : undefined)
  const bid = (p: number) => building(p)?.id ?? "none"
  const lid = (p: number) => city.tradeListings[p % Math.max(1, city.tradeListings.length)]?.id ?? "none"
  let r: ActionResult
  switch (op.k) {
    case "settle":
      return engine.settle(city, now).state
    case "place":
      r = engine.placeBuilding(city, { type: op.type, x: op.x, y: op.y, rotation: op.rotation }, now, key)
      break
    case "simple":
      switch (op.name) {
        case "upgrade": r = engine.upgradeBuilding(city, bid(op.pick), now, key); break
        case "demolish": r = engine.demolishBuilding(city, bid(op.pick), now); break
        case "bulldoze": r = engine.bulldozeBuilding(city, bid(op.pick), now); break
        case "collectOutput": r = engine.collectBuildingOutput(city, bid(op.pick), now, key); break
        case "speedup": r = engine.spendCityCashSpeedup(city, bid(op.pick), now); break
        case "collectProceeds": r = trade.collectListingProceeds(city, lid(op.pick), now); break
        case "cancelListing": r = trade.cancelListing(city, lid(op.pick), now); break
      }
      break
    case "move":
      r = engine.moveBuilding(city, bid(op.pick), op.x, op.y, undefined, now)
      break
    case "expand":
      r = engine.expandPlot(city, PLOTS[op.plot].id, now, key)
      break
    case "deliver":
      r = engine.deliverMaterial(city, bid(op.pick), op.material, op.qty, now, key)
      break
    case "factory": {
      const def = FACTORY_RECIPES[building(op.pick)?.type ?? ""]
      r = engine.startFactoryJob(city, bid(op.pick), def ? def.recipes[op.recipe % def.recipes.length].id : "none", now, key)
      break
    }
    case "craft": {
      const def = ITEM_RECIPES[building(op.pick)?.type ?? ""]
      r = engine.startCraftJob(city, bid(op.pick), def ? def.recipes[op.recipe % def.recipes.length].id : "none", now, key)
      break
    }
    case "job": {
      const b = building(op.pick) as { factoryJobs?: { id: string }[]; craftJobs?: { id: string }[]; jobs?: { id: string }[] } | undefined
      const jobId = (b?.factoryJobs ?? b?.craftJobs ?? b?.jobs)?.[0]?.id ?? "none"
      if (op.name === "collectFactory") r = engine.collectFactoryJob(city, bid(op.pick), jobId, now)
      else if (op.name === "collectCraft") r = engine.collectCraftJob(city, bid(op.pick), jobId, now)
      else r = engine.cancelCraftJob(city, bid(op.pick), jobId, now)
      break
    }
    case "list": {
      const depot = city.buildings.find((b) => b.type === "trade_depot") ?? building(op.pick)
      r = trade.createListing(city, depot?.id ?? "none", op.item, op.qty, op.price, now, key)
      break
    }
    case "discard":
      r = engine.discardItem(city, op.item as Parameters<typeof engine.discardItem>[1], op.qty, now)
      break
    case "taxes":
      r = engine.collectTaxes(city, now)
      break
  }
  return r.ok ? r.state : city
}

function richCity(): CityState {
  const base = engine.createInitialCity("immutability", BASE_TIME)
  return {
    ...base,
    level: 30,
    simoleons: 1_000_000,
    cityCash: 10_000,
    inventory: { ...base.inventory, metal: 50, wood: 50, plastic: 50, seeds: 50, minerals: 50, chemicals: 50 },
    specialItems: Object.fromEntries(SPECIAL_ITEM_IDS.map((id) => [id, 10])) as CityState["specialItems"],
  }
}

describe("Property 62: Action functions do not mutate their input City", () => {
  it("every action and settle leaves a deep-frozen input city unchanged", () => {
    fc.assert(
      fc.property(fc.array(arbOp, { minLength: 1, maxLength: 40 }), (ops) => {
        let city = richCity()
        let now = BASE_TIME
        for (const op of ops) {
          now += op.k === "settle" ? op.ms : 1000
          const snapshot = structuredClone(city)
          // Writes to the frozen input throw in strict mode; the compare also catches replaced fields.
          const frozen = deepFreeze(structuredClone(city))
          apply(frozen, op, now)
          expect(frozen).toEqual(snapshot)
          city = apply(city, op, now)
        }
      }),
      { numRuns: 100 },
    )
  })
})
