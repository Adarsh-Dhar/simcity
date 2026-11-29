/**
 * Building visual variants (Req 31.1, 31.2).
 * Variant selection is a pure function of the building id, so the same id
 * renders the same variant across reloads, sessions and devices.
 */
import { BUILDINGS } from "./config"
import { residentialDefinition } from "./residential.catalogue"
import type { ResidentialServiceDemand } from "./residential.catalogue"

export type RoofStyle = "flat" | "gable" | "hip" | "dome"

export interface BuildingVariant {
  /** Stable variant name. */
  id: string
  /** Body color. */
  color: string
  /** Roof color. */
  roofColor: string
  roofStyle: RoofStyle
  /** Multiplier applied to the model's base height (geometry difference). */
  heightScale: number
}

/** Minimum number of distinct variants per residential demand class / commercial type. */
export const MIN_VARIANTS = 3

const RESIDENTIAL_VARIANTS: Record<ResidentialServiceDemand, readonly BuildingVariant[]> = {
  low: [
    { id: "low-0", color: "#e8d3b0", roofColor: "#b5523b", roofStyle: "gable", heightScale: 1 },
    { id: "low-1", color: "#c9dbe8", roofColor: "#5b6b7a", roofStyle: "hip", heightScale: 0.9 },
    { id: "low-2", color: "#e6c7c7", roofColor: "#7a4a3a", roofStyle: "flat", heightScale: 1.1 },
  ],
  medium: [
    { id: "medium-0", color: "#d9c6a5", roofColor: "#8a4b38", roofStyle: "flat", heightScale: 1 },
    { id: "medium-1", color: "#b9cfc0", roofColor: "#4f6a5a", roofStyle: "hip", heightScale: 1.1 },
    { id: "medium-2", color: "#cfc3dd", roofColor: "#5a4d73", roofStyle: "gable", heightScale: 0.95 },
  ],
  high: [
    { id: "high-0", color: "#aab7c4", roofColor: "#3d4a57", roofStyle: "flat", heightScale: 1 },
    { id: "high-1", color: "#c4b8a8", roofColor: "#4a4036", roofStyle: "flat", heightScale: 1.2 },
    { id: "high-2", color: "#9fc1c9", roofColor: "#2f5560", roofStyle: "dome", heightScale: 1.1 },
  ],
}

/** Variants shared by every commercial building type. */
const COMMERCIAL_VARIANTS: readonly BuildingVariant[] = [
  { id: "com-0", color: "#f0d9a0", roofColor: "#c0562f", roofStyle: "flat", heightScale: 1 },
  { id: "com-1", color: "#bfe0d6", roofColor: "#2f7a6a", roofStyle: "gable", heightScale: 1.1 },
  { id: "com-2", color: "#e3b8d0", roofColor: "#7a3d63", roofStyle: "dome", heightScale: 0.95 },
]

/** Commercial building type ids, derived from the building catalogue. */
export const COMMERCIAL_TYPE_IDS: readonly string[] = Array.from(
  new Set(BUILDINGS.filter((b) => b.category === "commercial").map((b) => b.id)),
)

/**
 * Visual variants for a residential definition id. The original game gives
 * each building type its own appearance set; until per-type palettes are
 * captured, variants are grouped by the definition's service-demand class.
 */
export function residentialVariants(residentialId: string): readonly BuildingVariant[] {
  const demand = residentialDefinition(residentialId)?.serviceDemand ?? "low"
  return RESIDENTIAL_VARIANTS[demand]
}

export function commercialVariants(_buildingType: string): readonly BuildingVariant[] {
  return COMMERCIAL_VARIANTS
}

/** Variant count for a residential definition or commercial type (0 if neither). */
export function variantCountFor(kind: string): number {
  if (residentialDefinition(kind)) {
    return residentialVariants(kind).length
  }
  return COMMERCIAL_TYPE_IDS.includes(kind) ? COMMERCIAL_VARIANTS.length : 0
}

/**
 * Deterministic variant index in [0, variantCount - 1] derived from the
 * building id only (FNV-1a 32-bit hash). variantCount < 1 yields 0.
 */
export function variantIndex(buildingId: string, variantCount: number): number {
  const n = Number.isFinite(variantCount) ? Math.floor(variantCount) : 1
  if (n <= 1) return 0
  let h = 0x811c9dc5
  for (let i = 0; i < buildingId.length; i++) {
    h ^= buildingId.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h % n
}
