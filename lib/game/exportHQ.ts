// Export HQ shipment logic (regional 3x3 truck shipments).
//
// Shape follows the community reference: three shipment rows of three required
// goods each, a Regional_Currency reward per completed row, a bonus for the
// full shipment, and trucks that stay for a fixed window before the next
// arrives. All quantities, rewards and timers are community-reference
// approximations (`community_reference_unverified`) — see
// exportHQ.catalogue.ts. Generation is deterministic per (account, building,
// shipment index) so refreshes never reroll an offer.

import { HOUR_MS, ITEM_IDS, MATERIAL_IDS } from "./config"
import { EXPORT_HQ, exportHqGoodsPool, exportHqRewardValues } from "./exportHQ.catalogue"
import { exportHqRegionId } from "./regions"
import { creditRegionalCurrency } from "./store"
import { duplicateAction, withIdempotencyKey } from "./engine"
import type { ActionResult, CityState, ExportHqShipment, ExportHqState, PlacementError, StorableId } from "./types"

const STORABLE: ReadonlySet<string> = new Set([...MATERIAL_IDS, ...ITEM_IDS])

function fail(code: PlacementError["code"], message: string, missingInputs?: Record<string, number>): ActionResult {
  return { ok: false, error: missingInputs ? { code, message, missingInputs } : { code, message } }
}

// ---------------------------------------------------------------------------
// deterministic randomness (same scheme as shipments.ts / port.ts)

function hashString(text: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

function rngFor(seed: string): () => number {
  let a = hashString(seed)
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function randInt(rng: () => number, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1))
}

// ---------------------------------------------------------------------------
// building validation

interface HqContext {
  buildingId: string
  regionId: string
}

/** The Export HQ building must exist, be active and belong to the city's own Satellite_Region. */
function hqContext(city: CityState, buildingId: string): HqContext | PlacementError {
  const building = city.buildings.find((b) => b.id === buildingId)
  if (!building) return { code: "not_found", message: "Export HQ not found." }
  const regionId = exportHqRegionId(building.type)
  if (!regionId) return { code: "invalid_state", message: "That building is not an Export HQ." }
  if (building.status !== "active") return { code: "under_construction", message: "The Export HQ is still under construction." }
  if (city.satelliteTheme !== regionId) {
    return { code: "invalid_state", message: "The Export HQ only operates in its own region." }
  }
  return { buildingId, regionId }
}

function isHqError(v: HqContext | PlacementError): v is PlacementError {
  return "message" in v
}

// ---------------------------------------------------------------------------
// generation (deterministic)

const DAY_MS = 24 * HOUR_MS
const OPEN_WINDOW_MS = EXPORT_HQ.openDurationHours * HOUR_MS

/** Deterministic draw of the closed gap (1-4 days) before the next open window. */
function drawClosedGapMs(seed: string): number {
  const rng = rngFor(`exporthq-cycle|${seed}`)
  const days = EXPORT_HQ.openCycleDaysMin + Math.floor(rng() * (EXPORT_HQ.openCycleDaysMax - EXPORT_HQ.openCycleDaysMin + 1))
  return days * DAY_MS
}

/** True while the HQ's open window covers `now`. States without window fields count as open. */
export function exportHqOpen(state: ExportHqState | undefined, now: number): boolean {
  if (!state || state.openUntil === undefined) return true
  return now < state.openUntil
}

function generateShipment(accountId: string, buildingId: string, index: number, arrivedAt: number, regionId: string): ExportHqShipment {
  const rng = rngFor(`exporthq|${accountId}|${buildingId}|${regionId}|${index}`)
  const rewards = exportHqRewardValues()
  const pool = exportHqGoodsPool(regionId).filter((id): id is StorableId => STORABLE.has(id))
  const departsAt = arrivedAt + (index === 0 ? EXPORT_HQ.firstTruckDelayMs + EXPORT_HQ.truckStayMs : EXPORT_HQ.truckStayMs)
  const rows = Array.from({ length: EXPORT_HQ.rows }, (_, r) => {
    const cells = Array.from({ length: EXPORT_HQ.cellsPerRow }, (_, c) => {
      const goodId = pool.length > 0 ? pool[Math.floor(rng() * pool.length)] : ("metal" as StorableId)
      const quantity = randInt(rng, rewards.quantityMin, rewards.quantityMax)
      return { goodId, quantity, loaded: false }
    })
    const reward = Math.max(1, cells.reduce((sum, cell) => sum + cell.quantity, 0) * rewards.rewardPerUnit)
    return { cells, reward, completed: false }
  })
  const fullBonus = Math.max(1, Math.floor(rows.reduce((sum, row) => sum + row.reward, 0) * rewards.fullBonusFraction))
  return {
    id: `exp-${buildingId}-${index}`,
    index,
    truck: {
      arrivedAt,
      departsAt,
      nextArrivalAt: departsAt + EXPORT_HQ.nextTruckDelayMs,
    },
    rows,
    fullBonus,
    bonusPaid: false,
    provenance: "community_reference_unverified",
  }
}

// ---------------------------------------------------------------------------
// truck lifecycle

/** True while the truck is at the HQ and cells can still be loaded. */
export function truckPresent(shipment: ExportHqShipment, now: number): boolean {
  return now < shipment.truck.departsAt
}

/**
 * Advances every active Export HQ of the city: generates the first shipment
 * when none exists and replaces an expired cycle once the next truck arrives.
 * Pure; returns the same object when nothing changes.
 */
