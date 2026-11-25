// Feature: simcity-buildit-parity, Property 12: Inventory quantities stay within capacity bounds across any action sequence
// **Validates: Requirements 5.1, 5.2, 5.8**
import { describe, it } from "vitest"
import fc from "fast-check"
import { ITEM_RECIPES, SPECIAL_ITEM_IDS } from "../config"
import {
  cancelCraftJob,
  collectCraftJob,
  deliverMaterial,
  discardItem,
  startCraftJob,
  storageCapacity,
  storageUsed,
  tryAddToInventory,
} from "../engine"
import { cancelListing, collectListingProceeds, collectReturnQueue, createListing, referencePrice } from "../trade"
import type { ActionResult, CityState, StorableId } from "../types"
import { applyCityAction, arbCity, arbCityAction, arbStorableId, arbStorableStock, BASE_TIME } from "../test-utils"
import type { CityAction } from "../test-utils"

type InvAction =
  | { kind: "city"; action: CityAction }
  | { kind: "add"; id: StorableId; qty: number }
  | { kind: "discard"; pick: number; qty: number }
  | { kind: "discardSpecial"; pick: number; qty: number }
  | { kind: "startCraft"; pick: number; recipePick: number }
  | { kind: "collectCraft"; pick: number }
  | { kind: "cancelCraft"; pick: number }
  | { kind: "deliver"; pick: number; id: StorableId; qty: number }
  | { kind: "list"; pick: number; id: StorableId; qty: number; priceFactor: number }
  | { kind: "listingOp"; pick: number; op: "collect" | "cancel" }
  | { kind: "returnQueue"; id: StorableId }

const arbInvAction: fc.Arbitrary<InvAction> = fc.oneof(
  { weight: 5, arbitrary: arbCityAction.map((action): InvAction => ({ kind: "city", action })) },
  { weight: 3, arbitrary: fc.record({ kind: fc.constant("add" as const), id: arbStorableId, qty: fc.integer({ min: -2, max: 120 }) }) },
  { weight: 2, arbitrary: fc.record({ kind: fc.constant("discard" as const), pick: fc.nat(1000), qty: fc.integer({ min: -2, max: 60 }) }) },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant("discardSpecial" as const), pick: fc.nat(10), qty: fc.integer({ min: -2, max: 10 }) }) },
  { weight: 2, arbitrary: fc.record({ kind: fc.constant("startCraft" as const), pick: fc.nat(1000), recipePick: fc.nat(100) }) },
  { weight: 2, arbitrary: fc.record({ kind: fc.constant("collectCraft" as const), pick: fc.nat(1000) }) },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant("cancelCraft" as const), pick: fc.nat(1000) }) },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant("deliver" as const), pick: fc.nat(1000), id: arbStorableId, qty: fc.integer({ min: 0, max: 50 }) }) },
  {
    weight: 1,
    arbitrary: fc.record({
      kind: fc.constant("list" as const),
      pick: fc.nat(1000),
      id: arbStorableId,
      qty: fc.integer({ min: 0, max: 50 }),
      priceFactor: fc.double({ min: 0.5, max: 1.5, noNaN: true }),
    }),
  },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant("listingOp" as const), pick: fc.nat(1000), op: fc.constantFrom("collect" as const, "cancel" as const) }) },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant("returnQueue" as const), id: arbStorableId }) },
)

/** Fills the starting inventory with random stock, never above Storage_Capacity. */
function withStock(city: CityState, stock: Partial<Record<StorableId, number>>): CityState {
  const capacity = storageCapacity(city)
  let inventory = { ...city.inventory }
  for (const [id, qty] of Object.entries(stock)) {
    const room = capacity - storageUsed(inventory)
    const add = Math.min(qty ?? 0, Math.max(0, room))
    if (add > 0) inventory = { ...inventory, [id]: ((inventory as Record<string, number>)[id] ?? 0) + add }
  }
  return { ...city, inventory }
}

