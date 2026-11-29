// Emergency drones and Sky Bridges (buildit-mechanics-parity-rebuild Req 8).
//
// Engine imports are used inside functions only, so the engine -> omegaServices -> engine
// cycle is safe (same as omega.ts).
import { computeCoverage } from "./coverage"
import { defFor, duplicateAction, spendCurrency, addCurrency, withIdempotencyKey } from "./engine"
import {
  DRONE_FLEET_MAX,
  DRONE_RESPONSE_SECONDS,
  DRONES_PER_OMEGA_BUILDING,
  OMEGA_BUILDING_TYPES,
  SKY_BRIDGE_COST,
  SKY_BRIDGE_MAX_SPAN,
  SKY_BRIDGE_QUALIFYING_LEVEL,
  SKY_BRIDGE_REFUND,
} from "./omega.catalogue"
import { omegaLevelOf, omegaOf } from "./omega"
import type { ActionResult, Building, CityState, EmergencyDroneState, PlacementError, SkyBridge } from "./types"

export type { SkyBridge, EmergencyDroneState }

// ---------------------------------------------------------------------------
// Emergency drones (Req 8.1, 8.2)

export function centreOf(b: Building): { x: number; y: number } {
  const def = defFor(b)
  const swap = b.rotation === 1 || b.rotation === 3
  const w = def ? (swap ? def.height : def.width) : 1
  const h = def ? (swap ? def.width : def.height) : 1
  return { x: b.x + (w - 1) / 2, y: b.y + (h - 1) / 2 }
}

/**
 * True when the tile lies within range of an operating ControlNet provider, or within
 * SKY_BRIDGE_MAX_SPAN tiles of the far end (`toBuildingId`) of an existing Sky_Bridge (Req 6.7).
 * The bridge extends coverage from its `fromBuildingId` anchor to its `toBuildingId` anchor. A
 * bridge whose anchor building is gone (demolished) extends nothing (Req 6.8).
 */
export function tileInControlNetCoverage(city: Pick<CityState, "buildings"> & { omega?: CityState["omega"] }, tile: { x: number; y: number }, cov?: ReturnType<typeof computeCoverage>): boolean {
  for (const bridge of city.omega?.skyBridges ?? []) {
    const from = city.buildings.find((b) => b.id === bridge.fromBuildingId)
    const to = city.buildings.find((b) => b.id === bridge.toBuildingId)
    if (!from || !to) continue
    const c = centreOf(to)
    if (Math.hypot(c.x - tile.x, c.y - tile.y) <= SKY_BRIDGE_MAX_SPAN) return true
  }
  cov = cov ?? computeCoverage([...city.buildings])
  for (const [id, load] of Object.entries(cov.load)) {
    if (load.kind !== "control") continue
    const provider = city.buildings.find((b) => b.id === id)
    if (!provider) continue
    const c = centreOf(provider)
    if (Math.hypot(c.x - tile.x, c.y - tile.y) <= load.range) return true
  }
  return false
}

/** The drone fleet: stored drones plus any the active OMEGA buildings entitle the city to. */
function fleetOf(city: CityState): EmergencyDroneState[] {
  const stored = [...omegaOf(city).drones]
  const active = city.buildings.filter((b) => b.status === "active" && OMEGA_BUILDING_TYPES.includes(b.type)).length
  const size = Math.min(DRONE_FLEET_MAX, active * DRONES_PER_OMEGA_BUILDING)
  for (let i = stored.length; i < size; i++) stored.push({ id: `drone-${i + 1}` })
  return stored
}

/** Drones that are dispatched at `now` (rendered until the event resolves, Req 8.7). */
export function activeDrones(city: Pick<CityState, "omega">, now: number): EmergencyDroneState[] {
  return (city.omega?.drones ?? []).filter((d) => (d.busyUntil ?? 0) > now)
}

/**
 * Called when a fire, crime or health event starts on `eventTile`. Dispatches one idle drone
 * when the tile is inside ControlNet coverage; the drone is busy for DRONE_RESPONSE_SECONDS
 * and the event resolves successfully. With no coverage or no idle drone the city is returned
 * unchanged, so the event keeps its standard duration and outcome (Req 8.2).
 */
export function dispatchDroneIfAvailable(city: CityState, eventId: string, eventTile: { x: number; y: number }, now: number, cov?: ReturnType<typeof computeCoverage>): CityState {
  if (omegaOf(city).drones.some((d) => d.targetEventId === eventId)) return city
  const fleet = fleetOf(city)
  const idle = fleet.findIndex((d) => (d.busyUntil ?? 0) <= now)
  if (idle < 0) return city
  if (!tileInControlNetCoverage(city, eventTile, cov)) return city
  fleet[idle] = { id: fleet[idle].id, busyUntil: now + DRONE_RESPONSE_SECONDS * 1000, targetEventId: eventId, targetTile: { x: eventTile.x, y: eventTile.y }, dispatchedAt: now }
  return { ...city, omega: { ...omegaOf(city), drones: fleet } }
}

