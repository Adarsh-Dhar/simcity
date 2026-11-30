// OMEGA line in the main city (buildit-mechanics-parity-rebuild Req 6): placement, upgrades,
// and timed OMEGA_Lab / OMEGA_Research_Center production slots.
//
// Replaces the Future District (`future.ts`). Engine imports are used inside functions only,
// so the engine -> omega -> engine cycle is safe.
import { CURRENCY, SIMULATED_SIMULATED_RESOURCE_REFERENCE_PRICES } from "./config"
import { computeCoverage } from "./coverage"
import { duplicateAction, placeBuilding, spendCurrency, storageFree, withIdempotencyKey } from "./engine"
import {
  NEO_BANK_CAPACITY,
  NEO_BANK_KEY_LIMIT,
  NEO_MALL_PRICE_FACTOR,
  NEO_MALL_TYPE,
  OMEGA_BUILDING_TYPES,
  OMEGA_LAB_DURATION_SECONDS,
  OMEGA_LAB_PRODUCTION_COST,
  OMEGA_LAB_SLOTS,
  OMEGA_LAB_TYPE,
  OMEGA_MAX_LABS_PER_CITY,
  OMEGA_MAX_LEVEL,
  OMEGA_RESEARCH_CENTER_TYPE,
  OMEGA_RESEARCH_RECIPES,
  OMEGA_RESEARCH_SLOTS,
  OMEGA_RESEARCH_TIER_ITEM_IDS,
  omegaResearchItemTier,
  omegaResearchWeightsKnown,
  selectOmegaResearchItem,
  OMEGA_RESIDENTIAL_TYPES,
  OMEGA_UPGRADE_LEVELS,
} from "./omega.catalogue"
import type { Building, CityState, OmegaSlot, PlacementError } from "./types"

export { OMEGA_UPGRADE_LEVELS }
export type { OmegaUpgradeLevelDef } from "./omega.catalogue"

type OmegaState = NonNullable<CityState["omega"]>

/** One shortfall reported by a rejected upgrade (Req 6.7). */
export interface OmegaMissingItem {
  /** `simoleons`, a component id or a research item id. */
  itemId: string
  required: number
  held: number
}

export type OmegaActionResult =
  | { ok: true; state: CityState; /** NeoSimoleons collected from the NeoBank (also on an idempotent replay). */ collected?: number }
  | { ok: false; error: PlacementError; missing?: readonly OmegaMissingItem[] }

function fail(code: PlacementError["code"], message: string, missing?: readonly OmegaMissingItem[]): OmegaActionResult {
  return { ok: false, error: { code, message }, ...(missing ? { missing } : {}) }
}

/** The city's OMEGA state, with defaults when it has none yet. */
export function omegaOf(city: Pick<CityState, "omega">): OmegaState {
  return city.omega ?? { buildings: {}, neoSimoleons: 0, neoBankAccrual: 0, skyBridges: [], drones: [] }
}

function withOmega(city: CityState, omega: OmegaState): CityState {
  return { ...city, omega }
}

export function isOmegaResidential(type: string): boolean {
  return (OMEGA_RESIDENTIAL_TYPES as readonly string[]).includes(type)
}

/** Current OMEGA level of a building: the registry value, else the building's own level. */
export function omegaLevelOf(city: CityState, building: Building): number {
  return omegaOf(city).buildings[building.id]?.level ?? building.level
}

// ---------------------------------------------------------------------------
// Placement and upgrades

/**
 * Place an OMEGA building in the main city at level 1 and deduct its Simoleon cost
 * (Req 6.1). Occupied or locked tiles and low balances are rejected with the city unchanged (Req 6.2).
 */
