// Resident complaints and abandonment (Req 8, 9, 10.5, 10.6).
//
// Pure helpers used by `settle`: evaluate a zone's unmet needs, diff them
// against its active Complaints, and flip it to / from the abandoned state.

import { ABANDONMENT, COMPLAINT_SETTINGS, COMPLAINT_TYPES, type ComplaintType } from "./config"
import { residentialDefinition, residentialStageCapacity } from "./residential.catalogue"
import type { Coverage } from "./coverage"
import { defFor, footprintTiles } from "./engine"
import type { Building, Complaint, TrafficState } from "./types"

/** Needs evaluated from network coverage, in a stable order. */
const COVERAGE_NEEDS: readonly { type: ComplaintType; unmet: (cov: Coverage, id: string) => boolean }[] = [
  { type: "no_power", unmet: (cov, id) => !cov.served.power.has(id) },
  { type: "no_water", unmet: (cov, id) => !cov.served.water.has(id) },
  { type: "no_sewage", unmet: (cov, id) => !cov.served.sewage.has(id) },
  { type: "no_garbage", unmet: (cov, id) => !cov.served.garbage.has(id) },
  { type: "no_fire", unmet: (cov, id) => !cov.served.fire.has(id) },
  { type: "no_police", unmet: (cov, id) => !cov.served.police.has(id) },
  { type: "no_health", unmet: (cov, id) => !cov.served.clinic.has(id) },
  { type: "no_education", unmet: (cov, id) => !cov.served.school.has(id) },
]

/** A Residential_Zone whose Building Plan has completed at least once. */
export function isCompleteZone(b: Building): boolean {
  return b.status === "active" && b.residents !== undefined
}

function tilesOf(b: Building): { x: number; y: number }[] {
  const def = defFor(b)
  return def ? footprintTiles(def, b.x, b.y, b.rotation) : []
}

/** True when any congested road segment shares an edge with the zone's footprint. */
function touchesCongestedRoad(zone: Building, traffic: TrafficState, buildings: readonly Building[]): boolean {
  const congestedIds = Object.keys(traffic.congested).filter((id) => traffic.congested[id])
  if (congestedIds.length === 0) return false
  const zoneTiles = tilesOf(zone)
  if (zoneTiles.length === 0) return false
  const byId = new Map(buildings.map((b) => [b.id, b]))
  for (const id of congestedIds) {
    const road = byId.get(id)
    if (!road) continue
    for (const rt of tilesOf(road)) {
      if (zoneTiles.some((zt) => Math.abs(zt.x - rt.x) + Math.abs(zt.y - rt.y) === 1)) return true
    }
  }
  return false
}

/**
 * Complaint types a zone currently has cause for. Returns [] for zones that are
 * incomplete or not connected (nothing can serve them, and no road means no
 * traffic). `buildings` supplies road footprints for high-traffic adjacency.
 *
 * Not evaluated: no_park and pollution (no park-range or pollution rules in
 * the engine yet to derive them from).
 */
export function evaluateNeeds(zone: Building, cov: Coverage, traffic: TrafficState, buildings: readonly Building[] = []): ComplaintType[] {
  if (!isCompleteZone(zone) || !zone.connected) return []
  const needs: ComplaintType[] = []
  for (const n of COVERAGE_NEEDS) if (n.unmet(cov, zone.id)) needs.push(n.type)
  if (touchesCongestedRoad(zone, traffic, buildings)) needs.push("high_traffic")
  return needs
}

/**
 * Diff active Complaints against current needs at time `at`: keep (with their
 * original timestamps) those still needed, drop resolved ones, create missing
 * ones. Every Complaint is kept regardless of the display cap. An abandoned
 * zone whose Complaints are all gone is restored to its tier's capacity.
 */
export function reconcileComplaints(zone: Building, needs: readonly ComplaintType[], at: number): Building {
  const wanted = new Set(needs)
  const seen = new Set<ComplaintType>()
  const kept: Complaint[] = []
  for (const c of zone.complaints ?? []) {
    if (!wanted.has(c.type) || seen.has(c.type)) continue
    seen.add(c.type)
    kept.push(c)
  }
  for (const type of needs) {
    if (seen.has(type)) continue
    seen.add(type)
    kept.push({ id: `${zone.id}:${type}:${at}`, type, buildingId: zone.id, createdAt: at })
  }
  let next: Building = { ...zone, complaints: kept }
  if (next.abandoned && kept.length === 0) {
    const defId = next.tier
    const { abandoned: _a, ...rest } = next
    next = {
      ...rest,
      residents: defId
        ? residentialStageCapacity(defId, residentialDefinition(defId)!.stages.length - 1)
        : (next.residents ?? 0),
    }
  }
  return next
}

/** Mark a zone abandoned (residents 0) once a Complaint has been open longer than the grace period. */
export function applyAbandonment(zone: Building, at: number): Building {
  if (zone.abandoned || !isCompleteZone(zone)) return zone
  const graceMs = ABANDONMENT.gracePeriodSeconds * 1000
  if (!(zone.complaints ?? []).some((c) => at - c.createdAt > graceMs)) return zone
  return { ...zone, abandoned: true, residents: 0 }
}

/** Tax multiplier for a zone: the happy-resident bonus when it has no Complaints. */
export function happyMultiplier(zone: Building): number {
  if (!isCompleteZone(zone) || zone.abandoned || !zone.connected) return 1
  return (zone.complaints ?? []).length === 0 ? COMPLAINT_SETTINGS.happyResidentTaxMultiplier : 1
}

/**
 * Shift Complaint timestamps forward by the part of an offline gap that exceeds
 * the abandonment offline limit, so at most that limit counts toward the grace
 * period.
 */
export function capOfflineComplaintAge(zone: Building, gapMs: number): Building {
  const excess = gapMs - ABANDONMENT.offlineLimitSeconds * 1000
  if (excess <= 0 || !zone.complaints?.length) return zone
  return { ...zone, complaints: zone.complaints.map((c) => ({ ...c, createdAt: c.createdAt + excess })) }
}

/** Complaints to render: oldest first, at most the per-zone display cap; none while abandoned. */
export function visibleComplaints(zone: Building): Complaint[] {
  if (zone.abandoned) return []
  return [...(zone.complaints ?? [])].sort((a, b) => a.createdAt - b.createdAt).slice(0, COMPLAINT_SETTINGS.displayCap)
}

/** Fixing building category for a Complaint type. */
export function fixCategoryFor(type: ComplaintType) {
  return COMPLAINT_TYPES[type].fixCategory
}