function applyInv(city: CityState, a: InvAction, now: number): CityState {
  const pickBuilding = (pick: number) => (city.buildings.length ? city.buildings[pick % city.buildings.length] : undefined)
  let result: ActionResult | undefined
  switch (a.kind) {
    case "city":
      return applyCityAction(city, a.action, now)
    case "add": {
      const r = tryAddToInventory(city, a.id, a.qty)
      return r.ok ? r.state : city
    }
    case "discard": {
      const keys = Object.keys(city.inventory)
      result = discardItem(city, keys[a.pick % keys.length] as never, a.qty, now)
      break
    }
    case "discardSpecial":
      result = discardItem(city, SPECIAL_ITEM_IDS[a.pick % SPECIAL_ITEM_IDS.length], a.qty, now)
      break
    case "startCraft": {
      const b = pickBuilding(a.pick)
      const recipes = b ? ITEM_RECIPES[b.type]?.recipes : undefined
      if (b && recipes?.length) result = startCraftJob(city, b.id, recipes[a.recipePick % recipes.length].id, now)
      break
    }
    case "collectCraft": {
      const b = city.buildings.filter((x) => x.jobs.length > 0)[a.pick % Math.max(1, city.buildings.filter((x) => x.jobs.length > 0).length)]
      if (b) result = collectCraftJob(city, b.id, b.jobs[a.pick % b.jobs.length].id, now)
      break
    }
    case "cancelCraft": {
      const withJobs = city.buildings.filter((x) => x.jobs.length > 0)
      const b = withJobs[a.pick % Math.max(1, withJobs.length)]
      if (b) result = cancelCraftJob(city, b.id, b.jobs[a.pick % b.jobs.length].id, now)
      break
    }
    case "deliver": {
      const b = pickBuilding(a.pick)
      if (b) result = deliverMaterial(city, b.id, a.id, a.qty, now)
      break
    }
    case "list": {
      const b = pickBuilding(a.pick)
      if (b) result = createListing(city, b.id, a.id, a.qty, Math.max(1, Math.round(referencePrice(a.id) * a.priceFactor)), now)
      break
    }
    case "listingOp": {
      const l = city.tradeListings.length ? city.tradeListings[a.pick % city.tradeListings.length] : undefined
      if (l) result = a.op === "collect" ? collectListingProceeds(city, l.id, now) : cancelListing(city, l.id, now)
      break
    }
    case "returnQueue":
      result = collectReturnQueue(city, a.id, now)
      break
  }
  return result?.ok ? result.state : city
}

function assertBounds(city: CityState): void {
  for (const [id, qty] of Object.entries(city.inventory)) {
    if (!Number.isInteger(qty) || (qty as number) < 0) throw new Error(`inventory ${id} is ${qty}`)
  }
  for (const id of SPECIAL_ITEM_IDS) {
    const qty = city.specialItems[id]
    if (!Number.isInteger(qty) || qty < 0) throw new Error(`special item ${id} is ${qty}`)
  }
  const used = storageUsed(city.inventory)
  const sum = Object.values(city.inventory).reduce<number>((s, q) => s + (q ?? 0), 0)
  if (used !== sum) throw new Error(`storageUsed ${used} counts something other than the inventory (${sum})`)
  const capacity = storageCapacity(city)
  if (used > capacity) throw new Error(`storage used ${used} exceeds capacity ${capacity}`)
}

describe("Property 12: inventory bounds", () => {
  it("keeps quantities integer, non-negative and within Storage_Capacity across any action sequence", () => {
    fc.assert(
      fc.property(
        arbCity(15),
        arbStorableStock(120),
        fc.array(arbInvAction, { maxLength: 40 }),
        (start, stock, actions) => {
          let city = withStock(start, stock)
          assertBounds(city)
          let now = BASE_TIME + 400 * 24 * 3_600_000
          for (const a of actions) {
            now += a.kind === "city" && a.action.kind === "advance" ? a.action.ms : 1000
            city = applyInv(city, a, now)
            assertBounds(city)
          }
        },
      ),
      { numRuns: 100 },
    )
  })
})