export function placeOmegaBuilding(
  city: CityState,
  type: string,
  x: number,
  y: number,
  now: number,
  idempotencyKey?: string,
): OmegaActionResult {
  if (!OMEGA_BUILDING_TYPES.includes(type)) return fail("not_found", "That is not an OMEGA building.")
  if (type === OMEGA_LAB_TYPE) {
    const labs = city.buildings.filter((b) => b.type === OMEGA_LAB_TYPE).length
    if (labs >= OMEGA_MAX_LABS_PER_CITY) {
      return fail("limit_reached", `Maximum of ${OMEGA_MAX_LABS_PER_CITY} OMEGA Labs per city.`)
    }
  }
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate && duplicate.ok) return { ok: true, state: duplicate.state }
  const known = new Set(city.buildings.map((b) => b.id))
  const placed = placeBuilding(city, { type, x, y }, now, idempotencyKey)
  if (!placed.ok) return placed
  const created = placed.state.buildings.find((b) => !known.has(b.id))
  if (!created) return { ok: true, state: placed.state }
  const omega = omegaOf(placed.state)
  return { ok: true, state: withOmega(placed.state, { ...omega, buildings: { ...omega.buildings, [created.id]: { level: 1 } } }) }
}

function held(record: Readonly<Record<string, number>> | undefined, id: string): number {
  return record?.[id] ?? 0
}

function subtract(record: Readonly<Record<string, number>> | undefined, need: Readonly<Record<string, number>>): Record<string, number> {
  const out: Record<string, number> = { ...(record ?? {}) }
  for (const [id, qty] of Object.entries(need)) {
    const left = (out[id] ?? 0) - qty
    if (left > 0) out[id] = left
    else delete out[id]
  }
  return out
}

/** Total held research items of one container tier (named items and legacy `omega_item_N` ids). */
export function omegaResearchTierHeld(research: Readonly<Record<string, number>> | undefined, tier: number): number {
  let total = 0
  for (const [id, qty] of Object.entries(research ?? {})) if (omegaResearchItemTier(id) === tier) total += qty ?? 0
  return total
}

/** Consume `qty` held items of one research tier, taking ids in sorted order so the result is deterministic. */
function subtractResearchTier(record: Readonly<Record<string, number>> | undefined, tier: number, qty: number): Record<string, number> {
  const out: Record<string, number> = { ...(record ?? {}) }
  for (const id of Object.keys(out).sort()) {
    if (qty <= 0) break
    if (omegaResearchItemTier(id) !== tier) continue
    const take = Math.min(out[id] ?? 0, qty)
    const left = (out[id] ?? 0) - take
    if (left > 0) out[id] = left
    else delete out[id]
    qty -= take
  }
  return out
}

/**
 * Raise an OMEGA residence by exactly one level, consuming its Simoleons, components and
 * research items together (Req 6.4). When anything is missing, nothing changes and every
 * shortfall is returned with its required and held quantity (Req 6.7).
 */
export function upgradeOmegaBuilding(city: CityState, buildingId: string, now: number, idempotencyKey?: string): OmegaActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate && duplicate.ok) return { ok: true, state: duplicate.state }
  const building = city.buildings.find((b) => b.id === buildingId)
  if (!building) return fail("not_found", "Building not found.")
  if (!isOmegaResidential(building.type)) return fail("invalid_state", "Only OMEGA residences can be upgraded.")
  if (building.status !== "active") return fail("under_construction", "Wait for construction to finish.")
  const level = omegaLevelOf(city, building)
  const next = OMEGA_UPGRADE_LEVELS.find((l) => l.level === level + 1)
  if (level >= OMEGA_MAX_LEVEL || !next) return fail("limit_reached", "This building is at its highest level.")

  const omega = omegaOf(city)
  const missing: OmegaMissingItem[] = []
  if (city.simoleons < next.simoleonCost) missing.push({ itemId: "simoleons", required: next.simoleonCost, held: city.simoleons })
  for (const [id, qty] of Object.entries(next.components)) {
    if (held(omega.components, id) < qty) missing.push({ itemId: id, required: qty, held: held(omega.components, id) })
  }
  for (const [key, qty] of Object.entries(next.researchTiers)) {
    if (qty === undefined) continue
    const tier = Number(key) as 1 | 2 | 3
    const heldCount = omegaResearchTierHeld(omega.research, tier)
    if (heldCount < qty) missing.push({ itemId: OMEGA_RESEARCH_TIER_ITEM_IDS[tier], required: qty, held: heldCount })
  }
  if (missing.length) return fail("unaffordable", "Missing resources for this OMEGA upgrade.", missing)

  let research = { ...(omega.research ?? {}) }
  for (const [key, qty] of Object.entries(next.researchTiers)) {
    if (qty !== undefined) research = subtractResearchTier(research, Number(key), qty)
  }
  const spent = spendCurrency(city, "simoleons", next.simoleonCost, "upgrade_cost", `Upgraded OMEGA building to level ${next.level}`, now, idempotencyKey)
  if (!spent.ok) return fail(spent.error.code, spent.error.message)
  const state = withOmega(
    { ...spent.state, buildings: spent.state.buildings.map((b) => (b.id === buildingId ? { ...b, level: next.level } : b)) },
    {
      ...omega,
      buildings: { ...omega.buildings, [buildingId]: { level: next.level } },
      components: subtract(omega.components, next.components),
      research,
    },
  )
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey) }
}