export function advanceExportHq(city: CityState, now: number): CityState {
  const exportHq = { ...(city.exportHq ?? {}) }
  let changed = false
  for (const b of city.buildings) {
    const regionId = exportHqRegionId(b.type)
    if (!regionId || b.status !== "active" || city.satelliteTheme !== regionId) continue
    let st = exportHq[b.id]
    if (!st) {
      // First sighting: open immediately for one 24 h window, then close for 1-4 days.
      const nextOpenAt = now + OPEN_WINDOW_MS + drawClosedGapMs(`${city.id}|${b.id}|init`)
      exportHq[b.id] = {
        shipment: generateShipment(city.id, b.id, 0, now, regionId),
        openUntil: now + OPEN_WINDOW_MS,
        nextOpenAt,
      }
      changed = true
      continue
    }
    // Backfill the window fields on saves written before the cycle existed.
    if (st.openUntil === undefined) {
      st = { ...st, openUntil: now + OPEN_WINDOW_MS, nextOpenAt: now + OPEN_WINDOW_MS + drawClosedGapMs(`${city.id}|${b.id}|${st.shipment?.index ?? 0}`) }
      exportHq[b.id] = st
      changed = true
    }
    if (now >= (st.nextOpenAt ?? Infinity)) {
      // Closed gap elapsed: reopen for 24 h and queue the next closed gap.
      const openUntil = now + OPEN_WINDOW_MS
      const nextIndex = (st.shipment?.index ?? -1) + 1
      exportHq[b.id] = {
        shipment: generateShipment(city.id, b.id, nextIndex, now, regionId),
        openUntil,
        nextOpenAt: openUntil + drawClosedGapMs(`${city.id}|${b.id}|${st.nextOpenAt}`),
      }
      changed = true
      continue
    }
    if (!exportHqOpen(st, now)) {
      // Closed window: no truck is present.
      if (st.shipment !== null) {
        exportHq[b.id] = { ...st, shipment: null }
        changed = true
      }
      continue
    }
    const shipment = st.shipment
    if (!shipment) continue
    if (now >= shipment.truck.nextArrivalAt) {
      const arrivedAt = shipment.truck.nextArrivalAt
      exportHq[b.id] = {
        ...st,
        shipment: generateShipment(city.id, b.id, shipment.index + 1, arrivedAt, regionId),
      }
      changed = true
    }
  }
  return changed ? { ...city, exportHq } : city
}

/** Refresh entry point for the panel; idempotent. */
export function refreshExportHq(city: CityState, now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  return { ok: true, state: withIdempotencyKey(advanceExportHq(city, now), idempotencyKey) }
}

// ---------------------------------------------------------------------------
// loading goods into a cell

function creditRegion(state: CityState, regionId: string, amount: number): CityState {
  const credited = creditRegionalCurrency(state, regionId, amount)
  return credited.ok ? credited.state : state
}

/**
 * Loads one shipment cell: consumes the required goods from the Inventory and,
 * when the row's three cells are all loaded, pays the row's Regional_Currency
 * reward. Completing every row pays the full-shipment bonus once. All checks
 * happen before any mutation, so rejections leave the city untouched.
 */
export function loadExportHqCell(
  city: CityState,
  buildingId: string,
  rowIndex: number,
  cellIndex: number,
  now = Date.now(),
  idempotencyKey?: string,
): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const ctx = hqContext(city, buildingId)
  if (isHqError(ctx)) return fail(ctx.code, ctx.message)
  const advanced = advanceExportHq(city, now)
  const hqState = advanced.exportHq?.[buildingId]
  if (!exportHqOpen(hqState, now)) return fail("invalid_state", "The Export HQ is closed. Wait for its next opening.")
  const shipment = hqState?.shipment
  if (!shipment) return fail("invalid_state", "No shipment is waiting at the Export HQ.")
  if (!truckPresent(shipment, now)) return fail("invalid_state", "The truck has departed. Wait for the next arrival.")
  const row = shipment.rows[rowIndex]
  const cell = row?.cells[cellIndex]
  if (!row || !cell) return fail("not_found", "Shipment slot not found.")
  if (row.completed) return fail("invalid_state", "That row is already completed.")
  if (cell.loaded) return fail("invalid_state", "That slot is already loaded.")
  const held = (advanced.inventory as Record<string, number | undefined>)[cell.goodId] ?? 0
  if (held < cell.quantity) {
    return fail("insufficient_input", `Not enough ${cell.goodId}.`, { [cell.goodId]: cell.quantity - held })
  }

  const inventory = {
    ...advanced.inventory,
    [cell.goodId]: held - cell.quantity,
  }
  let state: CityState = { ...advanced, inventory }
  const rows = shipment.rows.map((r) => {
    if (r !== row) return r
    const cells = r.cells.map((c) => (c === cell ? { ...c, loaded: true } : c))
    const completed = !r.completed && cells.every((x) => x.loaded)
    return { ...r, cells, completed }
  })
  const allRowsDone = rows.every((r) => r.completed)
  const nextShipment: ExportHqShipment = {
    ...shipment,
    rows,
    bonusPaid: shipment.bonusPaid || allRowsDone,
  }
  const paidRow = rows[rowIndex]
  if (paidRow.completed && !row.completed) {
    state = creditRegion(state, ctx.regionId, paidRow.reward)
  }
  if (allRowsDone && !shipment.bonusPaid) {
    state = creditRegion(state, ctx.regionId, shipment.fullBonus)
  }
  const exportHq: Record<string, ExportHqState> = {
    ...(state.exportHq ?? {}),
    [buildingId]: { shipment: nextShipment },
  }
  state = { ...state, exportHq }
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey) }
}