// ---------------------------------------------------------------------------
// Sky Bridges (Req 8.3 to 8.6, 8.8, 8.9)

/** Why a Sky_Bridge request was rejected, with the details Req 8.4 and 8.5 ask for. */
export type SkyBridgeResult =
  | ActionResult
  | {
      ok: false
      error: PlacementError
      /** Req 8.4: each anchor below the qualifying level. */
      failing?: readonly { buildingId: string; level: number; requiredLevel: number }[]
      /** Req 8.5: measured distance and the maximum span. */
      distance?: number
      maxSpan?: number
    }

function reject(code: PlacementError["code"], message: string, extra: { failing?: { buildingId: string; level: number; requiredLevel: number }[]; distance?: number; maxSpan?: number } = {}): SkyBridgeResult {
  return { ok: false, error: { code, message }, ...extra }
}

export function skyBridgeId(anchorA: string, anchorB: string): string {
  return anchorA < anchorB ? `skybridge-${anchorA}-${anchorB}` : `skybridge-${anchorB}-${anchorA}`
}

function bridgeBetween(bridges: readonly SkyBridge[], a: string, b: string): boolean {
  return bridges.some((x) => (x.fromBuildingId === a && x.toBuildingId === b) || (x.fromBuildingId === b && x.toBuildingId === a))
}

/**
 * Build a Sky_Bridge between two OMEGA buildings. Checks run in this order and each rejection
 * leaves the city unchanged: distinct anchors and no existing pair, both anchors at the
 * qualifying level, span within the maximum, then balance. The debit and the bridge are one
 * state change; a repeated idempotency key creates and debits once.
 */
export function requestSkyBridge(city: CityState, anchorA: string, anchorB: string, now: number, idempotencyKey?: string): SkyBridgeResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  if (anchorA === anchorB) return reject("rule_violation", "A Sky Bridge needs two different buildings.")
  const omega = omegaOf(city)
  if (bridgeBetween(omega.skyBridges, anchorA, anchorB)) return reject("rule_violation", "These buildings already have a Sky Bridge.")

  const a = city.buildings.find((b) => b.id === anchorA)
  const b = city.buildings.find((x) => x.id === anchorB)
  if (!a || !b) return reject("not_found", "Building not found.")
  if (!OMEGA_BUILDING_TYPES.includes(a.type) || !OMEGA_BUILDING_TYPES.includes(b.type)) return reject("invalid_state", "Sky Bridges link OMEGA buildings only.")

  const failing = [a, b]
    .map((x) => ({ buildingId: x.id, level: omegaLevelOf(city, x), requiredLevel: SKY_BRIDGE_QUALIFYING_LEVEL }))
    .filter((x) => x.level < x.requiredLevel)
  if (failing.length) return reject("not_reached", `Both buildings must be level ${SKY_BRIDGE_QUALIFYING_LEVEL} or higher.`, { failing })

  const ca = centreOf(a)
  const cb = centreOf(b)
  const distance = Math.hypot(ca.x - cb.x, ca.y - cb.y)
  if (distance > SKY_BRIDGE_MAX_SPAN) return reject("rule_violation", `The buildings are ${distance.toFixed(1)} tiles apart; the maximum span is ${SKY_BRIDGE_MAX_SPAN}.`, { distance, maxSpan: SKY_BRIDGE_MAX_SPAN })

  const spent = spendCurrency(city, "simoleons", SKY_BRIDGE_COST, "upgrade_cost", "Built a Sky Bridge", now, idempotencyKey)
  if (!spent.ok) return reject(spent.error.code, spent.error.message)

  const bridge: SkyBridge = { id: skyBridgeId(anchorA, anchorB), fromBuildingId: anchorA, toBuildingId: anchorB, createdAt: now }
  const state: CityState = { ...spent.state, omega: { ...omega, skyBridges: [...omega.skyBridges, bridge] } }
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey) }
}

/**
 * Remove every Sky_Bridge anchored to `buildingId` and refund SKY_BRIDGE_REFUND for each
 * (Req 8.6). Returns the same city and 0 when the building anchors none. Called by the
 * demolish and bulldoze paths so the removal is part of the same state change.
 */
export function removeSkyBridgesAnchoredTo(city: CityState, buildingId: string, now: number = Date.now()): { city: CityState; refunded: number } {
  const omega = city.omega
  if (!omega) return { city, refunded: 0 }
  const kept = omega.skyBridges.filter((x) => x.fromBuildingId !== buildingId && x.toBuildingId !== buildingId)
  const removed = omega.skyBridges.length - kept.length
  if (removed === 0) return { city, refunded: 0 }
  let state: CityState = { ...city, omega: { ...omega, skyBridges: kept } }
  const refund = removed * SKY_BRIDGE_REFUND
  if (refund > 0) state = addCurrency(state, "simoleons", refund, "Sky Bridge removed", now, undefined, "adjustment").state
  return { city: state, refunded: refund }
}