// ---------------------------------------------------------------------------
// Lab and Research Center slots

function productionBuilding(city: CityState, buildingId: string, type: string, label: string): { ok: true; building: Building } | { ok: false; result: OmegaActionResult } {
  const building = city.buildings.find((b) => b.id === buildingId)
  if (!building || building.type !== type) return { ok: false, result: fail("not_found", `${label} not found.`) }
  if (building.status !== "active") return { ok: false, result: fail("under_construction", `${label} is still under construction.`) }
  return { ok: true, building }
}

function freeSlotIndex(slots: readonly OmegaSlot[], buildingId: string, count: number): number | null {
  const used = new Set(slots.filter((s) => s.buildingId === buildingId).map((s) => s.index))
  for (let i = 0; i < count; i++) if (!used.has(i)) return i
  return null
}

function slotId(buildingId: string, index: number, now: number): string {
  return `omega-slot-${buildingId}-${index}-${now}`
}

/** Start one OMEGA component in a free OMEGA_Lab slot for the Lab production cost (Req 6.5). */
export function startLabProduction(city: CityState, buildingId: string, componentId: string, now: number, idempotencyKey?: string): OmegaActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate && duplicate.ok) return { ok: true, state: duplicate.state }
  const found = productionBuilding(city, buildingId, OMEGA_LAB_TYPE, "OMEGA Lab")
  if (!found.ok) return found.result
  const seconds = OMEGA_LAB_DURATION_SECONDS[componentId]
  if (seconds === undefined) return fail("invalid_recipe", "Unknown OMEGA component.")
  const omega = omegaOf(city)
  const slots = omega.slots ?? []
  const index = freeSlotIndex(slots, buildingId, OMEGA_LAB_SLOTS)
  if (index === null) return fail("slots_full", "Every OMEGA Lab slot is busy.")
  const spent = spendCurrency(city, "simoleons", OMEGA_LAB_PRODUCTION_COST, "production_input", "OMEGA Lab production", now, idempotencyKey)
  if (!spent.ok) return fail(spent.error.code, spent.error.message)
  const slot: OmegaSlot = { id: slotId(buildingId, index, now), buildingId, kind: "lab", index, outputId: componentId, startedAt: now, endsAt: now + seconds * 1000 }
  return { ok: true, state: withIdempotencyKey(withOmega(spent.state, { ...omega, slots: [...slots, slot] }), idempotencyKey) }
}

/** Start one research item in a free OMEGA_Research_Center slot, consuming one component (Req 6.6). */
export function startResearch(city: CityState, buildingId: string, componentId: string, now: number, idempotencyKey?: string): OmegaActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate && duplicate.ok) return { ok: true, state: duplicate.state }
  const found = productionBuilding(city, buildingId, OMEGA_RESEARCH_CENTER_TYPE, "OMEGA Research Center")
  if (!found.ok) return found.result
  const recipe = OMEGA_RESEARCH_RECIPES[componentId]
  if (!recipe) return fail("invalid_recipe", "Unknown OMEGA component.")
  const omega = omegaOf(city)
  const slots = omega.slots ?? []
  const index = freeSlotIndex(slots, buildingId, OMEGA_RESEARCH_SLOTS)
  if (index === null) return fail("slots_full", "Every OMEGA Research Center slot is busy.")
  if (held(omega.components, componentId) < 1) {
    return fail("insufficient_input", "Not enough OMEGA components.", [{ itemId: componentId, required: 1, held: held(omega.components, componentId) }])
  }
  const slotIdValue = slotId(buildingId, index, now)
  const slot: OmegaSlot = {
    id: slotIdValue,
    buildingId,
    kind: "research",
    index,
    outputId: selectOmegaResearchItem(`${slotIdValue}:${componentId}`),
    startedAt: now,
    endsAt: now + recipe.durationSeconds * 1000,
    approximate: !omegaResearchWeightsKnown(),
  }
  const next = withOmega(city, { ...omega, components: subtract(omega.components, { [componentId]: 1 }), slots: [...slots, slot] })
  return { ok: true, state: withIdempotencyKey(next, idempotencyKey) }
}

/**
 * Deliver finished slots to the inventory (Req 6.11). A finished slot with no free storage
 * is marked blocked and keeps its item; it delivers on a later settle once capacity frees up (Req 6.12).
 */
export function settleOmegaSlots(city: CityState, now: number): CityState {
  const omega = city.omega
  if (!omega?.slots?.length) return city
  const finished = omega.slots.filter((s) => s.endsAt <= now).sort((a, b) => a.endsAt - b.endsAt)
  if (!finished.length) return city

  let state = city
  const done = new Set<string>()
  const blocked = new Set<string>()
  let components = { ...(omega.components ?? {}) }
  let research = { ...(omega.research ?? {}) }
  for (const slot of finished) {
    // Storage counts items delivered earlier in this pass, so evaluate against a working city.
    const working: CityState = { ...state, omega: { ...omega, components, research } }
    if (storageFree(working, now) < 1) {
      blocked.add(slot.id)
      continue
    }
    if (slot.kind === "lab") components = { ...components, [slot.outputId]: (components[slot.outputId] ?? 0) + 1 }
    else research = { ...research, [slot.outputId]: (research[slot.outputId] ?? 0) + 1 }
    done.add(slot.id)
    state = working
  }
  const slots = omega.slots
    .filter((s) => !done.has(s.id))
    .map((s): OmegaSlot => {
      if (blocked.has(s.id)) return s.blocked ? s : { ...s, blocked: true }
      return s
    })
  return { ...state, omega: { ...omega, components, research, slots } }
}

// ---------------------------------------------------------------------------
// NeoMall, NeoBank and ControlNet (Req 7)

/** True when the city owns at least one OMEGA building, which shows NeoSimoleons in the currency bar (Req 7.10). */
export function ownsOmegaBuilding(city: Pick<CityState, "buildings">): boolean {
  return city.buildings.some((b) => OMEGA_BUILDING_TYPES.includes(b.type))
}

/** NeoSimoleons paid for one unit of a good (whole units, at least 1). */
export function neoMallUnitPrice(goodId: string): number | null {
  const reference = (SIMULATED_SIMULATED_RESOURCE_REFERENCE_PRICES as Record<string, number | undefined>)[goodId]
  if (reference === undefined) return null
  return Math.max(1, Math.floor(reference * NEO_MALL_PRICE_FACTOR))
}

/**
 * Sell `qty` units of a good at a finished NeoMall. The goods leave the inventory and the
 * whole-unit price is added to the NeoBank accrual in one update, capped at NEO_BANK_CAPACITY;
 * any excess is discarded (Req 7.1, 7.2, 7.5).
 */
export function sellToNeoMall(
  city: CityState,
  buildingId: string,
  goodId: string,
  qty: number,
  now: number,
  idempotencyKey?: string,
): OmegaActionResult {
  void now
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate && duplicate.ok) return { ok: true, state: duplicate.state }
  const mall = city.buildings.find((b) => b.id === buildingId)
  if (!mall || mall.type !== NEO_MALL_TYPE) return fail("not_found", "NeoMall not found.")
  if (mall.status !== "active") return fail("under_construction", "Wait for construction to finish.")
  const price = neoMallUnitPrice(goodId)
  if (price === null) return fail("not_found", "The NeoMall does not buy that good.")
  if (!Number.isInteger(qty) || qty < 1) return fail("invalid_state", "Quantity must be a whole number of at least 1.")
  const stock = (city.inventory as Record<string, number | undefined>)[goodId] ?? 0
  if (stock < qty) return fail("insufficient_input", "Not enough of that good to sell.", [{ itemId: goodId, required: qty, held: stock }])
  const omega = omegaOf(city)
  const accrual = Math.min(NEO_BANK_CAPACITY, Math.max(0, omega.neoBankAccrual) + price * qty)
  const next: CityState = { ...city, inventory: { ...city.inventory, [goodId]: stock - qty } }
  return { ok: true, state: withIdempotencyKey(withOmega(next, { ...omega, neoBankAccrual: accrual }), idempotencyKey) }
}

/**
 * Move the full NeoBank accrual into the NeoSimoleons balance (Req 7.3). A zero accrual is
 * rejected (Req 7.4). A key already used for a collection replays the original amount without
 * changing anything (Req 7.9).
 */
export function collectNeoBank(city: CityState, now: number, idempotencyKey?: string): OmegaActionResult {
  void now
  const omega = omegaOf(city)
  if (idempotencyKey) {
    const original = omega.neoBankCollections?.[idempotencyKey]
    if (original !== undefined) return { ok: true, state: city, collected: original }
    const duplicate = duplicateAction(city, idempotencyKey)
    if (duplicate && duplicate.ok) return { ok: true, state: duplicate.state, collected: 0 }
  }
  const accrued = Math.floor(omega.neoBankAccrual)
  if (accrued <= 0) return fail("invalid_state", "Nothing to collect.")
  const collections = idempotencyKey
    ? Object.fromEntries(Object.entries({ ...omega.neoBankCollections, [idempotencyKey]: accrued }).slice(-NEO_BANK_KEY_LIMIT))
    : omega.neoBankCollections
  const neoSimoleons = Math.min(CURRENCY.cap, omega.neoSimoleons + accrued)
  const state = withOmega(city, { ...omega, neoSimoleons, neoBankAccrual: 0, ...(collections ? { neoBankCollections: collections } : {}) })
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey), collected: accrued }
}

/**
 * Ids of OMEGA buildings inside ControlNet coverage, from the shared coverage solver so the
 * result is recomputed from exactly the given building set (Req 7.6, 7.7). An OMEGA building
 * outside the set is uncovered and gets no ControlNet effects.
 */
export function controlNetCoverageFor(buildings: readonly Building[]): ReadonlySet<string> {
  const cov = computeCoverage([...buildings])
  const covered = new Set<string>()
  for (const b of buildings) if (OMEGA_BUILDING_TYPES.includes(b.type) && cov.served.control.has(b.id)) covered.add(b.id)
  return covered
}

/** True when the OMEGA building is outside ControlNet coverage. */
export function isOmegaUncovered(buildings: readonly Building[], buildingId: string): boolean {
  const b = buildings.find((x) => x.id === buildingId)
  return Boolean(b && OMEGA_BUILDING_TYPES.includes(b.type) && !controlNetCoverageFor(buildings).has(buildingId))
}
